// Real Engagement Assessment — Evidence Readiness Gate. Pure rules.
// The inventory is entered by a reviewer; only facts about the stored text are derived here.
// "Text was read" (extraction) is kept apart from "the record is complete" (a reviewer's note),
// and a gap is never a weakness. No count, score or threshold decides anything: an open gap only
// means the assessment is PRELIMINARY and a final sign-off needs a written reviewer waiver.
import { z } from "zod";
import { SOURCE_CLASSES, STATUS_LABEL, citationKey, normalizeQuote, type Citation, type EvidenceRow, type GuardedAssessment, type Level, type Status } from "./engagement-assessment";

export const ITEM_KINDS = { session: "Session", artifact: "Artifact or deliverable", correspondence: "Email or message", other: "Other" } as const;
export const ITEM_STATUSES = { present: "Present in full", partial: "Partly present", missing: "Missing", not_assessed: "Not assessed directly" } as const;
export const MATERIALITY = { undecided: "Not yet decided by a reviewer", material: "Material gap", not_material: "Not material" } as const;
export const COMPLETENESS = { unknown: "Not checked", complete: "Complete", partial: "Incomplete" } as const;
export const VISUALS = { unknown: "Not checked", none: "No images or tables that matter", unverified: "Present, not verified", verified: "Present and checked by a reviewer" } as const;
export const ORIGIN = { unknown: "Not recorded", independent: "Made at the time, not written by the candidate", candidate_authored: "Written by the candidate afterwards (not independent corroboration)" } as const;
const keys = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const count = z.number().int().min(0).max(100000).nullable();

export const expectedItemSchema = z.object({
  id: z.string().min(1).max(40), kind: z.enum(keys(ITEM_KINDS)), label: z.string().trim().min(1).max(200), date: z.string().trim().max(40),
  status: z.enum(keys(ITEM_STATUSES)), sources: z.array(z.number().int().min(1).max(100000)).max(20), note: z.string().trim().max(600), materiality: z.enum(keys(MATERIALITY)),
}).strict();
export const sourceNoteSchema = z.object({
  original_pages: count, full_pages: count, partial_pages: z.string().trim().max(120), completeness: z.enum(keys(COMPLETENESS)),
  images: count, tables: count, visuals: z.enum(keys(VISUALS)), origin: z.enum(keys(ORIGIN)), reference: z.string().trim().max(300), note: z.string().trim().max(600),
}).strict();
export const readinessSchema = z.object({
  items: z.array(expectedItemSchema).max(80), sources: z.record(z.string().uuid(), sourceNoteSchema),
  updated_by: z.string().trim().max(120), updated_at: z.string().max(40),
}).strict();
export type ExpectedItem = z.infer<typeof expectedItemSchema>;
export type SourceNote = z.infer<typeof sourceNoteSchema>;
export type Readiness = z.infer<typeof readinessSchema>;
export const EMPTY_SOURCE_NOTE: SourceNote = { original_pages: null, full_pages: null, partial_pages: "", completeness: "unknown", images: null, tables: null, visuals: "unknown", origin: "unknown", reference: "", note: "" };
export const EMPTY_READINESS: Readiness = { items: [], sources: {}, updated_by: "", updated_at: "" };
export function readinessOf(value: unknown): Readiness { const p = readinessSchema.safeParse({ ...EMPTY_READINESS, ...(value && typeof value === "object" ? value : {}) }); return p.success ? p.data : EMPTY_READINESS; }

// ── Readiness state ────────────────────────────────────────────────────────────────────────
export type ReadinessState = "not_recorded" | "preliminary" | "final";
export const READINESS_LABEL: Record<ReadinessState, string> = {
  not_recorded: "Not recorded — no evidence inventory has been saved",
  preliminary: "Preliminary — based on the available evidence only",
  final: "Ready for a final decision — no open evidence gap",
};
const isGap = (i: ExpectedItem) => i.status !== "present";
export function readinessSummary(r: Readiness) {
  const gaps = r.items.filter(isGap);
  const open = gaps.filter((i) => i.materiality !== "not_material");
  const state: ReadinessState = !r.items.length ? "not_recorded" : open.length ? "preliminary" : "final";
  return { state, label: READINESS_LABEL[state], gaps, open, settled: gaps.filter((i) => i.materiality === "not_material"), present: r.items.filter((i) => !isGap(i)) };
}
export const itemLine = (i: ExpectedItem) => `${ITEM_KINDS[i.kind]}: ${i.label}${i.date ? ` (${i.date})` : ""} — ${ITEM_STATUSES[i.status]}${i.sources.length ? ` · ${i.sources.map((s) => `E${s}`).join(", ")}` : ""}${i.note ? ` · ${i.note}` : ""}`;
/** Final sign-off is blocked until every open gap is covered by a written reviewer waiver. */
export function signOffBlocker(r: Readiness, waiver: string): string | null {
  const s = readinessSummary(r);
  if (s.state === "final" || waiver.trim().length >= 20) return null;
  return s.state === "not_recorded"
    ? "No evidence inventory has been saved for this case. Record it, or write a waiver saying why the outcome can be decided without one, before signing off."
    : `${s.open.length} evidence gap${s.open.length === 1 ? " is" : "s are"} still open, so this assessment is preliminary. Before signing off, mark each gap as not material or write a waiver saying why the outcome can be decided without that evidence.`;
}

