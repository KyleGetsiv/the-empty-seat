# Lane 39: machine-readable layer

From `plans/roadmap-2027-01.md`, launch addition C. The owner, 2026-12-27: "The site also needs to be easily readable by LLMs like Claude." This pulls dev plan v3 7.1 (sitemap, robots, structured data) forward and adds `llms.txt`. Front-end lane. Build after lane 38, because it points at the data files.

## Goal

A crawler or a language model gets every published figure, its date and its source without running JavaScript, and can find every public page.

## What the owner should see

Nothing new on existing pages except a plain table under each of the three charts that draw in the browser. Behind the pages:
- `/sitemap.xml` lists every public route.
- `/robots.txt` blocks everything while `SITE_PUBLIC` is off, and allows everything and names the sitemap once it is on.
- `/llms.txt` is a short plain-text guide: what the site is, its rules for reading a figure, and links to the key pages and the data files.
- The homepage and `/data` carry Schema.org Dataset markup with the license.

## How

- `app/sitemap.ts`: static routes, the six operator profiles, every city page, every earnings permalink, the three deep dives. Slugs come from the same functions the pages use (`RANKED_PROGRAMS`, `getCityPages`, `getEarningsEventIndex`), so a page cannot exist without a sitemap entry.
- `app/robots.ts`: reads `SITE_PUBLIC`, the same switch as the noindex header in `proxy.ts` and the meta robots tag in the root layout. One helper, `lib/site.ts`, holds the switch and the site origin so the three cannot disagree.
- `app/llms.txt/route.ts`: text built from the same route list.
- Dataset JSON-LD through a small server component. Values only from data already on the page.
- Three charts draw in the browser (Recharts inside a `ResponsiveContainer`), so their figures are not in the HTML:
  - `DisclosedRidesChart` (`/waymo`, in `NationalTrajectory`): date, weekly rides, who stated it, source link.
  - `QuarterlyTripsChart` (`/waymo`, in `Operations`): quarter, trips, the filing it comes from.
  - `CpucComparisonChart` (`/landscape`, and the Zoox deep dive): quarter, operator, trips, the filing.
  Each gains a plain table of exactly the points it plots, under a "Show the figures" `details` disclosure so the page reads the same and the table opens with JavaScript off. Where a page already prints the same series as a table (the Zoox deep dive does), that table counts and no second one is added.
- The two maps draw in the browser too. They plot cities, not figures. The build must confirm that every city a map is given is also listed as text on the same page; where one is not, the page gains a plain list. Test 5c holds it.

## Two pull requests

**39a: the files.** Sitemap, robots, `llms.txt`, the Dataset markup, and `lib/site.ts` as the one switch for `SITE_PUBLIC`. Tests 1 to 4 and 6 to 8.

**39b: figures in the HTML.** The three chart tables, the guard that a new chart needs one, the map check, and the new line in `AGENTS.md`. Tests 5, 5b and 5c.

Added during the 39a build: the live site check is given `/robots.txt`, `/sitemap.xml` and `/llms.txt` by name, because no page links to them. It fails a robots file that is neither fully closed nor fully open (the switch half thrown), a sitemap that is short or lists an admin or localhost address, and an `llms.txt` missing its title, the data file or the methodology. While the site is closed it prints one note saying so, which is how the launch-day run shows the switch moved.

`lib/site.ts` reads each environment variable by name. `proxy.ts` now depends on it, and a switch that read as off there would leave the site unindexed after launch with no error anywhere.

Decided while writing 39b:
- The maps get a plain list of the cities they plot, under a disclosure, every time. The plan first said to check whether each map's cities were already on the page as text and add a list only where they were not. Checking that needs the page's data; a list given the same array as the map is true by construction, and a test holds that each map call passes its array to a list.
- The registry (`lib/chart-tables.ts`) names each drawing component, the server component that carries its values, and every file that renders it. Two tests read the file tree: one fails for a component that imports a drawing library and is not registered; the other fails for a file that renders a chart without its text, or a file the registry does not know about.
- The Zoox deep dive is registered as carrying its own table: it charts only the quarters that table lists.
- Waymo's California quarters have no per-quarter filing link on file (a known gap from the handoff). The tables print those figures unlinked and say so in a line under the table. They do not invent a link.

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
5. For each of the three charts, the table renders every plotted point's value, its date or quarter and its source link as text, from the same array the chart is given.
5b. A guard: every client component that imports `recharts` is named in a short registry beside the table that carries its figures, and the test fails for a chart that is not. A new chart cannot ship without its table.
5c. Every city a map component is given appears as text in the same page's server-rendered output (checked on fixture data for `/waymo` and `/landscape`).
6. The Dataset markup parses as JSON and carries the license URL.
7. The site check queues the three files by name and never sends them, or a data file, to the browser pass.
8. The site check passes the real files and fails: a robots file that allows crawling and names no sitemap, one that blocks everything and names one, a sitemap with under 20 addresses or with a localhost or admin address, and an `llms.txt` without its title.
1b. Only the exact string `true` opens the site; `proxy.ts`, the root layout and `robots.ts` all ask `isSitePublic()` and none reads `SITE_PUBLIC` itself.
