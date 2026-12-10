import { describe, expect, it } from "vitest";
import { CRITERION_KEYS } from "./engagement-rubric";
import { EMPTY_ADMIN, EMPTY_METADATA, EMPTY_REPORT, applyGuards, assembleEvidence, checkDevelopmentEdit, developmentFromEdit, type DevelopmentEdit, type EvidenceRow, type RawAssessment, type ReviewRow, type SourceClass } from "./engagement-assessment";
import { segmentText } from "./engagement-extract";
import { CANDIDATE_TITLE, blocksToMarkdown, reportBlocks, type ReportInput } from "./engagement-report";
import { EMPTY_READINESS, EMPTY_SOURCE_NOTE, compareVersions, inventoryForModel, readinessOf, readinessSummary, signOffBlocker, sourceFacts, sourceLine, type ExpectedItem, type Readiness } from "./engagement-readiness";

const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (seq: number, source_class: SourceClass, text: string, extra: Partial<EvidenceRow> = {}): EvidenceRow => ({ id: uid(seq), seq, name: `Source ${seq}`, kind: "pasted_text", source_class, format: "text", extraction_status: "extracted", segments: segmentText(text).segments, excluded_at: null, parent_id: null, ...extra });
const LONG = "The team agreed to run thirteen structured interviews with niche influencers and to log every one of them on the platform before the closing session in September.";
const rows = [
  row(1, "session_record", "[00:02:10] Coach: What do we actually know about them, and what are we guessing?\n[00:19:05] Coach: Here, let me just rewrite that job statement for you.\n[00:31:40] Coach: What would you ask them if you could not mention the product at all?"),
  row(2, "coach_self_report", `<PARSED TEXT FOR PAGE: 1 / 12>\n\nI stepped in on scope, method and wording, and left the fieldwork with the team.\n\n${LONG}`),
  row(3, "correspondence", LONG),
];
const { index } = assembleEvidence(rows);
const Q = { know: { segment_id: "E1.1", quote: "What do we actually know about them" }, rewrite: { segment_id: "E1.2", quote: "let me just rewrite that job statement for you" }, ask: { segment_id: "E1.3", quote: "What would you ask them if you could not mention the product at all" }, self: { segment_id: "E2.1", quote: "I stepped in on scope, method and wording" }, fake: { segment_id: "E1.1", quote: "You are doing everything perfectly, keep going exactly like this" } };
const item = (id: string, status: ExpectedItem["status"], materiality: ExpectedItem["materiality"] = "undecided"): ExpectedItem => ({ id, kind: "session", label: `Session ${id}`, date: "24 Jun 2026", status, sources: status === "missing" ? [] : [1], note: "", materiality });
const inv = (items: ExpectedItem[], extra: Partial<Readiness> = {}): Readiness => ({ ...EMPTY_READINESS, items, ...extra });
const dev = (over: Partial<NonNullable<RawAssessment["development_review"]>["items"][number]>) => ({ kind: "opportunity" as const, title: "Asking before offering wording", pattern: "isolated" as const, what_stood_out: "w", moment: "In the July session you offered a rewrite.", citations: [Q.rewrite], counterexamples: [], counterexample_note: "", for_your_consideration: "What might they have written?", something_to_try: "\"How would you put that in their words?\"", keep_going: "Keep building on it.", ...over });
const raw = (items: ReturnType<typeof dev>[], status: RawAssessment["criteria"][number]["status"] = "demonstrated"): RawAssessment => ({
  brief: { headline: "h", engagement_summary: "s", what_the_evidence_shows: "a", what_it_cannot_show: "b" },
  criteria: CRITERION_KEYS.map((key, i) => ({ key, status: i === 0 ? status : "demonstrated", coach_behavior: "c", team_outcome: "t", missing_evidence: "", confidence: "high" as const, confidence_rationale: "r", citations: [{ ...(i === 0 && status !== "demonstrated" ? Q.rewrite : Q.know), about: "coach_behavior" as const, stance: "supports" as const }] })),
  contradictions: [], strengths: [], growth_feedback: [{ observation: "UNANCHORED GROWTH POINT", suggestion: "s", citations: [] }], follow_up_questions: [],
  provisional_recommendation: { value: "mixed_reviewer_judgment_needed", rationale: "r" }, overall_confidence: { level: "medium", rationale: "r" }, candidate_feedback_draft: "Thank you.",
  development_review: { opening: "Your scoping stood out.", items, closing: "Onward." },
});
const guarded = (items: ReturnType<typeof dev>[]) => applyGuards(raw(items), index);
const review = (extra: Partial<ReviewRow> = {}, report = {}): ReviewRow => ({ id: "r1", assessment_id: "a2", decision: "in_progress", overrides: {}, flag_resolutions: {}, candidate_feedback: "", reviewer_note: "", evidence_request: "", signed_off: false, admin_snapshot: EMPTY_ADMIN, reviewer_name: "Nico", created_at: "2026-12-10T06:00:00Z", report: { ...EMPTY_REPORT, ...report }, ...extra });
const input = (over: Partial<ReportInput> = {}): ReportInput => ({ label: "Case", candidateRef: "Candidate A", dataBasis: "real", metadata: EMPTY_METADATA, admin: EMPTY_ADMIN, version: 2, rubricVersion: "rv", model: "model-x", createdAt: "2026-12-10T05:00:00Z", result: guarded([dev({}), dev({ kind: "strength", title: "Separating facts from guesses", citations: [Q.know, Q.ask], pattern: "repeated" })]).result, coverage: assembleEvidence(rows).coverage, guardReport: null, review: null, ...over });
const md = (i: ReportInput, kind: "reviewer" | "candidate") => blocksToMarkdown(reportBlocks(i, kind).blocks);

