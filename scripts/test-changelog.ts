// The change log page: entries, grouping, the 30-day mark. No database.
// Run: npx tsx scripts/test-changelog.ts
// Plan: plans/lane-40-changelog.md (part 40b).

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangelogBody, LOG_BEGAN } from "@/components/changelog/ChangelogBody";
import { CellBody, Scoreboard } from "@/components/scoreboard/Scoreboard";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { FIGURE_FIELDS, buildChangelog, changedCellKeys, tierWordFor, type ChangeLookups, type ChangeRow } from "@/lib/changelog";
import { PAGE_SIZE, readAllPages } from "@/lib/changelog-data";
import { START_PAGES, checkPage, visibleText, warnings } from "@/lib/checks/live-site";
import { METHODOLOGY_VERSIONS, currentMethodologyVersion } from "@/lib/methodology-versions";
import { buildScoreboard } from "@/lib/scoreboard";
import { STATIC_ROUTES } from "@/lib/site-map";

let failures = 0;
const pending: Promise<void>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  const pass = () => console.log(`ok    ${name}`);
  const fail = (err: unknown) => {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  };
  try {
    const result = fn();
    if (result instanceof Promise) pending.push(result.then(pass, fail));
    else pass();
  } catch (err) {
    fail(err);
  }
}

const WAYMO_CO = "c-waymo";
const TESLA_CO = "c-tesla";
const ALPHABET = "c-alphabet";
const lookups: ChangeLookups = {
  companies: new Map([
    [WAYMO_CO, { name: "Waymo" }],
    [TESLA_CO, { name: "Tesla" }],
    [ALPHABET, { name: "Alphabet" }],
  ]),
  programs: new Map([
    ["p-waymo", { name: "Waymo One", slug: "waymo-one" }],
    ["p-tesla", { name: "Tesla Robotaxi", slug: "tesla-robotaxi" }],
    ["p-nuro", { name: "Uber with Nuro", slug: "uber-nuro-lucid" }],
  ]),
  programByCompany: new Map([
    [WAYMO_CO, { name: "Waymo One", slug: "waymo-one" }],
    [TESLA_CO, { name: "Tesla Robotaxi", slug: "tesla-robotaxi" }],
  ]),
  rankedSlugs: new Set(["waymo-one", "tesla-robotaxi"]),
  sources: new Map([["s-1", { url: "https://waymo.test/year" }]]),
  events: new Map([["e-1", { slug: "alphabet-q3-2026-earnings-call", label: "Alphabet Q3 2026: Earnings call" }]]),
};

let n = 0;
const row = (over: Partial<ChangeRow>): ChangeRow => ({
  id: `id-${String(++n).padStart(3, "0")}`,
  changed_at: "2026-12-28T10:00:00.000Z",
  table_name: "disclosed_metrics",
  record_id: "r-1",
  company_id: WAYMO_CO,
  program_id: null,
  earnings_event_id: null,
  subject: "fleet_size",
  field: "value",
  old_value: null,
  new_value: "7000",
  as_of: "2026-12-22",
  source_id: "s-1",
  source_tier: "company_disclosed",
  kind: "added",
  ...over,
});

// visibleText puts a space where a tag was; a reader sees none before a comma or a colon.
const flat = (html: string) => visibleText(html).replace(/ ([,:])/g, "$1");

const render = (rows: ChangeRow[], truncated = false) => renderToStaticMarkup(createElement(ChangelogBody, { days: buildChangelog(rows, lookups), truncated }));

test("7. entries are newest first, each with old value, new value, date, tier and source link", () => {
  const rows = [
    row({ changed_at: "2026-12-28T09:00:00.000Z" }),
    row({ changed_at: "2026-12-29T09:00:00.000Z", kind: "updated", old_value: "7000", new_value: "7500", as_of: "2027-01-05" }),
    row({ changed_at: "2026-12-29T11:00:00.000Z", kind: "corrected", subject: "weekly_rides", old_value: "925000", new_value: "926000" }),
  ];
  const days = buildChangelog(rows, lookups);
  assert.deepEqual(days.map((d) => d.date), ["2026-12-29", "2026-12-28"]);
  assert.deepEqual(days[0].entries.map((e) => e.kind), ["Correction", "Update"]);
  const update = days[0].entries[1];
  assert.equal(update.who, "Waymo One");
  assert.equal(update.whoHref, "/operators/waymo-one");
  assert.equal(update.what, "Fleet size");
  assert.equal(update.from, "7,000");
  assert.equal(update.to, "7,500");
  assert.equal(update.asOf, "Jan 5, 2027");
  assert.equal(update.tier, "company");
  assert.equal(update.sourceUrl, "https://waymo.test/year");
  const text = flat(render(rows));
  assert.ok(text.includes("Waymo One, Fleet size: 7,000 to 7,500 · as of Jan 5, 2027 · company · source"), text);
  assert.ok(text.includes("Rides per week: 925,000 to 926,000"));
  // The intro names the day the log began; the day headings come after it.
  assert.ok(text.indexOf("December 29, 2026") < text.lastIndexOf("December 28, 2026"));
  assert.ok(render(rows).includes('href="https://waymo.test/year"'));
});

