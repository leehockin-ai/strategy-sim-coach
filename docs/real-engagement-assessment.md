# Real Engagement Assessment (draft only, reviewer-only)

A separate internal workflow at `/engagements`. It does not change candidate simulation features, the
simulator rubric, existing evaluations or the reviewer dashboard.

## What it does
1. A reviewer or admin creates a case, marked once and permanently as **invented example** or **real material**.
2. Evidence is uploaded as-is (PDF, DOCX, PPTX, text/transcripts, PNG/JPEG/WebP, ZIP of those) or pasted. Each source is labelled
   by type: session record, correspondence, client feedback, coach self-report, deliverable, other.
3. Text is extracted on the server into citable passages: PDF by page, DOCX by paragraph, PPTX by slide (plus speaker notes),
   transcripts by timestamp, other text by paragraph. Original files go to a private store.
4. After a recorded data-handling confirmation, the AI (`openai/gpt-6-astra`, zero-retention endpoint, via the Lovable AI
   gateway SDK) drafts a brief against the nine existing criteria.
5. Deterministic guards then check every AI quote word-for-word against the cited passage and apply the evidence rules.
6. The reviewer sees a one-page brief, only the flagged items, expandable original passages, and records overrides,
   a decision (approve / needs revision / request evidence), final candidate feedback and sign-off. Copy/download only; nothing is sent.