describe("evidence readiness gate", () => {
  it("keeps missing, partial and not-assessed evidence as open gaps, and one gap is enough to stay preliminary", () => {
    expect(readinessSummary(EMPTY_READINESS).state).toBe("not_recorded");
    expect(readinessSummary(inv([item("a", "present"), item("b", "present")])).state).toBe("final");
    const many = inv([...Array.from({ length: 30 }, (_, i) => item(`p${i}`, "present")), item("x", "partial")]);
    expect(readinessSummary(many).state).toBe("preliminary");
    for (const status of ["missing", "partial", "not_assessed"] as const) expect(readinessSummary(inv([item("a", "present"), item("b", status)])).open).toHaveLength(1);
  });
  it("blocks a final sign-off until a reviewer waives the gaps in writing or marks each one not material", () => {
    const open = inv([item("a", "present"), item("b", "missing")]);
    expect(signOffBlocker(open, "")).toMatch(/1 evidence gap is still open/);
    expect(signOffBlocker(open, "ok")).not.toBeNull();
    expect(signOffBlocker(open, "The recap and the closing transcript cover what this session decided.")).toBeNull();
    expect(signOffBlocker(inv([item("a", "present"), item("b", "missing", "not_material")]), "")).toBeNull();
    expect(signOffBlocker(inv([item("a", "present"), item("b", "missing", "material")]), "")).not.toBeNull();
    expect(signOffBlocker(EMPTY_READINESS, "")).toMatch(/No evidence inventory/);
    expect(signOffBlocker(inv([item("a", "present")]), "")).toBeNull();
  });
  it("reports extraction separately from completeness, with positions, duplicates and the versions that read a source", () => {
    const facts = sourceFacts([...rows, { ...row(4, "correspondence", "x"), sha256: "abc" }, { ...row(5, "correspondence", "y"), sha256: "abc" }] as never, [{ version: 1, evidence_ids: [uid(1)] }, { version: 2, evidence_ids: [uid(1), uid(2)] }]);
    expect(facts[0]).toMatchObject({ extraction: "Text read", passages: 3, times: "00:02:10 to 00:31:40", versions: [1, 2] });
    expect(facts[1]).toMatchObject({ pages: "1 page with text (p. 1–1)", versions: [2], overlap: [{ seq: 3, paragraphs: 1 }] });
    expect(facts[3]!.sameFileAs).toEqual([5]);
    const line = sourceLine(facts[0]!, { ...EMPTY_SOURCE_NOTE, original_pages: 20, full_pages: 12, partial_pages: "p. 13", completeness: "partial" });
    expect(line).toContain("Extraction: Text read, 3 passages");
    expect(line).toContain("Completeness (reviewer): Incomplete. Original: 20 pages, 12 extracted in full, partly extracted: p. 13.");
    expect(sourceLine(facts[0]!, undefined)).toContain("Completeness (reviewer): Not checked.");
  });
  it("tells the AI what is missing so a gap is never read as a weakness, and survives unknown stored shapes", () => {
    const text = inventoryForModel(inv([item("a", "present"), { ...item("b", "missing"), label: "Kickoff", date: "29 Jun 2026" }], { sources: { [uid(2)]: { ...EMPTY_SOURCE_NOTE, origin: "candidate_authored", visuals: "unverified" } } }), rows);
    expect(text).toContain("Readiness: Preliminary");
    expect(text).toContain("Session: Kickoff (29 Jun 2026) — Missing");
    expect(text).toContain("E2: completeness not checked; images/tables present, not verified; origin: written by the candidate afterwards (not independent corroboration)");
    expect(readinessOf({ items: "nonsense" })).toEqual(EMPTY_READINESS);
    expect(readinessOf(null)).toEqual(EMPTY_READINESS);
  });
});