test("7b. a figure with no source is listed and its numbers are withheld; missing lookups never throw", () => {
  const rows = [
    // No source at all, a source that is gone, and an unsourced snapshot: the admin editor allows the last.
    row({ source_id: null, source_tier: "press_reported", new_value: "4321" }),
    row({ source_id: "s-gone", company_id: "c-gone", kind: "removed", old_value: "8765", new_value: null, subject: "cities_count" }),
    row({ table_name: "competitor_snapshots", program_id: "p-gone", company_id: null, field: "vehicle_count", source_id: null, source_tier: "estimated", kind: "corrected", old_value: "1111", new_value: "2222" }),
    // A city's status is not a figure: it is shown, and says its source is missing.
    row({ table_name: "cities", subject: "Miami", field: "status", kind: "updated", old_value: "announced", new_value: "employee", source_id: null, source_tier: null, company_id: TESLA_CO }),
  ];
  const days = buildChangelog(rows, lookups);
  const figures = days[0].entries.filter((e) => e.what !== "Miami: status");
  assert.equal(figures.length, 3);
  for (const e of figures) assert.deepEqual([e.withheld, e.from, e.to, e.asOf], [true, null, null, null], e.what);
  const html = render(rows);
  const text = flat(html);
  assert.equal((text.match(/a figure with no source on file, so it is not shown/g) ?? []).length, 3);
  for (const n of ["4321", "4,321", "8765", "8,765", "1111", "1,111", "2222", "2,222"]) assert.ok(!text.includes(n), `an unsourced figure (${n}) reached the page`);
  assert.ok(text.includes("An operator no longer on file, Cities live: a figure with no source on file"));
  assert.ok(text.includes("Tesla Robotaxi, Miami: status: announced to employees only"));
  assert.equal((text.match(/source not on file/g) ?? []).length, 1, "only the city line says its source is missing");
  assert.ok(!html.includes(">source</a>"));
  // The same figure with its source is shown in full.
  assert.ok(flat(render([row({ new_value: "4321" })])).includes("Fleet size: 4,321"));
  assert.equal(tierWordFor("earnings_disclosed"), "company");
  assert.equal(tierWordFor("estimated"), "community");
  assert.equal(tierWordFor("something_new"), null);
  assert.equal(tierWordFor(null), null);
});

test("7c. cities, dates, sources and tiers each read as what they are", () => {
  const days = buildChangelog(
    [
      row({ table_name: "cities", subject: "Austin", field: "status", kind: "updated", old_value: "waitlist", new_value: "public", company_id: TESLA_CO, program_id: "p-tesla" }),
      row({ table_name: "cities", subject: "Austin", field: "status_as_of", kind: "corrected", old_value: "2026-06-22", new_value: "2026-06-23", company_id: TESLA_CO }),
      row({ field: "source_id", kind: "corrected", old_value: "s-0", new_value: "s-1" }),
      row({ field: "source_tier", kind: "corrected", old_value: "press_reported", new_value: "company_disclosed" }),
      row({ table_name: "competitor_snapshots", program_id: "p-nuro", company_id: null, subject: "snapshot", field: "snapshot_date", kind: "corrected", old_value: "2026-11-01", new_value: "2026-11-02" }),
      row({ subject: "paid_rides_weekly_estimate" }),
    ],
    lookups,
  );
  const e = days[0].entries.reverse();
  assert.deepEqual([e[0].who, e[0].what, e[0].from, e[0].to], ["Tesla Robotaxi", "Austin: status", "waitlist", "open to the public"]);
  assert.deepEqual([e[1].what, e[1].from, e[1].to], ["Austin: status date", "Jun 22, 2026", "Jun 23, 2026"]);
  assert.deepEqual([e[2].what, e[2].from, e[2].to], ["Fleet size: source", null, "a new source"]);
  assert.deepEqual([e[3].what, e[3].from, e[3].to], ["Fleet size: who stated it", "press", "company"]);
  // A program that is not ranked has a name and no profile link.
  assert.deepEqual([e[4].who, e[4].whoHref, e[4].what], ["Uber with Nuro", null, "Scoreboard figures: date"]);
  assert.equal(e[5].what, "Paid rides weekly estimate");
});

