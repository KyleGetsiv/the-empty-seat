# Lane 34: Tesla and Zoox deep dives

Asked for by the owner on 2026-12-27: "a tesla and zoox deep dive, similar to waymos". His answers:

- **Own pages, one nav link.** `/tesla` and `/zoox` like `/waymo`. The "Waymo" header link becomes "Deep dives" and lists all three.
- **Milestones: yes, sourced, live.** That is lane 35 (a checked write route and the researched rows). This lane shows them when they exist.
- **Tesla chart: the Texas DMV register.** That is lane 36. This lane leaves the slot.
- **Unlink the Milestones page** until he rewrites it.

This moves the site toward the rebuild plan's own principle: no operator gets structurally deeper treatment. Waymo's page stays as it is.

## Goal

A reader can open one page per operator that says, in order: what the operator is, what it discloses, where it runs and since when, what a regulator's own file shows, what the company has said in its filings, what happened when, and what is missing.

## How

- `lib/deep-dives.ts`: the list of deep dives (`DEEP_DIVES`), the milestones read for one company, and the Zoox quarterly rows from the CPUC pilot-tier series already on file.
- `components/deepdive/OperatorDeepDive.tsx`: one server component, built from the operator profile's data (`getOperatorProfile`), so the figures, cities, quotes and partners are the same rows the profile and the scoreboard show. Sections with nothing to show are left out, never padded.
- `app/(public)/tesla/page.tsx`, `app/(public)/zoox/page.tsx`, `app/(public)/deep-dives/page.tsx`.
- Narrative in two parts (changed after Codex review of pull request 121). Counts, dates and city statuses are written from the rows by `deepDiveFacts` (`lib/deep-dives.ts`): when the operator first carried riders, how many cities are open, on a waitlist or employee-only, which measures are disclosed and which are not. Framing is four drafts in `lib/copy-drafts.ts` (`deepdive_tesla_intro`, `deepdive_tesla_gaps`, `deepdive_zoox_intro`, `deepdive_zoox_gaps`) that hold no number, date or status, marked as drafts and replaceable in Admin, Site content. The admin lists a draft that has no row yet and its editor creates the row on the first save.
- Navigation: "Waymo" becomes "Deep dives" (`/deep-dives`). The homepage's closing line points there. An operator profile with a deep dive links to it.
- Milestones belong to a company. `RecentMilestones` on `/waymo` and the `/milestones` index read Waymo's only: without this, the first Tesla milestone written by lane 35 would appear under "Key moments in Waymo's commercial history". The links from `/waymo` to the `/milestones` index are removed (owner's decision); a milestone's own page still opens from its card.
- The live site check starts from the three new pages too.

## What the owner should see

Header: "Deep dives". `/deep-dives`: three entries. `/tesla` and `/zoox`: name, a short account, the four figures, a city timeline and the cities by status, (Zoox) its California filings chart and table, earnings quotes, partners, and a closing section on what is not disclosed. No milestones or Tesla chart until lanes 35 and 36.

## Must not change

`/waymo`'s sections and their order. Any figure. The scoreboard. Operator profiles, apart from one link.

## Acceptance tests

`scripts/test-deep-dives.ts`:
1. `DEEP_DIVES` names Waymo, Tesla and Zoox, each with a page file that exists and a ranked program.
2. Rendered from a fixture profile: the name, the figures section, the cities, the quotes, and the gaps text; no milestones heading when there are none, and the heading with each headline when there are.
3. `zooxQuarterRows` keeps Zoox's quarters in date order with trips and miles, and nothing from another program.
4. The header links to `/deep-dives`, not `/waymo`; the index links all three.
5. `RecentMilestones` and the `/milestones` index filter by Waymo's company; `/waymo` no longer links to the index.
6. Each new draft is marked and non-trivial; none contains an em dash.
7. The site check's start pages include the three new routes.
8. `deepDiveFacts` writes the lead sentences and the list of undisclosed measures from city rows and cells, and changes when they change; no draft contains a number or a year.
9. A draft key with no row is listed in the admin and its editor saves with an upsert; an unknown key is still a 404.
10. Each regulator quarter links to its filing; a quarter with no link is counted and not shown, in the table or the chart.
