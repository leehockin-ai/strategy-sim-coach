// Real Engagement Assessment — the two report packages. Both are rendered from ONE list of
// blocks per kind built over the same saved assessment version and the same saved review, so the
// final ratings, findings and outcome cannot differ between them. The candidate package leaves out
// only internal deliberation, private notes, the review checklist, the benchmark and withheld
// excerpts (whose source and position stay visible). Nothing here sends anything.
import {
  DECISIONS, DEV_KINDS, developmentFromEdit, DEV_PATTERNS, OUTCOMES, RECOMMENDATION_LABEL, SEVERITIES, SOURCE_CLASSES, STATUS_LABEL, adminSummary, citationKey, isBenchmark, reportOf,
  type AdminRequirements, type CaseMetadata, type DevelopmentReview, type ReportExtras, type Citation, type Coverage, type GuardedAssessment, type ReviewRow, type Status,
} from "./engagement-assessment";
import { ENGAGEMENT_CRITERIA, THRESHOLDS } from "./engagement-rubric";
import { EMPTY_READINESS, ITEM_KINDS, ITEM_STATUSES, MATERIALITY, compareVersions, ratingMove, readinessSummary, sourceLine, type Readiness, type SourceFacts, type VersionSide } from "./engagement-readiness";

export const CANDIDATE_TITLE = "Your Strategyzer Coaching & Development Review";

export type ReportKind = "reviewer" | "candidate";
export type QuoteItem = { text: string | null; locator: string; meta: string };
export type Block =
  | { t: "h1"; text: string }
  | { t: "h2"; text: string }
  | { t: "h3"; text: string }
  | { t: "p"; text: string; label?: string }
  | { t: "note"; text: string; tone: "draft" | "info" }
  | { t: "kv"; rows: Array<[string, string]> }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "list"; items: string[] }
  | { t: "quotes"; label?: string; items: QuoteItem[] };

export type ReportInput = {
  label: string; candidateRef: string; dataBasis: string; metadata: CaseMetadata; admin: AdminRequirements;
  version: number; rubricVersion: string; model: string; createdAt: string; result: GuardedAssessment; coverage: Coverage;
  guardReport: { citations_checked: number; citations_verified: number; citations_dropped: number } | null;
  /** The latest saved review of THIS assessment version, or null. Unsaved edits are never exported. */
  review: ReviewRow | null;
  /** The reviewer's evidence inventory and the facts derived from the stored text. */
  readiness?: Readiness; facts?: SourceFacts[];
  /** The completed AI version before this one, for the internal comparison. */
  previous?: VersionSide | null;
};

export const WITHHELD_TEXT = "[Excerpt withheld as client-sensitive. Its source and position are kept so the basis of the reading stays visible.]";
const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);
type AnyCitation = Citation & { about?: string; stance?: string };

/** Every distinct verified excerpt that can appear in the candidate report. */
export function candidateCitations(result: GuardedAssessment, extras?: Pick<ReportExtras, "development_edit">) {
  const seen = new Map<string, { key: string; citation: Citation; where: string }>();
  const add = (list: Citation[], where: string) => { for (const c of list) { const key = citationKey(c); if (!seen.has(key)) seen.set(key, { key, citation: c, where }); } };
  for (const c of result.criteria) add(c.citations, c.label);
  for (const c of result.contradictions) add(c.citations, "Evidence pointing in different directions");
  for (const s of result.strengths) add(s.citations, "Strengths");
  for (const g of result.growth_feedback) add(g.citations, "Development priorities");
  for (const it of result.development_review?.items ?? []) { add(it.citations, `Development review: ${it.title}`); add(it.counterexamples, `Development review: ${it.title}`); }
  for (const it of developmentFromEdit(extras?.development_edit)?.items ?? []) { add(it.citations, `Development review (edited): ${it.title}`); add(it.counterexamples, `Development review (edited): ${it.title}`); }
  return Array.from(seen.values());
}

