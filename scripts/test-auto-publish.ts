// scripts/test-auto-publish.ts
// Lane 3 part C, step 2: the gate run after extraction, what it stores, and
// the only path by which a figure publishes without the owner's click.
// A fake second model and a recording fake database; no network.
// Run with: npx tsx scripts/test-auto-publish.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { AUTO_PUBLISH_METRICS, definitionUnclear, gateFigure, statedAsOf } from "@/lib/extraction/agree";
import { autoApproveQuotesOn, autoPublishOn, gateMentions, mentionRoute, readsAsProse, statementTier, wasRejected, type GateRecord, type GatedMention } from "@/lib/extraction/auto-publish";
import type { SecondFigure, SecondReader } from "@/lib/extraction/second-reader";

let failures = 0;
let queue: Promise<void> = Promise.resolve();
function test(name: string, fn: () => void | Promise<void>) {
  queue = queue.then(() =>
    Promise.resolve()
      .then(fn)
      .then(
        () => console.log(`ok    ${name}`),
        (err) => { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); },
      ),
  );
}

// --- a fake database that records writes ------------------------------------

interface Db {
  published: { value: number; as_of: string }[];
  publishedReadError?: boolean;
  mentionUpdateError?: (patch: Record<string, unknown>) => boolean;
  rejected?: { subject_company_id: string | null; extracted_metric: unknown }[];
  rejectedReadError?: boolean;
  upserts: Record<string, unknown>[];
  mentionUpdates: { id: string; patch: Record<string, unknown> }[];
  metricDeletes: string[];
  rejectedFilters: string[][];
  // Lane 10: quotes the owner rejected in this document, and mentions a
  // person decided between the insert and the rule running.
  rejectedQuotes?: string[];
  approvedQuotes?: { quote_text: string; subject_company_id: string | null; extracted_metric: unknown }[];
  mentionDeletes: string[];
  mentionDeleteError?: boolean;
  rejectedQuotesReadError?: boolean;
  noLongerPending?: string[];
  pendingLeft?: number;
  eventUpdates: Record<string, unknown>[];
}

function fakeDb(over: Partial<Db> = {}) {
  const db: Db = { published: [], upserts: [], mentionUpdates: [], metricDeletes: [], rejectedFilters: [], eventUpdates: [], mentionDeletes: [], ...over };
  const from = (table: string) => {
    let op = "select";
    let cols = "";
    let patch: Record<string, unknown> = {};
    const eqs: [string, unknown][] = [];
    const answer = () => {
      if (table === "disclosed_metrics") {
        if (op === "upsert") return { data: { id: "dm-new" }, error: null };
        if (op === "delete") { db.metricDeletes.push(String(eqs.find(([c]) => c === "id")?.[1])); return { error: null }; }
        if (op === "update") return { error: null };
        // The gate's read asks for value and as_of; promotion's asks for ids.
        if (cols.startsWith("value")) return db.publishedReadError ? { data: null, error: { message: "boom" } } : { data: db.published, error: null };
        return { data: [], error: null };
      }
      if (table === "waymo_mentions") {
        if (op === "update") {
          const id = String(eqs.find(([c]) => c === "id")?.[1]);
          if (db.mentionUpdateError?.(patch)) return { error: { message: "update refused" } };
          if (eqs.some(([c, v]) => c === "review_status" && v === "pending") && db.noLongerPending?.includes(id)) return { data: [], error: null };
          db.mentionUpdates.push({ id, patch });
          return { data: [{ id }], error: null };
        }
        if (op === "delete") {
          if (db.mentionDeleteError) return { error: { message: "delete refused" } };
          db.mentionDeletes.push(eqs.map(([c, v]) => `${c}=${v}`).join(","));
          return { error: null };
        }
        if (cols.startsWith("quote_text, review_status")) {
          if (db.rejectedQuotesReadError) return { data: null, error: { message: "boom" } };
          return {
            data: [
              ...(db.rejectedQuotes ?? []).map((q) => ({ quote_text: q, review_status: "rejected", subject_company_id: null, extracted_metric: null })),
              ...(db.approvedQuotes ?? []).map((q) => ({ ...q, review_status: "approved" })),
            ],
            error: null,
          };
        }
        if (cols.startsWith("subject_company_id")) {
          db.rejectedFilters.push(eqs.map(([c, v]) => `${c}=${v}`));
          if (db.rejectedReadError) return { data: null, error: { message: "boom" } };
          // Filter as the database would, by the JSON paths asked for.
          const want = Object.fromEntries(eqs);
          return { data: (db.rejected ?? []).filter((r) => { const em = r.extracted_metric as Record<string, unknown> | null; return em && String(em.metric) === want["extracted_metric->>metric"] && String(em.value) === want["extracted_metric->>value"]; }), error: null };
        }
        return { count: db.pendingLeft ?? 0, data: [], error: null };
      }
      if (table === "earnings_events" && op === "update") {
        db.eventUpdates.push(patch);
        return { error: null };
      }
      return { data: null, error: null };
    };
    const chain: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === "then") return (resolve: (v: unknown) => void) => resolve(answer());
        if (prop === "select") return (c: string) => { if (op === "select") cols = c ?? ""; return chain; };
        if (prop === "upsert") return (row: Record<string, unknown>) => { op = "upsert"; db.upserts.push(row); return chain; };
        if (prop === "update") return (row: Record<string, unknown>) => { op = "update"; patch = row; return chain; };
        if (prop === "delete") return () => { op = "delete"; return chain; };
        if (prop === "eq") return (c: string, v: unknown) => { eqs.push([c, v]); return chain; };
        return () => chain;
      },
    });
    return chain;
  };
  return { client: { from } as never, db };
}

