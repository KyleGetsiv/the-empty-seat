// scripts/test-edgar-parser.ts
// Fixture tests for the SEC EDGAR scraper's pure logic (module 4.2). The
// fixture is a trimmed copy of Alphabet's real submissions "recent" block
// as of 2026-08-15. No network.
// Run with: npx tsx scripts/test-edgar-parser.ts

import { readFileSync } from "fs";
import { resolve } from "path";
import { strict as assert } from "assert";
import {
  selectFilings,
  fiscalPeriodFor,
  eventTypeFor,
  pickPressReleaseExhibit,
  EDGAR_FILERS,
  laterDate,
  effectiveSince,
  waitBeforeRequest,
  filingDocUrl,
  type SubmissionsRecent,
} from "@/lib/scrapers/sec-edgar";

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`ok    ${name}`); }
  catch (err) { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); }
}

const recent = JSON.parse(
  readFileSync(resolve(process.cwd(), "lib/scrapers/__fixtures__/edgar-submissions-recent-sample.json"), "utf8")
) as SubmissionsRecent;

test("selectFilings keeps 10-K, 10-Q, and earnings 8-Ks only", () => {
  const f = selectFilings(recent);
  const forms = f.map((x) => `${x.form}:${x.accession}`);
  // 8-K 8.01 (Aug 10) and 8-K 5.07 (Jun 5) must be excluded; 2.02 8-Ks kept.
  assert.deepEqual(forms, [
    "10-Q:0001652044-26-000071",
    "8-K:0001652044-26-000066",
    "10-Q:0001652044-26-000041",
    "8-K:0001652044-26-000038",
    "10-K:0001652044-26-000012",
  ]);
});

test("selectFilings honors --since", () => {
  const f = selectFilings(recent, { since: "2026-07-01" });
  assert.deepEqual(f.map((x) => x.accession), ["0001652044-26-000071", "0001652044-26-000066"]);
});

test("accession dash stripping and doc URL", () => {
  const f = selectFilings(recent).find((x) => x.accession === "0001652044-26-000066")!;
  assert.equal(f.accessionNoDash, "000165204426000066");
  assert.equal(
    filingDocUrl("1652044", f.accessionNoDash, f.primaryDocument),
    "https://www.sec.gov/Archives/edgar/data/1652044/000165204426000066/goog-20260722.htm"
  );
});

test("fiscal period labels: calendar quarters, FY for 10-K", () => {
  assert.equal(fiscalPeriodFor("10-Q", "2026-06-30"), "Q2 2026");
  assert.equal(fiscalPeriodFor("10-Q", "2026-03-31"), "Q1 2026");
  assert.equal(fiscalPeriodFor("10-K", "2025-12-31"), "FY 2025");
  // Earnings 8-K reportDate is the release date: July 22 release covers Q2;
  // Feb 4 release covers Q4 of the prior year.
  assert.equal(fiscalPeriodFor("8-K", "2026-07-22"), "Q2 2026");
  assert.equal(fiscalPeriodFor("8-K", "2026-04-29"), "Q1 2026");
  assert.equal(fiscalPeriodFor("8-K", "2026-02-04"), "Q4 2025");
});

test("eventTypeFor rejects untracked forms", () => {
  assert.equal(eventTypeFor("10-Q"), "10-Q");
  assert.throws(() => eventTypeFor("S-8"), /untracked/);
});

test("pickPressReleaseExhibit finds Alphabet-style and generic EX-99.1 names", () => {
  const alphabet = ["goog-20260722.htm","googexhibit991q22026.htm","R1.htm","FilingSummary.xml","report.css"];
  assert.equal(pickPressReleaseExhibit(alphabet), "googexhibit991q22026.htm");
  assert.equal(pickPressReleaseExhibit(["d8k.htm","ex99-1.htm","ex99-2.htm"]), "ex99-1.htm");
  assert.equal(pickPressReleaseExhibit(["d8k.htm","exhibit991.htm"]), "exhibit991.htm");
  assert.equal(pickPressReleaseExhibit(["d8k.htm","R1.htm"]), null);
});

