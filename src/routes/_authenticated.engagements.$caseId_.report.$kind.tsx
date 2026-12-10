import { createFileRoute, notFound } from "@tanstack/react-router";
import { ReviewerOnly } from "@/components/EngagementWorkspace";
import { EngagementReportPage } from "@/components/EngagementReport";

export const Route = createFileRoute("/_authenticated/engagements/$caseId_/report/$kind")({
  validateSearch: (search: Record<string, unknown>): { v?: number } => {
    const v = Number(search["v"]);
    return Number.isInteger(v) && v > 0 ? { v } : {};
  },
  beforeLoad: ({ params }) => { if (params.kind !== "reviewer" && params.kind !== "candidate") throw notFound(); },
  head: () => ({ meta: [
    { title: "Engagement assessment report · Coach Compass" },
    { name: "description", content: "Reviewer-only preview of the internal and candidate engagement assessment reports." },
    { property: "og:title", content: "Engagement assessment report · Coach Compass" },
    { property: "og:description", content: "Reviewer-only preview of the internal and candidate engagement assessment reports." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: Page,
});

function Page() {
  const { caseId, kind } = Route.useParams();
  const { v } = Route.useSearch();
  return <ReviewerOnly><EngagementReportPage caseId={caseId} kind={kind === "candidate" ? "candidate" : "reviewer"} {...(v ? { version: v } : {})} /></ReviewerOnly>;
}
