# Lane 3: earnings extraction for eight companies

Written 2026-12-22. Backend lane (Codex) in three pull requests, plus one front-end pull request (Claude, part A2). Depends on: migration 0014 (applied), the publish gate (merged). Parts B and C need decisions from the owner, listed at the end.

## Goal

The earnings tracker covers eight speaking companies (Alphabet, Tesla, Amazon, Uber, Lyft, Baidu, Pony.ai, WeRide) for the last four quarters, and each extracted mention records which operator it is about.

## Part A: subjects and speakers (no new sources, no new secrets)

- `companies`: make sure all eight speakers and every operator they discuss exist, by an idempotent `scripts/seed-earnings-companies.ts` (dry run by default, `--write` to apply, run from a GitHub Actions job, never a session).
- Extraction schema (`lib/extraction/schema.ts`): each mention gains `subject_company_slug`, chosen from a closed list passed in the prompt. The prompt's relevance filter widens from "Waymo or Other Bets" to "robotaxi or autonomous ride-hailing, any operator". Bump the extraction version.
- Widen the pre-model selector too. `selectRelevantPassages()` in `lib/extraction/text.ts` keeps only passages matching `RELEVANCE_PATTERN` (Waymo or Other Bets today) before the model sees anything, so a Tesla or Uber call that never says "Waymo" would yield nothing however the prompt is worded (Codex review, pull request 14). `RELEVANCE_PATTERN` gains the operator names and the generic terms (robotaxi, autonomous ride-hailing, driverless), kept in one list that the prompt's closed subject list is built from. Passage ids must come out identical for every existing stored document: only which passages are kept changes, never how they are numbered.
- Promotion must use the mention's subject, not the event's. Today `updateMention()` and `bulkApprove()` in `app/admin/(protected)/earnings/[id]/page.tsx` build one `promotionContext` from the event's subject and pass it to `promoteMetric()`, which uses it for the candidate lookup and for `disclosed_metrics.company_id`. With mixed-subject events that would publish a Tesla figure under Waymo (Codex review, pull request 14). Resolve the subject per mention, `coalesce(mention.subject_company_id, event.subject_company_id)`, in both paths. This touches a front-end file from a backend lane; it is named here so the exception is deliberate.
- Deduplication must include the subject. `dedupeMentionRows()` in `lib/extraction/run.ts` keys metric mentions on metric, value, period and scope, and other mentions on type and quote text. Two operators reported with the same metric and value on one call would collapse into one mention (Codex review, pull request 14). Add the resolved subject to both keys.
- Persist `subject_company_id` on every new mention. A mention whose slug is not in the list is dropped and logged, as other invalid mentions are.
- Do not change passage derivation (splitting and numbering) in `lib/extraction/text.ts`: the source viewer re-derives passage ids from it.
- Existing Alphabet events are not re-extracted in this part.
- Amended 2026-12-23 at build: the wider prompt and schema sit beside the Waymo ones behind the same `EXTRACTION_SCOPE` switch as the filter, with their own extraction version (2), instead of replacing them. The Waymo reading stays byte-identical until the switch is turned on. The wide schema names a figure's scope `operator` or `parent_segment` in place of `waymo` or `other_bets`.

Acceptance: an end-to-end fixture through `processEvent()` with a document that contains no "Waymo" and no "Other Bets" reaches the (fake) model with its robotaxi passages and yields mentions; passage ids for an existing stored Alphabet fixture are byte-identical before and after; approving one mention, and bulk-approving, on an event whose mentions have two different subjects writes each promoted metric under its own subject's company, and a legacy mention with a null subject still promotes under the event's subject (extend the `decidePromotion` tests; fix(4.5) and 4.12 regression tests still pass); an end-to-end fixture where two subjects have the same metric, value and period keeps both mentions; fixture tests with an injected fake model (the 4.4 pattern) show a two-operator Uber passage yielding two mentions with different subjects; an unknown slug is dropped; `verifyQuote` still gates every quote; the 162 approved Alphabet mentions are untouched.

## Part A2: the public earnings pages show each mention's subject (front-end lane, Claude)

The public pages assume every mention is about Waymo: both mention queries in `lib/earnings-public.ts` omit `subject_company_id`, `PublicMention` has no subject, and `app/(public)/earnings/[slug]/page.tsx` writes "on Waymo" and "about Waymo" into titles and descriptions (Codex review, pull request 14). Once Part A produces mixed-subject events, those pages would attribute a Tesla quote to Waymo.