describe("development review", () => {
  it("drops any point whose quote is not in the sources and never shows one moment as a habit", () => {
    const out = guarded([dev({}), dev({ title: "Invented praise", kind: "strength", citations: [Q.fake] }), dev({ title: "Claimed habit", pattern: "repeated", citations: [Q.rewrite] }), dev({ title: "Real habit", kind: "strength", pattern: "repeated", citations: [Q.know, Q.ask] }), dev({ title: "Own account", kind: "strength", citations: [Q.self], counterexamples: [Q.fake], counterexample_note: "invented" })]);
    const items = out.result.development_review!.items;
    expect(items.map((i) => i.title)).toEqual(["Asking before offering wording", "Claimed habit", "Real habit", "Own account"]);
    expect(items.map((i) => i.pattern)).toEqual(["isolated", "isolated", "repeated", "isolated"]);
    expect(items[3]).toMatchObject({ self_report_only: true, counterexamples: [], counterexample_note: "" });
    expect(out.result.flags.filter((f) => f.kind === "development_unanchored")).toHaveLength(2);
  });
  it("still reads an earlier version that has no development review", () => {
    const { development_review: _omit, ...old } = raw([]);
    const out = applyGuards(old, index);
    expect(out.result.development_review).toBeUndefined();
    expect(md(input({ result: out.result }), "candidate")).toContain(`# ${CANDIDATE_TITLE}`);
  });
  it("gives the candidate an anchored, separate development review under the new title", () => {
    const candidate = md(input(), "candidate"), internal = md(input(), "reviewer");
    expect(candidate.startsWith(`# ${CANDIDATE_TITLE}`)).toBe(true);
    for (const text of ["## Your development review", "A moment from your engagement", "For your consideration", "Something to try", "Keep going", "Seen more than once", "Seen once in the evidence", '"let me just rewrite that job statement for you" — E1 Source 1, 00:19:05', "## Certification outcome (separate from your development review)", "Certified Strategyzer Coach, Additional evidence required and Further development before certification"]) expect(candidate).toContain(text);
    expect(candidate.indexOf("## Your development review")).toBeLessThan(candidate.indexOf("## Certification outcome"));
    expect(candidate).not.toContain("UNANCHORED GROWTH POINT");
    expect(internal).toContain("UNANCHORED GROWTH POINT");
    expect(internal).toContain("## Development review (as drafted for the candidate)");
  });
});

