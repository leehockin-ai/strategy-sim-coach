// Real Engagement Assessment — server workflow. Every function receives the CALLER's own
// client, so reviewer/admin row policies apply to every read and write (no admin client).
// Callers must already have verified the reviewer/admin role.
import { z } from "zod";
import { EvidenceFileError, extractEvidence, LIMITS, MIME, segmentText, type ArchiveChild, type Extracted } from "./engagement-extract";
import { adminOf, aiGate, applyGuards, assembleEvidence, checkDevelopmentEdit, AUTHORIZATION_STATEMENT, EMPTY_REPORT, metadataOf, reviewSchema, SOURCE_CLASS_KEYS, type EvidenceRow, type ReviewInput } from "./engagement-assessment";
import { inventoryForModel, readinessOf, readinessSchema, readinessSummary, itemLine, signOffBlocker } from "./engagement-readiness";
import { METHODOLOGY_VERSION, RUBRIC_VERSION, THRESHOLDS } from "./engagement-rubric";

export const BUCKET = "engagement-evidence";
export const STORAGE_BLOCKER = "Private evidence storage is not available, so files can't be accepted here. Nothing was saved. You can still paste text.";
export const STALE_RUN_MS = 15 * 60 * 1000;
type Client = any;

export async function engagementCapability(client: Client) {
  const r = await client.rpc("engagement_assessment_capability");
  const ok = !r.error && r.data?.schema === 1;
  return { available: ok, privateStorage: ok && r.data.private_storage === true };
}

export function realDataAuthorized() { return process.env["ENGAGEMENT_REAL_DATA_AI_AUTHORIZED"] === "true"; }

async function requireCase(client: Client, caseId: string) {
  const r = await client.from("engagement_cases").select("*").eq("id", caseId).maybeSingle();
  if (r.error || !r.data) throw new Error("Case not found");
  return r.data;
}

const sha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource))).map((b) => b.toString(16).padStart(2, "0")).join("");

export const evidenceUploadSchema = z.object({
  caseId: z.string().uuid(),
  sourceClass: z.enum(SOURCE_CLASS_KEYS as [string, ...string[]]),
  parentId: z.string().uuid().nullable().optional(),
  file: z.object({ name: z.string().trim().min(1).max(200).regex(/^[^/\\\x00-\x1f]+$/), base64: z.string().min(4).max(Math.ceil(LIMITS.zipBytes / 3) * 4 + 4) }).strict().optional(),
  text: z.object({ name: z.string().trim().min(1).max(200), text: z.string().min(1).max(LIMITS.pastedChars) }).strict().optional(),
}).strict().refine((v) => !!v.file !== !!v.text, "Provide either a file or pasted text.");

function decodeBase64(b64: string) {
  if (b64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new Error("The file did not upload correctly. Nothing was saved.");
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function insertEvidence(client: Client, row: Record<string, unknown>) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const last = await client.from("engagement_evidence").select("seq").eq("case_id", row["case_id"]).order("seq", { ascending: false }).limit(1);
    if (last.error) break;
    const ins = await client.from("engagement_evidence").insert({ ...row, seq: (last.data?.[0]?.seq ?? 0) + 1 }).select("id,seq,name,extraction_status,extraction_note,format").single();
    if (!ins.error) return ins.data;
    if (ins.error.code !== "23505") break;
  }
  throw new Error("The evidence could not be recorded. Nothing further was saved; try again.");
}

async function storeOriginal(client: Client, caseId: string, digest: string, bytes: Uint8Array, format: string) {
  const path = `${caseId}/${digest}`;
  const up = await client.storage.from(BUCKET).upload(path, bytes, { contentType: MIME[format] ?? "application/octet-stream", upsert: false });
  // The key is content-addressed: an identical earlier upload is the same private object.
  if (up.error && !/exist|duplicate|409/i.test(`${up.error.message} ${up.error.statusCode ?? ""}`)) throw new Error(STORAGE_BLOCKER);
  return path;
}

const STORABLE = new Set(["extracted", "needs_text"]);