- Carry the resolved subject (`coalesce(mention.subject_company_id, event.subject_company_id)`) through the public read model, and render it on every mention.
- Titles, descriptions and Open Graph cards name the event's actual subjects, derived from its approved mentions, never a hardcoded company.
- A mixed-subject permalink fixture: one event, approved mentions about two operators, each shown under its own operator.

**Sequencing rule:** Part A's code may merge, but the widened extraction must not run against production until Part A2 is live. Part A therefore ships with the wider relevance pattern behind a flag that defaults to the current behavior, and the flag is turned on in the same pull request that completes Part A2, or after it.

## Part B: sources for the other seven speakers

- EDGAR is the base for all eight: 8-K exhibits (US filers) and 6-K exhibits (Baidu, Pony.ai, WeRide). Extend the existing scraper's filer list; discovery stays on the submissions API, never guessed URLs.
- 6-K needs a schema step first. `earnings_events.event_type` has a check constraint (migration 0012) that allows 10-K, 10-Q, 8-K and four non-SEC types, and the scraper's `TRACKED_FORMS` and `eventTypeFor()` match it; a 6-K insert would be rejected (Codex review, pull request 14). Prerequisite, through the schema lane as its own pull request: a migration that replaces the check with one that also allows `6-K` (and `20-F`, the foreign filers' annual report). It widens what is accepted and touches no rows. Then `TRACKED_FORMS` and `eventTypeFor()` gain the two forms. Mapping a 6-K onto `8-K` was rejected: the event type is shown on the public earnings pages and must say what the document is.
- Fiscal periods for the foreign forms. `fiscalPeriodFor()` in `lib/scrapers/sec-edgar.ts` encodes Alphabet's pattern: only an `8-K` shifts a release date back to the quarter it reports, and only a `10-K` yields an annual label. Left alone, a Q2 results 6-K filed in August would be labeled Q3 and a year-end 20-F labeled Q4 (Codex review, pull request 14). A results 6-K shifts to the preceding quarter as an 8-K does; a 20-F yields the fiscal-year label as a 10-K does; each filer's fiscal year end comes from a per-filer setting, not an assumption that it is December. These labels are the public permalink identity, so they are fixture-tested per form: a results 6-K by release date, and a 20-F.
- Call transcripts: extend `TRANSCRIPT_TARGETS` where Motley Fool publishes them. Where it does not, the quarter is recorded as "no transcript source" on the event, not silently skipped.
- Backfill: last four quarters per speaker, as a dispatchable GitHub Actions job with a per-run cap and a cost line in Slack.

Acceptance: a 6-K event row inserts on staging after the prerequisite migration and is rejected before it; a dry run lists, per speaker per quarter, which documents were found and which were not; a speaker with nothing found fails loudly; every request keeps the existing scraper etiquette in AGENTS.md (identified requests, 2-second spacing).

## Part C: the second reading and the gate

- A second model family reads each extracted passage independently and returns the same structured reading. `decidePublish` decides: agreement plus a verified quote publishes; anything else lands in `proposed_changes` with `gate_decision` and `gate_reasons`.
- The second reader sees only the passage text. It gets no tools and no secrets.

Amended 2026-12-23 at build: part C lands in two steps. Step 1 (built): the second reader, the gate function, and both wired into the write-nothing evaluation so they can be judged on real filings. Step 2 (not built): storing the second reading with each mention and acting on a "publish" decision. Step 2 turns automatic publishing on and is asked of the owner in plain language first. (Asked and answered 2026-12-23: build and turn on, for rides and trips only; cities and fleet counts always go to the inbox. Built the same day.) The gate also refuses to publish on low confidence, a subject mismatch, a segment figure, or a metric the site has no reviewed publishing path for.

Acceptance: with injected fake models, agreement publishes, each disagreement type lands in `proposed_changes` with the right reasons, and nothing reaches a live table without `verifyQuote`.

## Needs the owner before parts B and C

1. **An OpenAI API key as a GitHub secret** for the second reading (a new secret and a new paid service). Until it exists, part C cannot run and every mention waits for manual review, as today.
2. **A spend cap** for the backfill. Rough size: eight speakers, four quarters, two or three documents each, read twice.
3. **Whether to re-extract the existing Alphabet events** under the wider prompt, which would put new pending mentions about other operators into the queue.