## Rules enforced in code (not left to the model)
- A reading with no verifiable quote becomes **not assessable**.
- A reading supported only by deliverables becomes **not assessable** (artifacts don't show questions or restraint).
- Self-report only → confidence forced to low and flagged.
- Missing evidence (`not_assessable`) is never shown as a weakness and is not a review flag.
- A positive provisional recommendation cannot survive a guard downgrade or a demonstrated weakness. No numeric rule exists.
- No scores, weights or thresholds. `THRESHOLDS.status = "not_configured"` is shown on every case and in every export.
- Rubric version = hash of the simulator rubric text + hash of the real-engagement lens; stored on every AI version.
- Every AI run is a new immutable version; reviews are append-only; the latest human overrides carry forward across re-runs.
- Administrative completion (grandfathered first cohort, masterclass credits earned/required, status) is manual, separate from
  competence, snapshotted into each review, and never computed.

## Privacy and access
- No public route. Pages sit under the signed-in area and check the reviewer/admin role; every server function re-verifies the role
  and then uses the caller's own client, so row and storage policies apply again. No admin client and no client-side secret.
- Tables and the `engagement-evidence` private bucket: reviewer/admin read and add only; no delete; signed-out access revoked.
- **External AI is fail-closed.** It needs (a) a recorded per-case confirmation, and (b) for real material, the server setting
  `ENGAGEMENT_REAL_DATA_AI_AUTHORIZED=true`, which is **not set**. Until then only invented example cases can be assessed.
- Links are stored and shown as references only; nothing fetches a URL.
- ZIPs: central directory validated before any unpacking (≤40 files, ≤8 MB each, ≤30 MB total, ≤100× expansion, no unsafe
  paths, nested archives never opened).

## Verified in this draft (10 Dec 2026)
- 35 unit tests (`src/lib/engagement-*.test.ts`).
- Signed-out and non-reviewer accounts: every table read returns nothing; insert and storage upload are refused; page shows "Reviewer access only".
- Invented example end to end with real AI calls: v1 42/42 and v2 57/57 quotes verified; upload of PPTX, DOCX, PDF, PNG, ZIP, legacy .doc gave the expected states.
- Override → approve → sign-off → download brief → add text for an image → re-run as v2 → override carried forward, v1 review intact.
- Real-material case: AI run stays disabled after confirmation, with the reason shown.
- Desktop and 390 px mobile; keyboard open of a quote.

## Manual test checklist
- [ ] Non-reviewer account: no "Real engagements" link; `/engagements` shows restricted.
- [ ] Create invented example; five sources appear as "Read".
- [ ] Upload a scanned PDF or image → "Needs text"; add text → new linked source.
- [ ] Upload .doc / .xlsx / .exe → "Not supported", nothing stored.
- [ ] Upload a ZIP with a nested ZIP and >40 files → nested not opened; oversized archive refused whole.
- [ ] Run is disabled until the confirmation is recorded.
- [ ] Brief shows "Not configured" thresholds and "Not a decision".
- [ ] Open a quote → original passage shown; text matches the quote.
- [ ] Exclude a source → re-run → it is listed as "Excluded by a reviewer" in coverage.
- [ ] Override a criterion, save, re-run → override carried forward and labelled with its original version.
- [ ] Sign-off impossible unless decision is Approve and a name is given.
- [ ] Copy and download both exports; confirm nothing is emailed.
- [ ] Real-material case: AI switched off; manual notes can be saved.

## Honest limitations
- Images and scanned PDFs are stored but **not read** (no OCR, no image understanding). A reviewer must add the text.
- Legacy .doc/.ppt, spreadsheets, audio and video are not supported. DOCX reads body paragraphs only (no footnotes, comments or tracked deletions); PPTX reads slide and note text, not text inside images.
- Limits: 8 MB per file, 12 MB per ZIP, 150 PDF pages, about 200,000 characters sent to the AI per run. Longer packages are read partly and say so in coverage.
- One AI call per run, kept open by the browser (about a minute). If the page is closed mid-run the version is marked failed after 15 minutes; nothing is scored.
- Source type is chosen by the reviewer; a wrong label weakens the self-report/observed distinction. The "invented only" confirmation is an attestation — the app cannot inspect whether uploaded material is really invented.
- The real-engagement lens is a wording adaptation of the simulator rubric and has **not** been approved by a methodology owner.
- The AI can still misread tone or context; quote checking proves a quote exists, not that the interpretation is right.
- Evidence can be excluded but not deleted from the app. Removing an original needs an administrator.
- When this draft is accepted, the tables arrive automatically but the private file store must be created in the live app; until then uploads refuse and only pasted text works.
- No notification, email or candidate-facing view exists. Candidate consent capture is a checkbox attestation, not a signed record.

## Benchmarks and imported dossiers

- A source added as "Earlier assessment kept as a benchmark" is stored and shown to reviewers but is never placed in the AI input or the citation index, so an AI reading stays independent of it. Covered by a test.
- Recorder transcripts with a time mark on its own line (for example `00:05:00`) are cited by that mark; text exported from a PDF with page markers is cited by page.
- Manual check: add a benchmark, run an invented case, confirm coverage lists it as "Not read: benchmark kept apart" and no quote cites it.

## Report packages (added 10 Dec 2026)

Two reports are built from the same saved AI version and the same saved review (`src/lib/engagement-report.ts`), as one list
of blocks per kind that is rendered both as the on-screen/print page and as Markdown.

- **Internal reviewer report**: all nine criteria with the AI reading and confidence, the reviewer override shown separately,
  final rating, finding severity, verified excerpts with locators, excerpts pointing the other way, observed weakness kept apart
  from missing evidence, scope, decision rationale, private note, review checklist, withheld excerpts, coverage, sign-off and
  administrative completion.
- **Candidate report**: the same final ratings, findings, outcome and excerpts, plus project context, strengths, development
  priorities, feedback and next steps. It leaves out the decision rationale, private note, checklist, benchmark, AI model details
  and file links. A withheld excerpt keeps its source, position and stance.
- **Rating and severity are separate.** Severity (development opportunity / clarification needed / potential accreditation
  blocker) is entered only by a reviewer; nothing derives it from a rating, and a blocker needs a written reason.
- **Outcome** is one of Certified / Certified with development priorities / Additional evidence required / Not yet certified,
  entered by a reviewer. It can be saved as a proposal for another reviewer to validate; a proposal cannot be signed off.
- The candidate report carries a DRAFT watermark until a final outcome is signed off and the reviewer approves the report.
- Reports use the last **saved** review; unsaved edits are never exported. PDF is produced by the browser's print dialog.
- Stored in `engagement_reviews.report` (jsonb). Older reviews without it read as "no outcome recorded".

Limitations: the PDF depends on the browser's print dialog (headers, footers and page breaks vary by browser); the AI-drafted
narrative text is the same in both reports and is not separately editable per report; redaction hides an excerpt's wording, not
the AI's description of it, so a reviewer should read the narrative for client-sensitive detail before approving; approval and
sign-off are recorded, but nothing is sent and no certificate is issued.

## Evidence Readiness Gate

Each case carries a reviewer-entered **evidence inventory** (`engagement_cases.readiness`):

- **Expected evidence**: every session, artifact and message the engagement should have produced, with a status (present in full, partly present, missing, not assessed directly), the sources that hold it, a note, and a materiality judgement that only a reviewer sets.
- **Source inventory**: for each source, facts worked out from the stored text (passages, first and last position, timestamp range, pages with text, cut-off flag, duplicate files and repeated paragraphs, and which AI versions read it) shown next to what only a person can know (pages in the original, pages extracted in full or in part, images and tables and whether they were checked, who made the record, where it came from).

Rules:

- "Text was read" (extraction) is never presented as "the record is complete". Completeness is a reviewer's note.
- A gap is never a weakness. The AI is given the inventory and told to assess the available evidence only, never to guess at a missing session, page, image or attachment.
- A record written by the candidate afterwards is a coach self-report even when it quotes clients or reports numbers. It is not independent corroboration.
- Readiness is **preliminary** while any gap is open, **ready for a final decision** when none is, and **not recorded** when no inventory exists. There is no count or percentage: one open gap is enough.
- A final sign-off is refused, in the browser and on the server, until each open gap is marked not material or the reviewer writes a waiver. The waiver is shown in the internal report only.
- Each AI version stores the readiness it was run under and the IDs of the sources it read.

## Development review and outcomes

New AI versions also draft a **development review** for the coach, shown in the candidate report under the title "Your Strategyzer Coaching & Development Review". Each point describes one real moment and must keep at least one quote found word for word in the sources; points without one are removed. A point is shown as "seen more than once" only when verified quotes come from at least two different passages. Counterexamples are kept only when their quotes verify. Versions made before this existed are still readable and fall back to the earlier strengths and development lists.

The development review is separate from the certification outcome. Reviewers choose between Certified Strategyzer Coach, Additional evidence required and Further development before certification. The earlier "with development priorities" value is kept only so earlier saved reviews still read correctly: every certified coach receives development feedback.

## Comparing AI versions

When a case has more than one completed AI version, the workspace and the internal report compare the selected version with the one before it: rating and confidence per criterion, excerpts kept, new and no longer cited, and which new excerpts come from newly added sources. Both versions are always kept.