// ── Facts derived from the stored text (never from a reviewer's note) ──────────────────────
export type SourceFacts = {
  evidenceId: string; seq: number; name: string; sourceClass: string; classLabel: string; extraction: string; passages: number; chars: number;
  first: string; last: string; times: string; pages: string; truncated: boolean; excluded: boolean; benchmark: boolean; sameFileAs: number[]; overlap: Array<{ seq: number; paragraphs: number }>; versions: number[];
};
const EXTRACTION: Record<string, string> = { extracted: "Text read", needs_text: "No text read (image or scan)", unsupported: "Not read: unsupported file type", error: "Not read: could not be opened", container: "Archive" };
const STAMP = /\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b/g;
export function sourceFacts(rows: Array<EvidenceRow & { sha256?: string | null }>, assessments: Array<{ version: number; evidence_ids?: string[] | null }>): SourceFacts[] {
  const ordered = [...rows].sort((a, b) => a.seq - b.seq);
  const where = new Map<string, Set<number>>();
  // Passages are merged paragraphs, so repeats are found paragraph by paragraph (long ones only).
  const paras = (r: EvidenceRow) => Array.from(new Set((r.segments ?? []).flatMap((s) => s.text.split("\n")).map(normalizeQuote).filter((t) => t.length >= 120)));
  for (const r of ordered) for (const t of paras(r)) (where.get(t) ?? where.set(t, new Set()).get(t)!).add(r.seq);
  return ordered.map((r) => {
    const segs = r.segments ?? [];
    const stamps = segs.flatMap((s) => s.locator.match(STAMP) ?? []);
    const pages = Array.from(new Set(segs.flatMap((s) => Array.from(s.locator.matchAll(/p\. (\d+)/g), (m) => Number(m[1]))))).sort((a, b) => a - b);
    const overlap = new Map<number, number>();
    for (const t of paras(r)) for (const other of where.get(t) ?? []) if (other !== r.seq) overlap.set(other, (overlap.get(other) ?? 0) + 1);
    return {
      evidenceId: r.id, seq: r.seq, name: r.name, sourceClass: r.source_class, classLabel: SOURCE_CLASSES[r.source_class]?.short ?? r.source_class,
      extraction: EXTRACTION[r.extraction_status] ?? r.extraction_status, passages: segs.length, chars: segs.reduce((a, s) => a + s.text.length, 0),
      first: segs[0]?.locator ?? "", last: segs.at(-1)?.locator ?? "",
      times: stamps.length ? `${segs[0]!.locator.includes("start") ? "start" : stamps[0]} to ${stamps.at(-1)}` : "No timestamps",
      pages: pages.length ? `${pages.length} page${pages.length === 1 ? "" : "s"} with text (p. ${pages[0]}–${pages.at(-1)})` : "No page markers",
      truncated: !!r.truncated, excluded: !!r.excluded_at, benchmark: r.source_class === "benchmark_reference",
      sameFileAs: r.sha256 ? ordered.filter((o) => o.id !== r.id && o.sha256 === r.sha256).map((o) => o.seq) : [],
      overlap: Array.from(overlap, ([seq, paragraphs]) => ({ seq, paragraphs })).sort((a, b) => a.seq - b.seq),
      versions: assessments.filter((a) => (a.evidence_ids ?? []).includes(r.id)).map((a) => a.version),
    };
  });
}
/** One plain line per source: what was extracted, kept apart from whether the record is complete. */
export function sourceLine(f: SourceFacts, n: SourceNote | undefined) {
  const note = n ?? EMPTY_SOURCE_NOTE;
  const pages = note.original_pages === null ? "" : ` Original: ${note.original_pages} page${note.original_pages === 1 ? "" : "s"}${note.full_pages === null ? "" : `, ${note.full_pages} extracted in full`}${note.partial_pages ? `, partly extracted: ${note.partial_pages}` : ""}.`;
  const visuals = note.visuals === "unknown" && note.images === null && note.tables === null ? "" : ` Images and tables: ${[note.images === null ? "" : `${note.images} image${note.images === 1 ? "" : "s"}`, note.tables === null ? "" : `${note.tables} table${note.tables === 1 ? "" : "s"}`, VISUALS[note.visuals].toLowerCase()].filter(Boolean).join(", ")}.`;
  const dup = [f.sameFileAs.length ? `identical file to ${f.sameFileAs.map((s) => `E${s}`).join(", ")}` : "", ...f.overlap.map((o) => `${o.paragraphs} long paragraph${o.paragraphs === 1 ? "" : "s"} repeated word for word in E${o.seq}`)].filter(Boolean).join("; ");
  return `E${f.seq} ${f.name} — ${f.classLabel}. Extraction: ${f.extraction}, ${f.passages} passage${f.passages === 1 ? "" : "s"}${f.truncated ? ", CUT OFF at the reading limit" : ""}${f.excluded ? ", excluded by a reviewer" : ""}. Position: ${f.times}; ${f.pages}. Completeness (reviewer): ${COMPLETENESS[note.completeness]}.${pages}${visuals}${note.origin !== "unknown" ? ` Origin: ${ORIGIN[note.origin]}.` : ""}${note.reference ? ` Source reference: ${note.reference}.` : ""}${dup ? ` Duplicates: ${dup}.` : ""} Read by AI version${f.versions.length === 1 ? "" : "s"}: ${f.benchmark ? "never (benchmark)" : f.versions.length ? f.versions.join(", ") : "none yet"}.${note.note ? ` Note: ${note.note}` : ""}`;
}

