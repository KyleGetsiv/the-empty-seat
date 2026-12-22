# Lane 2: operator profiles

Written 2026-12-22. Front-end lane (Claude). No migration. Depends on: migration 0014 (applied), lane 1 for shared mapping helpers.

## Goal

One page per ranked operator, `/operators/[slug]`, that answers: where does this operator run, what has it disclosed, how solid is each figure, and what has been said about it on earnings calls. Same structure for every operator; sparse operators show their gaps.

## Sections, top to bottom

1. **Header.** Program name, lead company, parent, supervision label, the company's `status_summary`.
2. **Disclosed figures.** The four scoreboard measures from the latest snapshot, each with tier, as-of date, source and the stale marker, plus "N of 4 disclosed". Reuses lane 1's mapping.
3. **Cities.** From `cities` for this program (Waymo: by company, since its rows have no `program_id`), grouped by status in this order: public, waitlist, employee, announced, paused. Each with its launch date where known. Announced cities with no date are listed last and labeled as announced only.
4. **Earnings mentions.** Approved rows from `waymo_mentions` whose subject is this operator's lead company (`coalesce(subject_company_id, the event's subject)`), newest first, capped at 10 with a link to `/earnings`. Each shows the quote, speaker, speaking company and period, and links to the existing earnings permalink. Empty state: "No reviewed earnings mentions yet."
5. **Partners.** Other companies holding roles on the program, with the role label.

## Files

- `lib/operators.ts`: `getOperatorProfile(slug)` through `lib/supabase/public.ts`; pure helpers `groupCitiesByStatus()` and `mentionSubjectId()`.
- `app/(public)/operators/[slug]/page.tsx`: ISR 3600s, `generateStaticParams` for the six ranked slugs, `notFound()` for anything else.
- `components/operators/*`: section components.
- Scoreboard column headers link to the profile.
- `scripts/test-operators.ts`.

## Acceptance tests

1. Cities group in the fixed status order; an unknown status goes last under its own name; an empty group is omitted.
2. `mentionSubjectId` returns the mention's own subject when set and the event's subject when null.
3. Only approved mentions are requested (the query filters on `review_status`, and reads go through the anon client so RLS enforces it regardless).
4. A slug outside the six ranked programs is a 404.
5. A program with no snapshot renders four "Not disclosed" figures and "0 of 4 disclosed".

## Must not change

`/landscape`, `/earnings`, the homepage, the navigation, any table.

## What to click

The preview's `/operators/waymo-one` and `/operators/tesla-robotaxi`. Waymo should show its cities grouped by status and its reviewed earnings quotes. Tesla should show the same layout with visibly more gaps. Figures should match `/scoreboard`.
