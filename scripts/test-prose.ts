// Which approved mentions are shown as quotes on the public pages.
// No database. Run: npx tsx scripts/test-prose.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { isBareFragment, readsAsProse, shownAsQuote, opensMidSentence } from "@/lib/prose";
import { isTableReading } from "@/lib/earnings-table";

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

// Seen on the live earnings page, 2026-12-24.
const FRAGMENTS = ["Other Bets 450 411", "Other Bets 495 450", "Other Bets 1,068 1,527 1,648", "Other Bets ( 4,051 ) ( 4,636 ) ( 4,095 )", "240 0 0 240", "667,356 99,539 370,597 321,499 47,953 170,982", "Other Bets", "Acquisitions", ""];
const STATEMENTS = [
  "Zoox is now operating in 12 U.S. cities.",
  "Waymo is now providing more than 250,000 paid rides each week.",
  "As of October 31, 2026, Apollo Go fleet has accumulated more than 390 million autonomous kilometers, while maintaining an outstanding safety record.",
  "Other Bets revenues were $450 million, up from $411 million a year earlier.",
];

test("a table fragment or bare heading is not prose; a sentence with numbers in it is", () => {
  for (const q of FRAGMENTS) assert.equal(readsAsProse(q), false, JSON.stringify(q));
  for (const q of STATEMENTS) assert.equal(readsAsProse(q), true, q);
});

test("a fragment is hidden from the public pages unless a published figure rests on it", () => {
  for (const q of FRAGMENTS) assert.equal(shownAsQuote({ quote_text: q, disclosed_metric_id: null }), false, JSON.stringify(q));
  assert.equal(shownAsQuote({ quote_text: "Other Bets 450 411", disclosed_metric_id: "d1" }), true, "evidence for a published figure stays visible");
  for (const q of STATEMENTS) assert.equal(shownAsQuote({ quote_text: q }), true, q);
  assert.equal(shownAsQuote({ quote_text: null }), false);
  // A row the parser labelled with its table's headings is rendered as a
  // table reading (module 4.6a), not as a quotation, and stays.
  const row = "[Three Months Ended September 30, 2025 2026 | Revenues:] Other Bets 388 450";
  assert.equal(isTableReading(row), true);
  assert.equal(shownAsQuote({ quote_text: row }), true);
  assert.equal(isTableReading("Other Bets 450 411"), false, "an unlabelled row is not a table reading");
});

test("a short, complete sentence a person approved is never hidden", () => {
  for (const q of ["Waymo expanded to Denver.", "Zoox launched in Austin.", "We now serve 15 cities.", "Paid rides passed 500,000 weekly."]) {
    assert.equal(isBareFragment(q), false, q);
    assert.equal(shownAsQuote({ quote_text: q }), true, q);
  }
  for (const q of FRAGMENTS) assert.equal(isBareFragment(q), true, JSON.stringify(q));
  // The approval rule stays stricter than the visibility rule.
  assert.equal(readsAsProse("Waymo expanded to Denver."), false);
});

test("every public read of approved mentions applies the filter, and nothing is deleted", () => {
  const pub = readFileSync("lib/earnings-public.ts", "utf8");
  assert.equal(pub.split(".filter((m) => shownAsQuote(").length - 1, 2, "the list read and the single-event read");
  assert.equal(pub.split('.eq("review_status", "approved")').length - 1, 2, "the approval filter is untouched");
  assert.ok(readFileSync("lib/operators.ts", "utf8").includes("(mentions.data ?? []).filter((m) => shownAsQuote(m))"));
  assert.ok(!/\.delete\(|\.update\(/.test(readFileSync("lib/prose.ts", "utf8")));
  // The rule that holds a fragment back from approval by rule is the same function.
  assert.ok(readFileSync("lib/extraction/auto-publish.ts", "utf8").includes('export { readsAsProse } from "@/lib/prose";'));
});

test("lane 31: a quote that opens mid-sentence is known, so the page can set it off", () => {
  for (const q of [
    "third quarter, accounting for approximately 40% of total revenues.",
    "targeting full coverage of the core urban areas of Abu Dhabi and Dubai by year-end.",
    "our newer businesses, ranging from Grocery to Pharmacy to Amazon Leo to Zoox are progressing encouragingly.",
    "\u201cexpansion accelerating in the Middle East, with a fleet of approximately 600 vehicles.",
    "  (and the fleet grew)",
  ]) assert.equal(opensMidSentence(q), true, q);
  for (const q of [
    "Waymo expanded to Denver.",
    "\u201cWe now serve 15 cities.\u201d",
    "2,768 vehicles were in the fleet at the end of the quarter.",
    "iPhone revenue was not the subject of this call.",
    "xAI and Tesla are separate companies.",
    "",
    "...",
  ]) assert.equal(opensMidSentence(q), false, JSON.stringify(q));
  const card = readFileSync("components/earnings/MentionQuote.tsx", "utf8");
  assert.ok(card.includes('{opensMidSentence(mention.quoteText) ? "\\u2026 " : ""}{mention.quoteText}'), "the ellipsis is added on the page; the quote itself is printed whole");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall prose tests passed");