/** What the AI is told about the package, so a gap is never guessed at or read as a weakness. */
export function inventoryForModel(r: Readiness, rows: EvidenceRow[]) {
  const s = readinessSummary(r);
  if (s.state === "not_recorded") return "(No inventory was recorded by the reviewer. Assess only what is in the package.)";
  const notes = rows.filter((row) => r.sources[row.id] && row.source_class !== "benchmark_reference").map((row) => {
    const n = r.sources[row.id]!;
    return `- E${row.seq}: completeness ${COMPLETENESS[n.completeness].toLowerCase()}${n.original_pages !== null && n.full_pages !== null ? ` (${n.full_pages} of ${n.original_pages} pages in full${n.partial_pages ? `, ${n.partial_pages} in part` : ""})` : ""}; images/tables ${VISUALS[n.visuals].toLowerCase()}; origin: ${ORIGIN[n.origin].toLowerCase()}`;
  });
  return [`Readiness: ${s.label}.`, "Expected evidence and what is actually in the package:", ...r.items.map((i) => `- ${itemLine(i)}`), ...(notes.length ? ["Reviewer notes on sources:", ...notes] : [])].join("\n");
}

// ── Comparing two AI versions ──────────────────────────────────────────────────────────────
export type VersionSide = { version: number; result: GuardedAssessment; evidenceSeqs: number[] };
const short = (c: Citation) => `"${c.quote.length > 110 ? `${c.quote.slice(0, 107)}…` : c.quote}" — E${c.seq}${c.locator ? `, ${c.locator}` : ""}`;
export function compareVersions(a: VersionSide, b: VersionSide) {
  const criteria = b.result.criteria.map((nb) => {
    const na = a.result.criteria.find((c) => c.key === nb.key);
    const ka = new Map((na?.citations ?? []).map((c) => [citationKey(c), c])), kb = new Map(nb.citations.map((c) => [citationKey(c), c]));
    const added = Array.from(kb).filter(([k]) => !ka.has(k)).map(([, c]) => c), removed = Array.from(ka).filter(([k]) => !kb.has(k)).map(([, c]) => c);
    const from = (na?.status ?? "not_assessable") as Status, to = nb.status as Status;
    return { key: nb.key, label: nb.label, from, to, changed: from !== to, fromConfidence: (na?.confidence ?? "low") as Level, toConfidence: nb.confidence, confidenceChanged: (na?.confidence ?? "low") !== nb.confidence,
      kept: Array.from(kb.keys()).filter((k) => ka.has(k)).length, added, removed, addedLines: added.map(short), removedLines: removed.map(short), newSources: Array.from(new Set(added.map((c) => c.seq))).filter((s) => !a.evidenceSeqs.includes(s)) };
  });
  return {
    from: a.version, to: b.version, criteria,
    sourcesAdded: b.evidenceSeqs.filter((s) => !a.evidenceSeqs.includes(s)), sourcesDropped: a.evidenceSeqs.filter((s) => !b.evidenceSeqs.includes(s)),
    recommendation: { from: a.result.provisional_recommendation.value, to: b.result.provisional_recommendation.value },
    confidence: { from: a.result.overall_confidence.level, to: b.result.overall_confidence.level },
    ratingChanges: criteria.filter((c) => c.changed).length, confidenceChanges: criteria.filter((c) => c.confidenceChanged).length,
  };
}
export type VersionComparison = ReturnType<typeof compareVersions>;
export const ratingMove = (c: { from: Status; to: Status; changed: boolean }) => (c.changed ? `${STATUS_LABEL[c.from]} → ${STATUS_LABEL[c.to]}` : `${STATUS_LABEL[c.to]} (unchanged)`);
