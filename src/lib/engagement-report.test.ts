import { describe, expect, it } from "vitest";
import { ENGAGEMENT_CRITERIA } from "./engagement-rubric";
import { EMPTY_ADMIN, EMPTY_METADATA, EMPTY_REPORT, STATUS_LABEL, citationKey, decisionFor, reportOf, reviewSchema, type CriterionCitation, type GuardedAssessment, type ReportExtras, type ReviewRow } from "./engagement-assessment";
import { WITHHELD_TEXT, blocksToMarkdown, candidateCitations, reportBlocks, type ReportInput } from "./engagement-report";

const cite = (n: number, quote: string, stance: "supports" | "contradicts" = "supports"): CriterionCitation => ({ segment_id: `E1.${n}`, quote, evidenceId: "ev-1", seq: 1, sourceName: "Session transcript", sourceClass: "session_record", locator: `00:0${n}:00`, about: "coach_behavior", stance });
const SECRET = "the client's unreleased pricing is nineteen dollars", OPEN = "what do we actually know about them";
const result: GuardedAssessment = {
  brief: { headline: "Headline", engagement_summary: "Summary", what_the_evidence_shows: "Shows", what_it_cannot_show: "Cannot" },
  criteria: ENGAGEMENT_CRITERIA.map(({ key, label }, i) => ({ key, label, status: i === 3 ? "weakness_demonstrated" : i === 5 ? "not_assessable" : "demonstrated", ai_status: i === 3 ? "weakness_demonstrated" : i === 5 ? "not_assessable" : "demonstrated", coach_behavior: "Coach did X", team_outcome: "Team did Y", missing_evidence: i === 5 ? "No session record" : "", confidence: "high", confidence_rationale: "Direct", citations: i === 5 ? [] : [cite(1, OPEN), cite(2, SECRET, i === 3 ? "contradicts" : "supports")], bases: ["observed"], guard_notes: [] })),
  contradictions: [], strengths: [{ text: "Listens", citations: [cite(1, OPEN)] }], growth_feedback: [{ observation: "Leads", suggestion: "Ask first", citations: [cite(2, SECRET)] }],
  follow_up_questions: [], provisional_recommendation: { value: "mixed_reviewer_judgment_needed", ai_value: "mixed_reviewer_judgment_needed", rationale: "Mixed" },
  overall_confidence: { level: "medium", rationale: "Partial" }, candidate_feedback_draft: "AI draft feedback",
  flags: [{ id: "weakness:x", kind: "weakness", criterionKey: ENGAGEMENT_CRITERIA[3]!.key, text: "INTERNAL CHECKLIST ITEM" }],
};
const weakKey = ENGAGEMENT_CRITERIA[3]!.key;
const review = (report: Partial<ReportExtras>, extra: Partial<ReviewRow> = {}): ReviewRow => ({ id: "r1", assessment_id: "a1", decision: "in_progress", overrides: {}, flag_resolutions: {}, candidate_feedback: "Human feedback", reviewer_note: "PRIVATE NOTE", evidence_request: "", signed_off: false, admin_snapshot: EMPTY_ADMIN, reviewer_name: "Lee", created_at: "2026-12-10T05:00:00Z", report: { ...EMPTY_REPORT, ...report }, ...extra });
const input = (r: ReviewRow | null): ReportInput => ({ label: "Case", candidateRef: "Candidate A", dataBasis: "real", metadata: EMPTY_METADATA, admin: EMPTY_ADMIN, version: 1, rubricVersion: "rv", model: "model-x", createdAt: "2026-12-10T03:57:00Z", result, coverage: { sources: [{ evidenceId: "ev-1", seq: 1, name: "Session transcript", sourceClass: "session_record", read: true, segmentsTotal: 2, segmentsIncluded: 2, charsIncluded: 10, reason: "Read in full" }, { evidenceId: "ev-2", seq: 2, name: "BENCHMARK FILE", sourceClass: "benchmark_reference", read: false, segmentsTotal: 1, segmentsIncluded: 0, charsIncluded: 0, reason: "Not read" }], totalChars: 10, budget: 100, truncated: false }, guardReport: null, review: r });
const md = (r: ReviewRow | null, kind: "reviewer" | "candidate") => blocksToMarkdown(reportBlocks(input(r), kind).blocks);
const finalRatings = (r: ReviewRow | null, kind: "reviewer" | "candidate") => reportBlocks(input(r), kind).model.criteria.map((x) => [x.c.key, x.final]);