test("pickPressReleaseExhibit falls back to a name that says what the exhibit is", () => {
  // Uber's real listing, 8-K filed 2026-11-04.
  const uber = ["0001543151-26-000039-index-headers.html", "0001543151-26-000039-index.html", "R1.htm", "uber-20261104.htm", "uberq326earningspressrelea.htm"];
  assert.equal(pickPressReleaseExhibit(uber), "uberq326earningspressrelea.htm");
  assert.equal(pickPressReleaseExhibit(["a8k.htm", "q3-earnings-release.htm"]), "q3-earnings-release.htm");
  // A numbered exhibit still wins over a named one: filers matched before are picked as before.
  assert.equal(pickPressReleaseExhibit(["pressrelease.htm", "ex99-1.htm"]), "ex99-1.htm");
  // The filing's own index pages and cover document are never the exhibit.
  assert.equal(pickPressReleaseExhibit(["0001-index.html", "R1.htm", "uber-20261104.htm"]), null);
  assert.equal(pickPressReleaseExhibit(["pressrelease.pdf", "earnings.htm"]), null);
});

test("selectFilings can be limited to some forms", () => {
  const all = selectFilings(recent);
  const only8k = selectFilings(recent, { forms: ["8-K"] });
  assert.ok(all.some((f) => f.form !== "8-K"), "the fixture has other forms");
  assert.ok(only8k.length > 0 && only8k.every((f) => f.form === "8-K"));
  assert.deepEqual(selectFilings(recent, { forms: [] }), []);
});

test("the later of two dates, either of which may be absent", () => {
  assert.equal(laterDate("2026-01-01", "2026-07-01"), "2026-07-01");
  assert.equal(laterDate("2026-07-01", "2026-01-01"), "2026-07-01");
  assert.equal(laterDate(undefined, "2026-01-01"), "2026-01-01");
  assert.equal(laterDate("2026-01-01", undefined), "2026-01-01");
  assert.equal(laterDate("", "2026-01-01"), "2026-01-01");
  assert.equal(laterDate(undefined, undefined), undefined);
});

test("Alphabet is ingested as before; each new US speaker is results-only, floored and must have its exhibit", () => {
  const alphabet = EDGAR_FILERS.find((f) => f.filerSlug === "alphabet")!;
  assert.deepEqual(alphabet, { cik: "0001652044", cikInt: "1652044", filerSlug: "alphabet", subjectSlug: "waymo", label: "Alphabet" });
  const foreign = ["baidu", "pony-ai", "weride"];
  const added = EDGAR_FILERS.filter((f) => f.filerSlug !== "alphabet");
  assert.deepEqual(added.map((f) => f.filerSlug).sort(), ["amazon", "baidu", "lyft", "pony-ai", "tesla", "uber", "weride"]);
  for (const f of added) {
    // US speakers report results on an 8-K; foreign filers on a 6-K, and
    // those are looked at through a window (tested below).
    assert.deepEqual(f.forms, foreign.includes(f.filerSlug) ? ["6-K"] : ["8-K"], f.label);
    assert.equal(f.recentDays, foreign.includes(f.filerSlug) ? 30 : undefined, f.label);
    assert.ok(f.since && /^\d{4}-\d{2}-\d{2}$/.test(f.since), `${f.label} needs a floor date`);
    assert.equal(f.requireExhibit, true, f.label);
    assert.match(f.cik, /^\d{10}$/);
    assert.equal(String(Number(f.cik)), f.cikInt);
  }
  assert.equal(new Set(EDGAR_FILERS.map((f) => f.cik)).size, EDGAR_FILERS.length);
});

test("the scraper checks EDGAR's name for the CIK, floors each filer, and refuses a results 8-K with no exhibit", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = (require("fs") as typeof import("fs")).readFileSync("lib/scrapers/sec-edgar.ts", "utf8");
  assert.ok(src.includes("filerMatches(submissions.name ?? \"\", filer.label)"));
  // The floor is now applied by effectiveSince, which also knows about a
  // filer's look-back window; its own test checks the floor always holds.
  assert.ok(src.includes("since: effectiveSince(filer, opts.since, new Date().toISOString().slice(0, 10)), forms: filer.forms"));
  assert.ok(src.includes("no press-release exhibit could be stored"));
});