const EVENT = { id: "e1", event_date: "2026-10-29", event_type: "8-K", fiscal_period: "Q3 2026", source_id: "s1" };
const QUOTE = "Across its service, Zoox is now completing 100,000 paid rides per week.";
const metric = (over: Record<string, unknown> = {}) => ({ metric: "weekly_rides", value: 100000, unit: "paid rides per week", period: null, scope: "operator", coverage: "whole_service", achieved: true, ...over });
const mention = (over: Partial<GatedMention> = {}): GatedMention => ({ id: "m1", subject_company_id: "c-zoox", mention_type: "ride_count", quote_text: QUOTE, confidence: "high", page_or_timestamp: "p3", extracted_metric: metric(), ...over });
const second = (over: Partial<SecondFigure> = {}): SecondFigure => ({ subject_company_slug: "zoox", metric: "weekly_rides", value: 100000, unit: "paid rides per week", period: null, scope: "operator", coverage: "whole_service", achieved: true, ...over });
const readerOf = (figures: SecondFigure[], calls: { passage: string; filerName: string }[] = []): SecondReader => async (input) => {
  calls.push(input);
  return { figures, invalid: 0, usage: { input_tokens: 7, output_tokens: 3 } };
};

async function run(over: {
  event?: typeof EVENT | (Omit<typeof EVENT, "source_id"> & { source_id: null });
  db?: Partial<Db>;
  mentions?: GatedMention[];
  reader?: SecondReader | null;
  publish?: boolean;
  approveQuotes?: boolean;
  filerSlug?: string;
  passage?: string | null;
} = {}) {
  const { client, db } = fakeDb(over.db);
  const result = await gateMentions({
    client,
    event: over.event ?? EVENT,
    filerSlug: over.filerSlug ?? "amazon",
    filerName: "Amazon",
    slugByCompanyId: new Map([["c-zoox", "zoox"], ["c-waymo", "waymo"]]),
    mentions: over.mentions ?? [mention()],
    passageText: () => (over.passage === undefined ? `Some context. ${QUOTE}` : over.passage),
    reader: over.reader === undefined ? readerOf([second()]) : over.reader,
    publish: over.publish ?? true,
    approveQuotes: over.approveQuotes,
    now: "2026-12-23T00:00:00.000Z",
  });
  const gateOf = (i = 0) => (db.mentionUpdates[i]?.patch.extracted_metric as { gate: GateRecord }).gate;
  return { result, db, gateOf };
}

// --- the switch and the tier ------------------------------------------------

test("auto-publish is on only when AUTO_PUBLISH is exactly 'on'", () => {
  assert.equal(autoPublishOn({}), false);
  assert.equal(autoPublishOn({ AUTO_PUBLISH: "" }), false);
  assert.equal(autoPublishOn({ AUTO_PUBLISH: "true" }), false);
  assert.equal(autoPublishOn({ AUTO_PUBLISH: "ON" }), false);
  assert.equal(autoPublishOn({ AUTO_PUBLISH: "on" }), true);
});

test("a company speaking of its own operator is a company disclosure; a partner is not", () => {
  assert.equal(statementTier("tesla", "tesla"), "company_disclosed");
  assert.equal(statementTier("alphabet", "waymo"), "company_disclosed");
  assert.equal(statementTier("amazon", "zoox"), "company_disclosed");
  assert.equal(statementTier("baidu", "baidu-apollo"), "company_disclosed");
  assert.equal(statementTier("uber", "waymo"), "press_reported");
  assert.equal(statementTier("lyft", "waymo"), "press_reported");
  assert.equal(statementTier("amazon", "waymo"), "press_reported");
});

