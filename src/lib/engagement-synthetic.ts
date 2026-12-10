// A fully INVENTED example evidence package for trying the Real Engagement Assessment
// workflow. No real person, client, organisation or engagement is described. It goes through
// the same create/upload paths as any other case.
import type { CaseMetadata, SourceClass } from "./engagement-assessment";

export const SYNTHETIC_CASE = {
  label: "INVENTED EXAMPLE — Harrowgate Tool Library, membership redesign",
  candidateRef: "Example Coach A (invented)",
  metadata: {
    client_context: "Invented: a community tool-lending library with falling renewals.",
    engagement_type: "Six-week coaching engagement with a five-person volunteer board",
    period: "Invented dates: weeks 1–6",
    coach_role: "External Strategyzer coach working with the board; the board owns the work",
    playbooks_used: "Customer Profile interviews, then a Value Proposition Canvas",
    notes: "Entirely invented for demonstration. Nothing here describes a real engagement.",
    reference_links: "",
  } satisfies CaseMetadata,
};

export const SYNTHETIC_SOURCES: Array<{ name: string; sourceClass: SourceClass; text: string }> = [
  {
    name: "Working session 2 — transcript excerpt (invented)",
    sourceClass: "session_record",
    text: `[00:02:10] Coach A: Before we touch the canvas, who exactly stopped renewing? What do we actually know about them, and what are we guessing?
[00:02:41] Priya (board chair): Mostly the newer members. I think they find the opening hours annoying.
[00:03:05] Coach A: You said "I think". Has anyone heard that from a member who left, or is it our own read?
[00:03:22] Tomas (volunteer lead): Honestly it's our read. Nobody has asked them.
[00:04:10] Coach A: Then let's write it up as an assumption, not a pain. What would you need to hear in an interview to change your mind about it?
[00:05:48] Priya: If three or four lapsed members said hours weren't the issue, I'd drop it.
[00:11:30] Tomas: Can we just fill in the value map now? We know what we offer.
[00:11:52] Coach A: We could, but we'd be designing for a customer we haven't spoken to. I'd stop here today. Who will talk to lapsed members this week, and how many?
[00:12:20] Priya: I'll take five. Tomas takes five.
[00:19:05] Coach A: Here, let me just rewrite that job statement for you. "Borrow the right tool for a weekend job without owning it." There, use that one.
[00:19:31] Tomas: Okay. That's better than ours, I suppose.`,
  },
  {
    name: "Email thread with sponsor, week 3 (invented)",
    sourceClass: "correspondence",
    text: `From: Dana (treasurer and sponsor)
To: Coach A
We need the new membership tiers announced at the AGM in two weeks. Can you get the board to sign off the pricing page by Friday?

From: Coach A
To: Dana
I understand the AGM pressure. I don't think the board can responsibly sign off pricing yet: the ten member interviews only finished yesterday and seven of ten said cost was not why they left. What decision do you need from the AGM: approval of new tiers, or approval to test one change with lapsed members first? If it is the second, we can have a one-page proposal by Friday.

From: Dana
To: Coach A
Fine. Approval to test is enough for the AGM. But I want a date for the pricing decision.

From: Coach A
To: Dana
Agreed. The board proposed the 14th of next month, after the test. I'll ask Priya to confirm that with you directly, since it is the board's commitment rather than mine.`,
  },
  {
    name: "Client feedback from the board chair (invented)",
    sourceClass: "client_feedback",
    text: `Coach A kept asking us what we actually knew versus what we assumed, which was uncomfortable but useful. The interviews changed our minds: we had been sure it was about opening hours and price, and it mostly wasn't.

One thing I would mention: in a couple of sessions the coach rewrote our customer jobs and parts of the value proposition for us when we were slow. It was quicker, but I'm not sure the board could redo that step on its own.

The coach was firm with our treasurer about not announcing prices early. That saved us from a mistake.`,
  },
  {
    name: "Coach A reflection, submitted with the package (invented)",
    sourceClass: "coach_self_report",
    text: `Throughout the engagement the board owned every artifact. I never wrote content for them; my role was only to ask questions and hold the process.

I deliberately held back from the Value Map in session 2 because the customer profile was still made of assumptions. I sequenced interviews first, then the canvas.

I believe my facilitation of the final synthesis workshop was strong and the board left fully aligned on next steps.`,
  },
  {
    name: "Final Value Proposition Canvas — text export (invented)",
    sourceClass: "team_artifact",
    text: `Customer segment: Lapsed members who joined in the last 18 months.

Jobs: Borrow the right tool for a weekend job without owning it. Feel competent doing a repair for the first time.

Pains: Not knowing which tool the job needs. Arriving to find the tool already out on loan. Feeling judged for asking basic questions.

Gains: Finishing the job in one weekend. Learning enough to do it alone next time.

Pain relievers: Reserve-ahead for the 20 most borrowed tools. A "which tool do I need" guide at the desk.

Gain creators: A 15-minute hands-on intro when borrowing a tool for the first time.`,
  },
];
