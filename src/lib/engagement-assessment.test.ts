import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SECTION_RUBRIC } from "./evaluation.functions";
import { CRITERION_KEYS, ENGAGEMENT_CRITERIA, RUBRIC_VERSION, THRESHOLDS, contentHash } from "./engagement-rubric";
import { aiGate, applyGuards, assembleEvidence, assessmentJsonSchema, carriedOverrides, openFlags, reviewBriefMarkdown, reviewSchema, verifyCitation, EMPTY_ADMIN, EMPTY_METADATA, EMPTY_REPORT, type EvidenceRow, type RawAssessment, type ReviewRow, type SourceClass } from "./engagement-assessment";
import { segmentText } from "./engagement-extract";

const row = (seq: number, source_class: SourceClass, text: string, extra: Partial<EvidenceRow> = {}): EvidenceRow => ({ id: `00000000-0000-4000-8000-00000000000${seq}`, seq, name: `Source ${seq}`, kind: "pasted_text", source_class, format: "text", extraction_status: "extracted", segments: segmentText(text).segments, excluded_at: null, parent_id: null, ...extra });
const transcript = row(1, "session_record", "[00:02:10] Coach: What do we actually know about them, and what are we guessing?\n[00:19:05] Coach: Here, let me just rewrite that job statement for you.");
const reflection = row(2, "coach_self_report", "I never wrote content for the board; my role was only to ask questions and hold the process.");
const canvas = row(3, "team_artifact", "Jobs: Borrow the right tool for a weekend job without owning it. Pains: not knowing which tool the job needs.");
const rows = [transcript, reflection, canvas];
const { index } = assembleEvidence(rows);

const crit = (key: string, status: RawAssessment["criteria"][number]["status"], citations: RawAssessment["criteria"][number]["citations"], confidence: "low" | "medium" | "high" = "high") => ({ key, status, coach_behavior: "c", team_outcome: "t", missing_evidence: "", confidence, confidence_rationale: "r", citations });
const Q = { know: { segment_id: "E1.1", quote: "What do we actually know about them" }, rewrite: { segment_id: "E1.2", quote: "let me just rewrite that job statement for you" }, self: { segment_id: "E2.1", quote: "I never wrote content for the board" }, art: { segment_id: "E3.1", quote: "Borrow the right tool for a weekend job" } };
const coach = (c: { segment_id: string; quote: string }, stance: "supports" | "contradicts" = "supports") => ({ ...c, about: "coach_behavior" as const, stance });
function raw(criteria: RawAssessment["criteria"], value: RawAssessment["provisional_recommendation"]["value"] = "evidence_supports_competence", extra: Partial<RawAssessment> = {}): RawAssessment {
  return { brief: { headline: "h", engagement_summary: "s", what_the_evidence_shows: "a", what_it_cannot_show: "b" }, criteria, contradictions: [], strengths: [], growth_feedback: [], follow_up_questions: [], provisional_recommendation: { value, rationale: "r" }, overall_confidence: { level: "medium", rationale: "r" }, candidate_feedback_draft: "Thank you.", ...extra };
}
const all = (over: Record<string, RawAssessment["criteria"][number]>) => CRITERION_KEYS.map((k) => over[k] ?? crit(k, "demonstrated", [coach(Q.know)]));
const find = (r: ReturnType<typeof applyGuards>, key: string) => r.result.criteria.find((c) => c.key === key)!;

