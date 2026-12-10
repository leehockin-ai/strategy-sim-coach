// Real Engagement Assessment — rubric reuse and versioning.
// The nine criteria and their focus text are the EXISTING simulator rubric (single source:
// SECTION_RUBRIC). This file only adds a short evidence lens per criterion that translates
// simulator-specific wording ("Step 4", "workspace") to a real engagement. It adds no new
// criteria, weights, scores or thresholds.
import { SECTION_RUBRIC } from "./evaluation.functions";
import { STRATEGYZER_INTELLIGENCE } from "./strategyzer-methodology";

export type CriterionKey = (typeof SECTION_RUBRIC)[number]["key"];

export const ENGAGEMENT_LENS: Record<CriterionKey, string> = {
  situation_framing:
    "Real engagement: how the coach came to understand the client's situation, framed the problem and named the decision the work had to enable — shown by what the coach asked or said at the time.",
  coaching_strategy:
    "Real engagement: the approach the coach chose (a playbook, a sequence, or deliberately none yet) and the reasoning given when it was chosen.",
  stakeholder_navigation:
    "Real engagement: how the coach worked with sponsors and stakeholders — resistance, scope, expectations and commitments — in actual conversations or correspondence. There is no simulator workspace.",
  working_session_facilitation:
    "Real engagement: the coach's live behaviour in working sessions. Needs a session record or independent corroboration; a finished deliverable does not show it.",
  methodological_soundness:
    "Real engagement: Strategyzer rigour in what the coach did and guided the team to do, across all sources.",
  intervention_discipline:
    "Real engagement: the recommendations and next steps the coach gave the client — tight, scoped and matched to readiness.",
  engagement_pathway:
    "Real engagement: how the coach sequenced the work over the life of the engagement. The simulator's five pathway sections are not required; look for sequencing decisions over time.",
  intervention_fit:
    "Real engagement: whether the chosen intervention fitted the situation as it was understood at the time. Ignore simulator fields such as pathway_type or intervention slugs.",
  intervention_execution:
    "Real engagement: how the chosen approach was actually carried out with the team, including honesty about what did not land. Ignore references to simulator workspaces.",
};

export const ENGAGEMENT_CRITERIA = SECTION_RUBRIC.map((s) => ({
  key: s.key as CriterionKey,
  label: s.label,
  simulatorFocus: s.focus as string,
  lens: ENGAGEMENT_LENS[s.key as CriterionKey],
}));
export const CRITERION_KEYS = ENGAGEMENT_CRITERIA.map((c) => c.key) as CriterionKey[];
export function criterionLabel(key: string) {
  return ENGAGEMENT_CRITERIA.find((c) => c.key === key)?.label ?? key;
}

/** Stable short content hash (FNV-1a) so any rubric or methodology edit changes the version. */
export function contentHash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const ENGAGEMENT_LENS_REVISION = 1;
export const RUBRIC_VERSION = `simulator-rubric@${contentHash(JSON.stringify(SECTION_RUBRIC.map((s) => [s.key, s.label, s.focus])))} + engagement-lens r${ENGAGEMENT_LENS_REVISION}@${contentHash(JSON.stringify(ENGAGEMENT_LENS))}`;
export const METHODOLOGY_VERSION = `strategyzer-kernel@${contentHash(STRATEGYZER_INTELLIGENCE)}`;

/** No real-engagement thresholds have been approved. Never invent one here. */
export const THRESHOLDS = {
  status: "not_configured" as const,
  text: "No approved thresholds exist for real engagements. The AI gives no scores and no pass or fail. Its recommendation is provisional, for a human reviewer to decide.",
};
