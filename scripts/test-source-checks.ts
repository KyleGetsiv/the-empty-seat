// The public data-freshness page: which sources are current, late or never
// read, the words a reader sees, and that nothing from job_runs but two
// timestamps can reach the page. No database.
// Run: npx tsx scripts/test-source-checks.ts
// Plan: plans/lane-51-freshness.md.

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FreshnessBody } from "@/components/data/FreshnessBody";
import { START_PAGES, visibleText } from "@/lib/checks/live-site";
import { JOB_EXPECTATIONS } from "@/lib/job-health";
import { PAGE_COPY } from "@/lib/page-copy";
import { STATIC_ROUTES } from "@/lib/site-map";
import { SOURCE_WORDS, checkDay, freshnessTakeaway, lastReadText, lateAfterHours, sourceLines, type SourceCheckRow } from "@/lib/source-checks";
import { voiceProblems } from "@/lib/voice";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const NOW = new Date("2026-12-29T02:00:00Z");
const ago = (hours: number): string => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const row = (job: string, hours: number | null): SourceCheckRow => ({ job, last_success_at: hours === null ? null : ago(hours), first_run_at: ago(24 * 60) });
const ALL_CURRENT = [row("scrape-cpuc", 30), row("scrape-edgar", 5), row("scrape-transcripts", 24 * 20), row("extract-earnings", 3), row("scrape-txdmv", 24 * 3)];

test("1. every scheduled job has its words, and the page lists exactly the jobs the health page watches", () => {
  assert.deepEqual(Object.keys(SOURCE_WORDS).sort(), JOB_EXPECTATIONS.map((e) => e.job).sort());
  const lines = sourceLines(ALL_CURRENT, JOB_EXPECTATIONS, NOW);
  assert.deepEqual(lines.map((l) => l.job), JOB_EXPECTATIONS.map((e) => e.job), "in the health page's order");
  // A job with no wording is a loud failure, not a missing row.
  assert.throws(() => sourceLines([], [{ job: "new-job", label: "New", cadenceHours: 24, toleratedEmptyRuns: 0, timeoutHours: 1 }], NOW), /no public wording for job "new-job"/);
  for (const w of Object.values(SOURCE_WORDS)) for (const text of [w.gives]) assert.deepEqual(voiceProblems(text, "line"), [], text);
});

test("2. a source is current inside its window, late past it, and the window allows for quiet runs", () => {
  const e = (job: string) => JOB_EXPECTATIONS.find((x) => x.job === job)!;
  // Daily SEC job, one quiet run allowed: 72 hours.
  assert.equal(lateAfterHours(e("scrape-edgar")), 72);
  // Weekly transcripts job, six quiet runs allowed: 56 days. Most weeks have no call.
  assert.equal(lateAfterHours(e("scrape-transcripts")), 8 * 24 * 7);
  assert.equal(lateAfterHours(e("scrape-txdmv")), 5 * 24);
  const at = (job: string, hours: number | null) => sourceLines([row(job, hours)], [e(job)], NOW)[0];
  assert.equal(at("scrape-edgar", 71).state, "current");
  assert.equal(at("scrape-edgar", 72).state, "current", "exactly at the limit is not late");
  assert.equal(at("scrape-edgar", 73).state, "late");
  assert.equal(at("scrape-transcripts", 24 * 40).state, "current", "forty days without a new call is a healthy transcripts job");
  assert.equal(at("scrape-transcripts", 24 * 57).state, "late");
  const late = at("scrape-txdmv", 24 * 9 + 5);
  assert.deepEqual([late.state, late.daysSince, late.lateAfterDays], ["late", 9, 5]);
});

test("3. no success on record, an unreadable time or a time in the future all read as never", () => {
  const e = JOB_EXPECTATIONS.find((x) => x.job === "scrape-cpuc")!;
  for (const rows of [[], [row("scrape-cpuc", null)], [{ job: "scrape-cpuc", last_success_at: "soon", first_run_at: null }], [row("scrape-cpuc", -5)]] as SourceCheckRow[][]) {
    const l = sourceLines(rows, [e], NOW)[0];
    assert.deepEqual([l.state, l.lastSuccess, l.daysSince], ["never", null, null]);
    assert.equal(lastReadText(l), "No successful read on record");
  }
  // Another job's success is never borrowed.
  assert.equal(sourceLines([row("scrape-edgar", 1)], [e], NOW)[0].state, "never");
});