describe("rubric reuse and versioning", () => {
  it("uses exactly the nine existing criteria and focus text, adding only a lens", () => {
    expect(ENGAGEMENT_CRITERIA.map((c) => c.key)).toEqual(SECTION_RUBRIC.map((s) => s.key));
    expect(ENGAGEMENT_CRITERIA).toHaveLength(9);
    for (const c of ENGAGEMENT_CRITERIA) { expect(c.simulatorFocus).toBe(SECTION_RUBRIC.find((s) => s.key === c.key)!.focus); expect(c.lens.length).toBeGreaterThan(40); }
  });
  it("version changes when the rubric text changes", () => {
    expect(RUBRIC_VERSION).toMatch(/^simulator-rubric@[0-9a-f]{8} \+ engagement-lens r1@[0-9a-f]{8}$/);
    expect(contentHash("a")).not.toBe(contentHash("b"));
  });
  it("states that no thresholds are configured and sends the model no numeric scale", () => {
    expect(THRESHOLDS.status).toBe("not_configured");
    const schema = JSON.stringify(assessmentJsonSchema());
    expect(schema).not.toMatch(/"score"|"number"|"integer"|pass|certif/i);
  });
});

describe("citations must be real", () => {
  it("accepts an exact quote regardless of case, spacing and curly quotes", () => {
    expect(verifyCitation({ segment_id: "E1.1", quote: "  what do we ACTUALLY   know about them…" }, index)?.locator).toBe("00:02:10");
  });
  it("rejects invented, paraphrased, too-short and misplaced quotes", () => {
    expect(verifyCitation({ segment_id: "E1.1", quote: "The coach asked what the team truly knew" }, index)).toBeNull();
    expect(verifyCitation({ segment_id: "E9.9", quote: "What do we actually know about them" }, index)).toBeNull();
    expect(verifyCitation({ segment_id: "E2.1", quote: "What do we actually know about them" }, index)).toBeNull();
    expect(verifyCitation({ segment_id: "E1.1", quote: "we" }, index)).toBeNull();
  });
});