export async function addEvidence(client: Client, input: unknown) {
  const d = evidenceUploadSchema.parse(input);
  await requireCase(client, d.caseId);
  if (d.parentId) {
    const p = await client.from("engagement_evidence").select("id").eq("id", d.parentId).eq("case_id", d.caseId).maybeSingle();
    if (p.error || !p.data) throw new Error("The file this text belongs to was not found.");
  }
  const base = { case_id: d.caseId, source_class: d.sourceClass, parent_id: d.parentId ?? null };
  if (d.text) {
    const s = segmentText(d.text.text);
    if (!s.segments.length) throw new Error("There is no text to add.");
    const bytes = new TextEncoder().encode(d.text.text);
    const row = await insertEvidence(client, { ...base, kind: "pasted_text", name: d.text.name, format: "text", size_bytes: bytes.length, sha256: await sha256(bytes), storage_path: null,
      extraction_status: "extracted", extraction_note: s.transcript ? "Pasted text, read by timestamp." : "Pasted text, read by paragraph.", truncated: s.truncated, segments: s.segments });
    return { added: [row], duplicate: false };
  }
  const cap = await engagementCapability(client);
  if (!cap.privateStorage) throw new Error(STORAGE_BLOCKER);
  const bytes = decodeBase64(d.file!.base64);
  if (!bytes.length || bytes.length > LIMITS.zipBytes) throw new Error("This file is too large. The limit is 8 MB per file and 12 MB per archive.");
  const digest = await sha256(bytes);
  const dup = await client.from("engagement_evidence").select("id,seq").eq("case_id", d.caseId).eq("sha256", digest).is("excluded_at", null).limit(1);
  if (dup.data?.length) return { added: [], duplicate: true, duplicateOf: dup.data[0].seq as number };
  let extracted: Extracted & { children?: ArchiveChild[] };
  try { extracted = await extractEvidence(d.file!.name, bytes); }
  catch (e) { extracted = { format: "unknown", status: "error", note: e instanceof EvidenceFileError ? e.message : "This file could not be read.", segments: [], truncated: false }; }
  const record = async (name: string, data: Uint8Array, x: Extracted, kind: string, parent: string | null, hash: string) =>
    insertEvidence(client, { ...base, parent_id: parent ?? base.parent_id, kind, name, format: x.format, size_bytes: data.length, sha256: hash,
      storage_path: kind === "file" && STORABLE.has(x.status) ? await storeOriginal(client, d.caseId, hash, data, x.format) : null,
      extraction_status: x.status, extraction_note: x.note, truncated: x.truncated, segments: x.segments });
  if (extracted.status !== "container") return { added: [await record(d.file!.name, bytes, extracted, "file", null, digest)], duplicate: false, skipped: [] as string[] };
  const container = await record(d.file!.name, bytes, extracted, "archive", null, digest);
  const added = [container];
  const skipped: string[] = [];
  for (const child of extracted.children ?? []) {
    const hash = await sha256(child.bytes);
    const seen = await client.from("engagement_evidence").select("seq").eq("case_id", d.caseId).eq("sha256", hash).is("excluded_at", null).limit(1);
    if (seen.data?.length) { skipped.push(`${child.path} (same file as E${seen.data[0].seq})`); continue; }
    added.push(await record(child.path, child.bytes, child.extracted, "file", container.id, hash));
  }
  return { added, duplicate: false, skipped };
}

export async function loadCase(client: Client, caseId: string) {
  const c = await requireCase(client, caseId);
  // Settle runs whose request died, so a stuck "running" never blocks a re-run. Failures are kept.
  await client.from("engagement_assessments").update({ status: "failed", error: "This run was interrupted before it finished. Nothing was scored." })
    .eq("case_id", caseId).eq("status", "running").lt("created_at", new Date(Date.now() - STALE_RUN_MS).toISOString());
  const [evidence, assessments, reviews, auths, cap] = await Promise.all([
    client.from("engagement_evidence").select("*").eq("case_id", caseId).order("seq").limit(500),
    client.from("engagement_assessments").select("*").eq("case_id", caseId).order("version").limit(200),
    client.from("engagement_reviews").select("*").eq("case_id", caseId).order("created_at").limit(500),
    client.from("engagement_authorizations").select("*").eq("case_id", caseId).order("attested_at").limit(100),
    engagementCapability(client),
  ]);
  if (evidence.error || assessments.error || reviews.error || auths.error) throw new Error("The case could not be loaded.");
  const gate = aiGate({ dataBasis: c.data_basis, authorizations: auths.data, hasKey: !!process.env["LOVABLE_API_KEY"], realDataAuthorized: realDataAuthorized() });
  return { case: { ...c, metadata: metadataOf(c.metadata), admin_requirements: adminOf(c.admin_requirements), readiness: readinessOf(c.readiness) }, evidence: evidence.data as EvidenceRow[], assessments: assessments.data, reviews: reviews.data, authorizations: auths.data,
    capability: cap, gate, realDataAuthorized: realDataAuthorized(), rubricVersion: RUBRIC_VERSION, methodologyVersion: METHODOLOGY_VERSION, thresholds: THRESHOLDS };
}

