import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Logo } from "@/components/Shell";
import { getEngagementCase } from "@/lib/engagement.functions";
import type { AdminRequirements, CaseMetadata, Coverage, GuardedAssessment, ReviewRow } from "@/lib/engagement-assessment";
import { reportExtrasFor } from "@/components/EngagementReadiness";
import { WITHHELD_TEXT, blocksToMarkdown, reportBlocks, type Block, type ReportKind } from "@/lib/engagement-report";

const BTN = "border border-ink px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50";
const BTN_PRIMARY = "bg-ink text-paper px-3 py-1.5 text-sm disabled:opacity-50";
type Version = { id: string; version: number; status: string; created_at: string; model: string; rubric_version: string; coverage: Coverage; result: GuardedAssessment | null; guard_report: { citations_checked: number; citations_verified: number; citations_dropped: number } | null };

export function ReportBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.t === "h1") return <h1 key={i} className="text-3xl tracking-tight mt-6 mb-4">{b.text}</h1>;
        if (b.t === "h2") return <h2 key={i} className="report-h2 text-xl tracking-tight mt-9 mb-3 pt-3 hairline">{b.text}</h2>;
        if (b.t === "h3") return <h3 key={i} className="report-h3 text-base font-medium mt-6 mb-2">{b.text}</h3>;
        if (b.t === "p") return <p key={i} className="text-sm my-2 whitespace-pre-wrap">{b.label && <strong>{b.label}{b.text ? ": " : ""}</strong>}{b.text}</p>;
        if (b.t === "note") return <p key={i} role="note" className={`report-keep text-sm my-3 border border-ink p-3 font-medium ${b.tone === "draft" ? "bg-accent" : "bg-secondary"}`}>{b.text}</p>;
        if (b.t === "kv") return <dl key={i} className="report-keep text-sm my-3 border border-ink divide-y divide-ink">{b.rows.map(([k, v]) => <div key={k} className="grid gap-1 p-2 sm:grid-cols-[14rem_minmax(0,1fr)]"><dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap">{v}</dd></div>)}</dl>;
        if (b.t === "table") return (
          <div key={i} className="my-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Ratings table">
            <table className="w-full text-sm border border-ink border-collapse">
              <thead><tr>{b.head.map((h) => <th key={h} scope="col" className="border border-ink bg-secondary p-2 text-left text-xs uppercase tracking-[0.08em] font-medium">{h}</th>)}</tr></thead>
              <tbody>{b.rows.map((row, r) => <tr key={r} className="report-keep">{row.map((cell, c) => c === 0 ? <th key={c} scope="row" className="border border-ink p-2 text-left font-medium">{cell}</th> : <td key={c} className="border border-ink p-2 align-top">{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        if (b.t === "list") return <ul key={i} className="text-sm my-2 list-disc pl-5 space-y-1">{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>;
        return (
          <div key={i} className="my-2">
            {b.label && <div className="text-xs uppercase tracking-[0.08em] text-muted-foreground mb-1">{b.label}</div>}
            <ul className="space-y-1.5">{b.items.map((q, j) => (
              <li key={j} className="report-keep text-sm border-l-2 border-ink pl-3">
                {q.text === null ? <span className="italic">{WITHHELD_TEXT}</span> : <span>“{q.text}”</span>}
                <span className="block text-xs text-muted-foreground">{q.locator}{q.meta ? ` · ${q.meta}` : ""}</span>
              </li>
            ))}</ul>
          </div>
        );
      })}
    </>
  );
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function EngagementReportPage({ caseId, kind, version }: { caseId: string; kind: ReportKind; version?: number }) {
  const load = useServerFn(getEngagementCase);
  const query = useQuery({ queryKey: ["engagement-case", caseId], queryFn: () => load({ data: { caseId } }), retry: false });
  const [picked, setPicked] = useState<number | null>(version ?? null);
  if (query.isLoading) return <p className="mx-auto max-w-[900px] px-6 py-16 text-sm text-muted-foreground">Loading report…</p>;
  const completed = ((query.data?.assessments ?? []) as Version[]).filter((a) => a.status === "completed" && a.result);
  const current = completed.find((a) => a.version === picked) ?? completed.at(-1);
  if (query.error || !query.data || !current?.result) return (
    <section className="mx-auto max-w-[900px] px-6 py-16">
      <h1 className="text-2xl mb-2">This report isn't available</h1>
      <p className="text-sm text-muted-foreground mb-4">The case may not exist, you may not have reviewer access, or it has no completed assessment yet.</p>
      <Link to="/engagements" className="underline text-sm">Back to cases</Link>
    </section>
  );
  const c = query.data.case as { id: string; label: string; candidate_ref: string; data_basis: string; metadata: CaseMetadata; admin_requirements: AdminRequirements };
  const review = (query.data.reviews as ReviewRow[]).filter((x) => x.assessment_id === current.id).at(-1) ?? null;
  const { title, blocks, draft, model } = reportBlocks({ label: c.label, candidateRef: c.candidate_ref, dataBasis: c.data_basis, metadata: c.metadata, admin: c.admin_requirements, version: current.version, rubricVersion: current.rubric_version, model: current.model, createdAt: current.created_at, result: current.result, coverage: current.coverage, guardReport: current.guard_report, review, ...reportExtrasFor(query.data, current.version) }, kind);
  const slug = c.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "case";
  const file = `${kind === "reviewer" ? "internal-reviewer-report" : draft ? "candidate-report-DRAFT" : "candidate-report"}-${slug}-v${current.version}.md`;
  const other: ReportKind = kind === "reviewer" ? "candidate" : "reviewer";
  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav aria-label="Report controls" className="no-print hairline-b bg-secondary">
        <div className="mx-auto max-w-[900px] px-6 py-3 flex flex-wrap items-center gap-3 text-sm">
          <Link to="/engagements/$caseId" params={{ caseId }} className="underline">← Back to the case</Link>
          <Link to="/engagements/$caseId/report/$kind" params={{ caseId, kind: other }} search={{ v: current.version }} className="underline">{other === "candidate" ? "Switch to the candidate report" : "Switch to the internal reviewer report"}</Link>
          {completed.length > 1 && (
            <label>AI version{" "}
              <select value={current.version} onChange={(e) => setPicked(Number(e.target.value))} className="border border-ink bg-paper px-2 py-1">{completed.map((a) => <option key={a.id} value={a.version}>v{a.version}</option>)}</select>
            </label>
          )}
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={() => window.print()}>Print or save as PDF</button>
            <button type="button" className={BTN} onClick={() => download(file, blocksToMarkdown(blocks))}>Download as Markdown</button>
          </span>
          <p className="w-full text-xs text-muted-foreground">
            Preview of the {kind === "reviewer" ? "internal reviewer report" : "candidate report"}, built from the last saved review of AI version {current.version}. {model.review ? "" : "No review has been saved for this version yet. "}
            {kind === "candidate" && (draft ? "It carries a draft watermark until a reviewer signs off the outcome and approves it. " : "Approved by the reviewer. ")}
            In the print window choose "Save as PDF". Nothing is sent to anyone.
          </p>
        </div>
      </nav>
      {draft && <div aria-hidden className="report-watermark">DRAFT · NOT APPROVED</div>}
      <article className="report-sheet mx-auto max-w-[900px] px-6 py-8" aria-label={title}>
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b text-xs uppercase tracking-[0.12em]">
          <span className="flex items-center gap-3"><Logo /><span>Coach Compass</span></span>
          <span>{kind === "reviewer" ? "Internal · reviewers only" : draft ? "Coaching & Development Review · draft" : "Coaching & Development Review"}</span>
        </header>
        <ReportBlocks blocks={blocks} />
      </article>
    </div>
  );
}