describe("guards on every AI result", () => {
  it("a rating with no verifiable quote becomes not assessable and is flagged", () => {
    const r = applyGuards(raw(all({ situation_framing: crit("situation_framing", "demonstrated", [coach({ segment_id: "E1.1", quote: "an entirely invented quotation here" })]) })), index);
    expect(find(r, "situation_framing")).toMatchObject({ status: "not_assessable", ai_status: "demonstrated", citations: [] });
    expect(r.result.flags.map((f) => f.id)).toEqual(expect.arrayContaining(["no_verified_quote:situation_framing", "quotes_dropped:situation_framing"]));
    expect(r.report.citations_dropped).toBe(1);
  });
  it("a polished artifact alone never shows coach questions or restraint — strong or weak", () => {
    const r = applyGuards(raw(all({ coaching_strategy: crit("coaching_strategy", "demonstrated", [coach(Q.art)]), working_session_facilitation: crit("working_session_facilitation", "weakness_demonstrated", [{ ...Q.art, about: "team_outcome", stance: "supports" }]) })), index);
    expect(find(r, "coaching_strategy").status).toBe("not_assessable");
    expect(find(r, "working_session_facilitation").status).toBe("not_assessable");
    expect(r.result.flags.filter((f) => f.kind === "artifact_only")).toHaveLength(2);
  });
  it("self-report alone keeps the reading but forces low confidence and a flag", () => {
    const r = applyGuards(raw(all({ intervention_execution: crit("intervention_execution", "demonstrated", [coach(Q.self)]) })), index);
    expect(find(r, "intervention_execution")).toMatchObject({ status: "demonstrated", confidence: "low", bases: ["self_report"] });
    expect(r.result.flags.some((f) => f.id === "self_report_only:intervention_execution")).toBe(true);
  });
  it("observed evidence plus self-report is not flagged as self-report only", () => {
    const r = applyGuards(raw(all({ intervention_execution: crit("intervention_execution", "demonstrated", [coach(Q.self), coach(Q.know)]) })), index);
    expect(find(r, "intervention_execution").confidence).toBe("high");
    expect(r.result.flags.some((f) => f.criterionKey === "intervention_execution")).toBe(false);
  });
  it("missing evidence stays distinct from demonstrated weakness", () => {
    const r = applyGuards(raw(all({ engagement_pathway: crit("engagement_pathway", "not_assessable", []), intervention_discipline: crit("intervention_discipline", "weakness_demonstrated", [coach(Q.rewrite)]) }), "mixed_reviewer_judgment_needed"), index);
    expect(find(r, "engagement_pathway").status).toBe("not_assessable");
    expect(r.result.flags.some((f) => f.criterionKey === "engagement_pathway")).toBe(false); // a gap is not a review flag
    expect(find(r, "intervention_discipline").status).toBe("weakness_demonstrated");
    expect(r.result.flags.some((f) => f.id === "weakness:intervention_discipline")).toBe(true);
  });
  it("flags contradictions and quotes that point the other way", () => {
    const r = applyGuards(raw(all({ coaching_strategy: crit("coaching_strategy", "partly_demonstrated", [coach(Q.know), coach(Q.rewrite, "contradicts")]) }), "mixed_reviewer_judgment_needed", { contradictions: [{ description: "The reflection says the coach never wrote content; the transcript shows a rewrite.", criterion_keys: ["coaching_strategy"], citations: [Q.self, Q.rewrite] }] }), index);
    expect(r.result.contradictions[0]!.citations).toHaveLength(2);
    expect(r.result.flags.map((f) => f.kind)).toEqual(expect.arrayContaining(["contradiction", "conflicting_quote"]));
  });
  it("fills in criteria the model skipped and never lets a positive recommendation survive a downgrade", () => {
    const r = applyGuards(raw([crit("situation_framing", "demonstrated", [coach(Q.art)])]), index);
    expect(r.result.criteria).toHaveLength(9);
    expect(r.result.flags.filter((f) => f.kind === "not_returned")).toHaveLength(8);
    expect(r.result.provisional_recommendation).toMatchObject({ value: "more_evidence_needed", ai_value: "evidence_supports_competence" });
    const mixed = applyGuards(raw(all({ situation_framing: crit("situation_framing", "demonstrated", [coach(Q.art)]) })), index);
    expect(mixed.result.provisional_recommendation.value).toBe("mixed_reviewer_judgment_needed");
    expect(mixed.result.flags.some((f) => f.kind === "recommendation_adjusted")).toBe(true);
  });
  it("drops strengths that have no verified quote and rejects malformed output", () => {
    const r = applyGuards(raw(all({}), "evidence_supports_competence", { strengths: [{ text: "Great", citations: [{ segment_id: "E1.1", quote: "nothing like this was said" }] }, { text: "Asked what was known", citations: [Q.know] }] }), index);
    expect(r.result.strengths.map((s) => s.text)).toEqual(["Asked what was known"]);
    expect(() => applyGuards({ criteria: "nope" }, index)).toThrow();
    expect(() => applyGuards(raw(all({ situation_framing: { ...crit("situation_framing", "demonstrated", []), status: "excellent" as never } })), index)).toThrow();
  });
});

describe("evidence coverage", () => {
  it("reports unread, excluded and partly read sources honestly", () => {
    const big = row(4, "correspondence", Array.from({ length: 400 }, (_, i) => `Paragraph ${i} ${"of a long email thread about scope. ".repeat(14)}`).join("\n\n"));
    const a = assembleEvidence([...rows, big, row(5, "other", "x", { extraction_status: "needs_text", segments: [] }), row(6, "other", "A source the reviewer chose to exclude from the run.", { excluded_at: "2026-01-01" }), row(7, "other", "", { extraction_status: "container", segments: [] })], 20_000);
    const by = Object.fromEntries(a.coverage.sources.map((s) => [s.seq, s]));
    expect(by[4]!.read && by[4]!.segmentsIncluded < by[4]!.segmentsTotal).toBe(true);
    expect(by[4]!.reason).toMatch(/Partly read/);
    expect(by[5]).toMatchObject({ read: false, reason: expect.stringMatching(/no text extracted/) });
    expect(by[6]).toMatchObject({ read: false, reason: "Excluded by a reviewer" });
    expect(by[7]).toBeUndefined();
    expect(a.coverage.truncated).toBe(true);
    expect(a.text).not.toContain("chose to exclude");
    expect(a.text).toContain('=== SOURCE E1 | name: "Source 1" | type: session_record (Observed record) ===');
    expect(a.index.has("E6.1")).toBe(false);
  });
});

