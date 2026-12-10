// Real Engagement Assessment — authenticated, reviewer/admin-only entry points. There is no
// public route: every handler validates the signed-in user, verifies the role, and then works
// through that user's own client so row and storage policies are enforced a second time.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertReviewerAccess } from "./reviewer-access";
import { adminSchema, metadataSchema, reviewSchema } from "./engagement-assessment";

const caseId = z.object({ caseId: z.string().uuid() }).strict();
const guard = async (context: { supabase: any; userId: string }) => { await assertReviewerAccess(context.supabase, context.userId); return context.supabase as any; };

export const listEngagementCases = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const client = await guard(context);
  const { engagementCapability } = await import("./engagement.server");
  const cap = await engagementCapability(client);
  if (!cap.available) return { available: false, cases: [] };
  const r = await client.from("engagement_cases").select("id,label,candidate_ref,data_basis,created_at,updated_at,engagement_assessments(version,status),engagement_reviews(decision,signed_off,created_at,report)").order("updated_at", { ascending: false }).limit(200);
  if (r.error) throw new Error("Cases could not be loaded.");
  return { available: true, cases: r.data as any[] };
});

export const createEngagementCase = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ label: z.string().trim().min(1).max(160), candidateRef: z.string().trim().max(160), dataBasis: z.enum(["synthetic", "real"]), metadata: metadataSchema.optional() }).strict())
  .handler(async ({ data, context }) => {
    const client = await guard(context);
    const r = await client.from("engagement_cases").insert({ label: data.label, candidate_ref: data.candidateRef, data_basis: data.dataBasis, metadata: data.metadata ?? {} }).select("id").single();
    if (r.error) throw new Error("The case could not be created. This area may not be installed yet.");
    return { id: r.data.id as string };
  });

export const getEngagementCase = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(caseId).handler(async ({ data, context }) => {
  const client = await guard(context);
  const { loadCase } = await import("./engagement.server");
  return loadCase(client, data.caseId);
});

export const updateEngagementCase = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(caseId.extend({ label: z.string().trim().min(1).max(160), candidateRef: z.string().trim().max(160), metadata: metadataSchema, admin: adminSchema }).strict())
  .handler(async ({ data, context }) => {
    const client = await guard(context);
    const r = await client.from("engagement_cases").update({ label: data.label, candidate_ref: data.candidateRef, metadata: data.metadata, admin_requirements: data.admin }).eq("id", data.caseId).select("id").maybeSingle();
    if (r.error || !r.data) throw new Error("The details could not be saved.");
    return { ok: true };
  });

export const addEngagementEvidence = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d as Record<string, unknown>)
  .handler(async ({ data, context }) => {
    const client = await guard(context);
    const { addEvidence } = await import("./engagement.server");
    return addEvidence(client, data);
  });

export const setEngagementEvidenceExcluded = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ evidenceId: z.string().uuid(), excluded: z.boolean(), reason: z.string().trim().max(300) }).strict())
  .handler(async ({ data, context }) => {
    const client = await guard(context);
    const r = await client.from("engagement_evidence").update({ excluded_at: data.excluded ? new Date().toISOString() : null, excluded_reason: data.excluded ? data.reason : null }).eq("id", data.evidenceId).select("id").maybeSingle();
    if (r.error || !r.data) throw new Error("The source could not be updated.");
    return { ok: true };
  });

export const recordEngagementAuthorization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(caseId).handler(async ({ data, context }) => {
  const client = await guard(context);
  const { recordAuthorization } = await import("./engagement.server");
  return recordAuthorization(client, data.caseId);
});

export const runEngagementAssessment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(caseId).handler(async ({ data, context }) => {
  const client = await guard(context);
  const { runAssessment } = await import("./engagement.server");
  const { ENGAGEMENT_MODEL, generateEngagementAssessment } = await import("./engagement-assess.server");
  return runAssessment(client, data.caseId, generateEngagementAssessment, ENGAGEMENT_MODEL);
});

export const saveEngagementReview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => reviewSchema.parse(d)).handler(async ({ data, context }) => {
  const client = await guard(context);
  const { saveReview } = await import("./engagement.server");
  return saveReview(client, data);
});

export const downloadEngagementEvidence = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ evidenceId: z.string().uuid() }).strict()).handler(async ({ data, context }) => {
  const client = await guard(context);
  const { downloadOriginal } = await import("./engagement.server");
  return downloadOriginal(client, data.evidenceId);
});

export const saveEngagementReadiness = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ caseId: z.string().uuid(), readiness: z.record(z.string(), z.unknown()) }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const client = await guard(context);
    const { saveReadiness } = await import("./engagement.server");
    return saveReadiness(client, data.caseId, data.readiness);
  });
