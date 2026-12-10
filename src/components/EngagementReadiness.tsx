// Evidence Readiness Gate — the reviewer's inventory of what was expected and what is really in
// the package, the comparison between AI versions, and the draft development review.
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { saveEngagementReadiness } from "@/lib/engagement.functions";
import { DEV_KINDS, DEV_PATTERNS, RECOMMENDATION_LABEL, normalizeQuote, type DevelopmentEdit, type DevelopmentEditItem, type DevelopmentReview, type EvidenceRow, type GuardedAssessment } from "@/lib/engagement-assessment";
import {
  COMPLETENESS, EMPTY_SOURCE_NOTE, ITEM_KINDS, ITEM_STATUSES, MATERIALITY, ORIGIN, VISUALS, compareVersions, ratingMove, readinessSummary, sourceFacts, sourceLine,
  type ExpectedItem, type Readiness, type SourceNote, type VersionSide,
} from "@/lib/engagement-readiness";

const FIELD = "mt-1 w-full border border-ink bg-paper px-2 py-1.5 text-sm";
const BTN = "border border-ink px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50";
const BTN_PRIMARY = "bg-ink text-paper px-3 py-1.5 text-sm disabled:opacity-50";
const H2 = "text-[11px] uppercase tracking-[0.14em]";
type Assessment = { id: string; version: number; status: string; evidence_ids?: string[] | null; result: GuardedAssessment | null; coverage?: { sources: Array<{ seq: number; read: boolean }> } | null };
const options = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.floor(Number(v))));
const parseSeqs = (v: string) => Array.from(new Set(Array.from(v.matchAll(/\d+/g), (m) => Number(m[0])).filter((n) => n > 0))).slice(0, 20);

/** What the two reports need beyond the saved review: inventory, source facts and the version before. */
export function reportExtrasFor(data: { case: unknown; evidence: unknown; assessments: unknown }, currentVersion: number) {
  const assessments = data.assessments as Assessment[];
  const evidence = data.evidence as EvidenceRow[];
  const prev = assessments.filter((a) => a.status === "completed" && a.result && a.version < currentVersion).at(-1);
  const previous: VersionSide | null = prev?.result ? { version: prev.version, result: prev.result, evidenceSeqs: (prev.coverage?.sources ?? []).filter((s) => s.read).map((s) => s.seq) } : null;
  return { readiness: (data.case as { readiness: Readiness }).readiness, facts: sourceFacts(evidence, assessments.filter((a) => a.status === "completed")), previous };
}

