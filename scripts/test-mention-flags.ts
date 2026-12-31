// scripts/test-mention-flags.ts
// The earnings review queue: what it tells the owner about a mention, and
// when approving must not publish the figure. Pure; no database.
// Run with: npx tsx scripts/test-mention-flags.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { REASON_TEXT, promotionBlock, reasonText, reviewerNotes, type StoredReading } from "@/lib/review/mention-flags";
import { statementTier } from "@/lib/statement-tier";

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

const whole: StoredReading = { metric: "weekly_rides", value: 100000, unit: "paid rides per week", coverage: "whole_service", achieved: true };
const names = { filerName: "Uber", subjectName: "Waymo", filerSlug: "uber", subjectSlug: "waymo" };
const own = { filerName: "Amazon", subjectName: "Zoox", filerSlug: "amazon", subjectSlug: "zoox" };

test("approving a partner's statement keeps the quote and does not publish the figure", () => {
  assert.match(promotionBlock(whole, "uber", "waymo") ?? "", /another company's statement/);
  assert.match(promotionBlock(whole, "lyft", "waymo") ?? "", /another company's statement/);
  assert.equal(promotionBlock(whole, "alphabet", "waymo"), null);
  assert.equal(promotionBlock(whole, "amazon", "zoox"), null);
  assert.equal(promotionBlock(whole, "tesla", "tesla"), null);
});

test("approving a figure for part of the service, or a target, does not publish it", () => {
  assert.match(promotionBlock({ ...whole, coverage: "part" }, "amazon", "zoox") ?? "", /part of the service/);
  assert.match(promotionBlock({ ...whole, achieved: false }, "amazon", "zoox") ?? "", /target or forecast/);
});

test("a mention read before these fields existed publishes exactly as it always did", () => {
  // Alphabet's approved mentions carry no coverage, achieved or gate.
  const legacy: StoredReading = { metric: "weekly_rides", value: 250000, unit: "paid rides per week" };
  assert.equal(promotionBlock(legacy, "alphabet", "waymo"), null);
  assert.equal(promotionBlock(null, "alphabet", "waymo"), null);
  assert.equal(promotionBlock(legacy, null, null), null, "unknown slugs never block");
  assert.deepEqual(reviewerNotes(legacy, { filerName: "Alphabet", subjectName: "Waymo", filerSlug: "alphabet", subjectSlug: "waymo" }), []);
});

test("the card says why a figure is waiting, in plain words", () => {
  const notes = reviewerNotes({ ...whole, coverage: "part", gate: { decision: "inbox", reasons: ["covers_part_of_service", "metric_requires_review"], applied: false, second: { value: 100000, unit: "paid rides per week", period: null } } }, own);
  assert.ok(notes.includes("Covers part of the service, not the operator's total."));
  assert.ok(notes.some((n) => n.startsWith("Waiting for you because it covers part of the service, not the operator's total; this kind of figure always needs your decision.")));
  assert.ok(notes.includes("Second model read 100,000 paid rides per week."));
});

test("the card names a partner's statement and an automatic publication", () => {
  assert.ok(reviewerNotes(whole, names).includes("Uber speaking about Waymo, not Waymo's own statement."));
  const auto = reviewerNotes({ ...whole, gate: { decision: "publish", reasons: [], applied: true } }, own);
  assert.deepEqual(auto, ["Published automatically: two models agreed and the quote verified."]);
  const off = reviewerNotes({ ...whole, gate: { decision: "publish", reasons: [], applied: false } }, own);
  assert.ok(off[0].startsWith("Second model agreed on every point."));
});

test("a number the model would not call a standard figure is flagged before the owner publishes it as one", () => {
  const footprint: StoredReading = { metric: "other", value: 12, unit: "U.S. cities", coverage: "whole_service", achieved: true };
  assert.ok(reviewerNotes(footprint, own).some((n) => n.startsWith("The model did not read this number as one of the site's standard figures")));
  // Not for a mention from the older reading, where 'other' was a catch-all.
  assert.deepEqual(reviewerNotes({ metric: "other", value: 12 }, { filerName: "Alphabet", subjectName: "Waymo", filerSlug: "alphabet", subjectSlug: "waymo" }), []);
});

test("every reason the gate can give has plain wording, with no em dash", () => {
  const gateSource = readFileSync("lib/extraction/agree.ts", "utf8");
  const block = gateSource.slice(gateSource.indexOf("export type GateReason"), gateSource.indexOf("export interface GateResult"));
  const reasons = [...block.matchAll(/\| "([a-z_]+)"/g)].map((m) => m[1]).filter((r) => r !== "already_published");
  assert.ok(reasons.length >= 20);
  for (const r of reasons) assert.ok(REASON_TEXT[r], `no wording for ${r}`);
  for (const text of Object.values(REASON_TEXT)) assert.ok(!text.includes("\u2014"));
  assert.equal(reasonText("something_new"), "something new", "an unknown reason is still readable");
});

test("the automatic path and the review queue use the same rule for whose statement it is", () => {
  assert.ok(readFileSync("lib/extraction/auto-publish.ts", "utf8").includes('import { statementTier } from "@/lib/statement-tier";'));
  assert.equal(statementTier("baidu", "baidu-apollo"), "company_disclosed");
});

test("both approve paths check the block before publishing a figure", () => {
  const page = readFileSync("app/admin/(protected)/earnings/[id]/page.tsx", "utf8");
  // Re-pointed by lane 77b (2026-12-31): each condition gained a second test after the
  // block, the review rules' hold (scripts/test-triage.ts holds that part). The block is
  // still checked first on both paths, which is what this test is for.
  assert.ok(page.includes('if (action === "approve" && promotes && metricValueRaw && !blocked && (!hold || publishHeld)) {'));
  assert.ok(page.includes('if (slug && typeof value === "number" && !blocked && !figureHold(waiting)) {'));
  assert.equal((page.match(/const blocked = promotionBlock\(/g) ?? []).length, 2);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall mention flag tests passed");
