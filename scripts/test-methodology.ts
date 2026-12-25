// Which methodology text is shown, and that the draft keeps the house rules.
// No database. Run: npx tsx scripts/test-methodology.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { ownerHasEdited } from "@/lib/methodology";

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

test("the database text is shown only once the owner has edited it since the rebuild", () => {
  assert.equal(ownerHasEdited(null), false);
  assert.equal(ownerHasEdited({ markdown_body: "old Waymo text", updated_at: "2026-08-20T10:00:00+00:00" }), false);
  assert.equal(ownerHasEdited({ markdown_body: "old", updated_at: "2026-12-25T00:00:00+00:00" }), false, "exactly the rebuild date is not after it");
  assert.equal(ownerHasEdited({ markdown_body: "new text", updated_at: "2026-12-26T18:30:00.123+00:00" }), true);
  assert.equal(ownerHasEdited({ markdown_body: "new text", updated_at: "2026-12-25T16:00:00-08:00" }), true, "a time zone offset is read as a time, not as text");
  assert.equal(ownerHasEdited({ markdown_body: "   ", updated_at: "2027-01-01T00:00:00Z" }), false, "an emptied row falls back to the draft");
  assert.equal(ownerHasEdited({ markdown_body: "x", updated_at: "not a date" }), false);
  assert.equal(ownerHasEdited({ markdown_body: "x", updated_at: null }), false);
});

test("the draft is marked as a placeholder, has no em dash, and takes its staleness figure from the code", () => {
  const page = readFileSync("app/(public)/methodology/page.tsx", "utf8");
  assert.ok(page.includes("// TODO: user to replace with final copy"));
  assert.ok(!page.includes("\u2014"), "no em dashes");
  assert.ok(page.includes("${STALE_AFTER_DAYS} days old"), "the 100 days is not typed by hand");
  assert.ok(!/\bWaymo-first\b|tracks Waymo\b/.test(page));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall methodology tests passed");
