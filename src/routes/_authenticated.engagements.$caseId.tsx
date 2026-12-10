import { createFileRoute } from "@tanstack/react-router";
import { EngagementWorkspace, ReviewerOnly } from "@/components/EngagementWorkspace";

export const Route = createFileRoute("/_authenticated/engagements/$caseId")({
  head: () => ({ meta: [
    { title: "Engagement review workspace · Coach Compass" },
    { name: "description", content: "Reviewer-only brief, evidence and decision for one real engagement assessment." },
    { property: "og:title", content: "Engagement review workspace · Coach Compass" },
    { property: "og:description", content: "Reviewer-only brief, evidence and decision for one real engagement assessment." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: Page,
});

function Page() {
  const { caseId } = Route.useParams();
  return <ReviewerOnly><EngagementWorkspace caseId={caseId} /></ReviewerOnly>;
}
