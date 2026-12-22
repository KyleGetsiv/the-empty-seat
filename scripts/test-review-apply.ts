// scripts/test-review-apply.ts
// Offline tests for approving proposed changes
// (plans/lane-5-heartbeat-health-inbox.md, part C). No database.
// Run with: npx tsx scripts/test-review-apply.ts

import { strict as assert } from "assert";
import { checkQuote, dbRefusalText, isApplyTable, planApply, reasonText, validateDisclosedMetric, type ApplyContext, type ProposalForApply } from "@/lib/review/apply-plan";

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

const TODAY = "2026-12-22";
const good = { metric: "fleet_size", value: 2500, as_of: "2026-11-05", attribution: "company", source_tier: "company_disclosed", stated_by: "Q3 letter", notes: "" };
const proposal = (over: Partial<ProposalForApply> = {}): ProposalForApply => ({
  id: "p1",
  status: "pending",
  target_table: "disclosed_metrics",
  operation: "insert",
  target_id: null,
  payload: good,
  company_id: "co-1",
  source_id: "src-1",
  created_at: "2026-12-20T10:00:00Z",
  quote_text: "The fleet now numbers 2,500 vehicles.",
  gate_reasons: ["no_second_reading"],
  ...over,
});
const ctx = (over: Partial<ApplyContext> = {}): ApplyContext => ({ today: TODAY, existing: null, target: null, quote: "verified", ...over });
const problems = (payload: unknown) => {
  const v = validateDisclosedMetric(payload, TODAY);
  return v.ok ? [] : v.problems;
};

// --- validation -----------------------------------------------------------

test("a complete figure validates, with blanks normalized", () => {
  const v = validateDisclosedMetric(good, TODAY);
  assert.ok(v.ok);
  assert.equal(v.ok && v.row.scope, "worldwide");
  assert.equal(v.ok && v.row.notes, null);
  assert.equal(v.ok && v.row.value, 2500);
});

test("a blank or missing figure is refused, never read as zero", () => {
  for (const value of ["", "   ", null, undefined, "abc", NaN, Infinity]) {
    assert.ok(problems({ ...good, value }).some((p) => /figure/.test(p)), `value ${String(value)}`);
  }
  assert.deepEqual(problems({ ...good, value: 0 }), []);
  assert.deepEqual(problems({ ...good, value: "1200" }), []);
});

test("a negative figure is refused", () => {
  assert.ok(problems({ ...good, value: -1 }).length > 0);
});

test("the as-of date must be a real date and not in the future", () => {
  assert.ok(problems({ ...good, as_of: "2026-02-30" }).length > 0);
  assert.ok(problems({ ...good, as_of: "Nov 5 2026" }).length > 0);
  assert.ok(problems({ ...good, as_of: "" }).length > 0);
  assert.ok(problems({ ...good, as_of: "2026-12-23" }).some((p) => /future/.test(p)));
  assert.deepEqual(problems({ ...good, as_of: TODAY }), []);
});

test("the tier is required and must agree with the attribution", () => {
  assert.ok(problems({ ...good, source_tier: undefined }).some((p) => /tier/.test(p)));
  assert.ok(problems({ ...good, source_tier: "official" }).length > 0);
  assert.ok(problems({ ...good, attribution: "media" }).some((p) => /company-disclosed/.test(p)));
  assert.deepEqual(problems({ ...good, attribution: "media", source_tier: "press_reported" }), []);
  assert.deepEqual(problems({ ...good, source_tier: "regulatory" }), []);
});

test("a payload that is not an object is refused", () => {
  for (const p of [null, "x", 5, [good]]) assert.ok(problems(p).length > 0);
});

// --- planning an approval -------------------------------------------------

test("approving an insert plans one validated row", () => {
  const plan = planApply(proposal(), good, ctx());
  assert.equal(plan.kind, "insert");
  assert.equal(plan.kind === "insert" && plan.row.value, 2500);
});

