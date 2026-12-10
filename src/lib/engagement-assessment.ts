// Real Engagement Assessment — pure domain rules: evidence assembly, the AI output contract,
// deterministic guards applied to every AI result, reviewer flags and exports.
// No scores, weights or thresholds live here; see engagement-rubric.ts.
import { z } from "zod";
import { CRITERION_KEYS, ENGAGEMENT_CRITERIA, RUBRIC_VERSION, THRESHOLDS, contentHash, criterionLabel, type CriterionKey } from "./engagement-rubric";
import type { Segment } from "./engagement-extract";

// ── Source classes: who is speaking, and how directly it shows coach behaviour ─────────────
export const SOURCE_CLASSES = {
  session_record: { label: "Session record (transcript or meeting notes)", basis: "observed", short: "Observed record" },
  correspondence: { label: "Emails or messages from the engagement", basis: "observed", short: "Observed record" },
  client_feedback: { label: "Client feedback", basis: "client", short: "Client account" },
  coach_self_report: { label: "The coach's own account or reflection", basis: "self_report", short: "Coach self-report" },
  team_artifact: { label: "Deliverable or team artifact (canvas, deck, report)", basis: "artifact", short: "Deliverable" },
  other: { label: "Other / not sure", basis: "unclassified", short: "Unclassified" },
  // Kept beside the case for a human to compare with; assembleEvidence never passes it to the AI.
  benchmark_reference: { label: "Earlier assessment kept as a benchmark (never read by the AI)", basis: "benchmark", short: "Benchmark — kept from the AI" },
} as const;
export type SourceClass = keyof typeof SOURCE_CLASSES;
export type Basis = (typeof SOURCE_CLASSES)[SourceClass]["basis"];
export const SOURCE_CLASS_KEYS = Object.keys(SOURCE_CLASSES) as SourceClass[];
export const isBenchmark = (r: { source_class: string }) => r.source_class === "benchmark_reference";

export type EvidenceRow = {
  id: string; seq: number; name: string; kind: string; source_class: SourceClass; format: string;
  extraction_status: string; extraction_note?: string; truncated?: boolean; segments: Segment[];
  excluded_at: string | null; parent_id: string | null; created_at?: string;
};

export const INPUT_BUDGET_CHARS = 200_000;
export const segmentId = (seq: number, n: number) => `E${seq}.${n}`;
export type IndexedSegment = { id: string; evidenceId: string; seq: number; name: string; sourceClass: SourceClass; locator: string; text: string };
export type CoverageSource = { evidenceId: string; seq: number; name: string; sourceClass: SourceClass; read: boolean; segmentsTotal: number; segmentsIncluded: number; charsIncluded: number; reason: string };
/** `readiness` is a snapshot of the evidence inventory at the moment a version was run. */
export type Coverage = { sources: CoverageSource[]; totalChars: number; budget: number; truncated: boolean; readiness?: { state: string; label: string; gaps: string[] } };

/** Build the bounded model input and an index used to verify every citation afterwards. */
export function assembleEvidence(rows: EvidenceRow[], budget = INPUT_BUDGET_CHARS) {
  const ordered = [...rows].sort((a, b) => a.seq - b.seq);
  const readable = ordered.filter((r) => !isBenchmark(r) && !r.excluded_at && r.extraction_status === "extracted" && r.segments.length > 0);
  const sizes = new Map(readable.map((r) => [r.id, r.segments.reduce((a, s) => a + s.text.length, 0)]));
  const total = Array.from(sizes.values()).reduce((a, b) => a + b, 0);
  const index = new Map<string, IndexedSegment>();
  const sources: CoverageSource[] = [];
  const blocks: string[] = [];
  let used = 0;
  for (const r of ordered) {
    const base = { evidenceId: r.id, seq: r.seq, name: r.name, sourceClass: r.source_class, segmentsTotal: r.segments.length };
    if (r.excluded_at) { sources.push({ ...base, read: false, segmentsIncluded: 0, charsIncluded: 0, reason: "Excluded by a reviewer" }); continue; }
    if (isBenchmark(r)) { sources.push({ ...base, read: false, segmentsIncluded: 0, charsIncluded: 0, reason: "Not read: benchmark kept apart so the AI reading stays independent" }); continue; }
    if (r.extraction_status === "container") continue;
    if (r.extraction_status !== "extracted" || !r.segments.length) {
      sources.push({ ...base, read: false, segmentsIncluded: 0, charsIncluded: 0, reason: r.extraction_status === "needs_text" ? "Not read: no text extracted (image or scan)" : r.extraction_status === "unsupported" ? "Not read: unsupported file type" : "Not read: the file could not be opened" });
      continue;
    }
    const size = sizes.get(r.id)!;
    const quota = total <= budget ? size : Math.max(2000, Math.floor((budget * size) / total));
    const lines: string[] = [];
    let chars = 0, included = 0;
    for (const s of r.segments) {
      if (chars + s.text.length > quota && included > 0) break;
      const id = segmentId(r.seq, s.n);
      index.set(id, { id, evidenceId: r.id, seq: r.seq, name: r.name, sourceClass: r.source_class, locator: s.locator, text: s.text });
      lines.push(`[${id} | ${s.locator || "whole source"}]\n${s.text}`);
      chars += s.text.length; included++;
    }
    used += chars;
    const partial = included < r.segments.length || !!r.truncated;
    sources.push({ ...base, read: true, segmentsIncluded: included, charsIncluded: chars, reason: partial ? "Partly read: the source is longer than the reading limit" : "Read in full" });
    blocks.push(`=== SOURCE E${r.seq} | name: ${JSON.stringify(r.name)} | type: ${r.source_class} (${SOURCE_CLASSES[r.source_class].short}) ===\n${lines.join("\n\n")}`);
  }
  const coverage: Coverage = { sources, totalChars: used, budget, truncated: sources.some((s) => s.read && s.reason.startsWith("Partly")) };
  return { text: blocks.join("\n\n"), index, coverage, readableCount: readable.length };
}