test("8. the 30-day mark shows for a change 29 days old and not for one 31 days old", () => {
  const board = buildScoreboard([
    { slug: "waymo-one", name: "Waymo One", cells: { fleet_size: { value: 7000, asOf: "2026-12-22", tier: "company_disclosed", sourceUrl: "https://waymo.test/year" }, paid_rides: { value: 925000, asOf: "2026-12-22", tier: "company_disclosed", sourceUrl: "https://waymo.test/year" } } },
    { slug: "tesla-robotaxi", name: "Tesla Robotaxi", cells: { cities_live: { value: 8, asOf: "2026-11-09", tier: "press_reported", sourceUrl: "https://press.test/t" } } },
  ]);
  const now = new Date("2027-01-27T12:00:00.000Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const keys = (rows: ChangeRow[]) => changedCellKeys(rows, lookups, board, now).sort();
  assert.deepEqual(keys([row({ changed_at: daysAgo(29) })]), ["waymo-one:fleet_size"]);
  assert.deepEqual(keys([row({ changed_at: daysAgo(31) })]), []);
  // A snapshot entry finds its program directly; a metric entry through its company.
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), table_name: "competitor_snapshots", company_id: null, program_id: "p-tesla", subject: "cities_count", field: "cities_serving_public", new_value: "8", as_of: "2026-11-09" })]), ["tesla-robotaxi:cities_live"]);
  // Only the very figure the cell shows marks it.
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), new_value: "6500" })]), [], "an older reading added late must not mark the cell");
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), as_of: "2026-10-01" })]), [], "the same number for another date must not mark the cell");
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), kind: "removed", old_value: "7000", new_value: null })]), []);
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), field: "source_id", new_value: "s-1" })]), [], "a source swap is not a figure change");
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), subject: "fleet_size_partial" })]), []);
  assert.deepEqual(keys([row({ changed_at: daysAgo(1), company_id: "c-gone" })]), []);
  assert.deepEqual(keys([row({ changed_at: new Date(now.getTime() + 86_400_000).toISOString() })]), [], "a row dated in the future is not trusted");
});

test("8b. the cell says changed only when told to, and the scoreboard passes the key through", () => {
  const cell = { value: 7000, asOf: "2026-12-22", tier: "company_disclosed" as const, sourceUrl: "https://waymo.test/year" };
  const props = { cell, isLeader: true, stale: false, note: null, withheld: false, dateLabel: { prefix: "as of", explain: "" }, compact: true };
  const wrap = (el: ReturnType<typeof createElement>) => visibleText(renderToStaticMarkup(createElement(TooltipProvider, null, el)));
  assert.ok(!wrap(createElement(CellBody, props)).includes("changed"));
  assert.ok(wrap(createElement(CellBody, { ...props, changed: true })).includes("· changed"));
  const board = buildScoreboard([{ slug: "waymo-one", name: "Waymo One", cells: { fleet_size: cell } }]);
  const table = (changedCells?: string[]) => wrap(createElement(Scoreboard, { data: board, caption: "t", compact: true, changedCells }));
  assert.ok(!table().includes("changed"));
  assert.equal((table(["waymo-one:fleet_size"]).match(/· changed/g) ?? []).length, 1);
  assert.ok(!table(["waymo-one:paid_rides"]).includes("changed"), "an undisclosed cell is never marked");
});

test("8c. the scoreboard reads every figure change in the window, not the page's newest 400", async () => {
  // Paging: a full page means there may be more; a short page ends it.
  const data = Array.from({ length: 2500 }, (_, i) => i);
  const calls: [number, number][] = [];
  const all = await readAllPages(async (from, to) => {
    calls.push([from, to]);
    return data.slice(from, to + 1);
  });
  assert.equal(all.length, 2500);
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]]);
  assert.equal(PAGE_SIZE, 1000);
  assert.deepEqual(await readAllPages(async () => [], 10), []);
  assert.equal((await readAllPages(async (from, to) => data.slice(from, to + 1).filter((n) => n < 10), 10)).length, 10, "a page that is exactly full is followed by one more read");
  // It refuses to mark the scoreboard from a partial read.
  await assert.rejects(readAllPages(async (from, to) => Array.from({ length: to - from + 1 }, () => 0), 10, 3), /refusing to mark the scoreboard from a partial read/);
  // The homepage uses the complete read, filtered to figure rows; the page keeps its limit.
  const src = readFileSync("lib/changelog-data.ts", "utf8");
  const fn = src.slice(src.indexOf("export async function getFigureChangesSince"));
  for (const part of ['.in("table_name", ["disclosed_metrics", "competitor_snapshots"])', '.in("field", [...FIGURE_FIELDS])', '.neq("kind", "removed")', ".gte(\"changed_at\"", ".range(from, to)"]) assert.ok(fn.includes(part), part);
  assert.ok(!fn.includes(".limit("), "the scoreboard's read must not be capped");
  const home = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.ok(home.includes("getFigureChangesSince(") && !home.includes("getChangelog("));
  assert.deepEqual([...FIGURE_FIELDS], ["value", "vehicle_count", "cities_serving_public", "autonomous_miles_cumulative", "weekly_rides"]);
});