test("every scoreboard row may publish without a click, and each stretched count is stopped by its wording (lane 10)", () => {
  assert.deepEqual([...AUTO_PUBLISH_METRICS].sort(), ["autonomous_miles_cumulative", "cities_count", "cumulative_trips", "fleet_size", "weekly_rides"]);
  const base = { quoteVerified: true, tier: "company_disclosed" as const, asOf: "2026-10-29", published: [] };
  const fig = (metric: string, value: number, unit: string, quote: string) => ({
    primary: { subject_company_slug: "zoox", metric, value, unit, period: null, scope: "operator", coverage: "whole_service", achieved: true, confidence: "high" as const, quote },
    second: [second({ metric: metric as never, value, unit })],
  });
  // Clean wording publishes.
  assert.equal(gateFigure({ ...base, ...fig("fleet_size", 50, "vehicles", "Zoox now has 50 robotaxis carrying riders across its service.") }).decision, "publish");
  // The sentence from WeRide's Q1 2026 release.
  assert.equal(gateFigure({ ...base, ...fig("fleet_size", 1300, "vehicles", "As of April 30, 2026, our global robotaxi fleet had reached a new milestone of approximately 1,300 vehicles.") }).decision, "publish");
  assert.equal(gateFigure({ ...base, ...fig("cities_count", 3, "cities", "Zoox now serves public riders in 3 cities.") }).decision, "publish");
  assert.equal(gateFigure({ ...base, ...fig("autonomous_miles_cumulative", 2000000, "driverless miles", "Zoox has driven 2 million driverless miles to date.") }).decision, "publish");
  // The counts companies stretch are stopped by their own words.
  for (const quote of [
    "Annual production capacity has reached 10,000 vehicles.",
    "Zoox has ordered 500 vehicles.",
    "Zoox took delivery of 500 vehicles this quarter.",
    "Zoox plans to operate 500 vehicles.",
    "Zoox will have 500 vehicles on the road.",
    "Zoox has built 500 robotaxis.",
    "Zoox has purchased 500 vehicles for its fleet.",
    "Zoox has 500 vehicles.",
    "Our fleet has reached 500 vehicles in service.",
    "Our L4 fleet reached 500 vehicles in service, including robotaxis and robobuses.",
    "Our global L4 fleet comprised 500 vehicles, including more than 200 Robotaxis in service.",
  ]) {
    const r = gateFigure({ ...base, ...fig("fleet_size", 500, "vehicles", quote) });
    assert.equal(r.decision, "inbox", quote);
    assert.ok(r.reasons.includes("definition_unclear"), quote);
  }
  assert.deepEqual(gateFigure({ ...base, ...fig("cities_count", 12, "cities", "Zoox is now operating in 12 U.S. cities.") }).reasons, ["definition_unclear"]);
  assert.deepEqual(gateFigure({ ...base, ...fig("cities_count", 12, "cities", "Zoox is now in 12 cities.") }).reasons, ["definition_unclear"], "nothing says the public can ride");
  // Trips: a running total, not one year's.
  assert.equal(gateFigure({ ...base, ...fig("cumulative_trips", 20000000, "trips", "Zoox has completed 20 million trips to date.") }).decision, "publish");
  assert.deepEqual(gateFigure({ ...base, ...fig("cumulative_trips", 20000000, "trips", "Zoox completed 20 million trips in 2026.") }).reasons, ["definition_unclear"]);
  assert.ok(gateFigure({ ...base, ...fig("autonomous_miles_cumulative", 34000000, "autonomous kilometers", "Apollo Go has driven 34 million autonomous kilometers.") }).reasons.includes("unit_needs_conversion"));
  // Miles: the row is driverless miles, a running total.
  assert.equal(gateFigure({ ...base, ...fig("autonomous_miles_cumulative", 2000000, "miles", "Customers have now driven 2 million unsupervised miles.") }).decision, "publish");
  // The sentence from Tesla's Q3 2026 release.
  assert.equal(gateFigure({ ...base, ...fig("autonomous_miles_cumulative", 2000000, "miles", "We reached nearly two million cumulative unsupervised miles for our Robotaxi service as of the end of the quarter.") }).decision, "publish");
  for (const quote of [
    "Customers have driven 8 billion miles on FSD Supervised.",
    "Vehicles have driven 8 billion supervised miles.",
    "Zoox drove 2 million driverless miles this quarter.",
    "Zoox drove 2 million driverless miles in the third quarter.",
    "Zoox vehicles have driven 2 million miles.",
    "Zoox drove 2 million driverless miles in 2025.",
    "Zoox has driven 2 million driverless miles for the year ended December 31, 2025.",
    "Zoox has driven 2 million driverless miles over the past twelve months.",
    "Zoox drove 2 million driverless miles.",
  ]) {
    assert.deepEqual(gateFigure({ ...base, ...fig("autonomous_miles_cumulative", 2000000, "miles", quote) }).reasons, ["definition_unclear"], quote);
  }
});

test("a weekly rides figure must itself say the rides are paid", () => {
  assert.ok(definitionUnclear("weekly_rides", "Waymo provided more than 925,000 rides last week."));
  assert.ok(!definitionUnclear("weekly_rides", QUOTE));
  assert.ok(!definitionUnclear("weekly_rides", "over 250,000 paying rides each week"));
  assert.ok(!definitionUnclear("cumulative_trips", "more than 20 million trips to date"));
});

// --- publishing -------------------------------------------------------------