test("an edit cannot move the figure to another company or source", () => {
  // The plan carries no company or source at all: the database function
  // takes both from the proposal row (scripts/test-0016.sql, test 1).
  const plan = planApply(proposal(), { ...good, company_id: "other", source_id: "other", value: 2600 }, ctx());
  assert.equal(plan.kind, "insert");
  const row = plan.kind === "insert" ? (plan.row as unknown as Record<string, unknown>) : {};
  assert.equal(row.value, 2600);
  assert.ok(!("company_id" in row) && !("source_id" in row));
});

// Acceptance: a proposal against a table outside the whitelist is refused.
test("a proposal for a table with no apply function is refused", () => {
  for (const table of ["cities", "milestones", "competitor_snapshots", "waymo_mentions", "companies", "auth.users"]) {
    const plan = planApply(proposal({ target_table: table }), good, ctx());
    assert.equal(plan.kind, "refuse", table);
    assert.equal(isApplyTable(table), false);
  }
});

test("a proposal that is already settled is refused", () => {
  for (const status of ["approved", "rejected", "auto_applied"]) {
    assert.equal(planApply(proposal({ status }), good, ctx()).kind, "refuse", status);
  }
});

test("a proposal with no source is refused", () => {
  assert.equal(planApply(proposal({ source_id: "" }), good, ctx()).kind, "refuse");
});

test("an insert is refused when a figure for that company, measure and date is already published", () => {
  assert.equal(planApply(proposal(), good, ctx({ existing: { id: "row-9" } })).kind, "refuse");
});

test("an invalid edit is refused with every problem listed", () => {
  const plan = planApply(proposal(), { ...good, value: "", as_of: "2027-01-01" }, ctx());
  assert.equal(plan.kind, "refuse");
  assert.equal(plan.kind === "refuse" && plan.problems.length, 2);
});

// Acceptance: an update re-reads its target and refuses if it changed.
test("an update applies when the target is unchanged since the proposal was drafted", () => {
  const plan = planApply(
    proposal({ operation: "update", target_id: "row-1" }),
    good,
    ctx({ target: { id: "row-1", updated_at: "2026-12-19T09:00:00Z", company_id: "co-1" } }),
  );
  assert.equal(plan.kind, "update");
  assert.equal(plan.kind === "update" && plan.id, "row-1");
  assert.equal(plan.kind === "update" && plan.expectedUpdatedAt, "2026-12-19T09:00:00Z");
});

test("an update is refused when the target changed after the proposal was drafted", () => {
  const plan = planApply(
    proposal({ operation: "update", target_id: "row-1" }),
    good,
    ctx({ target: { id: "row-1", updated_at: "2026-12-21T09:00:00Z", company_id: "co-1" } }),
  );
  assert.equal(plan.kind, "refuse");
});

test("an update is refused when its target is gone or is a different row", () => {
  assert.equal(planApply(proposal({ operation: "update", target_id: "row-1" }), good, ctx()).kind, "refuse");
  assert.equal(planApply(proposal({ operation: "update", target_id: "row-1" }), good, ctx({ target: { id: "row-2", updated_at: "2026-12-01T00:00:00Z", company_id: "co-1" } })).kind, "refuse");
  assert.equal(planApply(proposal({ operation: "update", target_id: null }), good, ctx()).kind, "refuse");
});

// Codex review, pull request 20.
test("an update is refused when its target belongs to another company", () => {
  const plan = planApply(
    proposal({ operation: "update", target_id: "row-1" }),
    good,
    ctx({ target: { id: "row-1", updated_at: "2026-12-19T09:00:00Z", company_id: "co-2" } }),
  );
  assert.equal(plan.kind, "refuse");
  assert.match(plan.kind === "refuse" ? plan.problems[0] : "", /different company/);
});

// Codex review, pull requests 20 and 21: no approval publishes a figure
// whose quote is not in its source.
test("a proposal with no quote is refused, whatever the quote check says", () => {
  for (const quote_text of [null, "", "   "]) {
    assert.equal(planApply(proposal({ quote_text }), good, ctx()).kind, "refuse", JSON.stringify(quote_text));
  }
});

