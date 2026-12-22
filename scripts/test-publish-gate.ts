// scripts/test-publish-gate.ts
// Offline tests for the publish gate (plans/bakeoff-b-publish-gate.md).
// Pure function, no database or network.
// Run with: npx tsx scripts/test-publish-gate.ts

import { strict as assert } from "assert";
import { decidePublish, INBOX_REASONS, type PublishGateInput, type Reading } from "@/lib/publish-gate";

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

const reading = (over: Partial<Reading> = {}): Reading => ({
  metric: "weekly_rides",
  value: 500000,
  unit: "rides",
  asOf: "2026-04-29",
  quote: "more than 500,000 paid rides every week",
  ...over,
});

// The agreeing, verified, company-disclosed case. Each test changes one thing.
const base = (over: Partial<PublishGateInput> = {}): PublishGateInput => ({
  primary: reading(),
  secondary: reading(),
  quoteVerified: true,
  tier: "company_disclosed",
  published: [],
  cumulative: false,
  ...over,
});

test("1. agreement, verified, company-disclosed, nothing published: publish", () => {
  assert.deepEqual(decidePublish(base()), { decision: "publish", reasons: [] });
  // 500000 and 500,000 are the same number once parsed.
  assert.equal(decidePublish(base({ secondary: reading({ value: Number("500,000".replace(/,/g, "")) }) })).decision, "publish");
});

test("2. each rule alone yields inbox with exactly that one reason", () => {
  const alone: Record<(typeof INBOX_REASONS)[number], PublishGateInput> = {
    quote_unverified: base({ quoteVerified: false }),
    tier_requires_review: base({ tier: "press_reported" }),
    no_second_reading: base({ secondary: null }),
    metric_mismatch: base({ secondary: reading({ metric: "cumulative_trips" }) }),
    value_mismatch: base({ secondary: reading({ value: 499999 }) }),
    unit_mismatch: base({ secondary: reading({ unit: "miles" }) }),
    as_of_mismatch: base({ secondary: reading({ asOf: "2026-04-30" }) }),
    conflicts_with_published: base({ published: [{ value: 450000, unit: "rides", asOf: "2026-04-29" }] }),
    cumulative_decreased: base({ cumulative: true, published: [{ value: 600000, unit: "rides", asOf: "2026-01-31" }] }),
  };
  for (const reason of INBOX_REASONS) {
    assert.deepEqual(decidePublish(alone[reason]), { decision: "inbox", reasons: [reason] }, reason);
  }
  // Every non-company tier needs review.
  for (const tier of ["regulatory", "press_reported", "community_tracked"] as const) {
    assert.deepEqual(decidePublish(base({ tier })).reasons, ["tier_requires_review"], tier);
  }
});

test("3. several failures list every reason, in rule order", () => {
  const d = decidePublish(
    base({
      quoteVerified: false,
      secondary: reading({ value: 499999 }),
      published: [{ value: 450000, unit: "rides", asOf: "2026-04-29" }],
    }),
  );
  assert.deepEqual(d, { decision: "inbox", reasons: ["quote_unverified", "value_mismatch", "conflicts_with_published"] });

  const all = decidePublish({
    primary: reading(),
    secondary: reading({ metric: "cumulative_trips", value: 1, unit: "miles", asOf: "2026-05-01" }),
    quoteVerified: false,
    tier: "community_tracked",
    published: [
      { value: 450000, unit: "rides", asOf: "2026-04-29" },
      { value: 900000, unit: "rides", asOf: "2026-01-31" },
    ],
    cumulative: true,
  });
  assert.deepEqual(
    all.reasons,
    INBOX_REASONS.filter((r) => r !== "no_second_reading"),
  );
});

test("4. no second reading: no_second_reading and none of the mismatch reasons", () => {
  const d = decidePublish(base({ secondary: null, quoteVerified: false }));
  assert.deepEqual(d, { decision: "inbox", reasons: ["quote_unverified", "no_second_reading"] });
});

test("5. units compare after trimming and lowercasing", () => {
  assert.equal(decidePublish(base({ primary: reading({ unit: "Rides" }), secondary: reading({ unit: " rides " }) })).decision, "publish");
  assert.deepEqual(decidePublish(base({ secondary: reading({ unit: "miles" }) })).reasons, ["unit_mismatch"]);
});

