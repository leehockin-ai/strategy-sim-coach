# Architecture rules

- Live assessment uses bounded public evidence via owner/reviewer RLS and run-bound Scope, never private simulator tables; first-assessment inserts preserve prior AI and human evidence.

- Session status is durable progress, not navigation; a database trigger guards monotonic progress atomically while preserving historical aliases and explicit human re-decisions.
- Seed hidden stakeholder state transactionally only for new sessions; never synthesize trajectories for historical sessions.
- Hidden state is reviewer-readable under role-scoped RLS and server-managed for simulation/evaluation; candidate payloads exclude it and privileged reviewer endpoints verify roles first.
- Canvas compatibility readers normalize saved formats in memory without rewriting historical evidence.
- Stabilization regression tests live beside domain helpers and database behavior tests use the privileged database runner in rolled-back transactions because sandbox SQL access cannot update existing rows.
- The root auth watcher invalidates only identity transitions, not initial hydration or token refresh, to avoid interrupting signed-in data reads.
- Candidate evaluation reads use a shared explicit safe projection; private reviewer notes require role-verified server access because row policies cannot protect columns.
- Scope uses existing conversation/intervention engines alongside a candidate-authored brief; an append-only database trigger captures each changed Scope snapshot atomically without historical backfills, allowing a later submitted chapter to reference a frozen revision.
- An optional Scope sequence records proposed later moves; the existing primary intervention remains Apply's execution contract so Scope changes do not redesign Apply.
- Scope competencies map into existing isolated evaluator sections using brief, transcripts and revision evidence; no new scoring calls or automatic candidate conclusions.
- Scope blocks chapter/link exits while brief changes are unsaved; assessment context samples the original and recent revisions without deleting durable evidence to bound model input.
- Activity definitions are versioned configuration with immutable used versions and a public snapshot per run; runs bind original intervention and saved Scope revision so later choices cannot relabel historical evidence.
- Activity events and artifact revisions append through an owner-checked, row-locked database RPC with request-payload idempotency and optimistic artifact revisions; candidates cannot impersonate system/team actors or supply private annotations.
- Activity simulation truth, participant state and reviewer/evaluator metadata live in separate server-only tables; privileged reviewer functions verify roles before importing the admin client, and future simulation helpers must use the same boundary.
- Canonical Playbook Chapter 2 embeds the existing runtime and preserves the sibling resume route and read-only legacy evidence; non-Playbook and historical-only workspaces retain compatibility, avoiding a duplicate chat engine.
- Technical runtime activity access uses a server-managed allowlist of explicitly marked disposable sessions; test-only definitions never enter ordinary certification selection.- Activity runs dispatch on runtime_type (coach_compass | strategyzer_external); external runs are Level 0 "Linked": Coach Compass stores and launches a candidate-supplied, host-allowlisted URL, never fetches it, stores no Strategyzer credentials, and labels connections candidate-confirmed, never verified.
- External connections are append-only versions (changes supersede, never overwrite) written only through owner-checked RPCs that also append ordered run events; allowed hosts live in a server-managed table, not in code.
- Simulated work is an activity-adapted extractive snapshot of public participant contributions, not external platform state; private team configuration is frozen at room start for reproducible reviewer evidence.
- Working-session outcomes read the run-bound Scope revision by ID and unwrap its Engagement Brief; missing bound evidence never falls back to newer Scope, preserving historical identity.
- The read-only working wall uses presentation adapters over existing team-work revisions and source events; it creates no new evidence store or hidden-truth-derived candidate signals.
- Chapter 2 → 3 for the modern Playbook working session requires a concluded team event or a once-written sessions.working_session_skip reason, enforced in updateSession via the shared chapter2-progress rule; non-Playbook pathways, earlier canvas evidence and already-advanced sessions are exempt so legacy sessions keep working.
- Chapter 3 summary: read-only over the public evidence loader; outcome only from run-bound Scope.

- Private custom practice freezes approved client-visible scenario/roster on ordinary sessions, with restrictive owner policies across evidence and immutable identity; all shared handlers hydrate it so no private catalog or duplicate coaching engine exists.
- Custom practice is excluded from certification submission, reviewer access and rollups in server handlers and schema guards; future launch, AI assessment and formal review have separate server entitlement hooks preserving current authenticated policy.
- Dictation uses a shared stakeholder playback lock and generation-isolated recognition instances; Scope sends invalidate buffers synchronously, and playback resumes only previously enabled microphones so speaker audio cannot become coach evidence.
- Real Engagement Assessment is a separate reviewer/admin-only workflow (engagement_* tables, private bucket) that reuses the simulator rubric text through a versioned lens and never writes simulator evaluations; handlers verify the role then use the caller's client so RLS re-checks, AI output is trusted only after deterministic quote verification and evidence-basis guards, AI versions and reviews are append-only, and external model calls fail closed behind a recorded per-case confirmation plus a server setting for real material.