/** One shared reading of the saved records; both reports are projections of this. */
export function reportModel(input: ReportInput) {
  const review = input.review;
  const extras = reportOf(review?.report);
  const hasOutcome = !!review && extras.outcome !== "undecided";
  const signedOff = !!review?.signed_off && hasOutcome && extras.stage === "final";
  const approved = signedOff && extras.candidate_approved;
  const who = review?.reviewer_name?.trim() || "an unnamed reviewer";
  const when = review ? day(review.created_at) : "";
  const outcomeText = !hasOutcome ? "None recorded. No human decision has been made."
    : extras.stage === "proposed" ? `PROPOSED — not a decision: ${OUTCOMES[extras.outcome]}. Proposed by ${who} on ${when}; it must be validated by ${extras.validator || "a certification reviewer"} before it counts.`
    : signedOff ? `${OUTCOMES[extras.outcome]} — decided and signed off by ${who} on ${when}.`
    : `${OUTCOMES[extras.outcome]} — recorded by ${who} on ${when}, not yet signed off.`;
  const criteria = input.result.criteria.map((c) => {
    const override = review?.overrides?.[c.key] ?? null;
    const final: Status = override?.status ?? c.status;
    const basis = override ? "Reviewer's reading" : signedOff ? "AI reading, accepted by the reviewer at sign-off" : "AI reading — provisional, not yet approved by a reviewer";
    return { c, override, final, basis, finding: extras.findings[c.key] ?? null };
  });
  const withheld = candidateCitations(input.result, extras).filter((x) => extras.redactions[x.key]);
  return { review, extras, hasOutcome, signedOff, approved, outcomeText, criteria, withheld };
}

