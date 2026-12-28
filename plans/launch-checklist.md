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
7. **Resend key and the subscribe switch.** The subscribe box is built and hidden. To open it, set four things in Vercel (Settings, Environment Variables) yourself, then redeploy: `RESEND_API_KEY`, `SUBSCRIBE_FROM` (for example `The Empty Seat <hello@your-domain>`), `SUBSCRIBE_MAILING_ADDRESS`, and last `SUBSCRIBE_OPEN` = `true`. `/admin/subscribers` shows which are still missing. None of them goes in a chat. Then sign up, confirm and unsubscribe once on your phone. Resend's free plan sends 100 emails a day: on launch day, sign-up number 101 is told to try again later. Its paid plan has no daily limit.
8. **Merge the migrations** the launch additions need. The changelog's (0023) was merged and applied on 2026-12-27. The subscribe box's (`subscribers`) is not written yet. Agents prepare them; you merge.
9. **Two new public statements to read**, both drafts in the code: the license line and the citation on `/data`, and the first entry under "Rule changes" on `/methodology`.

Agents:

10. Site check ("Check live site" in Actions) green on two consecutive days.
11. `/admin/health` green for 48 hours.
12. No open Codex finding on any merged or open pull request.
13. The four launch additions. Built and live as of 2026-12-27: the data download (lane 38), the machine-readable layer (lane 39) and the changelog (lane 40). Built and hidden: the subscribe box (lane 41), which opens when the domain, the mailing address and the Resend key exist (item 7).

## Pages to click

| Page | What should be true |
| --- | --- |
| `/` | Six operators. Every figure has a label (Company, Press), a date and a source link. Old figures say "May be out of date". No blended score. |
| `/operators/waymo-one`, `/operators/tesla-robotaxi`, `/operators/zoox`, `/operators/apollo-go`, `/operators/pony-ai`, `/operators/weride` | A summary, cities grouped by status, figures over time, and quotes that are whole sentences. Tesla's Bay Area says "human driver on board". |
| `/fleet` | Company figures and press figures in separate columns. Dates read as dates. |
| `/cities` | Five ranked cities, then the rest. |
| The five city pages, which are whichever five rank highest that day. On 2026-12-27 the sitemap listed `/cities/dallas-fort-worth`, `/cities/guangzhou`, `/cities/san-francisco-bay-area`, `/cities/austin-metro` and `/cities/houston-metro`; Las Vegas, named here before, was not among them. | One line per operator, each with a source line or "source not on file". Tesla in the Bay Area is marked "Human driver on board". |
| `/earnings` | Eight companies. Quotes are whole sentences. Documents that said nothing are listed. |
| `/earnings/<any document>` | The quotes, each with a link to the source document. |
| `/landscape` | The table, the supervision groups, the California chart, both maps. |
| `/waymo` | The ride-count chart, the city timeline, the California chart, the map, milestones. |
| `/deep-dives` | Links to the Waymo, Tesla and Zoox pages. (Shipped 2026-12-27.) |
| `/tesla`, `/zoox` | City sentences, groups and the timeline use only city rows with a source, a date and a tier; other rows are listed as "not counted". Every milestone has a source. (Shipped 2026-12-27.) |
| `/changelog` | Live. Newest first, by day. Each entry shows the old value, the new value, the date, who stated it and a source link. It says the log began on December 28, 2026. To see an entry appear: change a city's status date in Admin and reload. A figure with no source is listed without its numbers. |
| `/data` | Live. The CSV and JSON files download and match the scoreboard. A license line and a "cite this" block. |
| `/operators/<any>` | Under each figure that has one, "Cite" opens a citation to copy. An undisclosed figure has none. A press figure's citation says the company did not state it. |
| `/earnings/<any document>`, at the foot | "Cite this", with a copy button. |
| `/waymo`, `/landscape` | Under each chart, "Show the figures" opens a table of what the chart plots. Under each map, a list of its cities. |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt` | Robots says `Disallow: /` until launch day. The sitemap lists about 95 addresses. `llms.txt` is readable plain text. |
| `/` when a figure has changed in the last 30 days | That cell reads "changed", and a line above the table links to the changelog. |
| Footer, any page | Launch addition, if the domain is ready. Subscribe, receive the confirmation email, confirm, then unsubscribe in one click. |
| `/methodology` and `/methodology/sources` | The text describes a multi-operator site. Every source opens. |

## On the day

1. Owner: read the morning's site check and `/admin/health`.
2. Owner: in Vercel, Settings, Environment Variables, set `SITE_PUBLIC` to `true` for Production and redeploy. Until then every page tells search engines not to index it. No agent holds Vercel access, and this setting is on the owner-yes list.
3. Owner: point the domain, if one is being used (also on the owner-yes list).
4. Agent: run the site check against the public address and read every page in the table once more. The run's note "site is closed to search engines" must be gone; if it is still there, `robots.txt` is still blocking and the redeploy in step 2 did not take. Open `/robots.txt` and confirm it says `Allow: /` and names the sitemap.
5. Owner: post.

## After launch, in order

See `plans/roadmap-2027-01.md`. Week 1: Atom feed, data-freshness page, and subscribe if it missed launch. Then remaining earnings companies, the monthly dispatch and the Texas DMV series; a disclosed unit economics table; the Waymo downloadable model and a guidance ledger.