describe("two report packages from one record", () => {
  const overridden = review({ outcome: "certified_with_priorities", findings: { [weakKey]: { severity: "development_opportunity", note: "Guided coaching permits teaching" } }, rationale: "INTERNAL RATIONALE" }, { overrides: { [weakKey]: { status: "partly_demonstrated", note: "Scope allowed it" } } });

  it("gives both reports the same final rating and finding for all nine criteria", () => {
    expect(finalRatings(overridden, "candidate")).toEqual(finalRatings(overridden, "reviewer"));
    expect(finalRatings(overridden, "reviewer")).toHaveLength(9);
    for (const kind of ["reviewer", "candidate"] as const) {
      const text = md(overridden, kind);
      expect(text).toContain(`${STATUS_LABEL.partly_demonstrated} (Reviewer's reading)`);
      expect(text).toContain("Development opportunity — Guided coaching permits teaching");
      expect(text).toContain("Certified Strategyzer Coach (with development priorities)");
    }
  });
  it("keeps the AI reading visible beside the reviewer override instead of overwriting it", () => {
    const row = reportBlocks(input(overridden), "reviewer").blocks.find((b) => b.t === "table");
    expect(row && row.t === "table" && row.rows[3]).toEqual([ENGAGEMENT_CRITERIA[3]!.label, STATUS_LABEL.weakness_demonstrated, "high", STATUS_LABEL.partly_demonstrated, STATUS_LABEL.partly_demonstrated, "Development opportunity"]);
    expect(result.criteria[3]!.status).toBe("weakness_demonstrated");
  });
  it("never sets a severity or an outcome by itself, and keeps missing evidence apart from weakness", () => {
    const text = md(null, "reviewer");
    expect(text).toContain("None recorded. No human decision has been made.");
    expect(text).toContain("severity: Not set by a reviewer");
    expect(text).not.toContain("Potential accreditation blocker —");
    expect(text).toMatch(/Not assessable because evidence is missing\*\*\n\n- .*No session record/);
  });
  it("withholds a client-sensitive excerpt from the candidate only, keeping its source and position", () => {
    const key = citationKey({ segment_id: "E1.2", quote: SECRET });
    const r = review({ redactions: { [key]: { reason: "Client-sensitive" } } });
    const candidate = md(r, "candidate"), internal = md(r, "reviewer");
    expect(candidate).not.toContain(SECRET);
    expect(candidate).toContain(`${WITHHELD_TEXT} — E1 Session transcript, 00:02:00`);
    expect(candidate).toContain("points the other way");
    expect(candidate).toContain("1 excerpt is withheld");
    expect(internal).toContain(SECRET);
    expect(internal).toContain("WITHHELD from the candidate report");
    expect(candidateCitations(result).map((x) => x.key)).toContain(key);
  });
  it("leaves internal deliberation, the checklist, the benchmark and model details out of the candidate report", () => {
    const candidate = md(overridden, "candidate"), internal = md(overridden, "reviewer");
    for (const hidden of ["PRIVATE NOTE", "INTERNAL RATIONALE", "INTERNAL CHECKLIST ITEM", "BENCHMARK FILE", "model-x", "ev-1", "http"]) expect(candidate).not.toContain(hidden);
    for (const shown of ["PRIVATE NOTE", "INTERNAL RATIONALE", "INTERNAL CHECKLIST ITEM", "BENCHMARK FILE"]) expect(internal).toContain(shown);
  });
  it("marks the candidate report a draft until a final outcome is signed off and the report approved", () => {
    expect(reportBlocks(input(null), "candidate").draft).toBe(true);
    const proposed = review({ outcome: "certified_with_priorities", stage: "proposed", validator: "Nico" });
    expect(reportBlocks(input(proposed), "candidate").draft).toBe(true);
    expect(md(proposed, "candidate")).toContain("PROPOSED — not a decision: Certified Strategyzer Coach (with development priorities). Proposed by Lee on 2026-12-10; it must be validated by Nico");
    expect(md(proposed, "candidate")).toContain("DRAFT — NOT APPROVED");
    const signed = review({ outcome: "certified" }, { signed_off: true, decision: "approve" });
    expect(reportBlocks(input(signed), "candidate").draft).toBe(true);
    const approved = review({ outcome: "certified", candidate_approved: true }, { signed_off: true, decision: "approve" });
    const out = reportBlocks(input(approved), "candidate");
    expect(out.draft).toBe(false);
    expect(blocksToMarkdown(out.blocks)).not.toContain("DRAFT");
    expect(blocksToMarkdown(out.blocks)).toContain("AI provisional reading (not a decision)");
    expect(reportBlocks(input(approved), "reviewer").draft).toBe(false);
  });
});

describe("reviewer outcome rules", () => {
  const base = { caseId: "11111111-1111-4111-8111-111111111111", assessmentId: "22222222-2222-4222-8222-222222222222", overrides: {}, flagResolutions: {}, candidateFeedback: "", reviewerNote: "", evidenceRequest: "", reviewerName: "Nico" };
  const parse = (report: Partial<ReportExtras>, signedOff: boolean, extra: Record<string, unknown> = {}) => reviewSchema.safeParse({ ...base, signedOff, report: { ...EMPTY_REPORT, ...report }, decision: decisionFor({ ...EMPTY_REPORT, ...report }, signedOff), ...extra });
  it("accepts the four outcomes and lets any of them be signed off by a named human", () => {
    for (const outcome of ["certified", "certified_with_priorities", "not_yet_certified"] as const) expect(parse({ outcome }, true).success).toBe(true);
    expect(parse({ outcome: "additional_evidence" }, true, { evidenceRequest: "The interview recordings" }).success).toBe(true);
    expect(parse({ outcome: "additional_evidence" }, false).success).toBe(false);
  });
  it("cannot sign off a proposal, an empty outcome, or approve a candidate report without sign-off", () => {
    expect(parse({ outcome: "certified", stage: "proposed" }, true).success).toBe(false);
    expect(parse({ outcome: "certified", stage: "proposed", validator: "Nico" }, false).success).toBe(true);
    expect(parse({}, true).success).toBe(false);
    expect(parse({ outcome: "certified", candidate_approved: true }, false).success).toBe(false);
    expect(parse({ outcome: "certified", candidate_approved: true }, true).success).toBe(true);
  });
  it("requires a human reason before anything is called a potential accreditation blocker", () => {
    expect(parse({ findings: { [weakKey]: { severity: "potential_blocker", note: "" } } }, false).success).toBe(false);
    expect(parse({ findings: { [weakKey]: { severity: "potential_blocker", note: "Fabricated evidence" } } }, false).success).toBe(true);
  });
  it("reads older reviews with no report details as undecided", () => {
    expect(reportOf(undefined)).toEqual(EMPTY_REPORT);
    expect(reportOf({ outcome: "nonsense" })).toEqual(EMPTY_REPORT);
    expect(decisionFor(EMPTY_REPORT, false)).toBe("in_progress");
  });
});
