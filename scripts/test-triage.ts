// Recommendations for the review queues. No database. Run: npx tsx scripts/test-triage.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { METRIC_PROMOTION, resolvePromotionSlug } from "@/lib/earnings-mentions";
import { approvalPublishesFigure, figureHold, groupByAdvice, recommendMention, recommendProposal } from "@/lib/review/triage";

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

const QUOTE = "Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026.";
const mention = (reading: object | null, over: object = {}) => recommendMention({ quote_text: QUOTE, mention_type: "fleet_size", reading: reading as never, filerSlug: "pony-ai", subjectSlug: "pony-ai", ...over });
const fig = (over: object = {}) => ({ metric: "fleet_size", value: 2768, coverage: "whole_service", achieved: true, gate: { decision: "inbox", reasons: [] as string[] }, ...over });

test("a verified quote with no figure: approve; a table fragment: reject", () => {
  assert.equal(mention(null).advice, "approve");
  // Three words, not a sentence: the owner's eye, never a recommended approve.
  for (const label of ["Cybercab &gt;125,000 Production", "Robotaxi fleet update", "Launched in Austin"]) {
    const r = recommendMention({ quote_text: label, mention_type: "other", reading: null, filerSlug: "tesla", subjectSlug: "tesla" });
    assert.equal(r.advice, "look", label);
  }
  assert.equal(recommendMention({ quote_text: "667,356 99,539 370,597", mention_type: "other", reading: null, filerSlug: "weride", subjectSlug: "weride" }).advice, "reject");
});

test("a figure that cannot be the operator's own total: approve the quote only", () => {
  assert.equal(mention(fig(), { filerSlug: "uber", subjectSlug: "waymo" }).advice, "approve_quote_only");
  assert.equal(mention(fig({ coverage: "part" })).advice, "approve_quote_only");
  assert.equal(mention(fig({ achieved: false })).advice, "approve_quote_only");
  // "other" publishes nothing only when the mention type does not promote either.
  assert.equal(mention(fig({ metric: "other" }), { mention_type: "other" }).advice, "approve_quote_only");
  for (const [type, slug] of Object.entries(METRIC_PROMOTION)) {
    const r = mention(fig({ metric: "other" }), { mention_type: type });
    assert.notEqual(r.advice, "approve_quote_only", `${type} falls back to ${slug} and would publish`);
    assert.equal(resolvePromotionSlug("other", type), slug);
  }
  // A named measure that is not promotable publishes nothing, whatever the type.
  assert.equal(mention(fig({ metric: "revenue" }), { mention_type: "fleet_size" }).advice, resolvePromotionSlug("revenue", "fleet_size") ? "look" : "approve_quote_only");
  // An owner's statement about the operator it owns is the operator's own.
  assert.notEqual(mention(fig({ gate: { decision: "publish", reasons: [] } }), { filerSlug: "alphabet", subjectSlug: "waymo" }).advice, "approve_quote_only");
});

test("the owner's earlier no, or an unverified quote: reject", () => {
  assert.equal(mention(fig({ gate: { decision: "inbox", reasons: ["previously_rejected"] } })).advice, "reject");
  assert.equal(mention(fig({ gate: { decision: "inbox", reasons: ["quote_unverified"] } })).advice, "reject");
});

test("a disagreement between the models, a clash with a published figure, or unclear wording is never recommended for approval", () => {
  for (const reason of ["value_mismatch", "unit_mismatch", "metric_mismatch", "subject_mismatch", "as_of_mismatch", "conflicts_with_published", "cumulative_decreased", "definition_unclear", "low_confidence"]) {
    const r = mention(fig({ gate: { decision: "inbox", reasons: [reason] } }));
    assert.equal(r.advice, "look", reason);
    assert.ok(r.why.length > 10, reason);
  }
  assert.equal(mention(fig({ gate: null })).advice, "look", "a figure no second model checked");
  assert.equal(mention(fig({ gate: { decision: "inbox", reasons: ["no_second_reading"] } })).advice, "look");
});