test("agreement on a company's own paid rides publishes: the figure is written and the mention approved and linked", async () => {
  const calls: { passage: string; filerName: string }[] = [];
  const { result, db, gateOf } = await run({ reader: readerOf([second()], calls) });
  assert.equal(result.published.length, 1);
  assert.deepEqual(result.published[0], { mentionId: "m1", subject: "zoox", metric: "weekly_rides", value: 100000 });
  assert.equal(db.upserts.length, 1);
  assert.equal(db.upserts[0].company_id, "c-zoox");
  assert.equal(db.upserts[0].metric, "weekly_rides");
  assert.equal(db.upserts[0].value, 100000);
  assert.equal(db.upserts[0].as_of, "2026-10-29");
  assert.equal(db.upserts[0].source_id, "s1");
  assert.equal(db.mentionUpdates[0].patch.review_status, "approved");
  assert.equal(db.mentionUpdates[0].patch.disclosed_metric_id, "dm-new");
  assert.equal(gateOf().applied, true);
  assert.equal(gateOf().decision, "publish");
  assert.deepEqual(calls, [{ filerName: "Amazon", passage: `Some context. ${QUOTE}` }], "the second model saw the passage and the filer only");
  assert.deepEqual(result.usage, { input_tokens: 7, output_tokens: 3 });
});

test("with the switch off the same agreement is recorded and nothing is published", async () => {
  const { result, db, gateOf } = await run({ publish: false });
  assert.equal(result.published.length, 0);
  assert.equal(db.upserts.length, 0);
  assert.equal(db.mentionUpdates[0].patch.review_status, undefined, "the mention stays pending");
  assert.equal(gateOf().decision, "publish");
  assert.equal(gateOf().applied, false);
});

test("every way of not agreeing leaves the mention pending, with the reason stored", async () => {
  const cases: [string, Parameters<typeof run>[0], string][] = [
    ["value", { reader: readerOf([second({ value: 90000 })]) }, "value_mismatch"],
    ["no figure", { reader: readerOf([]) }, "no_second_reading"],
    ["subject", { reader: readerOf([second({ subject_company_slug: "waymo" })]) }, "subject_mismatch"],
    ["partner", { filerSlug: "uber" }, "tier_requires_review"],
    ["low confidence", { mentions: [mention({ confidence: "medium" })] }, "low_confidence"],
    ["a fleet that is only on order", { mentions: [mention({ quote_text: "Across its service, Zoox has ordered 100,000 vehicles.", extracted_metric: metric({ metric: "fleet_size", unit: "vehicles" }) })], reader: readerOf([second({ metric: "fleet_size", unit: "vehicles" })]) }, "definition_unclear"],
    ["not said to be paid", { mentions: [mention({ quote_text: "Zoox completes 100,000 rides per week." })] }, "definition_unclear"],
    ["conflict", { db: { published: [{ value: 80000, as_of: "2026-10-29" }] } }, "conflicts_with_published"],
    // A true figure for one city must never be published as the operator's total.
    ["one city", { mentions: [mention({ quote_text: "Zoox is now completing 100,000 paid rides per week in Las Vegas.", extracted_metric: metric({ coverage: "part" }) })], reader: readerOf([second({ coverage: "part" })]) }, "covers_part_of_service"],
    ["models differ on coverage", { reader: readerOf([second({ coverage: "part" })]) }, "coverage_mismatch"],
    // A target that both models read identically is still a target.
    ["a target", { mentions: [mention({ mention_type: "forward_guidance", quote_text: "Across our service, we expect 100,000 paid rides per week next year.", extracted_metric: metric({ achieved: false, period: "next year" }) })], reader: readerOf([second({ achieved: false, period: "next year" })]) }, "not_an_achieved_figure"],
    ["a target the first model called achieved", { mentions: [mention({ quote_text: "Across our service, we expect 100,000 paid rides per week next year." })] }, "not_an_achieved_figure"],
    ["typed as guidance", { mentions: [mention({ mention_type: "forward_guidance" })] }, "not_an_achieved_figure"],
    ["models differ on achieved", { reader: readerOf([second({ achieved: false })]) }, "achieved_mismatch"],
    ["read before coverage existed", { mentions: [mention({ extracted_metric: { metric: "weekly_rides", value: 100000, unit: "paid rides per week", period: null, scope: "operator" } })] }, "covers_part_of_service"],
  ];
  for (const [name, over, reason] of cases) {
    const { result, db, gateOf } = await run(over);
    assert.equal(result.published.length, 0, name);
    assert.equal(db.upserts.length, 0, name);
    assert.equal(gateOf().decision, "inbox", name);
    assert.ok(gateOf().reasons.includes(reason as never), `${name}: ${gateOf().reasons.join(",")}`);
    assert.equal(db.mentionUpdates[0].patch.review_status, undefined, name);
  }
});

test("a second reading that errors, or a passage that cannot be found, is recorded as a failure and publishes nothing", async () => {
  const failing: SecondReader = async () => { throw new Error("HTTP 401"); };
  for (const over of [{ reader: failing }, { passage: null }]) {
    const { result, db, gateOf } = await run(over);
    assert.equal(result.secondFailed, 1);
    assert.equal(db.upserts.length, 0);
    assert.ok(gateOf().reasons.includes("second_reading_failed"));
  }
});