test("requests to the SEC are spaced at least two seconds apart on every path", () => {
  assert.equal(waitBeforeRequest(null, 1_000_000), 0, "the first request does not wait");
  assert.equal(waitBeforeRequest(1_000_000, 1_000_000), 2000);
  assert.equal(waitBeforeRequest(1_000_000, 1_000_500), 1500);
  assert.equal(waitBeforeRequest(1_000_000, 1_002_000), 0);
  assert.equal(waitBeforeRequest(1_000_000, 1_009_000), 0);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = (require("fs") as typeof import("fs")).readFileSync("lib/scrapers/sec-edgar.ts", "utf8");
  // The spacing lives in the one function every request goes through, and
  // nothing in the file calls fetch for the SEC any other way.
  assert.equal((src.match(/\bfetch\(/g) ?? []).length, 1, "one fetch call, inside secFetch");
  assert.ok(src.indexOf("waitBeforeRequest(lastSecRequestAt, Date.now())") < src.indexOf("return fetch(url"));
});

test("a 6-K is taken only for a filer that asks for it, and never for Alphabet", () => {
  const withSixK = {
    ...recent,
    accessionNumber: [...recent.accessionNumber, "0001-26-000900"],
    filingDate: [...recent.filingDate, "2026-11-16"],
    reportDate: [...recent.reportDate, ""],
    form: [...recent.form, "6-K"],
    items: [...recent.items, ""],
    primaryDocument: [...recent.primaryDocument, "d6k.htm"],
    primaryDocDescription: [...recent.primaryDocDescription, ""],
    size: [...recent.size, 1],
  };
  assert.deepEqual(selectFilings(withSixK).map((f) => f.accession), selectFilings(recent).map((f) => f.accession), "no form list: exactly as before");
  assert.ok(!selectFilings(withSixK, { forms: ["8-K"] }).some((f) => f.form === "6-K"));
  assert.deepEqual(selectFilings(withSixK, { forms: ["6-K"] }).map((f) => f.accession), ["0001-26-000900"]);
});

test("a results 6-K is labeled with the quarter it reports, like a results 8-K", () => {
  assert.equal(eventTypeFor("6-K"), "6-K");
  assert.throws(() => eventTypeFor("20-F"), /untracked form/);
  // Q3 results, released in November.
  assert.equal(fiscalPeriodFor("6-K", "2026-11-16"), "Q3 2026");
  assert.equal(fiscalPeriodFor("6-K", "2026-11-30"), "Q3 2026", "dated by the month it is filed for");
  // Q4 results, released in March of the next year.
  assert.equal(fiscalPeriodFor("6-K", "2027-03-18"), "Q4 2026");
  // Q1 results, released in May.
  assert.equal(fiscalPeriodFor("6-K", "2026-05-20"), "Q1 2026");
  assert.equal(fiscalPeriodFor("6-K", "2026-11-16"), fiscalPeriodFor("8-K", "2026-11-16"));
});

test("an ordinary run looks at a foreign filer's last 30 days; a backfill looks as far as it is told", () => {
  const foreign = { since: "2026-01-01", recentDays: 30 };
  assert.equal(effectiveSince(foreign, undefined, "2026-12-23"), "2026-11-23");
  assert.equal(effectiveSince(foreign, "2026-01-01", "2026-12-23"), "2026-01-01", "an explicit date is honored");
  assert.equal(effectiveSince(foreign, "2025-06-01", "2026-12-23"), "2026-01-01", "but never before the filer's floor");
  assert.equal(effectiveSince(foreign, undefined, "2026-01-10"), "2026-01-01", "the window never reaches before the floor");
  // Filers without a window are unchanged.
  assert.equal(effectiveSince({ since: "2026-01-01" }, undefined, "2026-12-23"), "2026-01-01");
  assert.equal(effectiveSince({}, undefined, "2026-12-23"), undefined);
  assert.equal(effectiveSince({}, "2026-07-01", "2026-12-23"), "2026-07-01");
});

test("a 6-K becomes an event only if its exhibit is a results release, and its cover page is never the document", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = (require("fs") as typeof import("fs")).readFileSync("lib/scrapers/sec-edgar.ts", "utf8");
  const sixK = src.slice(src.indexOf('if (f.form === "6-K") {', src.indexOf("resultsExhibit")), src.indexOf("// Primary document"));
  assert.ok(sixK.includes("if (!looksLikeResultsRelease(text)) {"));
  assert.equal((sixK.match(/result\.skipped_not_results\+\+;\s+continue;/g) ?? []).length, 2, "no exhibit, or not results: skipped, no event");
  assert.ok(src.includes("mainDocKey = `${storagePrefix}/${resultsExhibit.name}`;"));
  assert.ok(src.includes("that are not results releases"), "the count is reported");
  // A failed upload stops before the event is created, so a later run retries.
  const upload = src.indexOf("storing the results exhibit failed");
  assert.ok(upload > 0 && upload < src.indexOf("const eventType = eventTypeFor(f.form);"));
});

test("the hourly extraction runs the eight-company reading", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const wf = (require("fs") as typeof import("fs")).readFileSync(".github/workflows/extract-earnings.yml", "utf8");
  assert.ok(/^\s+EXTRACTION_SCOPE: all$/m.test(wf));
});

if (failures > 0) { console.error(`\n${failures} test(s) failed`); process.exit(1); }
console.log("\nAll EDGAR tests passed");