test("a figure both models agreed on: approve", () => {
  assert.equal(mention(fig({ gate: { decision: "publish", reasons: [] } })).advice, "approve");
});

test("approving publishes a figure only for a promotable measure, a positive number and no block (the admin's own test)", () => {
  const pend = (reading: object | null, over: object = {}) => ({ quote_text: QUOTE, mention_type: "fleet_size", reading: reading as never, filerSlug: "pony-ai", subjectSlug: "pony-ai", ...over });
  assert.equal(approvalPublishesFigure(pend(fig())), true);
  // No figure, a zero, a measure the site does not publish from a quote.
  assert.equal(approvalPublishesFigure(pend(null)), false);
  assert.equal(approvalPublishesFigure(pend(fig({ value: 0 }))), false);
  assert.equal(approvalPublishesFigure(pend(fig({ metric: "operating_loss_usd" }), { mention_type: "financial" })), false);
  // Blocked: part of the service, a target, another company's statement.
  assert.equal(approvalPublishesFigure(pend(fig({ coverage: "part" }))), false);
  assert.equal(approvalPublishesFigure(pend(fig({ achieved: false }))), false);
  assert.equal(approvalPublishesFigure(pend(fig(), { filerSlug: "uber" })), false);
  // Wherever the report says "no figure will publish", this agrees.
  for (const m of [pend(fig({ coverage: "part" })), pend(fig({ metric: "operating_loss_usd" }), { mention_type: "financial" })]) {
    assert.equal(recommendMention(m).advice, "approve_quote_only");
    assert.equal(approvalPublishesFigure(m), false);
  }
});

test("proposals: no quote is a reject; press is a judgment call; a held company figure is for the owner's eye; only an unflagged one is an approve", () => {
  const p = (over: object) => recommendProposal({ tier: "company_disclosed", gate_reasons: [], hasQuote: true, ...over });
  assert.equal(p({ hasQuote: false }).advice, "reject");
  assert.equal(p({ gate_reasons: ["quote_unverified"] }).advice, "reject");
  assert.equal(p({ gate_reasons: ["rejected_before"] }).advice, "reject");
  assert.equal(p({ tier: "press_reported" }).advice, "look");
  assert.equal(p({ tier: "community_tracked" }).advice, "look");
  assert.equal(p({ gate_reasons: ["conflicts_with_published"] }).advice, "look");
  assert.equal(p({ gate_reasons: ["value_mismatch", "source_not_the_operators_own"] }).advice, "look", "a disagreement outranks a mild hold");
  // A mild hold means no second model read the number: never an approve.
  assert.equal(p({ gate_reasons: ["source_not_the_operators_own"] }).advice, "look");
  assert.equal(p({ gate_reasons: ["converted_figure"] }).advice, "look");
  assert.ok(p({ gate_reasons: ["converted_figure"] }).why.includes("no second model"));
  assert.equal(p({ gate_reasons: ["no_second_reading"] }).advice, "look");
  // A mild hold never hides another blocker, in either order.
  for (const mild of ["source_not_the_operators_own", "converted_figure"]) {
    for (const hard of ["no_second_reading", "second_reading_failed", "a_reason_added_later"]) {
      assert.equal(p({ gate_reasons: [mild, hard] }).advice, "look", `${mild} + ${hard}`);
      assert.equal(p({ gate_reasons: [hard, mild] }).advice, "look", `${hard} + ${mild}`);
    }
  }
  assert.equal(p({ gate_reasons: ["source_not_the_operators_own", "converted_figure"] }).advice, "look");
  assert.equal(p({ gate_reasons: ["a_reason_added_later"] }).advice, "look", "an unknown reason is never an approve");
  assert.equal(p({}).advice, "approve");
});

test("groups come out in a fixed order and empty groups are left out", () => {
  const items = [{ rec: { advice: "look" as const, why: "" } }, { rec: { advice: "approve" as const, why: "" } }, { rec: { advice: "look" as const, why: "" } }];
  assert.deepEqual(groupByAdvice(items).map((g) => [g.advice, g.items.length]), [["approve", 1], ["look", 2]]);
});