// ── AI output contract ─────────────────────────────────────────────────────────────────────
export const STATUSES = ["demonstrated", "partly_demonstrated", "weakness_demonstrated", "not_assessable"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<Status, string> = {
  demonstrated: "Demonstrated",
  partly_demonstrated: "Partly demonstrated",
  weakness_demonstrated: "Weakness shown in evidence",
  not_assessable: "Not assessable — evidence missing",
};
export const RECOMMENDATIONS = ["evidence_supports_competence", "mixed_reviewer_judgment_needed", "more_evidence_needed", "concerns_evidenced"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export const RECOMMENDATION_LABEL: Record<Recommendation, string> = {
  evidence_supports_competence: "Evidence appears to support competence",
  mixed_reviewer_judgment_needed: "Mixed — needs reviewer judgment",
  more_evidence_needed: "More evidence needed before judging",
  concerns_evidenced: "Concerns shown in the evidence",
};
const LEVELS = ["low", "medium", "high"] as const;
export type Level = (typeof LEVELS)[number];

const cite = z.object({ segment_id: z.string(), quote: z.string() });
// The candidate-facing development review. Every item must rest on a verified quote; see applyGuards.
export const DEV_KINDS = { strength: "A strength to keep", opportunity: "An opportunity to grow" } as const;
export const DEV_PATTERNS = { repeated: "Seen more than once", isolated: "Seen once in the evidence" } as const;
const devItem = z.object({
  kind: z.enum(["strength", "opportunity"]), title: z.string(), pattern: z.enum(["repeated", "isolated"]), what_stood_out: z.string(), moment: z.string(),
  citations: z.array(cite), counterexamples: z.array(cite), counterexample_note: z.string(), for_your_consideration: z.string(), something_to_try: z.string(), keep_going: z.string(),
});
const devReview = z.object({ opening: z.string(), items: z.array(devItem), closing: z.string() });
const critCite = cite.extend({ about: z.enum(["coach_behavior", "team_outcome"]), stance: z.enum(["supports", "contradicts"]) });
export const rawAssessmentSchema = z.object({
  brief: z.object({ headline: z.string(), engagement_summary: z.string(), what_the_evidence_shows: z.string(), what_it_cannot_show: z.string() }),
  criteria: z.array(z.object({
    key: z.string(), status: z.enum(STATUSES), coach_behavior: z.string(), team_outcome: z.string(), missing_evidence: z.string(),
    confidence: z.enum(LEVELS), confidence_rationale: z.string(), citations: z.array(critCite),
  })),
  contradictions: z.array(z.object({ description: z.string(), criterion_keys: z.array(z.string()), citations: z.array(cite) })),
  strengths: z.array(z.object({ text: z.string(), citations: z.array(cite) })),
  growth_feedback: z.array(z.object({ observation: z.string(), suggestion: z.string(), citations: z.array(cite) })),
  follow_up_questions: z.array(z.object({ question: z.string(), criterion_key: z.string(), reason: z.string() })),
  provisional_recommendation: z.object({ value: z.enum(RECOMMENDATIONS), rationale: z.string() }),
  overall_confidence: z.object({ level: z.enum(LEVELS), rationale: z.string() }),
  candidate_feedback_draft: z.string(),
  // Optional when reading: versions produced before the development review existed don't have it.
  development_review: devReview.optional(),
});
export type RawAssessment = z.infer<typeof rawAssessmentSchema>;

/** Strict JSON schema sent to the model (every property required, no extras). */
export function assessmentJsonSchema() {
  const str = { type: "string" } as const;
  const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
  const arr = (items: unknown) => ({ type: "array", items });
  const en = (values: readonly string[]) => ({ type: "string", enum: [...values] });
  const c = obj({ segment_id: str, quote: str });
  return obj({
    brief: obj({ headline: str, engagement_summary: str, what_the_evidence_shows: str, what_it_cannot_show: str }),
    criteria: arr(obj({ key: en(CRITERION_KEYS), status: en(STATUSES), coach_behavior: str, team_outcome: str, missing_evidence: str, confidence: en(LEVELS), confidence_rationale: str,
      citations: arr(obj({ segment_id: str, quote: str, about: en(["coach_behavior", "team_outcome"]), stance: en(["supports", "contradicts"]) })) })),
    contradictions: arr(obj({ description: str, criterion_keys: arr(en(CRITERION_KEYS)), citations: arr(c) })),
    strengths: arr(obj({ text: str, citations: arr(c) })),
    growth_feedback: arr(obj({ observation: str, suggestion: str, citations: arr(c) })),
    follow_up_questions: arr(obj({ question: str, criterion_key: en(CRITERION_KEYS), reason: str })),
    provisional_recommendation: obj({ value: en(RECOMMENDATIONS), rationale: str }),
    overall_confidence: obj({ level: en(LEVELS), rationale: str }),
    candidate_feedback_draft: str,
    development_review: obj({ opening: str, closing: str, items: arr(obj({ kind: en(["strength", "opportunity"]), title: str, pattern: en(["repeated", "isolated"]), what_stood_out: str, moment: str,
      citations: arr(c), counterexamples: arr(c), counterexample_note: str, for_your_consideration: str, something_to_try: str, keep_going: str })) }),
  });
}

// ── Guards ─────────────────────────────────────────────────────────────────────────────────
export type Citation = { segment_id: string; quote: string; evidenceId: string; seq: number; sourceName: string; sourceClass: SourceClass; locator: string };
export type CriterionCitation = Citation & { about: "coach_behavior" | "team_outcome"; stance: "supports" | "contradicts" };
export type GuardedCriterion = {
  key: CriterionKey; label: string; status: Status; ai_status: Status; coach_behavior: string; team_outcome: string; missing_evidence: string;
  confidence: Level; confidence_rationale: string; citations: CriterionCitation[]; bases: Basis[]; guard_notes: string[];
};
export type FlagKind = "weakness" | "low_confidence" | "self_report_only" | "unclassified_source" | "no_verified_quote" | "artifact_only" | "quotes_dropped" | "contradiction" | "conflicting_quote" | "not_returned" | "recommendation_adjusted" | "development_unanchored";
export type Flag = { id: string; kind: FlagKind; criterionKey: CriterionKey | null; text: string };
export type DevelopmentItem = { kind: "strength" | "opportunity"; title: string; pattern: "repeated" | "isolated"; what_stood_out: string; moment: string; citations: Citation[]; counterexamples: Citation[]; counterexample_note: string; for_your_consideration: string; something_to_try: string; keep_going: string; self_report_only: boolean };
export type DevelopmentReview = { opening: string; items: DevelopmentItem[]; closing: string };
export type GuardedAssessment = {
  brief: RawAssessment["brief"]; criteria: GuardedCriterion[];
  contradictions: Array<{ description: string; criterion_keys: CriterionKey[]; citations: Citation[] }>;
  strengths: Array<{ text: string; citations: Citation[] }>;
  growth_feedback: Array<{ observation: string; suggestion: string; citations: Citation[] }>;
  follow_up_questions: Array<{ question: string; criterion_key: CriterionKey; reason: string }>;
  provisional_recommendation: { value: Recommendation; ai_value: Recommendation; rationale: string };
  overall_confidence: { level: Level; rationale: string };
  candidate_feedback_draft: string;
  development_review?: DevelopmentReview;
  flags: Flag[];
};
export type GuardReport = { citations_checked: number; citations_verified: number; citations_dropped: number; downgraded: string[]; recommendation_adjusted: boolean };

export const normalizeQuote = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u201a\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2010-\u2015]/g, "-").replace(/\u2026/g, "...").replace(/\s+/g, " ").trim().replace(/^[."'\s]+|[."'\s]+$/g, "");
export const MIN_QUOTE = 12, MAX_QUOTE = 320;

/** A citation counts only if its quote is really in the passage it points to. */
export function verifyCitation(c: { segment_id: string; quote: string }, index: Map<string, IndexedSegment>): Citation | null {
  const seg = index.get(c.segment_id.trim().replace(/^\[|\]$/g, ""));
  const q = normalizeQuote(c.quote);
  if (!seg || q.length < MIN_QUOTE || q.length > MAX_QUOTE || !normalizeQuote(seg.text).includes(q)) return null;
  return { segment_id: seg.id, quote: c.quote.trim(), evidenceId: seg.evidenceId, seq: seg.seq, sourceName: seg.name, sourceClass: seg.sourceClass, locator: seg.locator };
}

const isKey = (k: string): k is CriterionKey => (CRITERION_KEYS as string[]).includes(k);

export function applyGuards(input: unknown, index: Map<string, IndexedSegment>): { result: GuardedAssessment; report: GuardReport } {
  const raw = rawAssessmentSchema.parse(input);
  const report: GuardReport = { citations_checked: 0, citations_verified: 0, citations_dropped: 0, downgraded: [], recommendation_adjusted: false };
  const flags: Flag[] = [];
  const flag = (kind: FlagKind, key: CriterionKey | null, text: string, suffix = "") => flags.push({ id: `${kind}:${key ?? "case"}${suffix}`, kind, criterionKey: key, text });
  const check = <T extends { segment_id: string; quote: string }>(list: T[]) => {
    const kept: Array<Citation & Omit<T, "segment_id" | "quote">> = [];
    let dropped = 0;
    for (const c of list) {
      report.citations_checked++;
      const v = verifyCitation(c, index);
      if (v) { report.citations_verified++; kept.push({ ...c, ...v }); } else { report.citations_dropped++; dropped++; }
    }
    return { kept, dropped };
  };

  const criteria: GuardedCriterion[] = ENGAGEMENT_CRITERIA.map(({ key, label }) => {
    const r = raw.criteria.find((c) => c.key === key);
    if (!r) {
      flag("not_returned", key, "The AI returned nothing for this criterion. Treat it as not assessed.");
      return { key, label, status: "not_assessable", ai_status: "not_assessable", coach_behavior: "", team_outcome: "", missing_evidence: "The AI did not return an analysis for this criterion.", confidence: "low", confidence_rationale: "No analysis returned.", citations: [], bases: [], guard_notes: [] };
    }
    const { kept, dropped } = check(r.citations);
    const citations = kept as CriterionCitation[];
    const coach = citations.filter((c) => c.about === "coach_behavior" && c.stance === "supports");
    const bases = Array.from(new Set(coach.map((c) => SOURCE_CLASSES[c.sourceClass].basis)));
    let status: Status = r.status, confidence: Level = r.confidence;
    const notes: string[] = [];
    if (dropped) { notes.push(`${dropped} quote${dropped === 1 ? "" : "s"} could not be found in the cited passage and ${dropped === 1 ? "was" : "were"} removed.`); flag("quotes_dropped", key, `${dropped} AI quote${dropped === 1 ? "" : "s"} could not be verified against the sources and ${dropped === 1 ? "was" : "were"} removed.`); }
    if (status !== "not_assessable") {
      const direct = bases.filter((b) => b !== "artifact");
      if (!citations.length) {
        status = "not_assessable"; confidence = "low"; report.downgraded.push(key);
        notes.push("Changed to not assessable: no quote could be verified against the sources.");
        flag("no_verified_quote", key, `The AI rated this "${STATUS_LABEL[r.status]}" but no supporting quote could be verified, so it is treated as not assessable.`);
      } else if (!direct.length) {
        status = "not_assessable"; confidence = "low"; report.downgraded.push(key);
        notes.push("Changed to not assessable: only deliverables were cited for the coach's behaviour. A finished artifact shows what the team produced, not what the coach asked or held back.");
        flag("artifact_only", key, `The AI rated this "${STATUS_LABEL[r.status]}" from deliverables alone. Deliverables don't show the coach's questions or restraint, so it is treated as not assessable.`);
      } else {
        if (direct.every((b) => b === "self_report")) { confidence = "low"; notes.push("Rests on the coach's own account only; nothing observed or from the client corroborates it."); flag("self_report_only", key, "Rests only on the coach's own account. No session record or client account corroborates it."); }
        else if (direct.every((b) => b === "unclassified" || b === "self_report")) { confidence = "low"; flag("unclassified_source", key, "The supporting sources have no source type, so it is unclear whether this was observed or self-reported."); }
        if (status === "weakness_demonstrated") flag("weakness", key, "The evidence shows a weakness here. Confirm it is a real weakness and not just missing evidence.");
        if (citations.some((c) => c.stance === "contradicts")) flag("conflicting_quote", key, "Some quoted evidence points the other way for this criterion.");
        if (confidence === "low" && !flags.some((f) => f.criterionKey === key && (f.kind === "self_report_only" || f.kind === "unclassified_source"))) flag("low_confidence", key, "The AI has low confidence in this reading.");
      }
    }
    return { key, label, status, ai_status: r.status, coach_behavior: r.coach_behavior, team_outcome: r.team_outcome, missing_evidence: r.missing_evidence, confidence, confidence_rationale: r.confidence_rationale, citations, bases, guard_notes: notes };
  });

  const contradictions = raw.contradictions.map((c, i) => {
    const keys = c.criterion_keys.filter(isKey);
    flag("contradiction", keys[0] ?? null, `Sources disagree: ${c.description}`, `:${i}`);
    return { description: c.description, criterion_keys: keys, citations: check(c.citations).kept as Citation[] };
  });
  const strengths = raw.strengths.map((s) => ({ text: s.text, citations: check(s.citations).kept as Citation[] })).filter((s) => s.citations.length > 0);
  const growth_feedback = raw.growth_feedback.map((g) => ({ observation: g.observation, suggestion: g.suggestion, citations: check(g.citations).kept as Citation[] }));
  const follow_up_questions = raw.follow_up_questions.filter((q) => isKey(q.criterion_key)).map((q) => ({ ...q, criterion_key: q.criterion_key as CriterionKey }));

  // Development review: an item survives only if a quote for its moment is really in the sources.
  // "Repeated" needs verified quotes from at least two different passages; otherwise it is one moment.
  let development_review: DevelopmentReview | undefined;
  if (raw.development_review) {
    let unanchored = 0, narrowed = 0;
    const items: DevelopmentItem[] = [];
    for (const it of raw.development_review.items) {
      const citations = check(it.citations).kept as Citation[];
      if (!citations.length) { unanchored++; continue; }
      const counterexamples = check(it.counterexamples).kept as Citation[];
      const repeated = it.pattern === "repeated" && new Set(citations.map((c) => c.segment_id)).size >= 2;
      if (it.pattern === "repeated" && !repeated) narrowed++;
      items.push({ ...it, citations, counterexamples, counterexample_note: counterexamples.length ? it.counterexample_note : "", pattern: repeated ? "repeated" : "isolated", self_report_only: citations.every((c) => SOURCE_CLASSES[c.sourceClass].basis === "self_report") });
    }
    if (unanchored) flag("development_unanchored", null, `${unanchored} development point${unanchored === 1 ? "" : "s"} drafted by the AI had no quote that could be found in the sources and ${unanchored === 1 ? "was" : "were"} removed.`);
    if (narrowed) flag("development_unanchored", null, `${narrowed} development point${narrowed === 1 ? " was" : "s were"} described as repeated but only one passage could be verified, so ${narrowed === 1 ? "it is" : "they are"} shown as seen once.`, ":pattern");
    development_review = { opening: raw.development_review.opening, items, closing: raw.development_review.closing };
  }

  // Logical consistency only — no numeric threshold is applied anywhere.
  let value: Recommendation = raw.provisional_recommendation.value;
  if (criteria.every((c) => c.status === "not_assessable")) value = "more_evidence_needed";
  else if (value === "evidence_supports_competence" && (report.downgraded.length > 0 || criteria.some((c) => c.status === "weakness_demonstrated"))) value = "mixed_reviewer_judgment_needed";
  if (value !== raw.provisional_recommendation.value) { report.recommendation_adjusted = true; flag("recommendation_adjusted", null, `The AI suggested "${RECOMMENDATION_LABEL[raw.provisional_recommendation.value]}". After checking its quotes this was changed to "${RECOMMENDATION_LABEL[value]}".`); }

  return { report, result: { brief: raw.brief, criteria, contradictions, strengths, growth_feedback, follow_up_questions, provisional_recommendation: { value, ai_value: raw.provisional_recommendation.value, rationale: raw.provisional_recommendation.rationale }, overall_confidence: raw.overall_confidence, candidate_feedback_draft: raw.candidate_feedback_draft, ...(development_review ? { development_review } : {}), flags } };
}

// ── Access to the external model ───────────────────────────────────────────────────────────
export const AUTHORIZATION_STATEMENT = {
  synthetic: "I confirm this case contains only invented example material: no real candidate, client, organisation or engagement content. I authorise sending it to the external AI model used by Coach Compass.",
  real: "I confirm the candidate and the client have consented to this material being processed by an external AI model for assessment, and that I am authorised to submit it.",
} as const;
export type AiGate = { allowed: boolean; reason: string };
/** Fail closed: every condition must be positively met before any evidence leaves the app. */
export function aiGate(input: { dataBasis: string; authorizations: Array<{ basis: string }>; hasKey: boolean; realDataAuthorized: boolean }): AiGate {
  if (input.dataBasis !== "synthetic" && input.dataBasis !== "real") return { allowed: false, reason: "This case has no recognised data basis." };
  if (!input.authorizations.some((a) => a.basis === input.dataBasis)) return { allowed: false, reason: "Record the data-handling confirmation for this case first." };
  if (input.dataBasis === "real" && !input.realDataAuthorized) return { allowed: false, reason: "AI processing of real engagement material has not been authorised for Coach Compass. You can still store evidence and review it by hand. Only invented example cases can be assessed by AI." };
  if (!input.hasKey) return { allowed: false, reason: "The AI service is not configured, so no assessment can be generated." };
  return { allowed: true, reason: "" };
}

// ── Human review ───────────────────────────────────────────────────────────────────────────
export const DECISIONS = { in_progress: "Review in progress", approve: "Approve the assessment", revise: "Assessment needs revision", request_evidence: "Request more evidence" } as const;
export type Decision = keyof typeof DECISIONS;
export const overrideSchema = z.object({ status: z.enum(STATUSES), note: z.string().trim().max(2000) }).strict();

// ── Reviewer-authored report details: outcome, finding severity, scope, redactions ─────────
// Human-entered only. A rating says what the evidence shows; severity is a separate judgement
// that only a reviewer makes. Nothing here is computed, and no outcome is ever set automatically.
export const OUTCOMES = { undecided: "No outcome recorded yet", certified: "Certified Strategyzer Coach", certified_with_priorities: "Certified Strategyzer Coach (with development priorities)", additional_evidence: "Additional evidence required", not_yet_certified: "Further development before certification" } as const;
/** Offered to reviewers. "With development priorities" is kept only so earlier saved reviews still read correctly: every certified coach now receives development feedback. */
export const OUTCOME_CHOICES: Outcome[] = ["undecided", "certified", "additional_evidence", "not_yet_certified"];
export type Outcome = keyof typeof OUTCOMES;
export const OUTCOME_KEYS = Object.keys(OUTCOMES) as [Outcome, ...Outcome[]];
export const SEVERITIES = { development_opportunity: "Development opportunity", clarification_needed: "Clarification needed", potential_blocker: "Potential accreditation blocker" } as const;
export type Severity = keyof typeof SEVERITIES;
export const SEVERITY_KEYS = Object.keys(SEVERITIES) as [Severity, ...Severity[]];
// A reviewer's edited version of the AI's development review, for the candidate report only. The AI
// result is never changed. Quotes are re-verified against the stored evidence on every save.
const editCite = z.object({ segment_id: z.string().trim().min(1).max(40), quote: z.string().trim().min(1).max(400), evidenceId: z.string().optional(), seq: z.number().optional(), sourceName: z.string().optional(), sourceClass: z.string().optional(), locator: z.string().optional() }).strict();
const editItem = z.object({
  kind: z.enum(["strength", "opportunity"]), title: z.string().trim().max(200), pattern: z.enum(["repeated", "isolated"]), what_stood_out: z.string().max(2000), moment: z.string().max(3000),
  citations: z.array(editCite).max(8), counterexamples: z.array(editCite).max(8), counterexample_note: z.string().max(1500), for_your_consideration: z.string().max(1500), something_to_try: z.string().max(2500), keep_going: z.string().max(1000),
}).strict();
export const developmentEditSchema = z.object({ opening: z.string().max(3000), closing: z.string().max(3000), items: z.array(editItem).max(12), edited_by: z.string().trim().max(160) }).strict();
export type DevelopmentEdit = z.infer<typeof developmentEditSchema>;
export type DevelopmentEditItem = DevelopmentEdit["items"][number];
/** Checks an edited development review against the evidence index and fills in each quote's source. */
export function checkDevelopmentEdit(edit: DevelopmentEdit, index: Map<string, IndexedSegment>): { problems: string[]; resolved: DevelopmentEdit } {
  const problems: string[] = [];
  const resolve = (list: DevelopmentEditItem["citations"], where: string) => list.map((c) => {
    const v = verifyCitation(c, index);
    if (!v) { problems.push(`${where}: the quote "${c.quote.slice(0, 60)}${c.quote.length > 60 ? "…" : ""}" was not found word for word in ${c.segment_id}.`); return { segment_id: c.segment_id, quote: c.quote }; }
    return v;
  });
  const items = edit.items.map((it, i) => {
    const where = `Development point ${i + 1}${it.title ? ` (${it.title})` : ""}`;
    if (!it.title) problems.push(`${where}: add a title.`);
    if (!it.moment.trim()) problems.push(`${where}: describe the moment it comes from.`);
    const citations = resolve(it.citations, where), counterexamples = resolve(it.counterexamples, where);
    if (!it.citations.length) problems.push(`${where}: add at least one quote from the evidence.`);
    if (it.pattern === "repeated" && new Set(it.citations.map((c) => c.segment_id.trim())).size < 2) problems.push(`${where}: "seen more than once" needs quotes from at least two different passages.`);
    return { ...it, citations, counterexamples };
  });
  return { problems, resolved: { ...edit, items } };
}
/** The edited review in the same shape as the AI's, using only quotes that carry a resolved source. */
export function developmentFromEdit(edit: DevelopmentEdit | null | undefined): DevelopmentReview | null {
  if (!edit || !edit.items.length) return null;
  const full = (list: DevelopmentEditItem["citations"]) => list.filter((c) => typeof c.seq === "number" && c.sourceClass && c.sourceClass in SOURCE_CLASSES).map((c) => ({ segment_id: c.segment_id, quote: c.quote, evidenceId: c.evidenceId ?? "", seq: c.seq!, sourceName: c.sourceName ?? "", sourceClass: c.sourceClass as SourceClass, locator: c.locator ?? "" }));
  const items = edit.items.map((it) => { const citations = full(it.citations); return { ...it, citations, counterexamples: full(it.counterexamples), self_report_only: citations.length > 0 && citations.every((c) => SOURCE_CLASSES[c.sourceClass].basis === "self_report") }; }).filter((it) => it.citations.length > 0);
  return items.length ? { opening: edit.opening, items, closing: edit.closing } : null;
}

export const reportSchema = z.object({
  outcome: z.enum(OUTCOME_KEYS), stage: z.enum(["proposed", "final"]), validator: z.string().trim().max(120),
  scope: z.string().max(4000), rationale: z.string().max(8000), next_steps: z.string().max(4000),
  findings: z.record(z.enum(CRITERION_KEYS as [CriterionKey, ...CriterionKey[]]), z.object({ severity: z.enum(SEVERITY_KEYS), note: z.string().trim().max(2000) }).strict()),
  redactions: z.record(z.string().max(160), z.object({ reason: z.string().trim().max(300) }).strict()),
  candidate_approved: z.boolean(),
  /** Why the outcome can be decided although evidence gaps are open. Required for sign-off; see engagement-readiness.ts. */
  gap_waiver: z.string().max(4000),
  development_edit: developmentEditSchema.nullable(),
}).strict();
export type ReportExtras = z.infer<typeof reportSchema>;
export const EMPTY_REPORT: ReportExtras = { outcome: "undecided", stage: "final", validator: "", scope: "", rationale: "", next_steps: "", findings: {}, redactions: {}, candidate_approved: false, gap_waiver: "", development_edit: null };
export function reportOf(value: unknown): ReportExtras { const p = reportSchema.safeParse({ ...EMPTY_REPORT, ...(value && typeof value === "object" ? value : {}) }); return p.success ? p.data : EMPTY_REPORT; }
/** Stable key for one verified excerpt, so a redaction follows it wherever it is quoted. */
export const citationKey = (c: { segment_id: string; quote: string }) => `${c.segment_id}#${contentHash(normalizeQuote(c.quote))}`;
/** The stored review status is derived from the human outcome; it never drives the outcome. */
export function decisionFor(report: Pick<ReportExtras, "outcome" | "stage">, signedOff: boolean): Decision {
  if (signedOff) return "approve";
  return report.outcome === "additional_evidence" && report.stage === "final" ? "request_evidence" : "in_progress";
}

export const reviewSchema = z.object({
  caseId: z.string().uuid(), assessmentId: z.string().uuid().nullable(),
  decision: z.enum(["in_progress", "approve", "revise", "request_evidence"]),
  overrides: z.record(z.enum(CRITERION_KEYS as [CriterionKey, ...CriterionKey[]]), overrideSchema),
  flagResolutions: z.record(z.string().max(120), z.object({ resolution: z.enum(["accepted", "overridden", "dismissed"]), note: z.string().trim().max(1000) }).strict()),
  candidateFeedback: z.string().max(12000), reviewerNote: z.string().max(6000), evidenceRequest: z.string().max(6000),
  signedOff: z.boolean(), reviewerName: z.string().trim().max(120),
  report: reportSchema.optional(),
}).strict().superRefine((v, ctx) => {
  const report = v.report ?? EMPTY_REPORT;
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (v.signedOff && v.decision !== "approve") issue("Sign-off is only possible when you approve the assessment.");
  if (v.signedOff && !v.reviewerName) issue("Add your name to sign off.");
  if (v.signedOff && report.outcome === "undecided") issue("Choose an outcome before signing off.");
  if (v.signedOff && report.stage === "proposed") issue("A proposed outcome can't be signed off. The validating reviewer records it as final first.");
  if (report.candidate_approved && !v.signedOff) issue("The candidate report can only be approved together with a signed-off outcome.");
  if ((v.decision === "request_evidence" || (report.outcome === "additional_evidence" && report.stage === "final")) && !v.evidenceRequest.trim()) issue("Say what evidence you are requesting.");
  for (const f of Object.values(report.findings)) if (f?.severity === "potential_blocker" && !f.note) issue("Say why a finding could be an accreditation blocker.");
});
export type ReviewInput = z.infer<typeof reviewSchema>;
export type ReviewRow = { id: string; assessment_id: string | null; decision: Decision; overrides: Record<string, { status: Status; note: string }>; flag_resolutions: Record<string, { resolution: string; note: string }>; candidate_feedback: string; reviewer_note: string; evidence_request: string; signed_off: boolean; admin_snapshot: AdminRequirements; reviewer_name: string; created_at: string; report?: unknown };

/** Unresolved flags are the only items a reviewer must look at. */
export function openFlags(flags: Flag[], resolutions: Record<string, { resolution: string }>) { return flags.filter((f) => !resolutions[f.id]); }

/** The most recent review's overrides stay in force across AI re-runs; each keeps the version it was first made on. */
export function carriedOverrides(reviews: ReviewRow[], versionOf: (assessmentId: string | null) => number | null) {
  let out: Record<string, { status: Status; note: string; fromVersion: number | null; at: string; by: string }> = {};
  for (const r of [...reviews].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const next: typeof out = {};
    for (const [key, o] of Object.entries(r.overrides ?? {})) {
      const prev = out[key];
      next[key] = prev && prev.status === o.status && prev.note === o.note ? prev : { ...o, fromVersion: versionOf(r.assessment_id), at: r.created_at, by: r.reviewer_name };
    }
    out = next;
  }
  return out;
}

// ── Administrative requirements: separate from competence, manual, never computed ──────────
export const adminSchema = z.object({
  grandfathered_first_cohort: z.enum(["not_set", "yes", "no"]),
  masterclass_credits_earned: z.number().min(0).max(1000).nullable(),
  masterclass_credits_required: z.number().min(0).max(1000).nullable(),
  admin_status: z.enum(["not_reviewed", "complete", "incomplete", "waived"]),
  note: z.string().max(2000),
}).strict();
export type AdminRequirements = z.infer<typeof adminSchema>;
export const EMPTY_ADMIN: AdminRequirements = { grandfathered_first_cohort: "not_set", masterclass_credits_earned: null, masterclass_credits_required: null, admin_status: "not_reviewed", note: "" };
export const ADMIN_STATUS_LABEL = { not_reviewed: "Not reviewed", complete: "Complete", incomplete: "Incomplete", waived: "Waived (record why)" } as const;
export function adminOf(value: unknown): AdminRequirements { const p = adminSchema.safeParse({ ...EMPTY_ADMIN, ...(value && typeof value === "object" ? value : {}) }); return p.success ? p.data : EMPTY_ADMIN; }
export function adminSummary(a: AdminRequirements) {
  const credits = a.masterclass_credits_required === null ? `${a.masterclass_credits_earned ?? "not recorded"} earned; required number not configured` : `${a.masterclass_credits_earned ?? "not recorded"} of ${a.masterclass_credits_required} required`;
  return [`Status (set by hand): ${ADMIN_STATUS_LABEL[a.admin_status]}`, `First-cohort grandfathering: ${a.grandfathered_first_cohort === "not_set" ? "not recorded" : a.grandfathered_first_cohort}`, `Masterclass credits: ${credits}`, ...(a.note.trim() ? [`Note: ${a.note.trim()}`] : [])];
}

export const metadataSchema = z.object({
  client_context: z.string().max(600), engagement_type: z.string().max(200), period: z.string().max(120), coach_role: z.string().max(300),
  playbooks_used: z.string().max(400), notes: z.string().max(2000), reference_links: z.string().max(2000),
}).strict();
export type CaseMetadata = z.infer<typeof metadataSchema>;
export const EMPTY_METADATA: CaseMetadata = { client_context: "", engagement_type: "", period: "", coach_role: "", playbooks_used: "", notes: "", reference_links: "" };
export function metadataOf(value: unknown): CaseMetadata { const p = metadataSchema.safeParse({ ...EMPTY_METADATA, ...(value && typeof value === "object" ? value : {}) }); return p.success ? p.data : EMPTY_METADATA; }

// ── Exports (copied or downloaded by the reviewer; nothing is sent) ─────────────────────────
const citeLine = (c: Citation) => `  - "${c.quote}" — E${c.seq} ${c.sourceName}${c.locator ? `, ${c.locator}` : ""} (${SOURCE_CLASSES[c.sourceClass].short})`;
export function reviewBriefMarkdown(input: { label: string; candidateRef: string; dataBasis: string; metadata: CaseMetadata; admin: AdminRequirements; version: number; rubricVersion: string; model: string; createdAt: string; result: GuardedAssessment; coverage: Coverage; overrides: Record<string, { status: Status; note: string; fromVersion?: number | null }>; review: ReviewRow | null }) {
  const { result: r } = input;
  const L: string[] = [];
  L.push(`# Review brief — ${input.label}`, "", `Candidate reference: ${input.candidateRef || "—"}`, `Material: ${input.dataBasis === "synthetic" ? "INVENTED EXAMPLE — not a real engagement" : "real engagement"}`, `AI assessment version ${input.version} · ${new Date(input.createdAt).toISOString().slice(0, 10)} · ${input.model}`, `Rubric: ${input.rubricVersion}`, `Thresholds: ${THRESHOLDS.text}`, "");
  L.push(`## ${r.brief.headline}`, "", r.brief.engagement_summary, "", `**What the evidence shows:** ${r.brief.what_the_evidence_shows}`, "", `**What it cannot show:** ${r.brief.what_it_cannot_show}`, "");
  L.push(`## Provisional AI recommendation (not a decision)`, "", `${RECOMMENDATION_LABEL[r.provisional_recommendation.value]} — ${r.provisional_recommendation.rationale}`, "", `Overall confidence: ${r.overall_confidence.level}. ${r.overall_confidence.rationale}`, "");
  L.push(`## Criteria`, "");
  for (const c of r.criteria) {
    const o = input.overrides[c.key];
    L.push(`### ${c.label}`, `AI reading: ${STATUS_LABEL[c.status]} (confidence ${c.confidence})${o ? ` · REVIEWER OVERRIDE: ${STATUS_LABEL[o.status]}${o.note ? ` — ${o.note}` : ""}` : ""}`);
    if (c.coach_behavior) L.push(`Coach behaviour: ${c.coach_behavior}`);
    if (c.team_outcome) L.push(`Team outcome: ${c.team_outcome}`);
    if (c.missing_evidence) L.push(`Missing evidence: ${c.missing_evidence}`);
    for (const n of c.guard_notes) L.push(`Check: ${n}`);
    L.push(...c.citations.map(citeLine), "");
  }
  if (r.contradictions.length) { L.push(`## Contradictory evidence`, ""); for (const c of r.contradictions) L.push(`- ${c.description}`, ...c.citations.map(citeLine)); L.push(""); }
  if (r.follow_up_questions.length) { L.push(`## Follow-up questions`, ""); for (const q of r.follow_up_questions) L.push(`- ${q.question} (${criterionLabel(q.criterion_key)}: ${q.reason})`); L.push(""); }
  L.push(`## Evidence coverage`, "");
  for (const s of input.coverage.sources) L.push(`- E${s.seq} ${s.name} — ${SOURCE_CLASSES[s.sourceClass].short} — ${s.reason}`);
  L.push("", `## Administrative completion (separate from competence)`, "", ...adminSummary(input.admin).map((x) => `- ${x}`), "");
  L.push(`## Human review`, "");
  if (input.review) L.push(`${DECISIONS[input.review.decision]}${input.review.signed_off ? ` · signed off by ${input.review.reviewer_name}` : " · not signed off"} · ${new Date(input.review.created_at).toISOString().slice(0, 10)}`, ...(input.review.reviewer_note.trim() ? ["", input.review.reviewer_note.trim()] : []));
  else L.push("No human review has been saved. This brief is AI-drafted and is not a certification decision.");
  return L.join("\n");
}
export function evidenceRequestDraft(result: GuardedAssessment) {
  return result.follow_up_questions.map((q, i) => `${i + 1}. ${q.question}`).join("\n");
}
export { RUBRIC_VERSION };
