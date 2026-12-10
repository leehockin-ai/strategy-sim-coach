import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { useMyRoles } from "@/hooks/use-my-roles";
import {
  addEngagementEvidence, downloadEngagementEvidence, getEngagementCase, recordEngagementAuthorization,
  runEngagementAssessment, saveEngagementReview, setEngagementEvidenceExcluded, updateEngagementCase,
} from "@/lib/engagement.functions";
import {
  ADMIN_STATUS_LABEL, AUTHORIZATION_STATEMENT, DECISIONS, EMPTY_REPORT, OUTCOMES, OUTCOME_CHOICES, RECOMMENDATION_LABEL, SEVERITIES, SEVERITY_KEYS, SOURCE_CLASSES, SOURCE_CLASS_KEYS, STATUSES, STATUS_LABEL,
  adminSummary, carriedOverrides, decisionFor, evidenceRequestDraft, openFlags, reportOf, reviewBriefMarkdown, segmentId,
  type AdminRequirements, type CaseMetadata, type Citation, type Coverage, type Decision, type EvidenceRow, type Flag,
  type GuardedAssessment, type GuardedCriterion, type ReportExtras, type ReviewRow, type Severity, type SourceClass, type Status,
} from "@/lib/engagement-assessment";
import { blocksToMarkdown, candidateCitations, reportBlocks } from "@/lib/engagement-report";
import { signOffBlocker, type Readiness } from "@/lib/engagement-readiness";
import { DevelopmentDraft, DevelopmentEditor, ReadinessPanel, VersionComparison, reportExtrasFor } from "@/components/EngagementReadiness";

const FIELD = "mt-1 w-full border border-ink bg-paper px-2 py-1.5 text-sm";
const BTN = "border border-ink px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50";
const BTN_PRIMARY = "bg-ink text-paper px-3 py-1.5 text-sm disabled:opacity-50";
const H2 = "text-[11px] uppercase tracking-[0.14em]";
const ACCEPT = ".pdf,.docx,.pptx,.txt,.md,.vtt,.srt,.csv,.png,.jpg,.jpeg,.webp,.zip";

export function ReviewerOnly({ children }: { children: ReactNode }) {
  const { isReviewer, isLoading } = useMyRoles();
  if (isReviewer) return <>{children}</>;
  return (
    <Shell>
      <section className="mx-auto max-w-[1200px] px-6 md:px-10 py-16">
        {isLoading ? <p className="text-sm text-muted-foreground">Checking access…</p> : (
          <>
            <span className="chip mb-4 inline-flex">Restricted</span>
            <h1 className="text-3xl tracking-tight mb-2">Reviewer access only</h1>
            <p className="text-sm text-muted-foreground max-w-xl">This area is limited to certification reviewers and administrators.</p>
          </>
        )}
      </section>
    </Shell>
  );
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message && !/^\{|Unauthorized|fetch/i.test(e.message) ? e.message : fallback);
const readBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
  r.onerror = () => reject(new Error("The file could not be read on this device."));
  r.readAsDataURL(file);
});
function saveFile(name: string, type: string, content: string | Uint8Array) {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const STATUS_CHIP: Record<string, string> = { extracted: "Read", needs_text: "Needs text", unsupported: "Not supported", error: "Could not be read", container: "Archive" };

type CaseData = Awaited<ReturnType<typeof getEngagementCase>>;

export function EngagementWorkspace({ caseId }: { caseId: string }) {
  const load = useServerFn(getEngagementCase);
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["engagement-case", caseId], queryFn: () => load({ data: { caseId } }), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["engagement-case", caseId] });
  if (query.isLoading) return <Shell><p className="mx-auto max-w-[1200px] px-6 md:px-10 py-16 text-sm text-muted-foreground">Loading case…</p></Shell>;
  if (query.error || !query.data) return (
    <Shell><section className="mx-auto max-w-[1200px] px-6 md:px-10 py-16">
      <h1 className="text-2xl mb-2">This case isn't available</h1>
      <p className="text-sm text-muted-foreground mb-4">It may not exist, or you may not have reviewer access.</p>
      <Link to="/engagements" className="underline text-sm">Back to cases</Link>
    </section></Shell>
  );
  return <Workspace data={query.data} refresh={refresh} />;
}