test("the report script reads only", () => {
  const src = readFileSync("scripts/report-review-inbox.ts", "utf8");
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(src), "no write");
  assert.ok(!/\.rpc\(/.test(src), "no database function");
  assert.ok(!/storage/.test(src), "no storage access");
  const wf = readFileSync(".github/workflows/report-review-inbox.yml", "utf8");
  assert.ok(wf.includes("workflow_dispatch") && !/^\s+schedule:/m.test(wf));
});

test("lane 77b: approving publishes a number only where the advice is a plain approve; otherwise the number is held, with the reason", () => {
  const pend = (reading: object | null, over: object = {}) => ({ quote_text: QUOTE, mention_type: "fleet_size", reading: reading as never, filerSlug: "pony-ai", subjectSlug: "pony-ai", ...over });
  // Both models agreed on every point: nothing is held.
  assert.equal(figureHold(pend(fig({ gate: { decision: "publish", reasons: [] } }))), null);
  // The cases of 2026-12-31, each marked "needs your eye" and each published by Approve that day.
  for (const reason of ["definition_unclear", "unit_mismatch", "value_mismatch", "conflicts_with_published", "cumulative_decreased", "low_confidence"]) {
    const why = figureHold(pend(fig({ gate: { decision: "inbox", reasons: [reason] } })));
    assert.ok(typeof why === "string" && why.length > 10, reason);
  }
  // A figure no second model checked, a table cell with a number, a figure rejected before.
  assert.ok(figureHold(pend(fig({ gate: null }))));
  assert.match(figureHold(pend(fig({ gate: { decision: "publish", reasons: [] } }), { quote_text: "22 million." })) ?? "", /table fragment or heading/);
  assert.match(figureHold(pend(fig({ gate: { decision: "inbox", reasons: ["previously_rejected"] } }))) ?? "", /rejected this figure before/);
  // Nothing to hold where approving publishes no figure anyway: no number, or a block that already says so.
  assert.equal(figureHold(pend(null)), null);
  assert.equal(figureHold(pend(fig({ coverage: "part" }))), null);
  assert.equal(figureHold(pend(fig({ metric: "operating_loss_usd" }), { mention_type: "financial" })), null);
});

test("lane 77b: the Admin page holds the number on Approve and on Approve all, and only a ticked box on one card lifts it", () => {
  const page = readFileSync("app/admin/(protected)/earnings/[id]/page.tsx", "utf8");
  // One quote: published only with no block and either no hold or the box.
  assert.ok(page.includes('if (action === "approve" && promotes && metricValueRaw && !blocked && (!hold || publishHeld)) {'));
  assert.ok(page.includes('const publishHeld = formData.get("publish_held") === "on";'));
  // Approve all: the hold always stands, and what the report would reject stays waiting.
  const bulk = page.slice(page.indexOf("async function bulkApprove()"), page.indexOf("async function reprocessEvent()"));
  assert.ok(bulk.includes('if (recommendMention(waiting).advice === "reject") continue;'));
  assert.ok(bulk.includes('if (slug && typeof value === "number" && !blocked && !figureHold(waiting)) {'));
  assert.ok(!bulk.includes("publish_held") && !bulk.includes("publishHeld"), "no override in bulk");
  // The two promote calls are the only ones on the page, and each sits behind its hold.
  assert.equal((page.match(/await promoteMetric\(/g) ?? []).length, 2);
  const card = readFileSync("components/admin/MentionCard.tsx", "utf8");
  assert.ok(card.includes('name="publish_held"') && card.includes("Publish the number as well"));
  assert.ok(card.includes("The review rules hold this number back: {mention.figure_hold}"));
  assert.ok(card.includes("const promotesTo = mention.promotion_block || held ? null"), "a held number is shown as publishing no figure");
  // The box stays until the number is published: an approved quote keeps its way to publish the number later.
  assert.ok(card.includes("{mention.figure_hold && !mention.promotion_block && mention.metric_value !== null && !mention.disclosed_metric_id && ("));
  assert.ok(!card.includes('mention.metric_value !== null && mention.review_status === "pending" && ('));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall triage tests passed");