test("if the published figures cannot be read, nothing publishes", async () => {
  const { db, gateOf } = await run({ db: { publishedReadError: true } });
  assert.equal(db.upserts.length, 0);
  assert.equal(gateOf().decision, "inbox");
  assert.ok(gateOf().reasons.includes("published_check_failed"));
});

test("if the mention cannot be marked approved, the publication is taken back", async () => {
  // The first update (approve and link) is refused; later ones succeed.
  let refused = false;
  const { result, db, gateOf } = await run({
    db: { mentionUpdateError: (patch) => { if (patch.review_status === "approved" && !refused) { refused = true; return true; } return false; } },
  });
  assert.equal(result.published.length, 0);
  assert.deepEqual(db.metricDeletes, ["dm-new"], "the published row is removed");
  const last = db.mentionUpdates.at(-1)!;
  assert.equal(last.patch.review_status, undefined);
  assert.ok((last.patch.extracted_metric as { gate: GateRecord }).gate.reasons.includes("publish_failed"));
  assert.equal(gateOf(db.mentionUpdates.length - 1).applied, false);
});

test("a figure the owner rejected before does not publish itself when the document is read again", async () => {
  const rejected = [{ subject_company_id: "c-zoox", extracted_metric: { metric: "weekly_rides", value: 100000 } }];
  const { result, db, gateOf } = await run({ db: { rejected } });
  assert.equal(result.published.length, 0);
  assert.equal(db.upserts.length, 0);
  assert.deepEqual(gateOf().reasons, ["previously_rejected"]);
  // The question is asked of the database for this figure alone, so a long
  // rejection history cannot hide the match behind a row limit.
  assert.deepEqual(db.rejectedFilters[0], ["review_status=rejected", "extracted_metric->>metric=weekly_rides", "extracted_metric->>value=100000"]);
  // A different value, metric or operator is a different figure.
  assert.equal(wasRejected(rejected, "c-zoox", "weekly_rides", 120000), false);
  assert.equal(wasRejected(rejected, "c-zoox", "cumulative_trips", 100000), false);
  assert.equal(wasRejected(rejected, "c-waymo", "weekly_rides", 100000), false);
  // A rejection from before mentions had subjects counts for any operator.
  assert.equal(wasRejected([{ subject_company_id: null, extracted_metric: { metric: "weekly_rides", value: 100000 } }], "c-waymo", "weekly_rides", 100000), true);
  assert.equal(wasRejected([{ subject_company_id: "c-zoox", extracted_metric: null }], "c-zoox", "weekly_rides", 100000), false);
});

test("if past rejections cannot be read, nothing publishes", async () => {
  const { db, gateOf } = await run({ db: { rejectedReadError: true } });
  assert.equal(db.upserts.length, 0);
  assert.deepEqual(gateOf().reasons, ["rejections_check_failed"]);
});

test("an event with no source record publishes nothing", async () => {
  const { result, db, gateOf } = await run({ event: { ...EVENT, source_id: null } });
  assert.equal(result.published.length, 0);
  assert.equal(db.upserts.length, 0);
  assert.equal(gateOf().decision, "inbox");
  assert.deepEqual(gateOf().reasons, ["no_source"]);
});

test("a failed approval never deletes a figure that was already published", async () => {
  // The figure is already on file (same value, an earlier date), so
  // promotion links to it instead of creating one.
  const { client, db } = fakeDb({ mentionUpdateError: (patch) => patch.review_status === "approved" });
  const realFrom = (client as unknown as { from: (t: string) => unknown }).from;
  (client as unknown as { from: (t: string) => unknown }).from = (table: string) => {
    const chain = realFrom(table) as Record<string, unknown>;
    if (table !== "disclosed_metrics") return chain;
    let cols = "";
    const wrapped: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === "select") return (c: string) => { cols = c; (chain.select as (c: string) => unknown)(c); return wrapped; };
        if (prop === "then" && cols.startsWith("id")) return (resolve: (v: unknown) => void) => resolve({ data: [{ id: "dm-seeded", metric: "weekly_rides", as_of: "2026-09-01", scope: "worldwide", notes: null }], error: null });
        const v = (chain as Record<string | symbol, unknown>)[prop];
        if (prop === "then") return v;
        return (...args: unknown[]) => { (v as (...a: unknown[]) => unknown)(...args); return wrapped; };
      },
    });
    return wrapped;
  };
  const result = await gateMentions({
    client, event: EVENT, filerSlug: "amazon", filerName: "Amazon",
    slugByCompanyId: new Map([["c-zoox", "zoox"]]), mentions: [mention()],
    passageText: () => QUOTE, reader: readerOf([second()]), publish: true, now: "2026-12-23T00:00:00.000Z",
  });
  assert.equal(result.published.length, 0);
  assert.deepEqual(db.metricDeletes, [], "the seeded figure is still there");
  assert.equal(db.upserts.length, 0, "and nothing new was written");
});

