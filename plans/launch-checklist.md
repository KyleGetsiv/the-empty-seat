# Launch checklist

For launch on Sunday, January 10, 2027. Content freeze is Friday, January 8. Written 2026-12-26; updated 2026-12-27 for the new date, the launch additions in `plans/roadmap-2027-01.md` and the pages shipped that day. Update it as items close.

The launch criteria are in `plans/rebuild-2026-12.md`. This file is the owner's part: what to click, and the steps on the day.

## Before the freeze (by January 8)

Owner:

1. **Review inbox.** Admin, Earnings. Run "Report review inbox" (Actions) first; its log sorts everything waiting into approve, approve the quote only, reject, and needs your eye, with a reason for each.
2. **Drafts to edit or accept.** Admin, Site content: `methodology_body`, `thesis_paragraphs`, `landscape_intro`, `landscape_china`, `landscape_regulatory`. The site shows a draft from the code in place of each row's older text. The edit box holds that same draft, under a yellow note saying so; Save makes it yours, with or without changes. `earnings_intro_all` has no row yet and shows its draft until one is added.
3. **Admin pages.** `/admin/health`, `/admin/auto-published`, the review inbox. No agent session has seen these pages; they are checked only by tests.
4. **Robotaxi Tracker.** Decided 2026-12-27: launch goes without community counts. Whether and when to write to Ethan is open; nothing is sent by an agent.
5. **Click every page below** on a phone and on a laptop.
6. **Domain and mailing address.** Choose and register the custom domain, and give a physical mailing address for the email footer. Both are needed for the subscribe box. If either is missing at the freeze, subscribe ships in week 1 and launch goes ahead.
7. **Resend key.** Set it as a secret in Vercel and GitHub yourself. It never goes in a chat.
8. **Merge the migrations** the launch additions need (subscribers, and the changelog's public read if its plan calls for one). Agents prepare them; you merge.

Agents:

9. Site check ("Check live site" in Actions) green on two consecutive days.
10. `/admin/health` green for 48 hours.
11. No open Codex finding on any merged or open pull request.
12. The four launch additions built, each from its own plan file: changelog, data download, machine-readable layer, subscribe box.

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
| `/deep-dives` | Links to the Waymo, Tesla and Zoox pages. (Shipped 2026-12-27.) |
| `/tesla`, `/zoox` | City sentences, groups and the timeline use only city rows with a source, a date and a tier; other rows are listed as "not counted". Every milestone has a source. (Shipped 2026-12-27.) |
| `/changelog` | Launch addition. Newest first. Each entry shows the old value, the new value, the date, the tier and a source link. No typo fixes. |
| `/data` | Launch addition. The CSV and JSON files download and match the scoreboard. A license line and a "cite this" block. |
| Footer, any page | Launch addition, if the domain is ready. Subscribe, receive the confirmation email, confirm, then unsubscribe in one click. |
| `/methodology` and `/methodology/sources` | The text describes a multi-operator site. Every source opens. |

## On the day

1. Owner: read the morning's site check and `/admin/health`.
2. Owner: in Vercel, Settings, Environment Variables, set `SITE_PUBLIC` to `true` for Production and redeploy. Until then every page tells search engines not to index it. No agent holds Vercel access, and this setting is on the owner-yes list.
3. Owner: point the domain, if one is being used (also on the owner-yes list).
4. Agent: run the site check against the public address and read every page in the table once more.
5. Owner: post.

## After launch, in order

See `plans/roadmap-2027-01.md`. Week 1: Atom feed, data-freshness page, and subscribe if it missed launch. Then remaining earnings companies, the monthly dispatch and the Texas DMV series; a disclosed unit economics table; the Waymo downloadable model and a guidance ledger.
