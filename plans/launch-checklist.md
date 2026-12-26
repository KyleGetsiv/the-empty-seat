# Launch checklist

For launch on Monday, January 4, 2027 (fallback January 10). Content freeze is Saturday, January 2. Written 2026-12-26; update it as items close.

The launch criteria are in `plans/rebuild-2026-12.md`. This file is the owner's part: what to click, and the steps on the day.

## Before the freeze (by January 2)

Owner:

1. **Review inbox.** Admin, Earnings. Run "Report review inbox" (Actions) first; its log sorts everything waiting into approve, approve the quote only, reject, and needs your eye, with a reason for each.
2. **Drafts to edit or accept.** Admin, Site content: `methodology_body`, `thesis_paragraphs`, `landscape_intro`, `landscape_china`, `landscape_regulatory`. The site shows a draft from the code in place of each row's older text. The edit box holds that same draft, under a yellow note saying so; Save makes it yours, with or without changes. `earnings_intro_all` has no row yet and shows its draft until one is added.
3. **Admin pages.** `/admin/health`, `/admin/auto-published`, the review inbox. No agent session has seen these pages; they are checked only by tests.
4. **Robotaxi Tracker.** Send the saved Gmail draft to Ethan, or decide that launch goes without community counts.
5. **Click every page below** on a phone and on a laptop.

Agents:

6. Site check ("Check live site" in Actions) green on two consecutive days.
7. `/admin/health` green for 48 hours.
8. No open Codex finding on any merged or open pull request.

## Pages to click

| Page | What should be true |
| --- | --- |
| `/` | Six operators. Every figure has a label (Company, Press), a date and a source link. Old figures say "May be out of date". No blended score. |
| `/operators/waymo-one`, `/operators/tesla-robotaxi`, `/operators/zoox`, `/operators/apollo-go`, `/operators/pony-ai`, `/operators/weride` | A summary, cities grouped by status, figures over time, and quotes that are whole sentences. Tesla's Bay Area says "human driver on board". |
| `/fleet` | Company figures and press figures in separate columns. Dates read as dates. |
| `/cities` | Five ranked cities, then the rest. |
| `/cities/san-francisco-bay-area`, `/cities/dallas-fort-worth`, `/cities/austin-metro`, `/cities/houston-metro`, `/cities/las-vegas-valley` | One line per operator, each with a source line or "source not on file". Tesla in the Bay Area is marked "Human driver on board". |
| `/earnings` | Eight companies. Quotes are whole sentences. Documents that said nothing are listed. |
| `/earnings/<any document>` | The quotes, each with a link to the source document. |
| `/landscape` | The table, the supervision groups, the California chart, both maps. |
| `/waymo` | The ride-count chart, the city timeline, the California chart, the map, milestones. |
| `/methodology` and `/methodology/sources` | The text describes a multi-operator site. Every source opens. |

## On the day

1. Owner: read the morning's site check and `/admin/health`.
2. Owner: in Vercel, Settings, Environment Variables, set `SITE_PUBLIC` to `true` for Production and redeploy. Until then every page tells search engines not to index it. No agent holds Vercel access, and this setting is on the owner-yes list.
3. Owner: point the domain, if one is being used (also on the owner-yes list).
4. Agent: run the site check against the public address and read every page in the table once more.
5. Owner: post.

## After launch, in order

Remaining earnings companies; the Waymo implied standalone P&L; an economics page and NHTSA crash data; Robotaxi Tracker fleet counts if permitted; email dispatch.