describe("readiness and version comparison in the reports", () => {
  const readiness = inv([item("a", "present"), { ...item("b", "missing"), label: "Kickoff" }], { updated_by: "Lee", updated_at: "2026-12-10T05:30:00Z" });
  const v1 = applyGuards(raw([], "weakness_demonstrated"), index).result;
  const withAll = input({ readiness, facts: sourceFacts(rows, [{ version: 2, evidence_ids: [uid(1)] }]), previous: { version: 1, result: v1, evidenceSeqs: [1] }, review: review({}, { gap_waiver: "WAIVER TEXT that explains the gap fully." }) });
  it("marks both reports preliminary and shows the same expected-evidence list, keeping materiality and the waiver internal", () => {
    const candidate = md(withAll, "candidate"), internal = md(withAll, "reviewer");
    for (const text of [candidate, internal]) { expect(text).toContain("PRELIMINARY — based on the available evidence only. 1 expected item was missing"); expect(text).toContain("| Session: Kickoff | 24 Jun 2026 | Missing |"); }
    expect(candidate).toContain("## What this review is based on");
    for (const hidden of ["WAIVER TEXT", "Not yet decided by a reviewer", "Source inventory", "Changes from AI version"]) expect(candidate).not.toContain(hidden);
    for (const shown of ["WAIVER TEXT", "Not yet decided by a reviewer", "### Source inventory", "Extraction: Text read"]) expect(internal).toContain(shown);
    expect(md(input(), "reviewer")).toContain("None recorded. A final sign-off is blocked");
  });
  it("compares two versions by rating, confidence and the excerpts behind them without changing either", () => {
    const before = JSON.stringify(v1);
    const cmp = compareVersions({ version: 1, result: v1, evidenceSeqs: [1] }, { version: 2, result: withAll.result, evidenceSeqs: [1, 2, 3] });
    expect(cmp).toMatchObject({ from: 1, to: 2, sourcesAdded: [2, 3], ratingChanges: 1 });
    expect(cmp.criteria[0]).toMatchObject({ from: "weakness_demonstrated", to: "demonstrated", kept: 0 });
    expect(cmp.criteria[0]!.addedLines[0]).toContain("What do we actually know about them");
    expect(cmp.criteria[0]!.removedLines[0]).toContain("let me just rewrite");
    expect(cmp.criteria[1]).toMatchObject({ changed: false, kept: 1, added: [], removed: [] });
    expect(JSON.stringify(v1)).toBe(before);
    const internal = md(withAll, "reviewer");
    expect(internal).toContain("## Changes from AI version 1 to version 2");
    expect(internal).toContain("Weakness shown in evidence → Demonstrated");
  });
});

describe("reviewer-edited development draft", () => {
  const edit = (over: Partial<DevelopmentEdit["items"][number]> = {}): DevelopmentEdit => ({ opening: "Edited opening.", closing: "Edited closing.", edited_by: "Lee", items: [{ kind: "opportunity", title: "GROUPED POINT", pattern: "repeated", what_stood_out: "w", moment: "Two moments.", citations: [Q.rewrite, Q.ask], counterexamples: [Q.know], counterexample_note: "You also asked.", for_your_consideration: "c", something_to_try: "\"What did they say?\"", keep_going: "k", ...over }] });
  it("accepts only quotes that are word for word in the stored evidence, and a habit only with two passages", () => {
    const ok = checkDevelopmentEdit(edit(), index);
    expect(ok.problems).toEqual([]);
    expect(ok.resolved.items[0]!.citations[0]).toMatchObject({ seq: 1, locator: "00:19:05", sourceClass: "session_record" });
    expect(checkDevelopmentEdit(edit({ citations: [Q.rewrite, Q.fake] }), index).problems[0]).toMatch(/was not found word for word in E1\.1/);
    expect(checkDevelopmentEdit(edit({ citations: [Q.rewrite] }), index).problems[0]).toMatch(/needs quotes from at least two different passages/);
    expect(checkDevelopmentEdit(edit({ citations: [], pattern: "isolated" }), index).problems[0]).toMatch(/add at least one quote/);
    expect(checkDevelopmentEdit(edit({ counterexamples: [Q.fake] }), index).problems).toHaveLength(1);
  });
  it("shows the edited draft to the candidate and keeps the AI's own draft, ratings and result unchanged in the internal report", () => {
    const base = input();
    const before = JSON.stringify(base.result);
    const saved = review({}, { development_edit: checkDevelopmentEdit(edit(), index).resolved });
    const candidate = md({ ...base, review: saved }, "candidate"), internal = md({ ...base, review: saved }, "reviewer");
    expect(candidate).toContain("GROUPED POINT");
    expect(candidate).toContain('"let me just rewrite that job statement for you" — E1 Source 1, 00:19:05');
    expect(candidate).toContain("grouped and edited by Lee");
    expect(candidate).not.toContain("Asking before offering wording");
    for (const text of ["## Development review (as drafted for the candidate)", "Asking before offering wording", "## Development review as edited for the candidate", "GROUPED POINT"]) expect(internal).toContain(text);
    expect(JSON.stringify(base.result)).toBe(before);
    expect(reportBlocks({ ...base, review: saved }, "candidate").model.criteria.map((x) => x.final)).toEqual(reportBlocks(base, "candidate").model.criteria.map((x) => x.final));
    expect(developmentFromEdit({ ...edit(), items: [{ ...edit().items[0]!, citations: [Q.rewrite] }] })).toBeNull();
  });
});