describe("benchmark stays out of the AI reading", () => {
  it("never passes a benchmark source to the model input or the citation index", () => {
    const bench = row(4, "benchmark_reference", "BENCHMARK-ONLY: an earlier reviewer found questioning demonstrated with development.");
    const a = assembleEvidence([...rows, bench]);
    expect(a.text).not.toContain("BENCHMARK-ONLY");
    expect(Array.from(a.index.values()).some((s) => s.seq === 4)).toBe(false);
    expect(a.coverage.sources.find((s) => s.seq === 4)).toMatchObject({ read: false, segmentsIncluded: 0, reason: expect.stringMatching(/benchmark/i) });
    expect(a.readableCount).toBe(3);
    expect(assembleEvidence([bench]).readableCount).toBe(0);
  });
});

describe("external AI gate fails closed", () => {
  const base = { hasKey: true, realDataAuthorized: false };
  it("needs a recorded confirmation for the same data basis", () => {
    expect(aiGate({ ...base, dataBasis: "synthetic", authorizations: [] }).allowed).toBe(false);
    expect(aiGate({ ...base, dataBasis: "synthetic", authorizations: [{ basis: "real" }] }).allowed).toBe(false);
    expect(aiGate({ ...base, dataBasis: "synthetic", authorizations: [{ basis: "synthetic" }] }).allowed).toBe(true);
  });
  it("never sends real material unless the deployment has been explicitly authorised", () => {
    expect(aiGate({ ...base, dataBasis: "real", authorizations: [{ basis: "real" }] })).toMatchObject({ allowed: false, reason: expect.stringMatching(/not been authorised/) });
    expect(aiGate({ ...base, realDataAuthorized: true, dataBasis: "real", authorizations: [{ basis: "real" }] }).allowed).toBe(true);
    expect(aiGate({ ...base, realDataAuthorized: true, dataBasis: "real", authorizations: [] }).allowed).toBe(false);
  });
  it("blocks unknown bases and a missing AI key", () => {
    expect(aiGate({ ...base, dataBasis: "", authorizations: [{ basis: "" }] }).allowed).toBe(false);
    expect(aiGate({ hasKey: false, realDataAuthorized: true, dataBasis: "synthetic", authorizations: [{ basis: "synthetic" }] }).allowed).toBe(false);
  });
});