export function reportBlocks(input: ReportInput, kind: ReportKind) {
  const m = reportModel(input);
  const r = input.result;
  const internal = kind === "reviewer";
  const B: Block[] = [];
  const quote = (c: AnyCitation): QuoteItem => {
    const red = !!m.extras.redactions[citationKey(c)];
    const meta = [SOURCE_CLASSES[c.sourceClass].short, c.about ? (c.about === "coach_behavior" ? "coach behaviour" : "team outcome") : "", c.stance === "contradicts" ? "points the other way" : "", red && internal ? "WITHHELD from the candidate report" : ""].filter(Boolean).join(" · ");
    return { text: red && !internal ? null : c.quote, locator: `E${c.seq} ${c.sourceName}${c.locator ? `, ${c.locator}` : ""}`, meta };
  };
  const quotes = (list: AnyCitation[], label?: string) => { if (list.length) B.push({ t: "quotes", items: list.map(quote), ...(label ? { label } : {}) }); };
  const finding = (f: { severity: keyof typeof SEVERITIES; note: string } | null) => (f ? `${SEVERITIES[f.severity]}${f.note ? ` — ${f.note}` : ""}` : "Not set by a reviewer");
  const ai = `${RECOMMENDATION_LABEL[r.provisional_recommendation.value]} — ${r.provisional_recommendation.rationale}`;
  const title = internal ? `Internal reviewer report — ${input.label}` : CANDIDATE_TITLE;
  const produced = `AI assessment version ${input.version} of ${day(input.createdAt)}${m.review ? `, with the review saved on ${day(m.review.created_at)}` : ", with no saved human review"}`;
  const readiness = input.readiness ?? EMPTY_READINESS;
  const ready = readinessSummary(readiness);
  const dev = r.development_review && r.development_review.items.length ? r.development_review : null;
  const cmp = input.previous ? compareVersions(input.previous, { version: input.version, result: r, evidenceSeqs: input.coverage.sources.filter((s) => s.read).map((s) => s.seq) }) : null;
  const waiver = m.extras.gap_waiver.trim();

  const head = () => {
    B.push({ t: "h1", text: title });
    if (internal) B.push({ t: "note", tone: "info", text: "INTERNAL — for certification reviewers only. Contains reviewer deliberation and private notes. Do not share with the candidate." });
    else if (!m.approved) B.push({ t: "note", tone: "draft", text: "DRAFT — NOT APPROVED. No certification reviewer has approved this report. Ratings marked provisional were drafted by AI and may change. Do not share it with the candidate." });
    if (ready.state === "preliminary") B.push({ t: "note", tone: "info", text: `PRELIMINARY — based on the available evidence only. ${ready.open.length} expected item${ready.open.length === 1 ? " was" : "s were"} missing, partly present or not assessed directly. A gap is not a weakness.` });
    B.push({ t: "kv", rows: [
      ["Candidate", input.candidateRef || "—"],
      ...(internal ? ([["Case", input.label], ["Material", input.dataBasis === "synthetic" ? "INVENTED EXAMPLE — not a real engagement" : "Real engagement"]] as Array<[string, string]>) : ([["Project", input.label]] as Array<[string, string]>)),
      ["Built from", produced],
      ["Evidence readiness", ready.label],
      ["Report status", internal ? (m.signedOff ? "Outcome signed off" : "No outcome signed off") : m.approved ? `Approved for the candidate by ${m.review?.reviewer_name} on ${day(m.review!.created_at)}` : "Draft — awaiting reviewer approval"],
      ...(internal ? ([["AI model", input.model], ["Rubric", input.rubricVersion], ["Thresholds", THRESHOLDS.text]] as Array<[string, string]>) : []),
    ] });
  };

  const outcome = () => {
    B.push({ t: "h2", text: internal ? "Outcome" : "Certification outcome (separate from your development review)" });
    B.push({ t: "kv", rows: [
      ["Human outcome", m.outcomeText],
      ["AI provisional reading (not a decision)", ai],
      ["AI confidence", `${r.overall_confidence.level}. ${r.overall_confidence.rationale}`],
      ...(internal && m.review ? ([["Saved review status", `${DECISIONS[m.review.decision]}${m.review.signed_off ? " · signed off" : " · not signed off"}`], ["Candidate report", m.approved ? "Approved for release by the reviewer" : "Not approved — exports carry a draft watermark"]] as Array<[string, string]>) : []),
      ...(internal ? ([["Waiver for open evidence gaps", waiver || (ready.state === "final" ? "Not needed: no evidence gap is open." : "None recorded. A final sign-off is blocked until the gaps are settled or a waiver is written.")]] as Array<[string, string]>) : []),
    ] });
    B.push({ t: "p", text: "The AI drafts the analysis and every quoted excerpt is checked word for word against its source. Only a human reviewer decides ratings and the outcome. No scores, pass marks or thresholds are used, and nothing is decided automatically." });
    B.push({ t: "p", text: `The three possible outcomes are ${OUTCOMES.certified}, ${OUTCOMES.additional_evidence} and ${OUTCOMES.not_yet_certified}. Development feedback is given to every coach, including every certified coach, so having development points does not by itself change the outcome.` });
    if (!internal && waiver && m.signedOff) B.push({ t: "p", text: "Some expected evidence was not available. The reviewer has recorded why the outcome could still be decided." });
  };

  const context = () => {
    B.push({ t: "h2", text: internal ? "Scope of this assessment and project context" : "Project context and scope" });
    const ctx = ([["Client context", input.metadata.client_context], ["Type of engagement", input.metadata.engagement_type], ["Period", input.metadata.period], ["The coach's role", input.metadata.coach_role], ["Playbooks or tools used", input.metadata.playbooks_used]] as Array<[string, string]>).filter(([, v]) => v.trim());
    if (ctx.length) B.push({ t: "kv", rows: ctx });
    B.push({ t: "p", text: r.brief.engagement_summary });
    B.push({ t: "p", label: "Scope the reviewer assessed against", text: m.extras.scope.trim() || "No scope statement has been recorded by a reviewer." });
  };

  const readinessSection = () => {
    B.push({ t: "h2", text: internal ? "Evidence readiness" : "What this review is based on" });
    B.push({ t: "kv", rows: [
      ["Readiness now", ready.label],
      ["When this AI version was run", input.coverage.readiness?.label ?? "Not recorded: this version was run before the evidence inventory existed"],
      ...(internal && readiness.updated_at ? ([["Inventory last saved", `${day(readiness.updated_at)}${readiness.updated_by ? ` by ${readiness.updated_by}` : ""}`]] as Array<[string, string]>) : []),
    ] });
    B.push({ t: "p", text: "Two things are kept apart here. Extraction says whether text could be read from a source. Completeness says whether the record itself is whole, and only a reviewer records that. Evidence that is missing, partial or not assessed directly is a gap in the record, never a weakness in the coaching." });
    if (ready.state === "not_recorded") B.push({ t: "p", text: "No list of expected evidence has been recorded for this case, so it is not known whether anything is missing." });
    else B.push({ t: "table", head: ["Expected evidence", "Date", "Status", "In the package as", "Note", ...(internal ? ["Materiality (reviewer)"] : [])],
      rows: readiness.items.map((i) => [`${ITEM_KINDS[i.kind]}: ${i.label}`, i.date || "—", ITEM_STATUSES[i.status], i.sources.length ? i.sources.map((s) => `E${s}`).join(", ") : "—", i.note || "—", ...(internal ? [i.status === "present" ? "—" : MATERIALITY[i.materiality]] : [])]) });
    if (internal) {
      B.push({ t: "h3", text: "Source inventory" });
      if (input.facts?.length) B.push({ t: "list", items: input.facts.map((f) => sourceLine(f, readiness.sources[f.evidenceId])) });
      else B.push({ t: "p", text: "No source facts were supplied to this report." });
      B.push({ t: "p", label: "Evidence read by this AI version", text: input.coverage.sources.filter((x) => x.read).map((x) => `E${x.seq}`).join(", ") || "None" });
    }
  };

  const rationale = () => {
    B.push({ t: "h2", text: "Decision rationale (internal)" });
    B.push({ t: "p", text: m.extras.rationale.trim() || "None recorded." });
    if (m.review?.reviewer_note.trim()) B.push({ t: "p", label: "Private reviewer note", text: m.review.reviewer_note.trim() });
  };

  const shows = () => {
    B.push({ t: "h2", text: "What the evidence shows" });
    B.push({ t: "p", label: r.brief.headline, text: r.brief.what_the_evidence_shows });
    B.push({ t: "p", label: "What it cannot show", text: r.brief.what_it_cannot_show });
  };

  const ratings = () => {
    B.push({ t: "h2", text: "Ratings" });
    B.push({ t: "p", text: "A rating says what the evidence shows for a criterion. How serious a finding is, is a separate judgement made only by a reviewer: a development opportunity, a point needing clarification, or a potential accreditation blocker. A weakness is not an automatic fail, and missing evidence is not a weakness." });
    B.push(internal
      ? { t: "table", head: ["Criterion", "AI reading", "AI confidence", "Reviewer override", "Final rating", "Finding (reviewer)"], rows: m.criteria.map((x) => [x.c.label, STATUS_LABEL[x.c.status], x.c.confidence, x.override ? STATUS_LABEL[x.override.status] : "None", STATUS_LABEL[x.final], x.finding ? SEVERITIES[x.finding.severity] : "Not set"]) }
      : { t: "table", head: ["Criterion", "Rating", "Basis of the rating", "Finding (reviewer)"], rows: m.criteria.map((x) => [x.c.label, STATUS_LABEL[x.final], x.basis, x.finding ? SEVERITIES[x.finding.severity] : "Not set"]) });

    B.push({ t: "h2", text: "The nine criteria in detail" });
    for (const x of m.criteria) {
      B.push({ t: "h3", text: x.c.label });
      B.push({ t: "kv", rows: internal ? [
        ["AI reading", `${STATUS_LABEL[x.c.status]}${x.c.ai_status !== x.c.status ? ` (the AI first said "${STATUS_LABEL[x.c.ai_status]}"; changed by the evidence check)` : ""}`],
        ["AI confidence", `${x.c.confidence}. ${x.c.confidence_rationale}`],
        ["Reviewer override", x.override ? `${STATUS_LABEL[x.override.status]}${x.override.note ? ` — ${x.override.note}` : ""}` : "None"],
        ["Final rating", `${STATUS_LABEL[x.final]} (${x.basis})`],
        ["Finding (reviewer)", finding(x.finding)],
      ] : [
        ["Rating", `${STATUS_LABEL[x.final]} (${x.basis})`],
        ...(x.override?.note ? ([["Reviewer's reason", x.override.note]] as Array<[string, string]>) : []),
        ["Finding (reviewer)", finding(x.finding)],
      ] });
      if (x.c.coach_behavior) B.push({ t: "p", label: "What the coach did", text: x.c.coach_behavior });
      if (x.c.team_outcome) B.push({ t: "p", label: "What the team achieved", text: x.c.team_outcome });
      if (x.c.missing_evidence) B.push({ t: "p", label: "Evidence not in the package (not a weakness)", text: x.c.missing_evidence });
      if (internal) for (const n of x.c.guard_notes) B.push({ t: "p", label: "Evidence check", text: n });
      quotes(x.c.citations.filter((q) => q.stance !== "contradicts"), "Supporting excerpts");
      quotes(x.c.citations.filter((q) => q.stance === "contradicts"), "Excerpts pointing the other way");
      if (!x.c.citations.length) B.push({ t: "p", text: "No verified excerpt supports a reading for this criterion." });
    }

    B.push({ t: "h2", text: "Observed weakness and missing evidence, kept apart" });
    const weak = m.criteria.filter((x) => x.final === "weakness_demonstrated");
    const missing = m.criteria.filter((x) => x.final === "not_assessable");
    const partial = m.criteria.filter((x) => x.final === "partly_demonstrated" && x.c.missing_evidence);
    B.push({ t: "p", label: "Weakness observed in the evidence", text: weak.length ? "" : "None." });
    if (weak.length) B.push({ t: "list", items: weak.map((x) => `${x.c.label} — severity: ${finding(x.finding)}`) });
    B.push({ t: "p", label: "Not assessable because evidence is missing", text: missing.length ? "" : "None. Every criterion had some assessable evidence." });
    if (missing.length) B.push({ t: "list", items: missing.map((x) => `${x.c.label}: ${x.c.missing_evidence || "nothing in the package bears on this."}`) });
    if (partial.length) { B.push({ t: "p", label: "Partly demonstrated, with evidence still missing", text: "" }); B.push({ t: "list", items: partial.map((x) => `${x.c.label}: ${x.c.missing_evidence}`) }); }

    if (r.contradictions.length) {
      B.push({ t: "h2", text: "Evidence pointing in different directions" });
      for (const c of r.contradictions) { B.push({ t: "p", text: c.description }); quotes(c.citations); }
    }
  };

  const comparison = () => {
    if (!cmp) return;
    const seqs = (list: number[]) => (list.length ? list.map((x) => `E${x}`).join(", ") : "None");
    B.push({ t: "h2", text: `Changes from AI version ${cmp.from} to version ${cmp.to}` });
    B.push({ t: "p", text: "Both versions are kept in full and neither replaces the other. A change between versions shows what different evidence, or a different reading of it, produced. It is not itself evidence about the coach." });
    B.push({ t: "kv", rows: [
      ["Sources newly read", seqs(cmp.sourcesAdded)], ["Sources no longer read", seqs(cmp.sourcesDropped)],
      ["AI provisional reading", cmp.recommendation.from === cmp.recommendation.to ? `${RECOMMENDATION_LABEL[cmp.recommendation.to]} (unchanged)` : `${RECOMMENDATION_LABEL[cmp.recommendation.from]} → ${RECOMMENDATION_LABEL[cmp.recommendation.to]}`],
      ["AI overall confidence", cmp.confidence.from === cmp.confidence.to ? `${cmp.confidence.to} (unchanged)` : `${cmp.confidence.from} → ${cmp.confidence.to}`],
      ["Ratings changed", `${cmp.ratingChanges} of ${cmp.criteria.length}`], ["Confidence changed", `${cmp.confidenceChanges} of ${cmp.criteria.length}`],
    ] });
    B.push({ t: "table", head: ["Criterion", "Rating", "Confidence", "Excerpts kept", "New excerpts", "No longer cited", "New excerpts from newly added sources"],
      rows: cmp.criteria.map((c) => [c.label, ratingMove(c), c.confidenceChanged ? `${c.fromConfidence} → ${c.toConfidence}` : `${c.toConfidence} (unchanged)`, String(c.kept), String(c.added.length), String(c.removed.length), seqs(c.newSources)]) });
    for (const c of cmp.criteria.filter((x) => x.changed || x.confidenceChanged)) {
      B.push({ t: "h3", text: `${c.label}: ${ratingMove(c)}` });
      quotes(c.added, `Cited in version ${cmp.to} only`);
      quotes(c.removed, `Cited in version ${cmp.from} only`);
    }
  };

  const edited = developmentFromEdit(m.extras.development_edit);
  const editedBy = m.extras.development_edit?.edited_by || m.review?.reviewer_name || "a reviewer";
  const renderDev = (d: DevelopmentReview, heading: string, intro: string) => {
    B.push({ t: "h2", text: heading });
    B.push({ t: "p", text: intro });
    const opening = d.opening.replace(CANDIDATE_TITLE, "").trim(); // the AI sometimes repeats the report title
    if (opening) B.push({ t: "p", label: "What stood out", text: opening });
    for (const it of d.items) {
      B.push({ t: "h3", text: `${DEV_KINDS[it.kind]}: ${it.title}` });
      B.push({ t: "kv", rows: [["How often", `${DEV_PATTERNS[it.pattern]}${it.self_report_only ? " · rests on your own account only; no session record shows it" : ""}`]] });
      if (it.what_stood_out.trim()) B.push({ t: "p", label: "What stood out", text: it.what_stood_out.trim() });
      B.push({ t: "p", label: "A moment from your engagement", text: it.moment.trim() });
      quotes(it.citations);
      if (it.counterexamples.length) { B.push({ t: "p", label: "A moment that points the other way", text: it.counterexample_note.trim() }); quotes(it.counterexamples); }
      if (it.for_your_consideration.trim()) B.push({ t: "p", label: "For your consideration", text: it.for_your_consideration.trim() });
      if (it.something_to_try.trim()) B.push({ t: "p", label: "Something to try", text: it.something_to_try.trim() });
      if (it.keep_going.trim()) B.push({ t: "p", label: "Keep going", text: it.keep_going.trim() });
    }
    if (d.closing.trim()) B.push({ t: "p", label: "Looking ahead", text: d.closing.trim() });
  };
  const development = () => {
    const forCandidate = "This part is about your growth as a coach, and it is separate from the certification outcome further down. Every coach receives it, including every certified coach. Each point comes from real moments in your engagement, quoted word for word with their source.";
    if (internal) {
      if (dev) renderDev(dev, "Development review (as drafted for the candidate)", "Drafted by the AI and kept exactly as produced. Every point below kept at least one quote that was found word for word in the sources; points without one were removed. It is separate from the certification outcome.");
      if (edited) renderDev(edited, "Development review as edited for the candidate", `Grouped and edited by ${editedBy} from the AI draft above, which is unchanged. This is the version the candidate report shows. Every quote was checked word for word against the stored evidence when it was saved. It changes no rating and is not a decision.`);
    } else if (edited ?? dev) renderDev((edited ?? dev)!, "Your development review", forCandidate);
    // The earlier, shorter lists. Always in the internal report; in the candidate report only when
    // this version has no development review, and then only points that kept a verified quote.
    if (!internal && (edited ?? dev)) return;
    const growth = r.growth_feedback.filter((g) => internal || g.citations.length > 0);
    if (r.strengths.length) {
      B.push({ t: "h2", text: "Strengths" });
      for (const s of r.strengths) { B.push({ t: "p", text: s.text }); quotes(s.citations); }
    }
    if (growth.length) {
      B.push({ t: "h2", text: "Development priorities" });
      for (const g of growth) { B.push({ t: "p", text: g.observation }); B.push({ t: "p", label: "Next time", text: g.suggestion }); quotes(g.citations); }
    }
  };

  const tail = () => {
    B.push({ t: "h2", text: m.approved ? "Feedback from your reviewer" : internal ? "Feedback for the candidate (as saved)" : "Feedback (draft, not yet approved by a reviewer)" });
    B.push({ t: "p", text: (m.review?.candidate_feedback ?? r.candidate_feedback_draft).trim() || "No feedback text has been saved." });
    B.push({ t: "h2", text: "Next steps" });
    B.push({ t: "p", text: m.extras.next_steps.trim() || "No next steps have been recorded by a reviewer." });
    if (m.review?.evidence_request.trim() && (internal || m.extras.outcome === "additional_evidence")) B.push({ t: "p", label: "Evidence requested", text: m.review.evidence_request.trim() });

    if (internal) {
      const res = (m.review?.flag_resolutions ?? {}) as Record<string, { resolution: string }>;
      if (r.flags.length) { B.push({ t: "h2", text: "Review checklist" }); B.push({ t: "list", items: r.flags.map((f) => `${res[f.id] ? `[${res[f.id]!.resolution}]` : "[open]"} ${f.text}`) }); }
      B.push({ t: "h2", text: "Excerpts withheld from the candidate report" });
      B.push(m.withheld.length ? { t: "list", items: m.withheld.map((x) => `"${x.citation.quote}" — E${x.citation.seq} ${x.citation.sourceName}${x.citation.locator ? `, ${x.citation.locator}` : ""} (${x.where})`) } : { t: "p", text: "None. The candidate report shows every verified excerpt." });
    }

    B.push({ t: "h2", text: "Evidence considered" });
    const sources = input.coverage.sources.filter((s) => internal || (s.read && !isBenchmark({ source_class: s.sourceClass })));
    B.push({ t: "list", items: sources.map((s) => `E${s.seq} ${s.name} — ${SOURCE_CLASSES[s.sourceClass].short} — ${s.reason}`) });
    if (input.guardReport) B.push({ t: "p", text: `${input.guardReport.citations_verified} of ${input.guardReport.citations_checked} AI excerpts were found word for word in the sources${input.guardReport.citations_dropped ? `; ${input.guardReport.citations_dropped} could not be found and were removed` : ""}.` });

    B.push({ t: "h2", text: "Administrative completion (separate from competence)" });
    B.push({ t: "list", items: adminSummary(input.admin).filter((line) => internal || !line.startsWith("Note:")) });

    B.push({ t: "h2", text: "About this report" });
    B.push({ t: "list", items: internal ? [
      `Built from ${produced}.`,
      "The candidate report shows the same final ratings, findings, outcome, development review and excerpts. It leaves out only this report's decision rationale, waiver text, private note, review checklist, version comparison, source inventory, AI model details and any benchmark, and replaces withheld excerpts with their source and position.",
    ] : [
      `Built from ${produced}. The ratings, findings and outcome are the same as in the reviewers' internal record.`,
      "Left out: reviewers' private notes and internal deliberation, the internal review checklist, and links to private source files.",
      ...(edited ? [`The development review was grouped and edited by ${editedBy} from the AI's draft. Its quotes were checked word for word against the evidence when it was saved, and it changes no rating.`] : []),
      m.withheld.length ? `${m.withheld.length} excerpt${m.withheld.length === 1 ? " is" : "s are"} withheld as client-sensitive. Each still shows its source and position, and the reading it supports is unchanged.` : "No excerpt has been withheld.",
    ] });
  };

  if (internal) { head(); outcome(); context(); readinessSection(); rationale(); shows(); ratings(); comparison(); development(); tail(); }
  else { head(); context(); readinessSection(); development(); outcome(); shows(); ratings(); tail(); }

  // The AI sometimes names a criterion by its internal key; show the criterion's name instead.
  const plain = (text: string) => ENGAGEMENT_CRITERIA.reduce((t, c) => t.split(c.key).join(c.label), text);
  const blocks = B.map((b): Block => b.t === "p" ? { ...b, text: plain(b.text) } : b.t === "kv" ? { ...b, rows: b.rows.map(([k, v]): [string, string] => [k, plain(v)]) } : b.t === "list" ? { ...b, items: b.items.map(plain) } : b);
  return { title, blocks, draft: !internal && !m.approved, model: m, readiness: ready, comparison: cmp };
}

