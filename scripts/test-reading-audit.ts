// Does a table figure sit under the period its label claims? No database.
// Run: npx tsx scripts/test-reading-audit.ts
// Plan: plans/lane-29-reading-audit.md.

import { strict as assert } from "assert";
import { parseTableReading } from "@/lib/earnings-table";
import { headerKinds, labelKind, readingColumnProblem } from "@/lib/review/reading-audit";
import { recommendMention } from "@/lib/review/triage";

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

// The headers and rows as stored for WeRide's Q3 2026 6-K (read from the
// filing page on 2026-12-26).
const WERIDE = "11 WeRide Inc. Unaudited Condensed Consolidated Statements of Profit or Loss Nine Months Ended September 30, Three Months Ended September 30, 2026 2025 2026 2025 RMB’ 000 US$’ 000 RMB’ 000 RMB’ 000 US";
const REVENUE = `[${WERIDE} | Revenue] 667,356 99,539 370,597 321,499 47,953 170,982`;
const LOSS = `[${WERIDE} | Cost of revenue (b)] Operating loss (1,185,760 ) (176,860 ) (1,269,590 ) (332,850 ) (49,645 ) (379,513 )`;
const Q3 = "Three Months Ended September 30, 2026";
const ALPHABET = "[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793";

test("1. WeRide's 99,539 is the nine-month column, labeled three months: a problem that names both", () => {
  const p = readingColumnProblem({ quote_text: REVENUE, value: 99_539_000, period: Q3 });
  assert.equal(p, `the figure sits in the row's "nine months" columns but is labeled "${Q3}"`);
  // A negative stored as a negative, and a figure stored in thousands.
  assert.ok(readingColumnProblem({ quote_text: LOSS, value: -176_860_000, period: Q3 }));
  assert.ok(readingColumnProblem({ quote_text: REVENUE, value: 99_539, period: "Q3 2026" }));
});

test("2. the right column is not a problem", () => {
  assert.equal(readingColumnProblem({ quote_text: REVENUE, value: 47_953_000, period: Q3 }), null);
  assert.equal(readingColumnProblem({ quote_text: REVENUE, value: 321_499_000, period: "Q3 2026" }), null);
  assert.equal(readingColumnProblem({ quote_text: LOSS, value: 49_645_000, period: Q3 }), null);
  assert.equal(readingColumnProblem({ quote_text: REVENUE, value: 667_356_000, period: "Nine Months Ended September 30, 2026" }), null);
});

test("3. an Alphabet row: the six-month value labeled as a quarter is a problem, the three-month value is not", () => {
  assert.ok(readingColumnProblem({ quote_text: ALPHABET, value: 793_000_000, period: "Q2 2026" })?.includes('"six months"'));
  assert.equal(readingColumnProblem({ quote_text: ALPHABET, value: 382_000_000, period: "Q2 2026" }), null);
  assert.ok(readingColumnProblem({ quote_text: ALPHABET, value: 382_000_000, period: "Six months ended June 30, 2026" })?.includes('"three months"'));
});

test("4. no opinion unless it is sure", () => {
  const no = (quote_text: string, value: number | null, period: string | null) => assert.equal(readingColumnProblem({ quote_text, value, period }), null, quote_text);
  no("[Three Months Ended June 30, | Revenues:] Other Bets 373 382", 373_000_000, "Six months ended June 30, 2026"); // one kind
  no("[Three Months Ended Six Months Ended Three Months Ended | Revenues:] Other Bets 373 382 823", 823_000_000, "Q2 2026"); // a kind returns
  no("[Three Months Ended Six Months Ended | Revenues:] Other Bets -- 382 823 793", 793_000_000, "Q2 2026"); // an empty cell
  no("[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793 12", 793_000_000, "Q2 2026"); // does not divide
  no(ALPHABET, 999_000_000, "Q2 2026"); // the value is not in the row
  no("[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 373 793", 373_000_000, "Q2 2026"); // in both groups
  no(ALPHABET, 793_000_000, "2026"); // the label names no kind
  no(ALPHABET, 793_000_000, "FY 2026"); // a kind the headers do not have
  no(ALPHABET, 793_000_000, null);
  no(ALPHABET, null, "Q2 2026");
  no("Our Robotaxi fleet reached 2,768 vehicles in the three months ended September 30, 2026.", 2768, "Q3 2026"); // an ordinary quote
  // The same kind twice side by side is one group, not a repeat.
  assert.deepEqual(headerKinds("Nine Months Ended September 30, 2026 Nine Months Ended September 30, 2025 Three Months Ended September 30, 2026"), ["nine months", "nine months", "three months"]);
  assert.ok(readingColumnProblem({ quote_text: "[Nine Months Ended September 30, 2026 Nine Months Ended September 30, 2025 Three Months Ended September 30, 2026 Three Months Ended September 30, 2025 | Revenue] 667,356 370,597 321,499 170,982", value: 667_356_000, period: "Q3 2026" }));
  assert.equal(labelKind("Q3 2026"), "three months");
  assert.equal(labelKind("FY 2025"), "year");
  assert.equal(labelKind("Year Ended December 31, 2025"), "year");
  assert.equal(labelKind("three and nine months ended September 30, 2026"), null);
});

test("5. a waiting reading with the problem is for the owner's eye, never a recommended approve", () => {
  const reading = { metric: "revenue_usd", value: 99_539_000, period: Q3, coverage: "whole_service", achieved: true, gate: { decision: "publish", reasons: [] as string[] } };
  const rec = recommendMention({ quote_text: REVENUE, mention_type: "revenue", reading: reading as never, filerSlug: "weride", subjectSlug: "weride" });
  assert.equal(rec.advice, "look");
  assert.ok(rec.why.includes('"nine months"'));
  // The owner's earlier no still wins.
  const rejected = recommendMention({ quote_text: REVENUE, mention_type: "revenue", reading: { ...reading, gate: { decision: "inbox", reasons: ["previously_rejected"] } } as never, filerSlug: "weride", subjectSlug: "weride" });
  assert.equal(rejected.advice, "reject");
});

test("6. a negative whose closing bracket was split off keeps it", () => {
  assert.deepEqual(parseTableReading(LOSS)?.values, ["(1,185,760)", "(176,860)", "(1,269,590)", "(332,850)", "(49,645)", "(379,513)"]);
  // The shapes that already worked still do.
  assert.deepEqual(parseTableReading("[a | b] Other Bets ( 1,246 ) ( 1,799 )")?.values, ["(1,246)", "(1,799)"]);
  assert.deepEqual(parseTableReading("[a | b] Other Bets (1,246) 5")?.values, ["(1,246)", "5"]);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall reading-audit tests passed");