test("3b. no success yet and a log younger than the limit: waiting, as the health page reads it, with the day the log began", () => {
  // Seen live on 2026-12-28: the transcripts job had run once since the log began and found no new call.
  const e = JOB_EXPECTATIONS.find((x) => x.job === "scrape-transcripts")!;
  const young = sourceLines([{ job: "scrape-transcripts", last_success_at: null, first_run_at: ago(24 * 5 + 12) }], [e], NOW)[0];
  assert.deepEqual([young.state, young.lastSuccess, young.daysSince, young.lateAfterDays], ["waiting", null, null, 56]);
  assert.equal(lastReadText(young), "None yet. Its log began on Dec 23, 2026, and its limit is 56 days");
  // Once the log is older than the limit, a success was due and there is none: never.
  const old = sourceLines([{ job: "scrape-transcripts", last_success_at: null, first_run_at: ago(24 * 57) }], [e], NOW)[0];
  assert.equal(old.state, "never");
  assert.equal(lastReadText(old), "No successful read on record");
  // A daily job gets the same grace, and no more: three days.
  const edgar = JOB_EXPECTATIONS.find((x) => x.job === "scrape-edgar")!;
  assert.equal(sourceLines([{ job: "scrape-edgar", last_success_at: null, first_run_at: ago(70) }], [edgar], NOW)[0].state, "waiting");
  assert.equal(sourceLines([{ job: "scrape-edgar", last_success_at: null, first_run_at: ago(80) }], [edgar], NOW)[0].state, "never");
  // No row, an unreadable first run or one in the future: there is no log to be young.
  for (const first of [null, "soon", ago(-3)]) assert.equal(sourceLines([{ job: "scrape-transcripts", last_success_at: null, first_run_at: first }], [e], NOW)[0].state, "never");
  // A success always wins over the age of the log.
  assert.equal(sourceLines([{ job: "scrape-transcripts", last_success_at: ago(2), first_run_at: ago(24 * 5) }], [e], NOW)[0].state, "current");
  // The sentence says it without alarm, and adds up.
  const lines = sourceLines([...ALL_CURRENT.filter((r) => r.job !== "scrape-transcripts"), { job: "scrape-transcripts", last_success_at: null, first_run_at: ago(24 * 5) }], JOB_EXPECTATIONS, NOW);
  assert.equal(freshnessTakeaway(lines), "Four of five scheduled sources were read successfully within their schedule. One has none yet and is inside its limit.");
  const three = sourceLines([row("scrape-cpuc", 30), row("scrape-edgar", 100), { job: "scrape-transcripts", last_success_at: null, first_run_at: ago(24 * 5) }, { job: "extract-earnings", last_success_at: null, first_run_at: ago(24 * 40) }, { job: "scrape-txdmv", last_success_at: null, first_run_at: ago(24) }], JOB_EXPECTATIONS, NOW);
  assert.equal(freshnessTakeaway(three), "One of five scheduled sources was read successfully within its schedule. One is late, one has no successful read on record and two have none yet and are inside their limit.");
  for (const l of [lines, three]) assert.deepEqual(voiceProblems(freshnessTakeaway(l), "takeaway"), []);
});

test("4. the cell says the day, and for a late source how late and what its limit is", () => {
  const lines = sourceLines([row("scrape-cpuc", 30), row("scrape-txdmv", 24 * 9)], JOB_EXPECTATIONS, NOW, { "scrape-cpuc": "Q3 2026" });
  const cpuc = lines.find((l) => l.job === "scrape-cpuc")!;
  assert.equal(lastReadText(cpuc), "Dec 27, 2026");
  assert.equal(cpuc.newest, "Q3 2026");
  assert.equal(lastReadText(lines.find((l) => l.job === "scrape-txdmv")!), "Dec 20, 2026. Late: no successful read in 9 days, and 5 is its limit");
  assert.equal(checkDay("2026-12-29T23:59:59Z"), "Dec 29, 2026");
  assert.equal(checkDay("2027-01-01T00:00:00Z"), "Jan 1, 2027", "days are UTC");
});

test("5. the first sentences are computed from the lines and pass the voice rules", () => {
  const all = sourceLines(ALL_CURRENT, JOB_EXPECTATIONS, NOW);
  assert.equal(freshnessTakeaway(all), "All five scheduled sources were read successfully within their schedule.");
  const mixed = sourceLines([row("scrape-cpuc", 30), row("scrape-edgar", 100), row("scrape-transcripts", 24), row("extract-earnings", 3)], JOB_EXPECTATIONS, NOW);
  assert.equal(freshnessTakeaway(mixed), "Three of five scheduled sources were read successfully within their schedule. One is late and one has no successful read on record.");
  assert.equal(freshnessTakeaway(sourceLines([row("scrape-cpuc", 30)], JOB_EXPECTATIONS, NOW)), "One of five scheduled sources was read successfully within its schedule. Four have no successful read on record.");
  assert.equal(freshnessTakeaway(sourceLines([], JOB_EXPECTATIONS, NOW)), "None of five scheduled sources were read successfully within their schedule. Five have no successful read on record.");
  assert.equal(freshnessTakeaway([]), "No scheduled source is on record.");
  for (const rows of [ALL_CURRENT, [row("scrape-edgar", 100)], []]) assert.deepEqual(voiceProblems(freshnessTakeaway(sourceLines(rows, JOB_EXPECTATIONS, NOW)), "takeaway"), []);
  for (const [key, text] of Object.entries(PAGE_COPY.freshness)) {
    if (key === "asOf" || key === "changes" || key === "fromData") continue; // sentence openings finished by the page
    assert.deepEqual(voiceProblems(text, key === "heading" ? "heading" : key === "description" ? "description" : "line"), [], key);
  }
});