export function ReadinessPanel({ caseId, readiness, evidence, assessments, refresh }: { caseId: string; readiness: Readiness; evidence: EvidenceRow[]; assessments: Assessment[]; refresh: () => Promise<void> }) {
  const save = useServerFn(saveEngagementReadiness);
  const [items, setItems] = useState<ExpectedItem[]>(readiness.items);
  const [notes, setNotes] = useState<Record<string, SourceNote>>(readiness.sources);
  const [name, setName] = useState(readiness.updated_by);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<{ busy: boolean; note: string | null; bad?: boolean }>({ busy: false, note: null });
  const facts = useMemo(() => sourceFacts(evidence, assessments.filter((a) => a.status === "completed")), [evidence, assessments]);
  const summary = readinessSummary({ ...readiness, items });
  // Decided once, so the panel never closes under the reviewer while they are filling it in.
  const [startOpen] = useState(() => readinessSummary(readiness).state !== "final");
  const setItem = (i: number, patch: Partial<ExpectedItem>) => { setItems((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };
  const setNote = (id: string, patch: Partial<SourceNote>) => { setNotes((n) => ({ ...n, [id]: { ...EMPTY_SOURCE_NOTE, ...n[id], ...patch } })); setDirty(true); };
  const add = () => { setItems((list) => [...list, { id: `i${Date.now().toString(36)}${list.length}`, kind: "session", label: "", date: "", status: "missing", sources: [], note: "", materiality: "undecided" }]); setDirty(true); };
  const blank = items.some((i) => !i.label.trim());
  async function submit() {
    setState({ busy: true, note: null });
    try {
      await save({ data: { caseId, readiness: { items, sources: notes, updated_by: name, updated_at: "" } } });
      setDirty(false); await refresh(); setState({ busy: false, note: "Evidence inventory saved. Evidence, AI versions and reviews were not changed." });
    } catch (e) { setState({ busy: false, note: e instanceof Error && e.message && !/^\[|^\{|fetch/i.test(e.message) ? e.message : "The evidence inventory could not be saved. Your entries are still here.", bad: true }); }
  }
  return (
    <details className="border border-ink" open={startOpen || undefined}>
      <summary className="cursor-pointer p-4 flex flex-wrap items-center gap-3">
        <span className={H2}>Evidence readiness</span>
        <span className={`chip ${summary.state === "final" ? "" : "chip-filled"}`}>{summary.state === "final" ? "Ready for a final decision" : summary.state === "preliminary" ? "Preliminary" : "Not recorded"}</span>
        <span className="text-sm text-muted-foreground">{items.length ? `${summary.present.length} of ${items.length} expected items present in full · ${summary.open.length} open gap${summary.open.length === 1 ? "" : "s"}` : "No expected evidence listed yet"}</span>
      </summary>
      <div className="p-4 pt-0 space-y-5">
        <p className="text-sm max-w-3xl">List what the engagement should have produced, then say what is actually here. A source whose text was read is not the same as a complete record, and a gap is not a weakness. While a gap is open the assessment is preliminary, and a final sign-off needs each gap marked not material or a written waiver. Nothing here is counted or scored.</p>
        <section aria-label="Expected evidence" className="space-y-2">
          <h3 className="text-sm font-medium">Expected evidence</h3>
          {items.length === 0 && <p className="text-sm text-muted-foreground">Nothing listed yet.</p>}
          <ol className="space-y-2">
            {items.map((it, i) => (
              <li key={it.id} aria-label={`Expected item ${i + 1}`} className="border border-ink p-3 grid gap-3 md:grid-cols-6 text-sm">
                <label className="block">Kind<select value={it.kind} onChange={(e) => setItem(i, { kind: e.target.value as ExpectedItem["kind"] })} className={FIELD}>{options(ITEM_KINDS)}</select></label>
                <label className="block md:col-span-2">What was expected<input value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} maxLength={200} className={FIELD} /></label>
                <label className="block">Date<input value={it.date} onChange={(e) => setItem(i, { date: e.target.value })} maxLength={40} className={FIELD} /></label>
                <label className="block">Status<select value={it.status} onChange={(e) => setItem(i, { status: e.target.value as ExpectedItem["status"] })} className={FIELD}>{options(ITEM_STATUSES)}</select></label>
                <label className="block">Sources here<input value={it.sources.map((s) => `E${s}`).join(", ")} onChange={(e) => setItem(i, { sources: parseSeqs(e.target.value) })} placeholder="E2, E5" className={FIELD} /></label>
                <label className="block md:col-span-4">Note<input value={it.note} onChange={(e) => setItem(i, { note: e.target.value })} maxLength={600} className={FIELD} /></label>
                <label className="block">Is the gap material?<select value={it.materiality} disabled={it.status === "present"} onChange={(e) => setItem(i, { materiality: e.target.value as ExpectedItem["materiality"] })} className={FIELD}>{options(MATERIALITY)}</select></label>
                <div className="flex items-end"><button type="button" className={BTN} onClick={() => { setItems((list) => list.filter((_, j) => j !== i)); setDirty(true); }}>Remove</button></div>
              </li>
            ))}
          </ol>
          <button type="button" className={BTN} onClick={add}>Add expected item</button>
        </section>
        <section aria-label="Source inventory" className="space-y-2">
          <h3 className="text-sm font-medium">Source inventory</h3>
          <p className="text-xs text-muted-foreground">Passages, positions, duplicates and which AI versions read a source are worked out from the stored text. Page counts, images, tables and completeness are yours to record: Coach Compass cannot tell whether a transcript is whole.</p>
          <ul className="border border-ink divide-y divide-ink">
            {facts.filter((f) => f.extraction !== "Archive").map((f) => { const n = notes[f.evidenceId] ?? EMPTY_SOURCE_NOTE; return (
              <li key={f.evidenceId} className="p-3 text-sm">
                <p>{sourceLine(f, notes[f.evidenceId])}</p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs underline">Record completeness for E{f.seq}</summary>
                  <div role="group" aria-label={`Completeness of E${f.seq}`} className="mt-2 grid gap-3 md:grid-cols-4">
                    <label className="block">Pages in the original<input inputMode="numeric" value={n.original_pages ?? ""} onChange={(e) => setNote(f.evidenceId, { original_pages: num(e.target.value) })} className={FIELD} /></label>
                    <label className="block">Pages extracted in full<input inputMode="numeric" value={n.full_pages ?? ""} onChange={(e) => setNote(f.evidenceId, { full_pages: num(e.target.value) })} className={FIELD} /></label>
                    <label className="block">Pages only partly extracted<input value={n.partial_pages} onChange={(e) => setNote(f.evidenceId, { partial_pages: e.target.value })} maxLength={120} placeholder="p. 13" className={FIELD} /></label>
                    <label className="block">Is the record complete?<select value={n.completeness} onChange={(e) => setNote(f.evidenceId, { completeness: e.target.value as SourceNote["completeness"] })} className={FIELD}>{options(COMPLETENESS)}</select></label>
                    <label className="block">Images<input inputMode="numeric" value={n.images ?? ""} onChange={(e) => setNote(f.evidenceId, { images: num(e.target.value) })} className={FIELD} /></label>
                    <label className="block">Tables<input inputMode="numeric" value={n.tables ?? ""} onChange={(e) => setNote(f.evidenceId, { tables: num(e.target.value) })} className={FIELD} /></label>
                    <label className="block">Images and tables checked?<select value={n.visuals} onChange={(e) => setNote(f.evidenceId, { visuals: e.target.value as SourceNote["visuals"] })} className={FIELD}>{options(VISUALS)}</select></label>
                    <label className="block">Who made it, and when?<select value={n.origin} onChange={(e) => setNote(f.evidenceId, { origin: e.target.value as SourceNote["origin"] })} className={FIELD}>{options(ORIGIN)}</select></label>
                    <label className="block md:col-span-2">Source reference<input value={n.reference} onChange={(e) => setNote(f.evidenceId, { reference: e.target.value })} maxLength={300} className={FIELD} /></label>
                    <label className="block md:col-span-2">Completeness note<input value={n.note} onChange={(e) => setNote(f.evidenceId, { note: e.target.value })} maxLength={600} className={FIELD} /></label>
                  </div>
                </details>
              </li>
            ); })}
          </ul>
        </section>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">Recorded by<input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} maxLength={120} className={FIELD} /></label>
          <button type="button" className={BTN_PRIMARY} disabled={state.busy || blank} onClick={() => void submit()}>{state.busy ? "Saving…" : "Save evidence inventory"}</button>
          <span aria-live="polite" className={`text-sm ${state.bad || blank ? "text-destructive" : "text-muted-foreground"}`}>{blank ? "Say what each expected item is, or remove it." : state.note ?? (dirty ? "Unsaved changes." : readiness.updated_at ? `Last saved ${new Date(readiness.updated_at).toLocaleString()}${readiness.updated_by ? ` by ${readiness.updated_by}` : ""}.` : "")}</span>
        </div>
      </div>
    </details>
  );
}

export function VersionComparison({ previous, current }: { previous: VersionSide | null; current: VersionSide }) {
  if (!previous) return null;
  const cmp = compareVersions(previous, current);
  const seqs = (list: number[]) => (list.length ? list.map((x) => `E${x}`).join(", ") : "none");
  return (
    <section className="border border-ink p-5 space-y-3" aria-label="Version comparison">
      <h2 className={H2}>Version {cmp.to} compared with version {cmp.from}</h2>
      <p className="text-sm">Sources newly read: <strong>{seqs(cmp.sourcesAdded)}</strong>. Ratings changed: <strong>{cmp.ratingChanges} of {cmp.criteria.length}</strong>. Confidence changed: <strong>{cmp.confidenceChanges} of {cmp.criteria.length}</strong>. AI provisional reading: {cmp.recommendation.from === cmp.recommendation.to ? `${RECOMMENDATION_LABEL[cmp.recommendation.to]} (unchanged)` : `${RECOMMENDATION_LABEL[cmp.recommendation.from]} → ${RECOMMENDATION_LABEL[cmp.recommendation.to]}`}. Overall confidence: {cmp.confidence.from === cmp.confidence.to ? `${cmp.confidence.to} (unchanged)` : `${cmp.confidence.from} → ${cmp.confidence.to}`}.</p>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison table">
        <table className="w-full text-sm border border-ink border-collapse">
          <thead><tr>{["Criterion", "Rating", "Confidence", "Excerpts kept", "New", "No longer cited"].map((h) => <th key={h} scope="col" className="border border-ink bg-secondary p-2 text-left text-xs uppercase tracking-[0.08em] font-medium">{h}</th>)}</tr></thead>
          <tbody>{cmp.criteria.map((c) => (
            <tr key={c.key}><th scope="row" className="border border-ink p-2 text-left font-medium">{c.label}</th>
              <td className={`border border-ink p-2 ${c.changed ? "font-medium" : ""}`}>{ratingMove(c)}</td>
              <td className="border border-ink p-2">{c.confidenceChanged ? `${c.fromConfidence} → ${c.toConfidence}` : `${c.toConfidence} (unchanged)`}</td>
              <td className="border border-ink p-2">{c.kept}</td><td className="border border-ink p-2">{c.added.length}{c.newSources.length ? ` (from ${seqs(c.newSources)})` : ""}</td><td className="border border-ink p-2">{c.removed.length}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <details>
        <summary className="cursor-pointer text-xs underline">Show the excerpts behind each change</summary>
        <ul className="mt-2 space-y-3 text-sm">{cmp.criteria.filter((c) => c.added.length || c.removed.length).map((c) => (
          <li key={c.key}><strong>{c.label}</strong>
            {c.addedLines.length > 0 && <ul className="mt-1 list-disc pl-5"><li className="list-none -ml-5 text-xs text-muted-foreground">Cited in version {cmp.to} only</li>{c.addedLines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
            {c.removedLines.length > 0 && <ul className="mt-1 list-disc pl-5"><li className="list-none -ml-5 text-xs text-muted-foreground">Cited in version {cmp.from} only</li>{c.removedLines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
          </li>
        ))}</ul>
      </details>
      <p className="text-xs text-muted-foreground">Both versions are kept in full. A change between versions is not itself evidence about the coach. The full comparison is in the internal reviewer report.</p>
    </section>
  );
}

export function DevelopmentDraft({ review }: { review: DevelopmentReview | undefined }) {
  if (!review) return (
    <section className="border border-ink p-5" aria-label="Draft development review">
      <h2 className={H2}>Draft development review</h2>
      <p className="mt-2 text-sm text-muted-foreground">This AI version was made before the development review existed. Run a new version to draft one; this version stays as it is.</p>
    </section>
  );
  return (
    <section className="border border-ink p-5 space-y-3" aria-label="Draft development review">
      <h2 className={H2}>Draft development review ({review.items.length} point{review.items.length === 1 ? "" : "s"}, each with a verified quote)</h2>
      <p className="text-sm">{review.opening.replace("Your Strategyzer Coaching & Development Review", "").trim()}</p>
      <ul className="space-y-3 text-sm">{review.items.map((it, i) => (
        <li key={i} className="border border-ink p-3">
          <div className="flex flex-wrap items-center gap-2"><strong>{it.title}</strong><span className="chip">{DEV_KINDS[it.kind]}</span><span className="chip">{DEV_PATTERNS[it.pattern]}</span>{it.self_report_only && <span className="chip chip-filled">Coach's own account only</span>}</div>
          <p className="mt-1">{it.moment}</p>
          <ul className="mt-1 space-y-1">{it.citations.map((q, j) => <li key={j} className="border-l-2 border-ink pl-3">“{q.quote}”<span className="block text-xs text-muted-foreground">E{q.seq} {q.sourceName}{q.locator ? `, ${q.locator}` : ""}</span></li>)}</ul>
          {it.something_to_try && <p className="mt-1"><strong>Something to try:</strong> {it.something_to_try}</p>}
        </li>
      ))}</ul>
      <p className="text-xs text-muted-foreground">The full wording, with counterexamples and reflection prompts, is in the candidate report preview. It is a draft until a reviewer approves it.</p>
    </section>
  );
}

// ── Reviewer-edited development draft (candidate report only; the AI result is never changed) ──
const citeText = (list: DevelopmentEditItem["citations"]) => list.map((c) => `${c.segment_id} | ${c.quote}`).join("\n");
const parseCites = (text: string): DevelopmentEditItem["citations"] => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const at = l.indexOf("|"); return at < 0 ? { segment_id: "", quote: l } : { segment_id: l.slice(0, at).trim().replace(/^\[|\]$/g, ""), quote: l.slice(at + 1).trim().replace(/^[“"]|[”"]$/g, "") }; }).slice(0, 8);
const BLANK_ITEM: DevelopmentEditItem = { kind: "strength", title: "", pattern: "isolated", what_stood_out: "", moment: "", citations: [], counterexamples: [], counterexample_note: "", for_your_consideration: "", something_to_try: "", keep_going: "" };

export function DevelopmentEditor({ ai, value, onChange, segments, reviewerName }: {
  ai: DevelopmentReview | undefined; value: DevelopmentEdit | null; onChange: (next: DevelopmentEdit | null) => void;
  segments: Map<string, { text: string; locator: string }>; reviewerName: string;
}) {
  const [raw, setRaw] = useState<Record<string, string>>({});
  const fromAi = (): DevelopmentEdit => ({ opening: (ai?.opening ?? "").replace("Your Strategyzer Coaching & Development Review", "").trim(), closing: ai?.closing ?? "", edited_by: reviewerName,
    items: (ai?.items ?? []).map(({ self_report_only: _s, ...it }) => ({ ...it, citations: it.citations.map((c) => ({ segment_id: c.segment_id, quote: c.quote })), counterexamples: it.counterexamples.map((c) => ({ segment_id: c.segment_id, quote: c.quote })) })) });
  const found = (c: { segment_id: string; quote: string }) => { const seg = segments.get(c.segment_id); const q = normalizeQuote(c.quote); return !!seg && q.length >= 12 && normalizeQuote(seg.text).includes(q); };
  if (!value) return (
    <section className="border border-ink p-5 space-y-2" aria-label="Edited development draft">
      <h2 className={H2}>Development draft for the candidate</h2>
      <p className="text-sm">The candidate report currently shows the AI's draft as it is. You can make your own version: regroup the points, rewrite them and choose the quotes. The AI's result stays untouched and still appears in the internal report.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={!ai?.items.length} onClick={() => { setRaw({}); onChange(fromAi()); }}>Start from the AI draft</button>
        <button type="button" className={BTN} onClick={() => { setRaw({}); onChange({ opening: "", closing: "", edited_by: reviewerName, items: [{ ...BLANK_ITEM }] }); }}>Start from a blank draft</button>
      </div>
    </section>
  );
  const set = (patch: Partial<DevelopmentEdit>) => onChange({ ...value, ...patch });
  const setItem = (i: number, patch: Partial<DevelopmentEditItem>) => set({ items: value.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (i: number, by: number) => { const items = [...value.items]; const [x] = items.splice(i, 1); items.splice(i + by, 0, x!); setRaw({}); set({ items }); };
  const cites = (i: number, field: "citations" | "counterexamples", label: string) => {
    const key = `${i}:${field}`, list = value.items[i]![field];
    return (
      <div>
        <label className="block">{label} <span className="text-muted-foreground">(one per line: passage, a bar, then the exact words — for example E3.27 | that's a great sample size already)</span>
          <textarea value={raw[key] ?? citeText(list)} onChange={(e) => { setRaw({ ...raw, [key]: e.target.value }); setItem(i, { [field]: parseCites(e.target.value) }); }} rows={Math.max(2, list.length + 1)} className={`${FIELD} font-mono text-xs`} />
        </label>
        <ul className="mt-1 text-xs space-y-0.5" aria-live="polite">{list.map((c, j) => { const ok = found(c); return <li key={j} className={ok ? "text-muted-foreground" : "text-destructive font-medium"}>{ok ? `Found word for word in ${c.segment_id}${segments.get(c.segment_id)?.locator ? ` · ${segments.get(c.segment_id)!.locator}` : ""}` : `Not found in ${c.segment_id || "(no passage given)"}: check the passage and the exact words`}</li>; })}</ul>
      </div>
    );
  };
  const text = (i: number, field: "what_stood_out" | "moment" | "counterexample_note" | "for_your_consideration" | "something_to_try" | "keep_going", label: string, rows = 2) => (
    <label className="block">{label}<textarea value={value.items[i]![field]} onChange={(e) => setItem(i, { [field]: e.target.value })} rows={rows} className={FIELD} /></label>
  );
  const bad = value.items.reduce((n, it) => n + [...it.citations, ...it.counterexamples].filter((c) => !found(c)).length, 0);
  return (
    <section className="border border-ink p-5 space-y-4 text-sm" aria-label="Edited development draft">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={H2}>Development draft for the candidate — your edited version</h2>
        <span className="chip chip-filled">{value.items.length} point{value.items.length === 1 ? "" : "s"}</span>
        {bad > 0 && <span className="chip chip-filled">{bad} quote{bad === 1 ? "" : "s"} not found</span>}
      </div>
      <p>This is what the candidate report will show once you save your review. It changes no rating and is not a decision. The AI's own draft stays as it is in the internal report. Every quote is checked against the stored evidence again when you save.</p>
      <label className="block">What stood out (opening)<textarea value={value.opening} onChange={(e) => set({ opening: e.target.value })} rows={3} className={FIELD} /></label>
      <ol className="space-y-4">
        {value.items.map((it, i) => (
          <li key={i} aria-label={`Development point ${i + 1}`} className="border border-ink p-3 space-y-3">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="block">Kind<select value={it.kind} onChange={(e) => setItem(i, { kind: e.target.value as DevelopmentEditItem["kind"] })} className={FIELD}>{options(DEV_KINDS)}</select></label>
              <label className="block md:col-span-2">Title<input value={it.title} onChange={(e) => setItem(i, { title: e.target.value })} maxLength={200} className={FIELD} /></label>
              <label className="block">How often<select value={it.pattern} onChange={(e) => setItem(i, { pattern: e.target.value as DevelopmentEditItem["pattern"] })} className={FIELD}>{options(DEV_PATTERNS)}</select></label>
            </div>
            {text(i, "what_stood_out", "What stood out")}
            {text(i, "moment", "Moments from the engagement", 4)}
            {cites(i, "citations", "Quotes")}
            {cites(i, "counterexamples", "Quotes that point the other way")}
            {text(i, "counterexample_note", "What those show")}
            {text(i, "for_your_consideration", "For your consideration")}
            {text(i, "something_to_try", "Something to try", 3)}
            {text(i, "keep_going", "Keep going")}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BTN} disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
              <button type="button" className={BTN} disabled={i === value.items.length - 1} onClick={() => move(i, 1)}>Move down</button>
              <button type="button" className={BTN} onClick={() => { setRaw({}); set({ items: value.items.filter((_, j) => j !== i) }); }}>Remove this point</button>
            </div>
          </li>
        ))}
      </ol>
      <label className="block">Looking ahead (closing)<textarea value={value.closing} onChange={(e) => set({ closing: e.target.value })} rows={3} className={FIELD} /></label>
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" className={BTN} onClick={() => { setRaw({}); set({ items: [...value.items, { ...BLANK_ITEM }] }); }}>Add a point</button>
        <label className="block">Edited by<input value={value.edited_by} onChange={(e) => set({ edited_by: e.target.value })} maxLength={160} className={FIELD} /></label>
        <button type="button" className={BTN} onClick={() => { setRaw({}); onChange(null); }}>Discard my version and show the AI draft</button>
      </div>
      <p className="text-xs text-muted-foreground">Nothing is stored until you choose "Save review" below. Each save is a new entry, so earlier versions of this draft are kept.</p>
    </section>
  );
}
