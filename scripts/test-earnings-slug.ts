// scripts/test-earnings-slug.ts
// Offline tests for permalink slug derivation and fiscal-period grouping
// (module 4.6a). Pure functions only, no Supabase and no network, matching
// the style of scripts/test-promotion.ts.
// Run with: npx tsx scripts/test-earnings-slug.ts

import { strict as assert } from "assert";
import {
  slugifyPart,
  eventSlug,
  findBySlug,
  periodGroupKey,
  periodGroupLabel,
  periodSortValue,
  isFullYearPeriod,
  type SluggableEvent,
} from "@/lib/earnings-slug";

let failures = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok    ${name}`))
    .catch((err) => {
      failures++;
      console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
    });
}

const alphabet = (fiscalPeriod: string, eventType: string): SluggableEvent => ({
  companySlug: "alphabet",
  fiscalPeriod,
  eventType,
});

async function main() {
  await test("a quarterly call slugs to company, period, type", () => {
    assert.equal(eventSlug(alphabet("Q1 2026", "earnings_call")), "alphabet-q1-2026-earnings-call");
  });

  await test("a 10-K keeps its FY period and its hyphenated form", () => {
    assert.equal(eventSlug(alphabet("FY 2025", "10-K")), "alphabet-fy-2025-10-k");
  });

  await test("every event type produces a distinct slug within one period", () => {
    const types = ["10-K", "10-Q", "8-K", "earnings_call", "shareholder_letter", "investor_day", "press_release"];
    const slugs = types.map((t) => eventSlug(alphabet("Q4 2025", t)));
    assert.equal(new Set(slugs).size, types.length);
  });

  await test("slugs are url safe and carry no leading or trailing hyphen", () => {
    const s = slugifyPart("  FY 2025 (restated)  ");
    assert.equal(s, "fy-2025-restated");
    assert.ok(/^[a-z0-9-]+$/.test(s));
  });

  // The real corpus as of 4.6a: 13 quarters of Alphabet filings (one 8-K plus
  // one periodic report each) and 7 Motley Fool transcripts. If this ever
  // fails, the (period, type) uniqueness the permalink design rests on has
  // stopped holding.
  await test("the 33-event corpus shape produces 33 unique slugs", () => {
    const events: SluggableEvent[] = [];
    const quarters: Array<[number, number]> = [];
    for (let y = 2023; y <= 2026; y++) {
      for (let q = 1; q <= 4; q++) {
        if (y === 2023 && q < 2) continue;
        if (y === 2026 && q > 2) continue;
        quarters.push([y, q]);
      }
    }
    assert.equal(quarters.length, 13);
    for (const [y, q] of quarters) {
      events.push(alphabet(`Q${q} ${y}`, "8-K"));
      events.push(q === 4 ? alphabet(`FY ${y}`, "10-K") : alphabet(`Q${q} ${y}`, "10-Q"));
    }
    for (const [y, q] of [[2024, 1], [2024, 2], [2024, 4], [2025, 2], [2025, 3], [2025, 4], [2026, 1]] as Array<[number, number]>) {
      events.push(alphabet(`Q${q} ${y}`, "earnings_call"));
    }
    assert.equal(events.length, 33);
    assert.equal(new Set(events.map(eventSlug)).size, 33);
  });

  await test("resolution matches on the filer, not just period and type", () => {
    const events: SluggableEvent[] = [
      alphabet("Q1 2026", "earnings_call"),
      { companySlug: "pony-ai", fiscalPeriod: "Q1 2026", eventType: "earnings_call" },
    ];
    const hit = findBySlug(events, "pony-ai-q1-2026-earnings-call");
    assert.equal(hit.match?.companySlug, "pony-ai");
    assert.equal(hit.collisions.length, 0);
  });

  await test("an unknown slug resolves to nothing rather than the first row", () => {
    const hit = findBySlug([alphabet("Q1 2026", "8-K")], "alphabet-q9-1999-8-k");
    assert.equal(hit.match, null);
    assert.equal(hit.collisions.length, 0);
  });

  await test("a collision reports both rows instead of silently picking one", () => {
    const dup = [alphabet("FY 2025", "10-K"), alphabet("FY 2025", "10-K")];
    const hit = findBySlug(dup, "alphabet-fy-2025-10-k");
    assert.equal(hit.match, null);
    assert.equal(hit.collisions.length, 2);
  });

  await test("an 8-K's permalink carries its date, so two results filings in one quarter do not collide", () => {
    // Tesla, Q3 2026: deliveries on October 2, results on October 21.
    const deliveries = { companySlug: "tesla", fiscalPeriod: "Q3 2026", eventType: "8-K", eventDate: "2026-10-02" };
    const results = { companySlug: "tesla", fiscalPeriod: "Q3 2026", eventType: "8-K", eventDate: "2026-10-21" };
    assert.equal(eventSlug(results), "tesla-q3-2026-8-k-2026-10-21");
    assert.notEqual(eventSlug(deliveries), eventSlug(results));
    const hit = findBySlug([deliveries, results], "tesla-q3-2026-8-k-2026-10-21");
    assert.equal(hit.match, results);
    assert.equal(hit.collisions.length, 0);
    // A timestamp is cut to its date.
    assert.equal(eventSlug({ ...results, eventDate: "2026-10-21T00:00:00+00:00" }), "tesla-q3-2026-8-k-2026-10-21");
  });

  await test("other document types keep the shorter permalink, with or without a date", () => {
    assert.equal(eventSlug({ companySlug: "alphabet", fiscalPeriod: "Q1 2026", eventType: "earnings_call", eventDate: "2026-04-29" }), "alphabet-q1-2026-earnings-call");
    assert.equal(eventSlug({ companySlug: "alphabet", fiscalPeriod: "FY 2025", eventType: "10-K", eventDate: "2026-02-04" }), "alphabet-fy-2025-10-k");
    // A 6-K carries its date and the start of its own id. WeRide furnished
    // two for Q2 2026 on the same day, so the date alone left them identical
    // and the link still returned 404 (found by the site check, 2026-12-26).
    const first = { companySlug: "weride", fiscalPeriod: "Q2 2026", eventType: "6-K", eventDate: "2026-08-12", id: "3fa9c1d2-0000-4000-8000-000000000001" };
    const second = { ...first, id: "b07e55aa-0000-4000-8000-000000000002" };
    assert.equal(eventSlug(first), "weride-q2-2026-6-k-2026-08-12-3fa9c1");
    assert.equal(eventSlug(second), "weride-q2-2026-6-k-2026-08-12-b07e55");
    assert.deepEqual(findBySlug([first, second], eventSlug(first)), { match: first, collisions: [] });
    assert.deepEqual(findBySlug([first, second], eventSlug(second)), { match: second, collisions: [] });
    // The old dated form matches neither, so it is a plain 404 and not a coin toss.
    assert.equal(findBySlug([first, second], "weride-q2-2026-6-k-2026-08-12").match, null);
    // Without an id (a caller that has none) the dated form still comes out well formed.
    assert.equal(eventSlug({ companySlug: "weride", fiscalPeriod: "Q2 2026", eventType: "6-K", eventDate: "2026-08-21" }), "weride-q2-2026-6-k-2026-08-21");
    // The id is not added to any other document type.
    assert.equal(eventSlug({ companySlug: "tesla", fiscalPeriod: "Q3 2026", eventType: "8-K", eventDate: "2026-10-21", id: "3fa9c1d2-0000" }), "tesla-q3-2026-8-k-2026-10-21");
    assert.equal(eventSlug({ companySlug: "alphabet", fiscalPeriod: "FY 2025", eventType: "10-K", id: "3fa9c1d2-0000" }), "alphabet-fy-2025-10-k");
    assert.equal(eventSlug({ companySlug: "baidu", fiscalPeriod: "FY 2025", eventType: "20-F", eventDate: "2026-03-20" }), "baidu-fy-2025-20-f");
    // An 8-K whose date is unknown falls back to the short form rather than a malformed one.
    assert.equal(eventSlug({ companySlug: "alphabet", fiscalPeriod: "Q1 2026", eventType: "8-K" }), "alphabet-q1-2026-8-k");
    assert.equal(eventSlug({ companySlug: "alphabet", fiscalPeriod: "Q1 2026", eventType: "8-K", eventDate: "soon" }), "alphabet-q1-2026-8-k");
  });

  await test("every place that builds a permalink passes the document's date and id", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("fs") as typeof import("fs");
    const pub = fs.readFileSync("lib/earnings-public.ts", "utf8");
    assert.ok(pub.includes("eventSlug({ companySlug, fiscalPeriod, eventType, eventDate, id: row.id as string })"));
    assert.ok(pub.includes('.select("id, fiscal_period, event_type, event_date, filer:'), "the slug index reads the date");
    assert.ok(/eventDate: r\.event_date as string,\n\s+id: r\.id as string,\n\s+\};/.test(pub), "the slug index passes the id into the slug");
    const ops = fs.readFileSync("lib/operators.ts", "utf8");
    assert.ok(ops.includes("eventDate: r.event.event_date, id: r.event.id })"));
    assert.ok(ops.includes("earnings_events!inner(id, subject_company_id,"), "the profile reads the event's id for its links");
  });

  await test("the earnings page is about every filer, and the Alphabet chart is fed Alphabet's documents only", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const files = require("fs") as typeof import("fs");
    const page = files.readFileSync("app/(public)/earnings/page.tsx", "utf8");
    assert.ok(page.includes("<Heading level={1}>{PAGE_COPY.earnings.heading}</Heading>"));
    assert.ok(files.readFileSync("lib/page-copy.ts", "utf8").includes('heading: "What the companies say"'));
    assert.ok(!page.includes("What Alphabet says</Heading>"));
    assert.ok(page.includes("<DisclosurePosture events={alphabetEvents} />"));
    assert.ok(page.includes("<EarningsTimeline events={events} />"), "the record lists every filer");
    assert.ok(!page.includes("Nothing extracted is public until it is approved by hand"), "no longer true since automatic publishing");
  });

  await test("a 10-K groups under the quarter it is filed beside", () => {
    assert.equal(periodGroupKey("FY 2025"), "Q4 2025");
    assert.equal(periodGroupKey("Q4 2025"), "Q4 2025");
    assert.equal(periodGroupKey("Q1 2026"), "Q1 2026");
  });

  await test("a group holding an annual report says so", () => {
    assert.equal(periodGroupLabel("Q4 2025", ["Q4 2025", "FY 2025"]), "Q4 2025 and full year");
    assert.equal(periodGroupLabel("Q1 2026", ["Q1 2026"]), "Q1 2026");
  });

  await test("periods sort newest first and unknown labels sort last", () => {
    const sorted = ["Q1 2026", "Q3 2025", "FY 2025", "sometime"].sort(
      (a, b) => periodSortValue(b) - periodSortValue(a)
    );
    assert.deepEqual(sorted, ["Q1 2026", "FY 2025", "Q3 2025", "sometime"]);
    assert.equal(periodSortValue("FY 2025"), periodSortValue("Q4 2025"));
  });

  await test("full-year detection is limited to the FY form", () => {
    assert.ok(isFullYearPeriod("FY 2025"));
    assert.ok(!isFullYearPeriod("Q4 2025"));
  });

  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nAll earnings slug tests passed");
}
main();