const html = (rows: SourceCheckRow[], newest: Record<string, string | null> = {}) =>
  renderToStaticMarkup(createElement(FreshnessBody, { lines: sourceLines(rows, JOB_EXPECTATIONS, NOW, newest), asOf: checkDay(NOW.toISOString()) }));

test("6. the page: one entry per source with its facts, dates as text, nothing bold or colored by state", () => {
  const out = html([...ALL_CURRENT.slice(0, 4), row("scrape-txdmv", 24 * 9)], { "scrape-cpuc": "Q3 2026", "scrape-edgar": "Nov 20, 2026", "scrape-txdmv": "Dec 14, 2026" });
  const text = visibleText(out);
  assert.ok(text.includes("Four of five scheduled sources were read successfully within their schedule. One is late."));
  assert.equal((out.match(/<h2 /g) ?? []).length, 5);
  for (const w of Object.values(SOURCE_WORDS)) assert.ok(text.includes(w.source) && text.includes(w.gives), w.source);
  assert.ok(text.includes("Newest quarter on file Q3 2026") && text.includes("Newest filing on file Nov 20, 2026") && text.includes("Newest report on file Dec 14, 2026"));
  // A source with a newest-record line and nothing on file says so; the reading job has no such line.
  assert.ok(text.includes("Newest call on file None on file"));
  assert.equal((text.match(/on file (?:Q\d|[A-Z][a-z]{2} \d|None)/g) ?? []).length, 4);
  assert.ok(text.includes("Dec 20, 2026. Late: no successful read in 9 days, and 5 is its limit"));
  assert.ok(text.includes("This page was built on Dec 29, 2026."));
  // The four explaining paragraphs were removed at the owner's instruction (2026-12-29, lane 70b). What "late" means stays as one line of small print.
  assert.ok(text.includes(PAGE_COPY.freshness.late) && text.includes(PAGE_COPY.freshness.read) && !text.includes("How to read"));
  const src = readFileSync("components/data/FreshnessBody.tsx", "utf8");
  assert.ok(!/font-bold|font-semibold|font-medium|text-red|text-green|bg-red|bg-green/.test(src));
  // Links stay on the site and are written out, so the link test can read them.
  assert.ok(out.includes('href="/data"') && out.includes('href="/changelog"'));
});

test("7. only two timestamps per job can reach the page from the closed table", () => {
  const read = readFileSync("lib/source-checks-data.ts", "utf8");
  assert.ok(read.includes('supabase.rpc("public_source_checks")'));
  assert.ok(read.includes("createSupabasePublicClient") && !read.includes("supabase/admin") && !read.includes("supabase/server"), "the public client only");
  assert.ok(!/from\("job_runs"\)/.test(read) && !read.includes("detail"), "job_runs is never read directly");
  assert.equal((read.match(/throw new Error\(`freshness: /g) ?? []).length, 5, "every read throws on error");
  assert.ok(!/\.catch\(/.test(read));
  // The newest California quarter is the newest from either permit, Waymo's or a pilot carrier's.
  assert.ok(read.includes('const CPUC_TIERS = ["deployment", "pilot"];') && read.includes('.in("tier", CPUC_TIERS).is("city_id", null)'));
  const pure = readFileSync("lib/source-checks.ts", "utf8");
  assert.ok(!pure.includes("supabase") && !pure.includes("rows_fetched") && !pure.includes("rows_changed"));
  // The migration returns exactly what the row type holds.
  const sql = readFileSync("supabase/migrations/0026_public_source_checks.sql", "utf8");
  assert.ok(sql.includes("returns table (job text, last_success_at timestamptz, first_run_at timestamptz)"));
  const types = readFileSync("lib/supabase/types.ts", "utf8");
  assert.ok(types.includes("public_source_checks: {"));
});

test("8. the page is listed, linked and read by the live check", () => {
  assert.ok(existsSync("app/(public)/data/freshness/page.tsx"));
  const route = STATIC_ROUTES.find((r) => r.path === "/data/freshness");
  assert.ok(route && route.title === "Data freshness");
  assert.ok((START_PAGES as readonly string[]).includes("/data/freshness"));
  assert.ok(readFileSync("components/data/DataPageBody.tsx", "utf8").includes('<a href="/data/freshness"'));
  assert.ok(readFileSync("components/sections/PageShell.tsx", "utf8").includes('<a href="/data/freshness"'));
  const page = readFileSync("app/(public)/data/freshness/page.tsx", "utf8");
  assert.ok(page.includes("export const revalidate = 3600;") && page.includes("getSourceLines(now)"));
});

if (failures > 0) {
  console.error(`\n${failures} source checks test(s) failed`);
  process.exit(1);
}
console.log("\nall source checks tests passed");
