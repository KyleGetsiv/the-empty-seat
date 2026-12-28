# Lane 39: machine-readable layer

From `plans/roadmap-2027-01.md`, launch addition C. The owner, 2026-12-27: "The site also needs to be easily readable by LLMs like Claude." This pulls dev plan v3 7.1 (sitemap, robots, structured data) forward and adds `llms.txt`. Front-end lane. Build after lane 38, because it points at the data files.

## Goal

A crawler or a language model gets every published figure, its date and its source without running JavaScript, and can find every public page.

## What the owner should see

Nothing new on existing pages except one plain table under the Waymo rides chart. Behind the pages:
- `/sitemap.xml` lists every public route.
- `/robots.txt` blocks everything while `SITE_PUBLIC` is off, and allows everything and names the sitemap once it is on.
- `/llms.txt` is a short plain-text guide: what the site is, its rules for reading a figure, and links to the key pages and the data files.
- The homepage and `/data` carry Schema.org Dataset markup with the license.

## How

- `app/sitemap.ts`: static routes, the six operator profiles, every city page, every earnings permalink, the three deep dives. Slugs come from the same functions the pages use (`RANKED_PROGRAMS`, `getCityPages`, `getEarningsEventIndex`), so a page cannot exist without a sitemap entry.
- `app/robots.ts`: reads `SITE_PUBLIC`, the same switch as the noindex header in `proxy.ts` and the meta robots tag in the root layout. One helper, `lib/site.ts`, holds the switch and the site origin so the three cannot disagree.
- `app/llms.txt/route.ts`: text built from the same route list.
- Dataset JSON-LD through a small server component. Values only from data already on the page.
- The disclosed rides chart draws in the browser, so its figures are not in the HTML. `NationalTrajectory` gains a plain table of the same points (date, weekly rides, who stated it, source link), collapsed under a "Show the figures" disclosure so the page reads the same.

## The rule this adds

Every published figure is present in the server-rendered HTML as text. A chart that draws in the browser needs a table of the same values on the page. This goes into `AGENTS.md` under Data principles in the same pull request; it is a new principle, not a change to the owner-yes list.

## Not verified

How reliably crawlers read `llms.txt` is unknown. The server-rendered HTML and the data files are the part that counts.

## Must not change

Any figure. The noindex behavior while `SITE_PUBLIC` is off. Admin, auth and API routes stay out of the sitemap.

## Acceptance tests

`scripts/test-machine-readable.ts`, no database:
1. `robots` with the switch off disallows everything and names no sitemap; with it on, allows everything and names the sitemap.
2. The route list holds every public `page.tsx` under `app/` that takes no parameter (read from the file tree, so a new page fails the test until it is listed), and no admin, auth, api or preview route.
3. The sitemap builder turns operator, city and earnings slugs into absolute URLs on the site origin.
4. `llms.txt` names the data files, the methodology page and the license, and has no em dash.
5. The rides table renders every chart point's value, date and source link as text.
6. The Dataset markup parses as JSON and carries the license URL.