export function blocksToMarkdown(blocks: Block[]) {
  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s*\n+\s*/g, " ");
  const L: string[] = [];
  for (const b of blocks) {
    if (b.t === "h1") L.push(`# ${b.text}`, "");
    else if (b.t === "h2") L.push(`## ${b.text}`, "");
    else if (b.t === "h3") L.push(`### ${b.text}`, "");
    else if (b.t === "p") L.push(`${b.label ? `**${b.label}**${b.text ? ": " : ""}` : ""}${b.text}`, "");
    else if (b.t === "note") L.push(`> **${b.text}**`, "");
    else if (b.t === "kv") L.push(...b.rows.map(([k, v]) => `- **${k}:** ${v}`), "");
    else if (b.t === "table") L.push(`| ${b.head.map(cell).join(" | ")} |`, `| ${b.head.map(() => "---").join(" | ")} |`, ...b.rows.map((row) => `| ${row.map(cell).join(" | ")} |`), "");
    else if (b.t === "list") L.push(...b.items.map((i) => `- ${i}`), "");
    else L.push(...(b.label ? [`*${b.label}*`] : []), ...b.items.map((q) => `- ${q.text === null ? WITHHELD_TEXT : `"${q.text}"`} — ${q.locator}${q.meta ? ` (${q.meta})` : ""}`), "");
  }
  return L.join("\n").trimEnd() + "\n";
}