test("a proposal flagged quote_unverified when drafted is refused even if the check now passes", () => {
  assert.equal(planApply(proposal({ gate_reasons: ["quote_unverified"] }), good, ctx({ quote: "verified" })).kind, "refuse");
});

test("an approval is refused when the quote is not confirmed against the stored source", () => {
  const plan = planApply(proposal(), good, ctx({ quote: { notVerified: "the source document is not on file." } }));
  assert.equal(plan.kind, "refuse");
  assert.match(plan.kind === "refuse" ? plan.problems[0] : "", /not on file/);
});

const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();

test("checkQuote passes only a quote found word for word in the stored text", () => {
  const doc = ["Intro paragraph.", "The fleet now numbers 2,500 vehicles across five cities."];
  assert.equal(checkQuote("The fleet now numbers 2,500 vehicles", doc, norm), "verified");
  assert.equal(checkQuote("the  fleet now numbers 2,500   vehicles", doc, norm), "verified");
  assert.notEqual(checkQuote("The fleet now numbers 3,500 vehicles", doc, norm), "verified");
  assert.notEqual(checkQuote("The fleet now numbers 2,500 vehicles", [], norm), "verified");
});

test("checkQuote does not verify without a stored document, a quote, or enough of one", () => {
  assert.notEqual(checkQuote("The fleet now numbers 2,500 vehicles", null, norm), "verified");
  assert.notEqual(checkQuote(null, ["anything"], norm), "verified");
  assert.notEqual(checkQuote("", ["anything"], norm), "verified");
  // "2,500" is in the document, and proves nothing.
  assert.notEqual(checkQuote("2,500", ["The fleet now numbers 2,500 vehicles."], norm), "verified");
});

test("the database's refusals have plain words, and an unknown one is shown", () => {
  assert.match(dbRefusalText({ code: "23505", message: "duplicate key value violates unique constraint" }), /published in the meantime/);
  for (const code of ["proposal_not_found", "proposal_not_pending", "unsupported_table", "unsupported_operation", "target_changed", "quote_missing", "quote_unverified"]) {
    assert.ok(!dbRefusalText({ code: "P0001", message: code }).startsWith("The database refused"), code);
  }
  assert.match(dbRefusalText({ code: "P0001", message: "something_new" }), /something_new/);
});

test("every refusal the database function can raise is translated", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sql = require("fs").readFileSync("supabase/migrations/0017_approve_requires_quote.sql", "utf8") as string;
  const raised = [...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]);
  assert.ok(raised.length >= 7);
  for (const code of raised) assert.ok(!dbRefusalText({ code: "P0001", message: code }).startsWith("The database refused"), code);
});

test("the approval writes through the one database function and nothing else", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = require("fs").readFileSync("lib/review/inbox.ts", "utf8") as string;
  assert.ok(src.includes('.rpc("approve_proposed_metric"'));
  assert.ok(!/from\("disclosed_metrics"\)\s*\.(insert|update|delete|upsert)/.test(src), "no direct write to disclosed_metrics");
});

test("an unknown operation is refused", () => {
  assert.equal(planApply(proposal({ operation: "delete" }), good, ctx()).kind, "refuse");
});

// --- reasons --------------------------------------------------------------

test("every reason the publish gate can give has plain words", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = require("fs").readFileSync("lib/publish-gate.ts", "utf8") as string;
  const block = src.slice(src.indexOf("type InboxReason"), src.indexOf("export type PublishDecision"));
  const codes = [...block.matchAll(/\| "([a-z_]+)"/g)].map((m) => m[1]).concat(["already_published"]);
  assert.ok(codes.length >= 9, "expected to find the gate's reason codes");
  for (const c of codes) assert.ok(!reasonText(c).startsWith("Flagged:"), `no plain words for ${c}`);
});

test("an unknown reason is shown, not dropped", () => {
  assert.equal(reasonText("brand_new_reason"), "Flagged: brand_new_reason");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall review apply tests passed");