test("mentions with no figure, or no subject, are not sent to the second model", async () => {
  const calls: { passage: string; filerName: string }[] = [];
  const { result, db } = await run({
    reader: readerOf([second()], calls),
    mentions: [mention({ id: "a", extracted_metric: null }), mention({ id: "b", subject_company_id: null }), mention({ id: "c", subject_company_id: "c-unknown" })],
  });
  assert.equal(calls.length, 0);
  assert.equal(result.gated, 0);
  assert.equal(db.mentionUpdates.length, 0);
});

test("the model's own reading is kept when the gate record is stored beside it", async () => {
  const { db } = await run({ publish: false });
  const em = db.mentionUpdates[0].patch.extracted_metric as Record<string, unknown>;
  assert.equal(em.metric, "weekly_rides");
  assert.equal(em.value, 100000);
  assert.equal(em.unit, "paid rides per week");
  assert.equal((em.gate as GateRecord).checked_at, "2026-12-23T00:00:00.000Z");
});

// --- wiring -----------------------------------------------------------------

test("the gate runs after the event is recorded, cannot fail it, and needs both the wide scope and a second reader", () => {
  const src = readFileSync("lib/extraction/run.ts", "utf8");
  assert.ok(src.indexOf('base.status = "extracted";') < src.indexOf("await gateMentions({"), "after the event is safely extracted");
  assert.ok(src.includes('if (scope === "all" && (gateOptions.secondReader || gateOptions.approveQuotes) && inserted.length > 0 && filerName)'));
  assert.ok(src.includes("approveQuotes: opts.approveQuotes !== undefined ? opts.approveQuotes : autoApproveQuotesOn()"));
  const wf = readFileSync(".github/workflows/extract-earnings.yml", "utf8");
  assert.ok(/^\s+AUTO_APPROVE_QUOTES: on$/m.test(wf), "the scheduled job approves quotes by rule");
  assert.ok(src.includes("the gate did not run; every mention stays pending"));
  // Lane 15: the lookup also falls back to the lines as stored, where
  // verification happens. (The exact line this test pins changed; the
  // property it checks did not.)
  assert.ok(
    src.includes("locator ? (findQuote(quote, locator, relevant) ?? findQuote(quote, locator, storedPassages(relevant)))?.text ?? null : null"),
    "the second model reads the text the quote was verified in",
  );
  assert.ok(src.includes("process.env.OPENAI_API_KEY ? makeOpenAIReader(process.env.OPENAI_API_KEY) : null"));
  assert.ok(src.includes("Published automatically (two models agreed, quote verified)"), "anything published without a click is named in Slack");
});

// --- lane 10: quotes approved by rule ---------------------------------------

const COMMENT = "Zoox continued to expand its service this quarter.";
const comment = (over: Partial<GatedMention> = {}): GatedMention => mention({ id: "q1", mention_type: "strategy", quote_text: COMMENT, extracted_metric: null, ...over });

test("quotes are approved by rule only when AUTO_APPROVE_QUOTES is exactly 'on'", () => {
  assert.equal(autoApproveQuotesOn({}), false);
  assert.equal(autoApproveQuotesOn({ AUTO_APPROVE_QUOTES: "true" }), false);
  assert.equal(autoApproveQuotesOn({ AUTO_APPROVE_QUOTES: "on" }), true);
});

test("which path a mention takes: a quote, a figure for the gate, or a hold", () => {
  assert.equal(mentionRoute(null, "amazon", "zoox"), "quote");
  assert.equal(mentionRoute(metric(), "amazon", "zoox"), "figure");
  assert.equal(mentionRoute(metric({ metric: "fleet_size" }), "amazon", "zoox"), "figure");
  assert.equal(mentionRoute(metric({ metric: "autonomous_miles_cumulative" }), "amazon", "zoox"), "figure");
  // Nothing in these can become a scoreboard number.
  assert.equal(mentionRoute(metric({ metric: "revenue_usd" }), "amazon", "zoox"), "quote");
  assert.equal(mentionRoute(metric({ metric: "other" }), "amazon", "zoox"), "quote");
  assert.equal(mentionRoute(metric(), "uber", "waymo"), "quote", "a partner's statement");
  assert.equal(mentionRoute(metric({ coverage: "part" }), "amazon", "zoox"), "quote", "one city");
  assert.equal(mentionRoute(metric({ achieved: false }), "amazon", "zoox"), "quote", "a target");
  assert.equal(mentionRoute(metric(), "amazon", undefined), "hold", "a figure with no operator");
});

test("a verified quote with no figure is approved and marked, with no second model asked", async () => {
  const calls: { passage: string; filerName: string }[] = [];
  const { result, db } = await run({ approveQuotes: true, mentions: [comment()], reader: readerOf([], calls) });
  assert.equal(calls.length, 0);
  assert.deepEqual(db.mentionUpdates, [{ id: "q1", patch: { review_status: "approved", auto_approved_at: "2026-12-23T00:00:00.000Z" } }]);
  assert.deepEqual([result.quotesApproved, result.held, result.gated, result.published.length], [1, 0, 0, 0]);
  assert.equal(db.upserts.length, 0, "no figure is published for a quote");
});