export async function recordAuthorization(client: Client, caseId: string) {
  const c = await requireCase(client, caseId);
  const basis = c.data_basis as "synthetic" | "real";
  const r = await client.from("engagement_authorizations").insert({ case_id: caseId, basis, statement: AUTHORIZATION_STATEMENT[basis] }).select("id").single();
  if (r.error) throw new Error("The confirmation could not be recorded.");
  return { ok: true };
}

/** Runs one new assessment version. Earlier versions and all human reviews are left untouched. */
export async function runAssessment(client: Client, caseId: string, generate: (i: { label: string; metadata: ReturnType<typeof metadataOf>; evidenceText: string; inventoryText: string }) => Promise<unknown>, model: string) {
  const c = await requireCase(client, caseId);
  const auths = await client.from("engagement_authorizations").select("basis").eq("case_id", caseId);
  if (auths.error) throw new Error("The data-handling record could not be checked, so nothing was sent to the AI.");
  const gate = aiGate({ dataBasis: c.data_basis, authorizations: auths.data, hasKey: !!process.env["LOVABLE_API_KEY"], realDataAuthorized: realDataAuthorized() });
  if (!gate.allowed) throw new Error(gate.reason);
  const ev = await client.from("engagement_evidence").select("*").eq("case_id", caseId).order("seq").limit(500);
  if (ev.error) throw new Error("The evidence could not be loaded, so nothing was sent to the AI.");
  const assembled = assembleEvidence(ev.data as EvidenceRow[]);
  if (!assembled.readableCount) throw new Error("There is no readable evidence yet. Add a source with text before running the assessment.");
  const readiness = readinessOf(c.readiness), ready = readinessSummary(readiness);
  const prior = await client.from("engagement_assessments").select("version,status,created_at").eq("case_id", caseId).order("version", { ascending: false }).limit(1);
  if (prior.error) throw new Error("Earlier assessments could not be checked, so nothing was sent to the AI.");
  const latest = prior.data?.[0];
  if (latest?.status === "running" && Date.now() - new Date(latest.created_at).getTime() < STALE_RUN_MS) throw new Error("An assessment is already running for this case.");
  const ins = await client.from("engagement_assessments").insert({ case_id: caseId, version: (latest?.version ?? 0) + 1, status: "running",
    evidence_ids: assembled.coverage.sources.filter((s) => s.read).map((s) => s.evidenceId), rubric_version: RUBRIC_VERSION, methodology_version: METHODOLOGY_VERSION,
    threshold_status: THRESHOLDS.status, model, coverage: { ...assembled.coverage, readiness: { state: ready.state, label: ready.label, gaps: ready.open.map(itemLine) } } }).select("id,version").single();
  if (ins.error) throw new Error(ins.error.code === "23505" ? "An assessment is already running for this case." : "The assessment could not be started. Nothing was sent to the AI.");
  const settle = async (patch: Record<string, unknown>) => {
    const u = await client.from("engagement_assessments").update(patch).eq("id", ins.data.id).eq("status", "running").select("id").maybeSingle();
    if (u.error || !u.data) throw new Error("The assessment finished but could not be saved. Nothing was recorded; run it again.");
  };
  try {
    const raw = await generate({ label: c.label, metadata: metadataOf(c.metadata), evidenceText: assembled.text, inventoryText: inventoryForModel(readiness, ev.data as EvidenceRow[]) });
    const { result, report } = applyGuards(raw, assembled.index);
    await settle({ status: "completed", result, guard_report: report });
    return { id: ins.data.id as string, version: ins.data.version as number, status: "completed" as const, error: null };
  } catch (e) {
    const safe = e instanceof z.ZodError ? "The AI returned a result in an unexpected shape. Nothing was scored; you can run it again." : e instanceof Error && e.name === "EngagementModelError" ? e.message : e instanceof Error && /could not be saved/.test(e.message) ? e.message : "The assessment could not be completed. Nothing was scored.";
    await client.from("engagement_assessments").update({ status: "failed", error: safe }).eq("id", ins.data.id).eq("status", "running");
    return { id: ins.data.id as string, version: ins.data.version as number, status: "failed" as const, error: safe };
  }
}