test("9. quotes approved for one document on one day are one line with a count and a link", () => {
  const m = (over: Partial<ChangeRow>) => row({ table_name: "waymo_mentions", subject: "mention", field: "review_status", new_value: "approved", as_of: null, source_id: null, source_tier: null, company_id: WAYMO_CO, earnings_event_id: "e-1", ...over });
  const rows = [m({}), m({}), m({}), m({ changed_at: "2026-12-29T01:00:00.000Z" }), m({ kind: "removed", old_value: "approved", new_value: null }), m({ earnings_event_id: "e-gone" }), m({ company_id: TESLA_CO }), row({})];
  const days = buildChangelog(rows, lookups);
  const first = days.find((d) => d.date === "2026-12-28")!;
  // Three approvals as one line, a withdrawal, a document that is gone, a second company in the same document, and the figure.
  assert.equal(first.entries.length, 5);
  const published = first.entries.find((e) => e.to === "3 quotes published")!;
  assert.equal(published.what, "Alphabet Q3 2026: Earnings call");
  assert.equal(published.whatHref, "/earnings/alphabet-q3-2026-earnings-call");
  assert.equal(published.who, "Waymo");
  assert.ok(first.entries.some((e) => e.who === "Tesla" && e.to === "1 quote published"), "quotes about another company in the same document are their own line");
  assert.ok(first.entries.some((e) => e.kind === "Removed" && e.to === "1 quote withdrawn"));
  assert.ok(first.entries.some((e) => e.what === "Earnings quotes" && e.whatHref === null), "a document that is gone still gets a line");
  assert.equal(days.find((d) => d.date === "2026-12-29")!.entries[0].to, "1 quote published");
  const html = render(rows);
  assert.ok(html.includes('href="/earnings/alphabet-q3-2026-earnings-call"'));
  assert.ok(flat(html).includes("Waymo, Alphabet Q3 2026: Earnings call: 3 quotes published · the document"), flat(html));
});

test("10. an empty log says when it began, and the page passes the site check with no em dash", () => {
  const html = `<main>${render([])}</main>`;
  const text = visibleText(html);
  assert.ok(text.includes("No changes have been recorded since the log began."));
  assert.ok(text.includes("The log began on December 28, 2026."));
  assert.equal(LOG_BEGAN, "2026-12-28");
  assert.deepEqual(checkPage("/changelog", 200, html), []);
  assert.deepEqual(warnings("/changelog", html), []);
  const full = `<main>${render([row({}), row({ kind: "corrected", old_value: "1", new_value: "2" })], true)}</main>`;
  assert.deepEqual(checkPage("/changelog", 200, full), []);
  assert.deepEqual(warnings("/changelog", full), []);
  assert.ok(visibleText(full).includes("Older changes are kept and not shown on this page."));
  assert.ok(!/\u2014/.test(full));
});

test("11. the page is reachable: sitemap list, site check, footer, and the refresh helper", () => {
  assert.ok(STATIC_ROUTES.some((r) => r.path === "/changelog"));
  assert.ok((START_PAGES as readonly string[]).includes("/changelog"));
  assert.ok(readFileSync("components/sections/PageShell.tsx", "utf8").includes('href="/changelog"'));
  assert.ok(readFileSync("lib/revalidate-figures.ts", "utf8").includes('revalidatePath("/changelog")'));
  assert.ok(/export const revalidate = 3600;/.test(readFileSync("app/(public)/changelog/page.tsx", "utf8")));
});

test("12. the methodology carries a version, a date and a log, newest first", () => {
  assert.ok(METHODOLOGY_VERSIONS.length >= 1);
  assert.equal(currentMethodologyVersion(), METHODOLOGY_VERSIONS[0]);
  for (const [i, v] of METHODOLOGY_VERSIONS.entries()) {
    assert.ok(/^\d+\.\d+$/.test(v.version), v.version);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(v.date), v.date);
    assert.ok(v.changes.length > 0 && v.changes.every((c) => c.length > 20 && !c.includes("\u2014")));
    if (i > 0) assert.ok(METHODOLOGY_VERSIONS[i - 1].date >= v.date, "versions are not newest first");
  }
  const page = readFileSync("app/(public)/methodology/page.tsx", "utf8");
  assert.ok(page.includes("currentMethodologyVersion()") && page.includes('id="rule-changes"') && page.includes('href="/changelog"'));
});

Promise.all(pending).then(() => {
  if (failures > 0) {
    console.error(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall changelog tests passed");
});