test("a table fragment is in the document but is not a statement: it waits for a person", async () => {
  for (const q of ["667,356 99,539 370,597 321,499 47,953 170,982", "Other Bets 450 411", "Other Bets ( 4,051 ) ( 4,636 ) ( 4,095 )", "240 0 0 240", "Other Bets"]) {
    assert.equal(readsAsProse(q), false, q);
    const { result, db } = await run({ approveQuotes: true, mentions: [comment({ quote_text: q })] });
    assert.deepEqual([result.quotesApproved, result.held, db.mentionUpdates.length], [0, 1, 0], q);
  }
  for (const q of ["Zoox is now operating in 12 U.S. cities.", "We began Europe’s first fully-driverless test rides with invited passengers in Zagreb, Croatia, in September 2026."]) {
    assert.equal(readsAsProse(q), true, q);
  }
});

test("with the switch off nothing is approved by rule", async () => {
  const { result, db } = await run({ mentions: [comment()] });
  assert.equal(db.mentionUpdates.length, 0);
  assert.equal(result.quotesApproved, 0);
});

test("a partner's figure, a one-city figure, a target and a revenue line are approved as quotes and publish no figure", async () => {
  const cases: GatedMention[] = [
    // Each its own quote: identical quotes in one document are copies.
    mention({ id: "a", quote_text: `${QUOTE} (a)`, subject_company_id: "c-waymo" }),
    mention({ id: "b", quote_text: `${QUOTE} (b)`, extracted_metric: metric({ coverage: "part" }) }),
    mention({ id: "c", quote_text: `${QUOTE} (c)`, extracted_metric: metric({ achieved: false }) }),
    mention({ id: "d", quote_text: `${QUOTE} (d)`, extracted_metric: metric({ metric: "revenue_usd", unit: "USD" }) }),
  ];
  const calls: { passage: string; filerName: string }[] = [];
  const { result, db } = await run({ approveQuotes: true, mentions: cases, reader: readerOf([second()], calls) });
  assert.equal(calls.length, 0, "no second reading is paid for");
  assert.equal(db.upserts.length, 0, "nothing reaches disclosed_metrics");
  assert.deepEqual(db.mentionUpdates.map((u) => u.id), ["a", "b", "c", "d"]);
  for (const u of db.mentionUpdates) {
    assert.deepEqual(Object.keys(u.patch).sort(), ["auto_approved_at", "review_status"]);
    assert.equal(u.patch.disclosed_metric_id, undefined);
  }
  assert.equal(result.quotesApproved, 4);
});

test("a figure that could reach the scoreboard is never approved as a bare quote: it publishes or it waits", async () => {
  // Agreement: published, approved, marked.
  const ok = await run({ approveQuotes: true });
  assert.equal(ok.result.published.length, 1);
  const patch = ok.db.mentionUpdates[0].patch;
  assert.equal(patch.review_status, "approved");
  assert.equal(patch.disclosed_metric_id, "dm-new");
  assert.equal(patch.auto_approved_at, "2026-12-23T00:00:00.000Z");
  // Disagreement: still pending, reason stored, not marked.
  const no = await run({ approveQuotes: true, reader: readerOf([second({ value: 90000 })]) });
  assert.equal(no.result.published.length, 0);
  assert.equal(no.result.held, 1);
  assert.equal(no.db.mentionUpdates[0].patch.review_status, undefined);
  assert.equal(no.db.mentionUpdates[0].patch.auto_approved_at, undefined);
  assert.deepEqual(no.gateOf().reasons, ["value_mismatch"]);
  // No second model configured: the figure waits, the quote beside it is approved.
  const none = await run({ approveQuotes: true, reader: null, mentions: [mention(), comment()] });
  assert.equal(none.result.published.length, 0);
  assert.equal(none.result.quotesApproved, 1);
  assert.ok(none.gateOf().reasons.includes("second_reading_failed"));
});

test("a quote the owner rejected in this document is not approved when the document is read again", async () => {
  const { result, db } = await run({ approveQuotes: true, mentions: [comment()], db: { rejectedQuotes: [`  ${COMMENT.toUpperCase()} `] } });
  assert.equal(db.mentionUpdates.length, 0);
  assert.deepEqual([result.quotesApproved, result.held], [0, 1]);
});