function Workspace({ data, refresh }: { data: CaseData; refresh: () => Promise<void> }) {
  const c = data.case as { id: string; label: string; candidate_ref: string; data_basis: "synthetic" | "real"; metadata: CaseMetadata; admin_requirements: AdminRequirements; readiness: Readiness };
  const evidence = data.evidence as EvidenceRow[];
  const assessments = data.assessments as Array<{ id: string; version: number; status: string; created_at: string; model: string; rubric_version: string; evidence_ids: string[]; coverage: Coverage; result: GuardedAssessment | null; guard_report: { citations_checked: number; citations_verified: number; citations_dropped: number } | null; error: string | null }>;
  const reviews = data.reviews as ReviewRow[];
  const completed = assessments.filter((a) => a.status === "completed" && a.result);
  const [versionId, setVersionId] = useState<string | null>(completed.at(-1)?.id ?? null);
  useEffect(() => { setVersionId(completed.at(-1)?.id ?? null); }, [completed.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = completed.find((a) => a.id === versionId) ?? null;
  const lastRun = assessments.at(-1) ?? null;
  const segments = useMemo(() => {
    const map = new Map<string, { text: string; locator: string; row: EvidenceRow }>();
    for (const r of evidence) for (const s of r.segments ?? []) map.set(segmentId(r.seq, s.n), { text: s.text, locator: s.locator, row: r });
    return map;
  }, [evidence]);
  const newSince = current ? evidence.filter((r) => !r.excluded_at && r.extraction_status === "extracted" && !current.evidence_ids.includes(r.id)).length : 0;

  return (
    <Shell>
      <section className="hairline-b">
        <div className="mx-auto max-w-[1200px] px-6 md:px-10 py-8">
          <Link to="/engagements" className="text-xs underline text-muted-foreground">← All cases</Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="chip">Reviewers only</span>
            <span className={`chip ${c.data_basis === "synthetic" ? "" : "chip-filled"}`}>{c.data_basis === "synthetic" ? "Invented example" : "Real material"}</span>
          </div>
          <h1 className="mt-3 text-3xl md:text-4xl tracking-tight">{c.label}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{c.candidate_ref || "No candidate reference"}</p>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-6 md:px-10 py-8 space-y-8">
        <RubricStatus data={data} />
        <EvidencePanel data={data} evidence={evidence} refresh={refresh} defaultOpen={!current} />
        <ReadinessPanel caseId={c.id} readiness={c.readiness} evidence={evidence} assessments={assessments} refresh={refresh} />
        <DetailsPanel c={c} refresh={refresh} />
        <RunPanel data={data} lastRun={lastRun} hasCompleted={completed.length > 0} newSince={newSince} refresh={refresh} />
        {completed.length > 0 && current?.result && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm">AI version{" "}
                <select value={current.id} onChange={(e) => setVersionId(e.target.value)} className="border border-ink bg-paper px-2 py-1 text-sm">
                  {completed.map((a) => <option key={a.id} value={a.id}>v{a.version} · {new Date(a.created_at).toLocaleString()}</option>)}
                </select>
              </label>
              <span className="text-xs text-muted-foreground">Every version is kept. Earlier AI output and your earlier reviews are never overwritten.</span>
            </div>
            <VersionComparison previous={reportExtrasFor(data, current.version).previous} current={{ version: current.version, result: current.result, evidenceSeqs: current.coverage.sources.filter((s) => s.read).map((s) => s.seq) }} />
            <ReviewArea key={current.id} c={c} current={current as any} reviews={reviews} assessments={assessments} segments={segments} refresh={refresh} extras={reportExtrasFor(data, current.version)} />
          </>
        )}
        {!completed.length && <ManualReview c={c} reviews={reviews} refresh={refresh} />}
      </div>
    </Shell>
  );
}

function RubricStatus({ data }: { data: CaseData }) {
  return (
    <section aria-label="Rubric and threshold status" className="border border-ink p-4 text-sm grid gap-2 md:grid-cols-3">
      <div><div className={H2}>Rubric</div><p className="mt-1">The nine existing Coach Compass criteria, read through a real-engagement lens.</p><p className="mt-1 text-xs text-muted-foreground break-words">{data.rubricVersion}</p></div>
      <div><div className={H2}>Thresholds</div><p className="mt-1"><strong>Not configured.</strong> {data.thresholds.text}</p></div>
      <div><div className={H2}>Authority</div><p className="mt-1">The AI drafts. A reviewer decides. Nothing here certifies anyone or sends anything to the candidate.</p></div>
    </section>
  );
}

// ── Evidence ───────────────────────────────────────────────────────────────────────────────
function EvidencePanel({ data, evidence, refresh, defaultOpen }: { data: CaseData; evidence: EvidenceRow[]; refresh: () => Promise<void>; defaultOpen: boolean }) {
  const add = useServerFn(addEngagementEvidence);
  const caseId = (data.case as any).id as string;
  const [sourceClass, setSourceClass] = useState<SourceClass | "">("");
  const [log, setLog] = useState<Array<{ name: string; ok: boolean; text: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [pasteName, setPasteName] = useState(""), [pasteText, setPasteText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const storage = data.capability.privateStorage;

  async function upload(files: FileList | null) {
    if (!files?.length || !sourceClass) return;
    setBusy(true);
    const results: typeof log = [];
    for (const file of Array.from(files)) {
      try {
        if (file.size > 12 * 1024 * 1024) throw new Error("Too large. The limit is 8 MB per file and 12 MB per ZIP.");
        const res: any = await add({ data: { caseId, sourceClass, file: { name: file.name, base64: await readBase64(file) } } });
        if (res.duplicate) results.push({ name: file.name, ok: false, text: `Already in this case as E${res.duplicateOf}. Not added again.` });
        else { for (const skip of res.skipped ?? []) results.push({ name: file.name, ok: false, text: `Not added again: ${skip}.` }); for (const row of res.added) results.push({ name: row.name, ok: row.extraction_status === "extracted" || row.extraction_status === "container", text: `E${row.seq} · ${STATUS_CHIP[row.extraction_status] ?? row.extraction_status}. ${row.extraction_note}` }); }
      } catch (e) { results.push({ name: file.name, ok: false, text: message(e, "Upload failed. Nothing was saved for this file.") }); }
    }
    setLog(results); setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    await refresh();
  }
  async function paste() {
    if (!sourceClass || !pasteText.trim()) return;
    setBusy(true);
    try {
      const res: any = await add({ data: { caseId, sourceClass, text: { name: pasteName.trim() || "Pasted text", text: pasteText } } });
      setLog([{ name: pasteName || "Pasted text", ok: true, text: `E${res.added[0].seq} added. ${res.added[0].extraction_note}` }]);
      setPasteName(""); setPasteText("");
    } catch (e) { setLog([{ name: pasteName || "Pasted text", ok: false, text: message(e, "The text could not be added. Your text is still in the box.") }]); }
    setBusy(false); await refresh();
  }
  const top = evidence.filter((r) => !r.parent_id || !evidence.some((p) => p.id === r.parent_id));
  const readable = evidence.filter((r) => r.extraction_status === "extracted" && !r.excluded_at).length;

  return (
    <details className="border border-ink" open={defaultOpen || undefined}>
      <summary className="cursor-pointer p-4 flex flex-wrap items-center gap-3">
        <span className={H2}>Evidence package</span>
        <span className="text-sm text-muted-foreground">{evidence.length} source{evidence.length === 1 ? "" : "s"} · {readable} readable</span>
      </summary>
      <div className="p-4 pt-0 space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-sm">What kind of source is this?
              <select value={sourceClass} onChange={(e) => setSourceClass(e.target.value as SourceClass)} className={FIELD}>
                <option value="">Choose before adding…</option>
                {SOURCE_CLASS_KEYS.map((k) => <option key={k} value={k}>{SOURCE_CLASSES[k].label}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">This matters: a deliverable shows what the team produced, a session record shows what the coach did, and the coach's own account is a claim until something else supports it.</p>
            <label className="block text-sm">Upload files as they are
              <input ref={fileRef} type="file" multiple accept={ACCEPT} disabled={!sourceClass || busy || !storage} onChange={(e) => void upload(e.target.files)} className="mt-1 block w-full text-sm file:mr-3 file:border file:border-ink file:bg-paper file:px-3 file:py-1.5 disabled:opacity-50" />
            </label>
            <p className="text-xs text-muted-foreground">PDF, Word (.docx), PowerPoint (.pptx), text or transcript files, PNG/JPEG/WebP images, or a ZIP of those. Up to 8 MB per file, 12 MB per ZIP. Images and scans are stored but not read automatically.</p>
            {!storage && <p role="alert" className="text-xs border border-ink p-2 bg-secondary">Private file storage isn't available in this environment, so file uploads are switched off. You can paste text instead.</p>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm">Or paste text <span className="text-muted-foreground">(email excerpt, transcript with timestamps, client feedback)</span>
              <input value={pasteName} onChange={(e) => setPasteName(e.target.value)} placeholder="Name for this source" maxLength={200} className={FIELD} />
            </label>
            <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={6} maxLength={200000} aria-label="Pasted text" className={FIELD} />
            <button type="button" onClick={() => void paste()} disabled={!sourceClass || !pasteText.trim() || busy} className={BTN}>{busy ? "Working…" : "Add pasted text"}</button>
            {!sourceClass && <p className="text-xs text-muted-foreground">Choose the kind of source first.</p>}
          </div>
        </div>
        <div aria-live="polite" className="space-y-1">
          {log.map((l, i) => <p key={i} className={`text-sm ${l.ok ? "" : "text-destructive"}`}><strong>{l.name}:</strong> {l.text}</p>)}
        </div>
        {top.length === 0 ? <p className="text-sm text-muted-foreground">No evidence yet.</p> : (
          <ul className="border border-ink divide-y divide-ink">
            {top.map((r) => <SourceRow key={r.id} row={r} childRows={evidence.filter((x) => x.parent_id === r.id)} caseId={caseId} refresh={refresh} />)}
          </ul>
        )}
      </div>
    </details>
  );
}

function SourceRow({ row, childRows, caseId, refresh, nested }: { row: EvidenceRow; childRows: EvidenceRow[]; caseId: string; refresh: () => Promise<void>; nested?: boolean }) {
  const add = useServerFn(addEngagementEvidence), exclude = useServerFn(setEngagementEvidenceExcluded), download = useServerFn(downloadEngagementEvidence);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const stored = !!(row as any).storage_path;
  const needsText = ["needs_text", "unsupported", "error"].includes(row.extraction_status) && !childRows.some((x) => x.kind === "pasted_text");
  const act = async (work: () => Promise<unknown>, fallback: string) => { setBusy(true); setProblem(null); try { await work(); await refresh(); } catch (e) { setProblem(message(e, fallback)); } setBusy(false); };
  return (
    <li id={`source-${row.id}`} className={`p-3 ${nested ? "pl-8 bg-secondary/40" : ""} ${row.excluded_at ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="marker-num">E{row.seq}</span>
        <span className="font-medium break-all">{row.name}</span>
        <span className="chip">{SOURCE_CLASSES[row.source_class]?.short ?? row.source_class}</span>
        <span className={`chip ${row.extraction_status === "extracted" || row.extraction_status === "container" ? "" : "chip-filled"}`}>{STATUS_CHIP[row.extraction_status] ?? row.extraction_status}</span>
        {row.truncated && <span className="chip">Partly read</span>}
        {row.excluded_at && <span className="chip">Excluded</span>}
        <span className="ml-auto flex gap-2">
          {stored && <button type="button" disabled={busy} className="underline text-xs" onClick={() => void act(async () => { const f = await download({ data: { evidenceId: row.id } }); saveFile(f.name, f.type, Uint8Array.from(atob(f.base64), (ch) => ch.charCodeAt(0))); }, "The original could not be downloaded.")}>Download original</button>}
          {row.extraction_status !== "container" && <button type="button" disabled={busy} className="underline text-xs" onClick={() => void act(() => exclude({ data: { evidenceId: row.id, excluded: !row.excluded_at, reason: "" } }), "The source could not be updated.")}>{row.excluded_at ? "Include again" : "Exclude from assessment"}</button>}
        </span>
      </div>
      {row.extraction_note && <p className="mt-1 text-xs text-muted-foreground">{row.extraction_note}</p>}
      {row.segments?.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs underline">Show original text ({row.segments.length} passage{row.segments.length === 1 ? "" : "s"})</summary>
          <ol className="mt-2 space-y-2 max-h-80 overflow-y-auto border border-ink p-3 bg-paper" tabIndex={0} aria-label={`Text of ${row.name}`}>
            {row.segments.map((s) => <li key={s.n} id={`seg-${segmentId(row.seq, s.n)}`} className="text-sm"><span className="marker-num mr-2">{segmentId(row.seq, s.n)}{s.locator ? ` · ${s.locator}` : ""}</span><span className="whitespace-pre-wrap">{s.text}</span></li>)}
          </ol>
        </details>
      )}
      {needsText && !row.excluded_at && (
        <div className="mt-2 space-y-2">
          <label className="block text-xs">Add the relevant text for this file (it will be cited as its own source, linked to this file)
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={200000} className={FIELD} />
          </label>
          <button type="button" disabled={busy || !text.trim()} className={BTN} onClick={() => void act(async () => { await add({ data: { caseId, sourceClass: row.source_class, parentId: row.id, text: { name: `Text for ${row.name}`.slice(0, 200), text } } }); setText(""); }, "The text could not be added. It is still in the box.")}>Add text</button>
        </div>
      )}
      {problem && <p role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
      {childRows.length > 0 && <ul className="mt-2 border border-ink divide-y divide-ink">{childRows.map((ch) => <SourceRow key={ch.id} row={ch} childRows={[]} caseId={caseId} refresh={refresh} nested />)}</ul>}
    </li>
  );
}

// ── Project details and administrative requirements ────────────────────────────────────────
function DetailsPanel({ c, refresh }: { c: { id: string; label: string; candidate_ref: string; metadata: CaseMetadata; admin_requirements: AdminRequirements }; refresh: () => Promise<void> }) {
  const save = useServerFn(updateEngagementCase);
  const [label, setLabel] = useState(c.label), [candidateRef, setCandidateRef] = useState(c.candidate_ref);
  const [m, setM] = useState(c.metadata), [a, setA] = useState(c.admin_requirements);
  const [state, setState] = useState<{ busy: boolean; note: string | null; bad?: boolean }>({ busy: false, note: null });
  const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v)));
  const links = m.reference_links.split(/\s+/).filter((l) => /^https?:\/\//i.test(l));
  async function submit() {
    setState({ busy: true, note: null });
    try { await save({ data: { caseId: c.id, label, candidateRef, metadata: m, admin: a } }); await refresh(); setState({ busy: false, note: "Saved." }); }
    catch (e) { setState({ busy: false, note: message(e, "The details could not be saved. Your entries are still here."), bad: true }); }
  }
  const text = (key: keyof CaseMetadata, labelText: string, rows = 1) => (
    <label className="block text-sm">{labelText}
      {rows > 1 ? <textarea value={m[key]} onChange={(e) => setM({ ...m, [key]: e.target.value })} rows={rows} className={FIELD} /> : <input value={m[key]} onChange={(e) => setM({ ...m, [key]: e.target.value })} className={FIELD} />}
    </label>
  );
  return (
    <details className="border border-ink">
      <summary className="cursor-pointer p-4 flex flex-wrap items-center gap-3">
        <span className={H2}>Project details and administrative requirements</span>
        <span className="text-sm text-muted-foreground">Administrative: {ADMIN_STATUS_LABEL[c.admin_requirements.admin_status]}</span>
      </summary>
      <div className="p-4 pt-0 grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-sm font-medium">Project details</h3>
          <label className="block text-sm">Case name<input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={160} className={FIELD} /></label>
          <label className="block text-sm">Candidate reference<input value={candidateRef} onChange={(e) => setCandidateRef(e.target.value)} maxLength={160} className={FIELD} /></label>
          {text("client_context", "Client context")}{text("engagement_type", "Type of engagement")}{text("period", "Period")}{text("coach_role", "The coach's role")}{text("playbooks_used", "Playbooks or tools used")}{text("notes", "Notes for the assessment", 3)}
          {text("reference_links", "Reference links (kept as references only; never opened or read by Coach Compass)", 2)}
          {links.length > 0 && <ul className="text-xs space-y-1">{links.map((l) => <li key={l}><a href={l} target="_blank" rel="noopener noreferrer nofollow" className="underline break-all">{l}</a></li>)}</ul>}
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-medium">Administrative completion</h3>
          <p className="text-xs text-muted-foreground">Kept separate from engagement competence. Everything here is recorded by hand; Coach Compass does not calculate or check it, and no required number of credits is built in.</p>
          <label className="block text-sm">First-cohort grandfathering
            <select value={a.grandfathered_first_cohort} onChange={(e) => setA({ ...a, grandfathered_first_cohort: e.target.value as AdminRequirements["grandfathered_first_cohort"] })} className={FIELD}>
              <option value="not_set">Not recorded</option><option value="yes">Yes — grandfathered</option><option value="no">No</option>
            </select>
          </label>
          <label className="block text-sm">Masterclass credits earned<input inputMode="decimal" value={a.masterclass_credits_earned ?? ""} onChange={(e) => setA({ ...a, masterclass_credits_earned: num(e.target.value) })} className={FIELD} /></label>
          <label className="block text-sm">Masterclass credits required <span className="text-muted-foreground">(leave empty if not yet decided)</span><input inputMode="decimal" value={a.masterclass_credits_required ?? ""} onChange={(e) => setA({ ...a, masterclass_credits_required: num(e.target.value) })} className={FIELD} /></label>
          <label className="block text-sm">Administrative status (your judgement)
            <select value={a.admin_status} onChange={(e) => setA({ ...a, admin_status: e.target.value as AdminRequirements["admin_status"] })} className={FIELD}>
              {Object.entries(ADMIN_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block text-sm">Note<textarea value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} rows={3} className={FIELD} /></label>
        </div>
        <div className="md:col-span-2 flex items-center gap-3">
          <button type="button" onClick={() => void submit()} disabled={state.busy || !label.trim()} className={BTN_PRIMARY}>{state.busy ? "Saving…" : "Save details"}</button>
          <span aria-live="polite" className={`text-sm ${state.bad ? "text-destructive" : "text-muted-foreground"}`}>{state.note}</span>
        </div>
      </div>
    </details>
  );
}

// ── Data handling and running the AI ───────────────────────────────────────────────────────
function RunPanel({ data, lastRun, hasCompleted, newSince, refresh }: { data: CaseData; lastRun: { version: number; status: string; error: string | null; created_at: string } | null; hasCompleted: boolean; newSince: number; refresh: () => Promise<void> }) {
  const authorize = useServerFn(recordEngagementAuthorization), run = useServerFn(runEngagementAssessment);
  const c = data.case as { id: string; data_basis: "synthetic" | "real" };
  const [agree, setAgree] = useState(false), [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null);
  const authorized = (data.authorizations as Array<{ basis: string; attested_at: string }>).filter((a) => a.basis === c.data_basis).at(-1);
  const readable = (data.evidence as EvidenceRow[]).some((r) => r.extraction_status === "extracted" && !r.excluded_at && r.source_class !== "benchmark_reference");
  const running = lastRun?.status === "running";
  useEffect(() => { if (!running) return; const t = setInterval(() => void refresh(), 8000); return () => clearInterval(t); }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (kind: string, work: () => Promise<{ error?: string | null } | unknown>) => {
    setBusy(kind); setProblem(null);
    try { const r: any = await work(); if (r?.status === "failed") setProblem(r.error ?? "The assessment failed. Nothing was scored."); }
    catch (e) { setProblem(message(e, "That didn't work. Nothing was scored.")); }
    await refresh(); setBusy(null);
  };
  return (
    <section className="border border-ink p-4 space-y-3" aria-label="AI assessment">
      <h2 className={H2}>AI assessment</h2>
      {c.data_basis === "real" && !data.realDataAuthorized && (
        <p role="note" className="text-sm border border-ink p-3 bg-secondary"><strong>AI is switched off for this case.</strong> Processing real engagement material with an external AI model has not been authorised for Coach Compass. Evidence stays private here and you can review it by hand. Nothing is sent anywhere.</p>
      )}
      {!authorized ? (
        <div className="space-y-2">
          <p className="text-sm">Before any evidence is sent to the AI model, a reviewer must confirm data handling for this case. The confirmation is recorded with your account and the time.</p>
          <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" /><span>{AUTHORIZATION_STATEMENT[c.data_basis]}</span></label>
          <button type="button" disabled={!agree || !!busy} onClick={() => void act("auth", () => authorize({ data: { caseId: c.id } }))} className={BTN}>{busy === "auth" ? "Recording…" : "Record confirmation"}</button>
        </div>
      ) : <p className="text-sm text-muted-foreground">Data-handling confirmation recorded {new Date(authorized.attested_at).toLocaleString()}.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!data.gate.allowed || !readable || !!busy || running} onClick={() => void act("run", () => run({ data: { caseId: c.id } }))} className={BTN_PRIMARY}>
          {busy === "run" || running ? "Assessing… this can take a few minutes" : hasCompleted ? "Run again as a new version" : "Run AI assessment"}
        </button>
        {authorized && !data.gate.allowed && <span className="text-sm">{data.gate.reason}</span>}
        {data.gate.allowed && !readable && <span className="text-sm text-muted-foreground">Add at least one readable source first.</span>}
        {hasCompleted && newSince > 0 && <span className="text-sm"><strong>{newSince} source{newSince === 1 ? "" : "s"}</strong> added since the version shown. Run again to include {newSince === 1 ? "it" : "them"}.</span>}
      </div>
      <div aria-live="polite">
        {(busy === "run" || running) && <p className="text-sm text-muted-foreground">Keep this page open. If it is interrupted, nothing is scored and you can run it again.</p>}
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {!problem && lastRun?.status === "failed" && <p role="alert" className="text-sm text-destructive">Version {lastRun.version} did not complete: {lastRun.error ?? "no result was produced."} Earlier versions are unchanged.</p>}
      </div>
    </section>
  );
}

// ── Review brief ───────────────────────────────────────────────────────────────────────────
function Quote({ c, segments }: { c: Citation & { about?: string; stance?: string }; segments: Map<string, { text: string; locator: string; row: EvidenceRow }> }) {
  const [open, setOpen] = useState(false);
  const seg = segments.get(c.segment_id);
  return (
    <li className="text-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-left hover:bg-secondary w-full p-1 -m-1">
        <span className="marker-num mr-2">E{c.seq}{c.locator ? ` · ${c.locator}` : ""}</span>
        <span>“{c.quote}”</span>
        <span className="ml-2 text-xs text-muted-foreground">{SOURCE_CLASSES[c.sourceClass]?.short}{c.about ? ` · ${c.about === "coach_behavior" ? "coach behaviour" : "team outcome"}` : ""}{c.stance === "contradicts" ? " · points the other way" : ""}</span>
      </button>
      {open && (
        <div className="mt-1 border border-ink bg-secondary/50 p-3">
          <div className="text-xs text-muted-foreground mb-1">{c.sourceName}{c.locator ? ` · ${c.locator}` : ""} · original passage</div>
          <p className="whitespace-pre-wrap text-sm">{seg ? seg.text : "The original passage is no longer available."}</p>
        </div>
      )}
    </li>
  );
}

type FormState = { overrides: Record<string, { status: Status; note: string }>; resolutions: Record<string, { resolution: "accepted" | "overridden" | "dismissed"; note: string }>; candidateFeedback: string; evidenceRequest: string; reviewerNote: string; report: ReportExtras; signedOff: boolean; reviewerName: string };
/** How a saved review reads in lists: the human outcome when there is one, otherwise the older status. */
export function reviewLabel(x: { decision: string; signed_off: boolean; report?: unknown }) {
  const rep = reportOf(x.report);
  if (rep.outcome === "undecided") return `${DECISIONS[x.decision as Decision] ?? x.decision}${x.signed_off ? " · signed off" : ""}`;
  return `${OUTCOMES[rep.outcome]}${rep.stage === "proposed" ? " · proposed, not a decision" : x.signed_off ? " · signed off" : " · not signed off"}`;
}

function ReviewArea({ c, current, reviews, assessments, segments, refresh, extras }: {
  extras: ReturnType<typeof reportExtrasFor>;
  c: { id: string; label: string; candidate_ref: string; data_basis: string; metadata: CaseMetadata; admin_requirements: AdminRequirements };
  current: { id: string; version: number; created_at: string; model: string; rubric_version: string; coverage: Coverage; result: GuardedAssessment; guard_report: { citations_checked: number; citations_verified: number; citations_dropped: number } | null };
  reviews: ReviewRow[]; assessments: Array<{ id: string; version: number }>; segments: Map<string, { text: string; locator: string; row: EvidenceRow }>; refresh: () => Promise<void>;
}) {
  const save = useServerFn(saveEngagementReview);
  const r = current.result;
  const versionOf = (id: string | null) => assessments.find((a) => a.id === id)?.version ?? null;
  const mine = reviews.filter((x) => x.assessment_id === current.id).at(-1) ?? null;
  const carried = useMemo(() => carriedOverrides(reviews, versionOf), [reviews]); // eslint-disable-line react-hooks/exhaustive-deps
  const initial = (): FormState => mine
    ? { overrides: mine.overrides ?? {}, resolutions: (mine.flag_resolutions ?? {}) as FormState["resolutions"], candidateFeedback: mine.candidate_feedback, evidenceRequest: mine.evidence_request, reviewerNote: mine.reviewer_note, report: reportOf(mine.report), signedOff: mine.signed_off, reviewerName: mine.reviewer_name }
    : { overrides: Object.fromEntries(Object.entries(carried).map(([k, v]) => [k, { status: v.status, note: v.note }])), resolutions: {}, candidateFeedback: reviews.at(-1)?.candidate_feedback || r.candidate_feedback_draft, evidenceRequest: evidenceRequestDraft(r), reviewerNote: "", report: { ...EMPTY_REPORT, scope: reportOf(reviews.at(-1)?.report).scope, findings: reportOf(reviews.at(-1)?.report).findings }, signedOff: false, reviewerName: reviews.at(-1)?.reviewer_name ?? "" };
  const [form, setForm] = useState<FormState>(initial);
  const [dirty, setDirty] = useState(false), [showAll, setShowAll] = useState(false);
  const [state, setState] = useState<{ busy: boolean; note: string | null; bad?: boolean }>({ busy: false, note: null });
  const [copied, setCopied] = useState<string | null>(null);
  const update = (patch: Partial<FormState>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  const open = openFlags(r.flags, form.resolutions);
  const flaggedKeys = Array.from(new Set(open.filter((f) => f.criterionKey).map((f) => f.criterionKey!)));
  const caseFlags = open.filter((f) => !f.criterionKey);
  const gaps = r.criteria.filter((x) => x.status === "not_assessable");
  const resolve = (flags: Flag[], resolution: "accepted" | "overridden" | "dismissed") => update({ resolutions: { ...form.resolutions, ...Object.fromEntries(flags.map((f) => [f.id, { resolution, note: "" }])) } });
  const setOverride = (key: string, status: Status | "", note: string) => {
    const next = { ...form.overrides };
    if (!status) delete next[key]; else next[key] = { status, note };
    const flags = r.flags.filter((f) => f.criterionKey === key);
    update({ overrides: next, resolutions: status ? { ...form.resolutions, ...Object.fromEntries(flags.map((f) => [f.id, { resolution: "overridden" as const, note: "" }])) } : form.resolutions });
  };

  async function submit() {
    setState({ busy: true, note: null });
    try {
      await save({ data: { caseId: c.id, assessmentId: current.id, decision: decisionFor(form.report, form.signedOff), report: form.report, overrides: form.overrides as any, flagResolutions: form.resolutions, candidateFeedback: form.candidateFeedback, reviewerNote: form.reviewerNote, evidenceRequest: form.evidenceRequest, signedOff: form.signedOff, reviewerName: form.reviewerName } });
      setDirty(false); await refresh(); setState({ busy: false, note: "Review saved as a new entry. Earlier entries are kept." });
    } catch (e) {
      let text = message(e, "Your review could not be saved. Your entries are still here.");
      try { const issues = JSON.parse(text); if (Array.isArray(issues) && issues[0]?.message) text = issues[0].message; } catch { /* plain message */ }
      setState({ busy: false, note: text, bad: true });
    }
  }
  const brief = () => reviewBriefMarkdown({ label: c.label, candidateRef: c.candidate_ref, dataBasis: c.data_basis, metadata: c.metadata, admin: c.admin_requirements, version: current.version, rubricVersion: current.rubric_version, model: current.model, createdAt: current.created_at, result: r, coverage: current.coverage, overrides: form.overrides, review: mine });
  async function copy(kind: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(`${kind} copied. Nothing was sent.`); }
    catch { setCopied("Copying isn't allowed in this browser. Use Download instead."); }
  }
  const slug = c.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "case";
  const rep = form.report;
  const setReport = (patch: Partial<ReportExtras>) => {
    const next = { ...rep, ...patch };
    const canSign = next.outcome !== "undecided" && next.stage === "final";
    update({ report: { ...next, candidate_approved: canSign && form.signedOff && next.candidate_approved }, signedOff: canSign && form.signedOff });
  };
  const setFinding = (key: string, severity: Severity | "", note: string) => {
    const next = { ...rep.findings } as Record<string, { severity: Severity; note: string }>;
    if (!severity) delete next[key]; else next[key] = { severity, note };
    setReport({ findings: next as ReportExtras["findings"] });
  };
  const excerpts = useMemo(() => candidateCitations(r, mine ? reportOf(mine.report) : undefined), [r, mine]);
  const withheldCount = excerpts.filter((x) => rep.redactions[x.key]).length;
  const toggleRedaction = (key: string) => { const next = { ...rep.redactions }; if (next[key]) delete next[key]; else next[key] = { reason: "Client-sensitive" }; setReport({ redactions: next }); };
  const canSign = rep.outcome !== "undecided" && rep.stage === "final";
  const savedReport = reportOf(mine?.report);
  const reportInput = { label: c.label, candidateRef: c.candidate_ref, dataBasis: c.data_basis, metadata: c.metadata, admin: c.admin_requirements, version: current.version, rubricVersion: current.rubric_version, model: current.model, createdAt: current.created_at, result: r, coverage: current.coverage, guardReport: current.guard_report, review: mine, ...extras };
  const gateBlocker = form.signedOff ? signOffBlocker(extras.readiness, rep.gap_waiver) : null;
  const gateNow = signOffBlocker(extras.readiness, "");
  const signoffError = gateBlocker ? gateBlocker : form.signedOff && !form.reviewerName.trim() ? "Add your name to sign off." : rep.outcome === "additional_evidence" && rep.stage === "final" && !form.evidenceRequest.trim() ? "Say what evidence you are requesting." : Object.values(rep.findings).some((f) => f?.severity === "potential_blocker" && !f.note.trim()) ? "Say why a finding could be an accreditation blocker." : null;

  return (
    <div className="space-y-8">
      <section className="border border-ink" aria-label="Review brief">
        <div className="p-5 hairline-b">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="chip">AI draft · version {current.version}</span>
            <span className="chip">Not a decision</span>
            {mine && <span className="chip chip-filled">{reviewLabel(mine)}{mine.reviewer_name ? ` · ${mine.reviewer_name}` : ""}</span>}
          </div>
          <h2 className="text-2xl tracking-tight">{r.brief.headline}</h2>
          <p className="mt-3 text-sm max-w-3xl">{r.brief.engagement_summary}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2 text-sm">
            <div><div className={H2}>What the evidence shows</div><p className="mt-1">{r.brief.what_the_evidence_shows}</p></div>
            <div><div className={H2}>What it cannot show</div><p className="mt-1">{r.brief.what_it_cannot_show}</p></div>
          </div>
        </div>
        <div className="p-5 hairline-b grid gap-4 md:grid-cols-3 text-sm">
          <div className="md:col-span-2">
            <div className={H2}>Provisional recommendation for your review</div>
            <p className="mt-1 font-medium">{RECOMMENDATION_LABEL[r.provisional_recommendation.value]}</p>
            <p className="mt-1">{r.provisional_recommendation.rationale}</p>
            <p className="mt-1 text-xs text-muted-foreground">Provisional only. No thresholds are configured, and this never certifies or declines anyone.</p>
          </div>
          <div>
            <div className={H2}>Confidence</div>
            <p className="mt-1 font-medium capitalize">{r.overall_confidence.level}</p>
            <p className="mt-1">{r.overall_confidence.rationale}</p>
            {current.guard_report && <p className="mt-1 text-xs text-muted-foreground">{current.guard_report.citations_verified} of {current.guard_report.citations_checked} AI quotes were found word for word in the sources{current.guard_report.citations_dropped ? `; ${current.guard_report.citations_dropped} could not be found and were removed` : ""}.</p>}
          </div>
        </div>
        <div className="p-5 hairline-b">
          <div className={H2}>Criteria at a glance</div>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3 text-sm">
            {r.criteria.map((x) => { const o = form.overrides[x.key]; return (
              <li key={x.key} className="flex items-start gap-2"><StatusDot status={o?.status ?? x.status} /><span>{x.label}<span className="block text-xs text-muted-foreground">{STATUS_LABEL[o?.status ?? x.status]}{o ? " · your reading" : ""}</span></span></li>
            ); })}
          </ul>
        </div>
        <details className="p-5">
          <summary className={`cursor-pointer ${H2}`}>Evidence coverage — {current.coverage.sources.filter((s) => s.read).length} of {current.coverage.sources.length} sources read{current.coverage.truncated ? " (some only partly)" : ""}</summary>
          <ul className="mt-2 text-sm space-y-1">
            {current.coverage.sources.map((s) => <li key={s.evidenceId}><span className="marker-num mr-2">E{s.seq}</span>{s.name} — {SOURCE_CLASSES[s.sourceClass]?.short} — <span className={s.read ? "" : "font-medium"}>{s.reason}</span></li>)}
          </ul>
        </details>
      </section>

      <section aria-label="Items needing your review" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className={H2}>Needs your review ({open.length})</h2>
          <label className="ml-auto text-sm flex items-center gap-2"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />Show all nine criteria</label>
        </div>
        {open.length === 0 && <p className="text-sm text-muted-foreground border border-ink p-4">Nothing is flagged, or you have dealt with every flag. Open "Show all nine criteria" to read the full analysis.</p>}
        {caseFlags.map((f) => (
          <div key={f.id} className="border border-ink p-4 text-sm flex flex-wrap items-start gap-3">
            <p className="flex-1 min-w-[16rem]">{f.text}</p>
            <button type="button" className={BTN} onClick={() => resolve([f], "dismissed")}>Mark as seen</button>
          </div>
        ))}
        {r.criteria.filter((x) => showAll || flaggedKeys.includes(x.key) || !!form.overrides[x.key]).map((x) => (
          <CriterionCard key={x.key} x={x} flags={r.flags.filter((f) => f.criterionKey === x.key)} resolutions={form.resolutions} override={form.overrides[x.key]} carried={carried[x.key]} currentVersion={current.version} segments={segments}
            finding={rep.findings[x.key]} onFinding={(sev, n) => setFinding(x.key, sev, n)}
            onAccept={() => resolve(r.flags.filter((f) => f.criterionKey === x.key), "accepted")} onOverride={(s, n) => setOverride(x.key, s, n)} />
        ))}
      </section>

      {r.contradictions.length > 0 && (
        <section className="border border-ink p-5" aria-label="Contradictory evidence">
          <h2 className={H2}>Contradictory evidence</h2>
          <ul className="mt-3 space-y-4">{r.contradictions.map((x, i) => <li key={i}><p className="text-sm font-medium">{x.description}</p><ul className="mt-1 space-y-1">{x.citations.map((q, j) => <Quote key={j} c={q} segments={segments} />)}</ul></li>)}</ul>
        </section>
      )}

      <section className="grid gap-6 md:grid-cols-2">
        <div className="border border-ink p-5">
          <h2 className={H2}>Evidence missing ({gaps.length})</h2>
          <p className="mt-1 text-xs text-muted-foreground">Not assessable is not a weakness. It means the package doesn't show this yet.</p>
          <ul className="mt-3 space-y-2 text-sm">{gaps.map((x) => <li key={x.key}><strong>{x.label}:</strong> {x.missing_evidence || "No evidence in the package bears on this."}</li>)}{gaps.length === 0 && <li className="text-muted-foreground">Every criterion had some assessable evidence.</li>}</ul>
        </div>
        <div className="border border-ink p-5">
          <h2 className={H2}>Targeted follow-up questions</h2>
          <ul className="mt-3 space-y-2 text-sm">{r.follow_up_questions.map((q, i) => <li key={i}>{q.question}<span className="block text-xs text-muted-foreground">{r.criteria.find((x) => x.key === q.criterion_key)?.label}: {q.reason}</span></li>)}{r.follow_up_questions.length === 0 && <li className="text-muted-foreground">None suggested.</li>}</ul>
        </div>
        <div className="border border-ink p-5">
          <h2 className={H2}>Draft strengths</h2>
          <ul className="mt-3 space-y-3 text-sm">{r.strengths.map((s, i) => <li key={i}><p>{s.text}</p><ul className="mt-1 space-y-1">{s.citations.map((q, j) => <Quote key={j} c={q} segments={segments} />)}</ul></li>)}{r.strengths.length === 0 && <li className="text-muted-foreground">None with a verified quote.</li>}</ul>
        </div>
        <div className="border border-ink p-5">
          <h2 className={H2}>Draft growth feedback</h2>
          <ul className="mt-3 space-y-3 text-sm">{r.growth_feedback.map((g, i) => <li key={i}><p>{g.observation}</p><p className="mt-1"><strong>Next time:</strong> {g.suggestion}</p><ul className="mt-1 space-y-1">{g.citations.map((q, j) => <Quote key={j} c={q} segments={segments} />)}</ul></li>)}{r.growth_feedback.length === 0 && <li className="text-muted-foreground">None suggested.</li>}</ul>
        </div>
      </section>

      <DevelopmentDraft review={r.development_review} />
      <DevelopmentEditor ai={r.development_review} value={rep.development_edit} onChange={(next) => setReport({ development_edit: next })} segments={segments} reviewerName={form.reviewerName} />

      <section className="border border-ink p-5 space-y-4" aria-label="Your review">
        <h2 className={H2}>Your review</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="block text-sm">Final feedback for the candidate <span className="text-muted-foreground">(starts from the AI draft; edit freely)</span>
            <textarea value={form.candidateFeedback} onChange={(e) => update({ candidateFeedback: e.target.value })} rows={12} maxLength={12000} className={FIELD} />
          </label>
          <div className="space-y-4">
            <label className="block text-sm">Evidence to request <span className="text-muted-foreground">(starts from the follow-up questions)</span>
              <textarea value={form.evidenceRequest} onChange={(e) => update({ evidenceRequest: e.target.value })} rows={5} maxLength={6000} className={FIELD} />
            </label>
            <label className="block text-sm">Private reviewer note
              <textarea value={form.reviewerNote} onChange={(e) => update({ reviewerNote: e.target.value })} rows={4} maxLength={6000} className={FIELD} />
            </label>
          </div>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          <label className="block text-sm">Scope you assessed against <span className="text-muted-foreground">(shown in both reports)</span>
            <textarea value={rep.scope} onChange={(e) => setReport({ scope: e.target.value })} rows={5} maxLength={4000} className={FIELD} />
          </label>
          <label className="block text-sm">Decision rationale <span className="text-muted-foreground">(internal report only)</span>
            <textarea value={rep.rationale} onChange={(e) => setReport({ rationale: e.target.value })} rows={5} maxLength={8000} className={FIELD} />
          </label>
          <label className="block text-sm">Next steps for the candidate <span className="text-muted-foreground">(shown in both reports)</span>
            <textarea value={rep.next_steps} onChange={(e) => setReport({ next_steps: e.target.value })} rows={5} maxLength={4000} className={FIELD} />
          </label>
        </div>
        <details className="border border-ink p-3">
          <summary className="cursor-pointer text-sm">Excerpts in the candidate report — {excerpts.length} verified, {withheldCount} withheld</summary>
          <p className="mt-2 text-xs text-muted-foreground">Tick an excerpt to withhold its wording as client-sensitive. The candidate report still shows where it came from and the reading it supports, so the basis is never hidden. The internal report always shows it in full.</p>
          <ul className="mt-2 space-y-1.5 max-h-80 overflow-y-auto" tabIndex={0} aria-label="Excerpts that can be withheld">
            {excerpts.map((x) => <li key={x.key}><label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={!!rep.redactions[x.key]} onChange={() => toggleRedaction(x.key)} className="mt-1" /><span><span className="sr-only">Withhold: </span>“{x.citation.quote}”<span className="block text-xs text-muted-foreground">E{x.citation.seq} {x.citation.sourceName}{x.citation.locator ? `, ${x.citation.locator}` : ""} · {x.where}</span></span></label></li>)}
          </ul>
        </details>
        <div className="grid gap-5 md:grid-cols-2">
          <fieldset className="text-sm space-y-1.5">
            <legend className="font-medium mb-1">Outcome — your decision on engagement competence</legend>
            <p className="text-xs text-muted-foreground">Only you decide this. Nothing is chosen automatically and no pass mark exists. A weakness in the evidence is not an automatic "not yet".</p>
            {OUTCOME_CHOICES.concat(rep.outcome === "certified_with_priorities" ? ["certified_with_priorities"] : []).map((o) => <label key={o} className="flex gap-2 items-start"><input type="radio" name={`outcome-${current.id}`} checked={rep.outcome === o} onChange={() => setReport({ outcome: o })} className="mt-1" /><span>{OUTCOMES[o]}</span></label>)}
            <label className="flex gap-2 items-start pt-2"><input type="checkbox" checked={rep.stage === "proposed"} onChange={(e) => setReport({ stage: e.target.checked ? "proposed" : "final" })} className="mt-1" /><span>This is a proposal for another reviewer to validate. It is not a decision and cannot be signed off.</span></label>
            {rep.stage === "proposed" && <label className="block">Who must validate it<input value={rep.validator} onChange={(e) => setReport({ validator: e.target.value })} maxLength={120} className={FIELD} /></label>}
            <p className="text-xs text-muted-foreground">Development feedback goes to every coach, including every certified coach. It is not a separate outcome.</p>
            {gateNow && <div className="border border-ink p-3 bg-secondary space-y-2">
              <p><strong>Evidence gate:</strong> {gateNow}</p>
              <label className="block">Waiver for open evidence gaps <span className="text-muted-foreground">(internal report only; needed before a final sign-off)</span>
                <textarea value={rep.gap_waiver} onChange={(e) => setReport({ gap_waiver: e.target.value })} rows={3} maxLength={4000} className={FIELD} />
              </label>
            </div>}
            <label className="block pt-2">Your name<input value={form.reviewerName} onChange={(e) => update({ reviewerName: e.target.value })} maxLength={120} className={FIELD} /></label>
            <label className="flex gap-2 items-start pt-1"><input type="checkbox" checked={form.signedOff} disabled={!canSign} onChange={(e) => update({ signedOff: e.target.checked, report: { ...rep, candidate_approved: e.target.checked && rep.candidate_approved } })} className="mt-1" /><span>Sign off this outcome. This records that I reviewed the evidence and decided this outcome for engagement competence. Administrative completion is recorded separately, and nothing is issued or sent.</span></label>
            <label className="flex gap-2 items-start"><input type="checkbox" checked={rep.candidate_approved} disabled={!form.signedOff} onChange={(e) => setReport({ candidate_approved: e.target.checked })} className="mt-1" /><span>Approve the candidate report. This removes its draft watermark. It is still only downloaded by a reviewer; nothing is sent.</span></label>
          </fieldset>
          <div className="text-sm">
            <div className="font-medium mb-1">Administrative completion — separate, recorded by hand</div>
            <ul className="space-y-1">{adminSummary(c.admin_requirements).map((line) => <li key={line}>{line}</li>)}</ul>
            <p className="mt-2 text-xs text-muted-foreground">Edit these under "Project details and administrative requirements". A snapshot is stored with each saved review. Certification needs both; this workspace decides neither automatically.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void submit()} disabled={state.busy || !!signoffError} className={BTN_PRIMARY}>{state.busy ? "Saving…" : "Save review"}</button>
          <span aria-live="polite" className={`text-sm ${state.bad || signoffError ? "text-destructive" : "text-muted-foreground"}`}>{signoffError ?? state.note ?? (dirty ? "Unsaved changes." : "")}</span>
        </div>
        <div className="hairline pt-4 space-y-2" role="group" aria-label="Report packages">
          <div className={H2}>Report packages</div>
          <p className="text-sm">Two reports built from the same saved review: {mine ? `${reviewLabel(mine)}, saved ${new Date(mine.created_at).toLocaleString()}` : "no review saved for this AI version yet, so both show the AI draft only"}. {dirty && <strong>You have unsaved changes. Save your review to include them.</strong>}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/engagements/$caseId/report/$kind" params={{ caseId: c.id, kind: "reviewer" }} search={{ v: current.version }} className={BTN}>Preview internal reviewer report</Link>
            <button type="button" className={BTN} onClick={() => saveFile(`internal-reviewer-report-${slug}-v${current.version}.md`, "text/markdown;charset=utf-8", blocksToMarkdown(reportBlocks(reportInput, "reviewer").blocks))}>Download internal report (Markdown)</button>
            <Link to="/engagements/$caseId/report/$kind" params={{ caseId: c.id, kind: "candidate" }} search={{ v: current.version }} className={BTN}>Preview candidate report</Link>
            <button type="button" className={BTN} onClick={() => { const out = reportBlocks(reportInput, "candidate"); saveFile(`candidate-report${out.draft ? "-DRAFT" : ""}-${slug}-v${current.version}.md`, "text/markdown;charset=utf-8", blocksToMarkdown(out.blocks)); }}>Download candidate report (Markdown)</button>
          </div>
          <p className="text-xs text-muted-foreground">Each preview has a "Print or save as PDF" button. The candidate report is marked DRAFT until an outcome is signed off and the report is approved{mine?.signed_off && savedReport.candidate_approved ? " — it is approved now" : ""}.</p>
        </div>
        <div className="hairline pt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm mr-2">Copy or download — nothing is sent to anyone:</span>
          <button type="button" className={BTN} onClick={() => void copy("Review brief", brief())}>Copy review brief</button>
          <button type="button" className={BTN} onClick={() => saveFile(`review-brief-${slug}-v${current.version}.md`, "text/markdown;charset=utf-8", brief())}>Download brief</button>
          <button type="button" className={BTN} onClick={() => void copy("Candidate feedback", form.candidateFeedback)}>Copy candidate feedback</button>
          <button type="button" className={BTN} onClick={() => saveFile(`candidate-feedback-${slug}.txt`, "text/plain;charset=utf-8", form.candidateFeedback)}>Download feedback</button>
          <span aria-live="polite" className="text-sm text-muted-foreground">{copied}</span>
        </div>
        <ReviewHistory reviews={reviews} versionOf={versionOf} />
      </section>
    </div>
  );
}

function StatusDot({ status }: { status: Status }) {
  const cls = status === "demonstrated" ? "bg-accent border-ink" : status === "partly_demonstrated" ? "bg-secondary border-ink" : status === "weakness_demonstrated" ? "bg-ink border-ink" : "bg-paper border-ink border-dashed";
  return <span aria-hidden className={`mt-1 inline-block h-3 w-3 shrink-0 border ${cls}`} />;
}

function CriterionCard({ x, flags, resolutions, override, carried, currentVersion, segments, finding, onFinding, onAccept, onOverride }: {
  x: GuardedCriterion; flags: Flag[]; resolutions: Record<string, { resolution: string }>; override?: { status: Status; note: string };
  carried?: { fromVersion: number | null; by: string }; currentVersion: number; segments: Map<string, { text: string; locator: string; row: EvidenceRow }>;
  finding?: { severity: Severity; note: string } | undefined; onFinding: (severity: Severity | "", note: string) => void;
  onAccept: () => void; onOverride: (status: Status | "", note: string) => void;
}) {
  const unresolved = flags.filter((f) => !resolutions[f.id]);
  const [status, setStatus] = useState<Status | "">(override?.status ?? ""), [note, setNote] = useState(override?.note ?? "");
  const id = `crit-${x.key}`;
  return (
    <article className="border border-ink" aria-labelledby={id}>
      <header className="p-4 hairline-b flex flex-wrap items-center gap-2">
        <StatusDot status={override?.status ?? x.status} />
        <h3 id={id} className="font-medium">{x.label}</h3>
        <span className="chip">AI: {STATUS_LABEL[x.status]}</span>
        <span className="chip">Confidence: {x.confidence}</span>
        {x.ai_status !== x.status && <span className="chip chip-filled">Changed by evidence check</span>}
        {override && <span className="chip chip-filled">Your reading: {STATUS_LABEL[override.status]}</span>}
        {finding && <span className="chip chip-filled">{SEVERITIES[finding.severity]}</span>}
      </header>
      <div className="p-4 space-y-3 text-sm">
        {unresolved.length > 0 && <ul className="space-y-1">{unresolved.map((f) => <li key={f.id} className="border-l-2 border-ink pl-3 font-medium">{f.text}</li>)}</ul>}
        {x.guard_notes.map((n, i) => <p key={i} className="text-xs border border-ink p-2 bg-secondary">{n}</p>)}
        <div className="grid gap-3 md:grid-cols-2">
          <div><div className={H2}>Coach behaviour</div><p className="mt-1">{x.coach_behavior || "Nothing in the package shows this."}</p></div>
          <div><div className={H2}>Team outcome</div><p className="mt-1">{x.team_outcome || "Nothing in the package shows this."}</p></div>
        </div>
        {x.missing_evidence && <p><span className={H2}>Missing evidence</span><span className="block mt-1">{x.missing_evidence}</span></p>}
        <p className="text-xs text-muted-foreground">Why this confidence: {x.confidence_rationale}</p>
        {x.citations.length > 0 ? <ul className="space-y-1.5">{x.citations.map((q, i) => <Quote key={i} c={q} segments={segments} />)}</ul> : <p className="text-xs text-muted-foreground">No verified quotes.</p>}
        <div className="hairline pt-3 flex flex-wrap items-end gap-3">
          {unresolved.length > 0 && <button type="button" className={BTN} onClick={onAccept}>Accept the AI reading</button>}
          <label className="text-sm">My reading
            <select value={status} onChange={(e) => setStatus(e.target.value as Status | "")} className="block mt-1 border border-ink bg-paper px-2 py-1.5 text-sm">
              <option value="">No override</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="text-sm flex-1 min-w-[14rem]">Why you changed the rating (shown in both reports)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className={FIELD} /></label>
          <button type="button" className={BTN} disabled={(override?.status ?? "") === status && (override?.note ?? "") === note} onClick={() => onOverride(status, note)}>{status ? "Set my reading" : "Remove my reading"}</button>
        </div>
        <div className="hairline pt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">How serious is this finding? (your judgement)
            <select value={finding?.severity ?? ""} onChange={(e) => onFinding(e.target.value as Severity | "", finding?.note ?? "")} className="block mt-1 border border-ink bg-paper px-2 py-1.5 text-sm">
              <option value="">Not set</option>{SEVERITY_KEYS.map((k) => <option key={k} value={k}>{SEVERITIES[k]}</option>)}
            </select>
          </label>
          <label className="text-sm flex-1 min-w-[14rem]">Why (shown in both reports)<input value={finding?.note ?? ""} disabled={!finding} onChange={(e) => finding && onFinding(finding.severity, e.target.value)} maxLength={2000} className={FIELD} /></label>
          <p className="w-full text-xs text-muted-foreground">Separate from the rating above. Only a reviewer sets this; a weakness is never an automatic fail, and only you decide whether something could block accreditation.</p>
        </div>
        {override && carried && carried.fromVersion !== null && carried.fromVersion !== currentVersion && <p className="text-xs text-muted-foreground">Your reading was first recorded on AI version {carried.fromVersion}{carried.by ? ` by ${carried.by}` : ""} and has been carried forward.</p>}
      </div>
    </article>
  );
}

function ReviewHistory({ reviews, versionOf }: { reviews: ReviewRow[]; versionOf: (id: string | null) => number | null }) {
  if (!reviews.length) return null;
  return (
    <details className="hairline pt-4">
      <summary className={`cursor-pointer ${H2}`}>Review history ({reviews.length})</summary>
      <ol className="mt-2 space-y-2 text-sm">
        {[...reviews].reverse().map((x) => {
          const overrides = Object.entries(x.overrides ?? {});
          return (
            <li key={x.id} className="border border-ink p-3">
              <div>{new Date(x.created_at).toLocaleString()} · {x.reviewer_name || "Unnamed reviewer"} · {reviewLabel(x)}{versionOf(x.assessment_id) ? ` · on AI version ${versionOf(x.assessment_id)}` : " · no AI version"}</div>
              {overrides.length > 0 && <div className="text-xs text-muted-foreground mt-1">Overrides: {overrides.map(([k, o]) => `${k.replace(/_/g, " ")} → ${STATUS_LABEL[o.status]}`).join("; ")}</div>}
              {x.reviewer_note && <p className="text-xs mt-1 whitespace-pre-wrap">{x.reviewer_note}</p>}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/** Human-only review when no AI version exists (for example real material while AI is switched off). */
function ManualReview({ c, reviews, refresh }: { c: { id: string; admin_requirements: AdminRequirements }; reviews: ReviewRow[]; refresh: () => Promise<void> }) {
  const save = useServerFn(saveEngagementReview);
  const last = reviews.at(-1);
  const [note, setNote] = useState(last?.reviewer_note ?? ""), [feedback, setFeedback] = useState(last?.candidate_feedback ?? ""), [request, setRequest] = useState(last?.evidence_request ?? "");
  const [decision, setDecision] = useState<Decision>("in_progress"), [name, setName] = useState(last?.reviewer_name ?? "");
  const [state, setState] = useState<{ busy: boolean; note: string | null; bad?: boolean }>({ busy: false, note: null });
  const blocked = decision === "request_evidence" && !request.trim();
  async function submit() {
    setState({ busy: true, note: null });
    try { await save({ data: { caseId: c.id, assessmentId: null, decision, overrides: {}, flagResolutions: {}, candidateFeedback: feedback, reviewerNote: note, evidenceRequest: request, signedOff: false, reviewerName: name } }); await refresh(); setState({ busy: false, note: "Saved as a new entry." }); }
    catch (e) { setState({ busy: false, note: message(e, "Your notes could not be saved. They are still here."), bad: true }); }
  }
  return (
    <section className="border border-ink p-5 space-y-3" aria-label="Review notes without AI">
      <h2 className={H2}>Review notes (no AI assessment yet)</h2>
      <p className="text-sm text-muted-foreground">You can record notes, draft feedback and request evidence by hand. Sign-off needs an assessment version to approve.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm">Private reviewer note<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} className={FIELD} /></label>
        <label className="block text-sm">Draft feedback for the candidate<textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={5} className={FIELD} /></label>
        <label className="block text-sm">Evidence to request<textarea value={request} onChange={(e) => setRequest(e.target.value)} rows={3} className={FIELD} /></label>
        <div className="space-y-2 text-sm">
          <label className="block">Status
            <select value={decision} onChange={(e) => setDecision(e.target.value as Decision)} className={FIELD}><option value="in_progress">{DECISIONS.in_progress}</option><option value="request_evidence">{DECISIONS.request_evidence}</option></select>
          </label>
          <label className="block">Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={FIELD} /></label>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void submit()} disabled={state.busy || blocked} className={BTN_PRIMARY}>{state.busy ? "Saving…" : "Save notes"}</button>
        <span aria-live="polite" className={`text-sm ${state.bad || blocked ? "text-destructive" : "text-muted-foreground"}`}>{blocked ? "Say what evidence you are requesting." : state.note}</span>
      </div>
      <ReviewHistory reviews={reviews} versionOf={() => null} />
    </section>
  );
}
