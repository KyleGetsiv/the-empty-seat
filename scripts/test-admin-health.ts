// scripts/test-admin-health.ts
// Offline tests for the /admin/health display rules
// (plans/lane-5-heartbeat-health-inbox.md, part B). No database.
// Run with: npx tsx scripts/test-admin-health.ts

import { strict as assert } from "assert";
import { ago, countOrDash, jobStatusLabel, sortJobsForDisplay } from "@/lib/admin-health-view";
import { assessJobs, JOB_EXPECTATIONS } from "@/lib/job-health";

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

const NOW = new Date("2026-12-22T12:00:00Z");

// Acceptance: a job with no rows at all shows as "never run", not as healthy.
test("a job with no rows is labeled Never run, in and out of the first-run grace", () => {
  const cold = assessJobs([], JOB_EXPECTATIONS, NOW, null);
  const inGrace = assessJobs([], JOB_EXPECTATIONS, NOW, "2026-12-22T11:00:00Z");
  for (const j of [...cold.jobs, ...inGrace.jobs]) {
    assert.equal(jobStatusLabel(j).label, "Never run");
    assert.notEqual(jobStatusLabel(j).tone, "good");
  }
});

test("each status has its own label, and only healthy is good", () => {
  assert.deepEqual(jobStatusLabel({ status: "healthy", neverRun: false }), { label: "Healthy", tone: "good" });
  assert.equal(jobStatusLabel({ status: "late", neverRun: false }).label, "Late");
  assert.equal(jobStatusLabel({ status: "empty_streak", neverRun: false }).label, "Fetching nothing");
  assert.deepEqual(jobStatusLabel({ status: "failing", neverRun: false }), { label: "Failing", tone: "bad" });
});

test("unhealthy rows come first, most serious first, and order is otherwise kept", () => {
  const rows = [
    { id: "a", status: "healthy" as const },
    { id: "b", status: "late" as const },
    { id: "c", status: "failing" as const },
    { id: "d", status: "healthy" as const },
    { id: "e", status: "empty_streak" as const },
  ];
  assert.deepEqual(sortJobsForDisplay(rows).map((r) => r.id), ["c", "e", "b", "a", "d"]);
  assert.deepEqual(rows.map((r) => r.id), ["a", "b", "c", "d", "e"], "the input is not reordered");
});

test("ago() is plain and never invents a time for a missing run", () => {
  assert.equal(ago(null, NOW), "never");
  assert.equal(ago(undefined, NOW), "never");
  assert.equal(ago("2026-12-22T11:59:40Z", NOW), "just now");
  assert.equal(ago("2026-12-22T11:59:00Z", NOW), "1 minute ago");
  assert.equal(ago("2026-12-22T09:00:00Z", NOW), "3 hours ago");
  assert.equal(ago("2026-12-20T13:00:00Z", NOW), "47 hours ago");
  assert.equal(ago("2026-12-15T12:00:00Z", NOW), "7 days ago");
  assert.equal(ago("2026-12-23T12:00:00Z", NOW), "in the future");
});

test("a count that was not recorded is not shown as zero", () => {
  assert.equal(countOrDash(null), "not recorded");
  assert.equal(countOrDash(0), "0");
  assert.equal(countOrDash(12345), "12,345");
});

test("the health reads never use the anon client and fail loudly", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = require("fs").readFileSync("lib/admin-health.ts", "utf8") as string;
  assert.ok(!src.includes("supabase/public"), "health data is admin-only");
  assert.ok(!/\?\? 0\b/.test(src), "a failed count must throw, not become zero");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall admin health tests passed");