test("a pending copy of a mention already approved in the document is removed, never approved a second time", async () => {
  const was = (m: GatedMention, over: Record<string, unknown> = {}) => ({ quote_text: m.quote_text.toUpperCase(), subject_company_id: m.subject_company_id, extracted_metric: m.extracted_metric, ...over });
  // A quote, and a figure, both approved before: both copies go.
  const { result, db } = await run({ approveQuotes: true, mentions: [comment(), mention()], db: { approvedQuotes: [was(comment()), was(mention())] } });
  assert.deepEqual(db.mentionDeletes, ["id=q1,review_status=pending", "id=m1,review_status=pending"], "only a row that is still pending");
  assert.equal(db.mentionUpdates.length, 0);
  assert.equal(db.upserts.length, 0);
  assert.deepEqual([result.duplicates, result.quotesApproved, result.published.length, result.held], [2, 0, 0, 0]);
  assert.equal(result.settled, true);
  // The same sentence about another operator, or reading another figure, is
  // its own mention and is not removed.
  const other = await run({ approveQuotes: true, db: { approvedQuotes: [was(mention(), { subject_company_id: "c-waymo" }), was(mention(), { extracted_metric: metric({ value: 5 }) })] } });
  assert.equal(other.db.mentionDeletes.length, 0);
  assert.equal(other.result.published.length, 1);
  // If the copy cannot be removed it waits; it is not approved.
  const stuck = await run({ approveQuotes: true, mentions: [comment()], db: { approvedQuotes: [was(comment())], mentionDeleteError: true } });
  assert.deepEqual([stuck.result.duplicates, stuck.result.quotesApproved, stuck.result.held], [0, 0, 1]);
  // With the switch off nothing is removed.
  const off = await run({ mentions: [comment()], db: { approvedQuotes: [was(comment())] } });
  assert.equal(off.db.mentionDeletes.length, 0);
});

test("if rejected quotes cannot be read, or a person already decided, no quote is approved", async () => {
  const a = await run({ approveQuotes: true, mentions: [comment()], db: { rejectedQuotesReadError: true } });
  assert.equal(a.db.mentionUpdates.length, 0);
  assert.equal(a.result.held, 1);
  const b = await run({ approveQuotes: true, mentions: [comment()], db: { noLongerPending: ["q1"] } });
  assert.equal(b.result.quotesApproved, 0);
  assert.equal(b.result.held, 1);
  const c = await run({ approveQuotes: true, mentions: [comment()], db: { mentionUpdateError: () => true } });
  assert.equal(c.result.quotesApproved, 0);
});

test("a document with nothing left for the owner is marked reviewed; one with anything left is not", async () => {
  const done = await run({ approveQuotes: true, mentions: [comment(), mention()] });
  assert.equal(done.result.settled, true);
  assert.deepEqual(done.db.eventUpdates, [{ processing_status: "reviewed" }]);
  // A figure the models disagree on is still waiting.
  const waiting = await run({ approveQuotes: true, mentions: [comment(), mention()], reader: readerOf([second({ value: 1 })]) });
  assert.equal(waiting.result.settled, false);
  assert.equal(waiting.db.eventUpdates.length, 0);
  // The database's own count decides: an older pending mention keeps it open.
  const older = await run({ approveQuotes: true, mentions: [comment()], db: { pendingLeft: 2 } });
  assert.equal(older.result.settled, false);
  // With the switch off the event is never touched.
  const off = await run({ mentions: [mention()] });
  assert.equal(off.db.eventUpdates.length, 0);
});

test("a figure is dated by the date its own quote states, when it states exactly one sensible date", async () => {
  const doc = "2026-05-13";
  assert.equal(statedAsOf("As of April 30, 2026, our global robotaxi fleet had reached a new milestone of approximately 1,300 vehicles.", doc), "2026-04-30");
  assert.equal(statedAsOf("as of March 31st 2026 the fleet stood at 900", doc), "2026-03-31");
  // No date, two dates, a date after the document, a stale date, an impossible date: the document's date is used.
  assert.equal(statedAsOf("Our global robotaxi fleet has reached 1,300 vehicles.", doc), null);
  assert.equal(statedAsOf("up from 400 as of July 31, 2025 to 1,300 as of April 30, 2026", doc), null);
  assert.equal(statedAsOf("By June 30, 2026 the fleet will be 2,000", doc), null);
  assert.equal(statedAsOf("As of April 30, 2025, the fleet was 500", doc), null);
  assert.equal(statedAsOf("As of February 30, 2026, the fleet was 500", doc), null);
  assert.equal(statedAsOf("In April 2026 the fleet reached 1,300", doc), null, "a month is not a date");
  // A date that is not the figure's as-of date is never used.
  assert.equal(statedAsOf("Our robotaxi fleet has grown to 1,300 vehicles since April 30, 2026.", doc), null);
  assert.equal(statedAsOf("We launched in Abu Dhabi on April 30, 2026 and the fleet is now 1,300.", doc), null);
  assert.equal(statedAsOf("As of April 30, 2026, the fleet was 1,300, up from 900 on January 31, 2026.", doc), null);
  // End to end: the published row carries the quote's date.
  const quote = "As of October 20, 2026, Zoox is completing 100,000 paid rides per week across its service.";
  const { db, result } = await run({ mentions: [mention({ quote_text: quote })], passage: quote });
  assert.equal(result.published.length, 1);
  assert.equal(db.upserts[0].as_of, "2026-10-20");
  // And without a stated date, the document's, as before.
  const plain = await run();
  assert.equal(plain.db.upserts[0].as_of, "2026-10-29");
});

test("a figure with no operator attached waits for a person", async () => {
  const { result, db } = await run({ approveQuotes: true, mentions: [mention({ subject_company_id: null })] });
  assert.equal(db.mentionUpdates.length, 0);
  assert.equal(result.held, 1);
});

queue.then(() => {
  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall auto-publish tests passed");
});