describe("human review", () => {
  const input = { caseId: "00000000-0000-4000-8000-000000000001", assessmentId: "00000000-0000-4000-8000-000000000002", decision: "approve" as const, overrides: {}, flagResolutions: {}, candidateFeedback: "", reviewerNote: "", evidenceRequest: "", signedOff: true, reviewerName: "R" };
  it("sign-off requires approval and a name; an evidence request must say what", () => {
    expect(reviewSchema.safeParse(input).success).toBe(false); // a sign-off now needs a human outcome
    expect(reviewSchema.safeParse({ ...input, report: { ...EMPTY_REPORT, outcome: "certified" } }).success).toBe(true);
    expect(reviewSchema.safeParse({ ...input, decision: "revise" }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...input, reviewerName: " " }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...input, signedOff: false, decision: "request_evidence" }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...input, overrides: { made_up_criterion: { status: "demonstrated", note: "" } } }).success).toBe(false);
  });
  const review = (id: string, assessment_id: string, created_at: string, overrides: ReviewRow["overrides"]): ReviewRow => ({ id, assessment_id, created_at, overrides, decision: "in_progress", flag_resolutions: {}, candidate_feedback: "", reviewer_note: "", evidence_request: "", signed_off: false, admin_snapshot: EMPTY_ADMIN, reviewer_name: "R" });
  it("human overrides survive an AI re-run and remember the version they were made on", () => {
    const versionOf = (id: string | null) => (id === "a1" ? 1 : id === "a2" ? 2 : null);
    const o = { status: "partly_demonstrated" as const, note: "Client says the coach rewrote it" };
    const first = [review("r1", "a1", "2026-01-01", { coaching_strategy: o })];
    expect(carriedOverrides(first, versionOf)["coaching_strategy"]).toMatchObject({ ...o, fromVersion: 1 });
    const later = [...first, review("r2", "a2", "2026-01-02", { coaching_strategy: o, situation_framing: { status: "demonstrated", note: "" } })];
    const carried = carriedOverrides(later, versionOf);
    expect(carried["coaching_strategy"]!.fromVersion).toBe(1);
    expect(carried["situation_framing"]!.fromVersion).toBe(2);
    expect(carriedOverrides([...later, review("r3", "a2", "2026-01-03", {})], versionOf)).toEqual({});
  });
  it("only unresolved flags need review", () => {
    const flags = [{ id: "weakness:a", kind: "weakness" as const, criterionKey: null, text: "" }, { id: "low_confidence:b", kind: "low_confidence" as const, criterionKey: null, text: "" }];
    expect(openFlags(flags, { "weakness:a": { resolution: "accepted" } }).map((f) => f.id)).toEqual(["low_confidence:b"]);
  });
  it("the exported brief separates competence from administrative completion and invents no threshold", () => {
    const g = applyGuards(raw(all({ engagement_pathway: crit("engagement_pathway", "not_assessable", []) }), "mixed_reviewer_judgment_needed"), index);
    const a = assembleEvidence(rows);
    const md = reviewBriefMarkdown({ label: "Case", candidateRef: "", dataBasis: "synthetic", metadata: EMPTY_METADATA, admin: { ...EMPTY_ADMIN, masterclass_credits_earned: 3 }, version: 2, rubricVersion: RUBRIC_VERSION, model: "m", createdAt: "2026-01-01T00:00:00Z", result: g.result, coverage: a.coverage, overrides: { situation_framing: { status: "partly_demonstrated", note: "seen live" } }, review: null });
    expect(md).toContain("INVENTED EXAMPLE");
    expect(md).toContain("Provisional AI recommendation (not a decision)");
    expect(md).toContain("REVIEWER OVERRIDE: Partly demonstrated — seen live");
    expect(md).toContain("## Administrative completion (separate from competence)");
    expect(md).toContain("Masterclass credits: 3 earned; required number not configured");
    expect(md).toContain("No human review has been saved");
    expect(md).toContain('"What do we actually know about them" — E1 Source 1, 00:02:10 (Observed record)');
  });
});

describe("schema keeps the workspace reviewer-only and append-only", () => {
  const sql = readFileSync(new URL("../../drizzle/migrations/0017_real_engagement_assessment.sql", import.meta.url), "utf8");
  it("grants nothing to signed-out visitors and scopes every policy to reviewer or admin", () => {
    expect(sql).not.toMatch(/TO anon|TO public/i);
    const policies = sql.split("CREATE POLICY").slice(1);
    expect(policies).toHaveLength(15);
    for (const p of policies) { expect(p).toMatch(/TO authenticated/); expect(p).toMatch(/has_role\(\(select auth\.uid\(\)\),'reviewer'\)/); expect(p).toMatch(/has_role\(\(select auth\.uid\(\)\),'admin'\)/); }
  });
  it("allows no deletes, no review edits, and no AI run without a recorded confirmation", () => {
    expect(sql).not.toMatch(/GRANT[^;]*DELETE[^;]*TO authenticated/i);
    expect(sql).toMatch(/GRANT SELECT, INSERT ON public\.engagement_reviews TO authenticated/);
    expect(sql).toMatch(/engagement_assessments_insert[\s\S]*EXISTS \(SELECT 1 FROM public\.engagement_authorizations/);
    expect(sql).toMatch(/A finished assessment version is immutable/);
    expect(sql).toMatch(/Evidence is append-only/);
    expect(sql).toMatch(/b\.public = false/);
  });
});