export async function saveReview(client: Client, input: ReviewInput) {
  const d = reviewSchema.parse(input);
  const c = await requireCase(client, d.caseId);
  if (d.assessmentId) {
    const a = await client.from("engagement_assessments").select("id,status").eq("id", d.assessmentId).eq("case_id", d.caseId).maybeSingle();
    if (a.error || !a.data || a.data.status !== "completed") throw new Error("That assessment version can't be reviewed.");
  }
  // Evidence Readiness Gate: a final sign-off needs every open gap settled or a written waiver.
  if (d.signedOff) { const blocker = signOffBlocker(readinessOf(c.readiness), d.report?.gap_waiver ?? ""); if (blocker) throw new Error(blocker); }
  // An edited development review is saved only if every quote is still word for word in the evidence.
  let report = d.report ?? EMPTY_REPORT;
  if (report.development_edit) {
    const ev = await client.from("engagement_evidence").select("*").eq("case_id", d.caseId).order("seq").limit(500);
    if (ev.error) throw new Error("The evidence could not be loaded to check the quotes, so nothing was saved.");
    const checked = checkDevelopmentEdit(report.development_edit, assembleEvidence(ev.data as EvidenceRow[], Number.MAX_SAFE_INTEGER).index);
    if (checked.problems.length) throw new Error(checked.problems[0]!);
    report = { ...report, development_edit: checked.resolved };
  }
  const r = await client.from("engagement_reviews").insert({ case_id: d.caseId, assessment_id: d.assessmentId, decision: d.decision, overrides: d.overrides, flag_resolutions: d.flagResolutions,
    candidate_feedback: d.candidateFeedback, reviewer_note: d.reviewerNote, evidence_request: d.evidenceRequest, signed_off: d.signedOff, reviewer_name: d.reviewerName, admin_snapshot: adminOf(c.admin_requirements), report }).select("id,created_at").single();
  if (r.error) throw new Error("Your review could not be saved. Nothing was changed; try again.");
  return r.data;
}

export async function downloadOriginal(client: Client, evidenceId: string) {
  const r = await client.from("engagement_evidence").select("name,format,size_bytes,storage_path,case_id").eq("id", evidenceId).maybeSingle();
  if (r.error || !r.data?.storage_path || !String(r.data.storage_path).startsWith(`${r.data.case_id}/`)) throw new Error("No original file is stored for this source.");
  const dl = await client.storage.from(BUCKET).download(r.data.storage_path);
  if (dl.error || !dl.data || dl.data.size !== r.data.size_bytes) throw new Error("The original file is unavailable.");
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  let encoded = "";
  for (let i = 0; i < bytes.length; i += 8192) encoded += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { name: String(r.data.name).split("/").at(-1)!, type: MIME[r.data.format] ?? "application/octet-stream", base64: btoa(encoded) };
}

/** Saves the reviewer's evidence inventory. It never changes evidence, AI versions or reviews. */
export async function saveReadiness(client: Client, caseId: string, input: unknown) {
  const d = readinessSchema.parse({ ...(input as object), updated_at: new Date().toISOString() });
  await requireCase(client, caseId);
  const r = await client.from("engagement_cases").update({ readiness: d }).eq("id", caseId).select("id").maybeSingle();
  if (r.error || !r.data) throw new Error("The evidence inventory could not be saved. Your entries are still here.");
  return { ok: true };
}
