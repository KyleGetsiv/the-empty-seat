import assert from "node:assert/strict";
import { test } from "node:test";
import { decidePublish, type PublishInput } from "@/lib/publish-gate";

const fact = { value: 500_000, unit: "rides", asOf: "2026-06-30" };
const reading = { ...fact, metric: "cumulative_trips", quote: "500,000 rides to date" };
const earlier = { ...fact, asOf: "2026-03-31" };
const later = { ...fact, asOf: "2026-09-30" };
const conflict = { ...fact, value: 499_999 };
const base: PublishInput = {
  primary: reading,
  secondary: { ...reading },
  quoteVerified: true,
  tier: "company_disclosed",
  published: [],
  cumulative: true,
};

function expectInbox(overrides: Partial<PublishInput>, ...reasons: string[]) {
  assert.deepEqual(decidePublish({ ...base, ...overrides }), { decision: "inbox", reasons });
}

const publish = { decision: "publish", reasons: [] };
const noop = { decision: "noop", reasons: ["already_published"] };

test("verified company disclosure with two agreeing readings publishes", () => {
  assert.deepEqual(decidePublish(base), publish);
});

test("each review rule can send a fact to the inbox on its own", () => {
  expectInbox({ quoteVerified: false }, "quote_unverified");
  for (const tier of ["regulatory", "press_reported", "community_tracked"] as const) {
    expectInbox({ tier }, "tier_requires_review");
  }
  expectInbox({ secondary: null }, "no_second_reading");
  expectInbox({ secondary: { ...reading, metric: "weekly_rides" } }, "metric_mismatch");
  expectInbox({ secondary: { ...reading, value: 499_999 } }, "value_mismatch");
  expectInbox({ secondary: { ...reading, unit: "miles" } }, "unit_mismatch");
  expectInbox({ secondary: { ...reading, asOf: earlier.asOf } }, "as_of_mismatch");
  expectInbox({ published: [conflict] }, "conflicts_with_published");
  expectInbox({ published: [{ ...fact, unit: "miles" }] }, "conflicts_with_published");
  expectInbox({ published: [{ ...earlier, value: 500_001 }] }, "cumulative_decreased");
});

test("all applicable reasons appear once in rule order, regardless of history order", () => {
  expectInbox(
    {
      quoteVerified: false,
      tier: "press_reported",
      secondary: { ...reading, metric: "distance", value: 1, unit: "miles", asOf: later.asOf },
      published: [
        { ...later, value: 499_999 },
        conflict,
        { ...earlier, value: 500_001 },
        { ...fact, unit: "miles" },
      ],
    },
    "quote_unverified",
    "tier_requires_review",
    "metric_mismatch",
    "value_mismatch",
    "unit_mismatch",
    "as_of_mismatch",
    "conflicts_with_published",
    "cumulative_decreased",
  );
});

test("missing secondary skips only the reading comparisons", () => {
  expectInbox(
    { secondary: null, published: [conflict, { ...later, value: 499_999 }] },
    "no_second_reading",
    "conflicts_with_published",
    "cumulative_decreased",
  );
});

test("unit comparisons ignore case and surrounding whitespace", () => {
  const input = {
    ...base,
    primary: { ...reading, unit: "Rides" },
    secondary: { ...reading, unit: " rides " },
  };
  assert.deepEqual(decidePublish(input), publish);
  assert.deepEqual(decidePublish({ ...input, published: [{ ...fact, unit: " RIDES " }] }), noop);
});

test("a duplicate is a noop only if every review check passes", () => {
  assert.deepEqual(decidePublish({ ...base, published: [fact] }), noop);
  expectInbox({ published: [fact], quoteVerified: false }, "quote_unverified");
  expectInbox({ published: [fact, conflict] }, "conflicts_with_published");
  expectInbox({ published: [fact, { ...later, value: 499_999 }] }, "cumulative_decreased");
});

test("cumulative values must fit between all earlier and later facts, ties allowed", () => {
  const high = { ...earlier, value: 500_001 };
  const low = { ...earlier, value: 499_999 };
  const futureDrop = { ...later, value: 499_999 };
  expectInbox({ published: [futureDrop] }, "cumulative_decreased");
  for (const published of [[low], [later, earlier], [{ ...later, value: 500_001 }, low]]) {
    assert.deepEqual(decidePublish({ ...base, published }), publish);
  }
  for (const published of [[low], [high], [futureDrop]]) {
    assert.deepEqual(decidePublish({ ...base, cumulative: false, published }), publish);
  }
});

test("non-finite values fail even when both readings contain the same infinity", () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    const invalid = { ...reading, value };
    expectInbox({ primary: invalid }, "value_mismatch");
    expectInbox({ secondary: invalid }, "value_mismatch");
    expectInbox({ primary: invalid, secondary: invalid }, "value_mismatch");
  }
});

test("readings, published facts and their order remain unchanged", () => {
  const input = structuredClone({
    ...base,
    primary: { ...reading, unit: " Rides" },
    secondary: { ...reading, unit: "rides " },
    published: [later, { ...fact, unit: " RIDES " }, earlier],
  });
  const before = structuredClone(input);
  assert.deepEqual(decidePublish(input), noop);
  assert.deepEqual(input, before);
});