test("6. identical to a published fact: noop, already_published", () => {
  const d = decidePublish(base({ published: [{ value: 500000, unit: " Rides", asOf: "2026-04-29" }] }));
  assert.deepEqual(d, { decision: "noop", reasons: ["already_published"] });
  // An inbox reason wins over noop: an unverified repeat still goes to the inbox.
  const unverified = decidePublish(base({ quoteVerified: false, published: [{ value: 500000, unit: "rides", asOf: "2026-04-29" }] }));
  assert.deepEqual(unverified, { decision: "inbox", reasons: ["quote_unverified"] });
});

test("7. same date as a published fact with a different value or unit: inbox, never noop", () => {
  assert.deepEqual(decidePublish(base({ published: [{ value: 500001, unit: "rides", asOf: "2026-04-29" }] })), {
    decision: "inbox",
    reasons: ["conflicts_with_published"],
  });
  assert.deepEqual(decidePublish(base({ published: [{ value: 500000, unit: "miles", asOf: "2026-04-29" }] })).reasons, [
    "conflicts_with_published",
  ]);
  // A different date is not a conflict.
  assert.equal(decidePublish(base({ published: [{ value: 450000, unit: "rides", asOf: "2026-01-31" }] })).decision, "publish");
  // A matching row does not hide a conflicting row on the same date.
  const both = decidePublish(
    base({
      published: [
        { value: 500000, unit: "rides", asOf: "2026-04-29" },
        { value: 450000, unit: "rides", asOf: "2026-04-29" },
      ],
    }),
  );
  assert.deepEqual(both, { decision: "inbox", reasons: ["conflicts_with_published"] });
});

test("8. cumulative metrics may only grow over time", () => {
  const earlierHigher = [{ value: 600000, unit: "rides", asOf: "2026-01-31" }];
  const earlierLower = [{ value: 400000, unit: "rides", asOf: "2026-01-31" }];
  const laterLower = [{ value: 400000, unit: "rides", asOf: "2026-07-31" }];
  const laterHigher = [{ value: 600000, unit: "rides", asOf: "2026-07-31" }];
  assert.deepEqual(decidePublish(base({ cumulative: true, published: earlierHigher })).reasons, ["cumulative_decreased"]);
  assert.equal(decidePublish(base({ cumulative: true, published: earlierLower })).decision, "publish");
  // A backfilled value must also sit below later published values.
  assert.deepEqual(decidePublish(base({ cumulative: true, published: laterLower })).reasons, ["cumulative_decreased"]);
  assert.equal(decidePublish(base({ cumulative: true, published: laterHigher })).decision, "publish");
  // Equal values on different dates are allowed.
  assert.equal(decidePublish(base({ cumulative: true, published: [{ value: 500000, unit: "rides", asOf: "2026-01-31" }] })).decision, "publish");
  // Not cumulative: a weekly figure can fall.
  assert.equal(decidePublish(base({ cumulative: false, published: earlierHigher })).decision, "publish");
  assert.equal(decidePublish(base({ cumulative: false, published: laterLower })).decision, "publish");
});

test("9. NaN or Infinity in either reading: inbox with value_mismatch", () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.deepEqual(decidePublish(base({ secondary: reading({ value: bad }) })).reasons, ["value_mismatch"], `secondary ${bad}`);
    assert.deepEqual(decidePublish(base({ primary: reading({ value: bad }) })).reasons, ["value_mismatch"], `primary ${bad}`);
    // Two readings that are both non-finite do not count as agreement.
    const both = decidePublish(base({ primary: reading({ value: bad }), secondary: reading({ value: bad }) }));
    assert.equal(both.decision, "inbox");
    assert.ok(both.reasons.includes("value_mismatch"), `both ${bad}`);
  }
});

test("10. inputs are not mutated", () => {
  const input = base({
    secondary: reading({ unit: " Rides " }),
    published: [
      { value: 450000, unit: " Rides ", asOf: "2026-04-29" },
      { value: 600000, unit: "rides", asOf: "2026-01-31" },
    ],
    cumulative: true,
  });
  const before = JSON.stringify(input);
  Object.freeze(input.primary);
  Object.freeze(input.secondary);
  Object.freeze(input.published);
  input.published.forEach((p) => Object.freeze(p));
  Object.freeze(input);
  decidePublish(input);
  assert.equal(JSON.stringify(input), before);
});

if (failures > 0) {
  console.error(`\n${failures} publish gate test(s) failed`);
  process.exit(1);
}
console.log("\nAll publish gate tests passed");
