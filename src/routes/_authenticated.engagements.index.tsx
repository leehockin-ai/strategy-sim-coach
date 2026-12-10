import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { ReviewerOnly } from "@/components/EngagementWorkspace";
import { addEngagementEvidence, createEngagementCase, listEngagementCases } from "@/lib/engagement.functions";
import { SYNTHETIC_CASE, SYNTHETIC_SOURCES } from "@/lib/engagement-synthetic";
import { DECISIONS, type Decision } from "@/lib/engagement-assessment";

export const Route = createFileRoute("/_authenticated/engagements/")({
  head: () => ({ meta: [
    { title: "Real engagement assessments · Coach Compass" },
    { name: "description", content: "Reviewer-only workspace for assessing a coach from the evidence of a real client engagement." },
    { property: "og:title", content: "Real engagement assessments · Coach Compass" },
    { property: "og:description", content: "Reviewer-only workspace for assessing a coach from the evidence of a real client engagement." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: () => <ReviewerOnly><CasesPage /></ReviewerOnly>,
});

function CasesPage() {
  const list = useServerFn(listEngagementCases), create = useServerFn(createEngagementCase), addEvidence = useServerFn(addEngagementEvidence);
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ["engagement-cases"], queryFn: () => list() });
  const [label, setLabel] = useState(""), [candidateRef, setCandidateRef] = useState(""), [basis, setBasis] = useState<"synthetic" | "real">("synthetic");
  const [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null);

  async function run(kind: string, work: () => Promise<string>) {
    setBusy(kind); setProblem(null);
    try { const id = await work(); navigate({ to: "/engagements/$caseId", params: { caseId: id } }); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Something went wrong. Nothing was created."); }
    finally { setBusy(null); }
  }
  const createCase = () => run("create", async () => (await create({ data: { label, candidateRef, dataBasis: basis } })).id);
  const createExample = () => run("example", async () => {
    const { id } = await create({ data: { label: SYNTHETIC_CASE.label, candidateRef: SYNTHETIC_CASE.candidateRef, dataBasis: "synthetic", metadata: SYNTHETIC_CASE.metadata } });
    for (const s of SYNTHETIC_SOURCES) await addEvidence({ data: { caseId: id, sourceClass: s.sourceClass, text: { name: s.name, text: s.text } } });
    return id;
  });

  return (
    <Shell>
      <section className="hairline-b">
        <div className="mx-auto max-w-[1200px] px-6 md:px-10 py-12">
          <span className="chip mb-4 inline-flex">Reviewers only · internal</span>
          <h1 className="text-4xl md:text-5xl tracking-tight">Real engagement assessments</h1>
          <p className="mt-4 text-muted-foreground max-w-2xl">
            Assess a coach from the evidence of a past client engagement. Upload the package as it is; the AI drafts a
            brief with quotes from the sources, and you decide. Separate from the simulator and from candidate sessions.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-6 md:px-10 py-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div>
          <h2 className="text-[11px] uppercase tracking-[0.14em] mb-3">Cases</h2>
          {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {error && <p role="alert" className="text-sm text-destructive">Cases could not be loaded.</p>}
          {data && !data.available && (
            <p role="alert" className="border border-ink p-4 text-sm">This area isn't installed in this environment yet, so nothing can be stored or assessed here.</p>
          )}
          {data?.available && (
            <ul className="border border-ink divide-y divide-ink">
              {data.cases.length === 0 && <li className="p-8 text-sm text-muted-foreground text-center">No cases yet. Create one, or try the invented example.</li>}
              {data.cases.map((c: any) => {
                const versions = (c.engagement_assessments ?? []).filter((a: any) => a.status === "completed").length;
                const last = [...(c.engagement_reviews ?? [])].sort((a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at))).at(-1);
                return (
                  <li key={c.id}>
                    <Link to="/engagements/$caseId" params={{ caseId: c.id }} className="flex flex-wrap items-center gap-3 p-4 hover:bg-secondary">
                      <span className="flex-1 min-w-[14rem]">
                        <span className="block font-medium">{c.label}</span>
                        <span className="block text-xs text-muted-foreground">{c.candidate_ref || "No candidate reference"} · updated {new Date(c.updated_at).toLocaleDateString()}</span>
                      </span>
                      <span className="chip">{c.data_basis === "synthetic" ? "Invented example" : "Real material"}</span>
                      <span className="text-xs text-muted-foreground">{versions ? `${versions} AI version${versions === 1 ? "" : "s"}` : "No AI assessment"}</span>
                      <span className="text-xs">{last ? `${DECISIONS[last.decision as Decision] ?? last.decision}${last.signed_off ? " · signed off" : ""}` : "Not reviewed"}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="space-y-6">
          <form className="border border-ink p-5 space-y-3" onSubmit={(e) => { e.preventDefault(); if (label.trim()) void createCase(); }}>
            <h2 className="text-[11px] uppercase tracking-[0.14em]">New case</h2>
            <label className="block text-sm">Case name
              <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={160} required className="mt-1 w-full border border-ink bg-paper px-2 py-1.5 text-sm" />
            </label>
            <label className="block text-sm">Candidate reference <span className="text-muted-foreground">(optional)</span>
              <input value={candidateRef} onChange={(e) => setCandidateRef(e.target.value)} maxLength={160} className="mt-1 w-full border border-ink bg-paper px-2 py-1.5 text-sm" />
            </label>
            <fieldset className="text-sm space-y-1.5">
              <legend className="mb-1">What will this case contain?</legend>
              <label className="flex gap-2 items-start"><input type="radio" name="basis" checked={basis === "synthetic"} onChange={() => setBasis("synthetic")} className="mt-1" /><span>Invented example material only</span></label>
              <label className="flex gap-2 items-start"><input type="radio" name="basis" checked={basis === "real"} onChange={() => setBasis("real")} className="mt-1" /><span>Real engagement material</span></label>
            </fieldset>
            {basis === "real" && (
              <p className="text-xs border border-ink p-2 bg-secondary">AI assessment is switched off for real material until data handling is authorised for Coach Compass. You can store evidence and review it by hand. This can't be changed after the case is created.</p>
            )}
            <button disabled={!!busy || !label.trim()} className="w-full bg-ink text-paper text-sm py-2 disabled:opacity-50">{busy === "create" ? "Creating…" : "Create case"}</button>
          </form>

          <div className="border border-ink p-5 space-y-3">
            <h2 className="text-[11px] uppercase tracking-[0.14em]">Try it with an invented example</h2>
            <p className="text-sm text-muted-foreground">Creates a case with five made-up sources: a session transcript, an email thread, client feedback, the coach's reflection and a finished canvas. No real person or client is described.</p>
            <button type="button" onClick={() => void createExample()} disabled={!!busy} className="w-full border border-ink text-sm py-2 hover:bg-secondary disabled:opacity-50">{busy === "example" ? "Creating example…" : "Create invented example case"}</button>
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        </aside>
      </section>
    </Shell>
  );
}
