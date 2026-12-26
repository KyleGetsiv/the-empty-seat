// scripts/test-operators.ts
// Offline tests for the operator profile data layer
// (plans/lane-2-operator-profiles.md). No database.
// Run with: npx tsx scripts/test-operators.ts

import { strict as assert } from "assert";
import { MEASURES, buildScoreboard } from "@/lib/scoreboard";
import {
  disclosedLine,
  cityDateLine,
  getOperatorProfile,
  groupCitiesByStatus,
  isRankedSlug,
  mentionSubjectId,
  profileFigures,
  profileSourceLine,
  selectProfileMentions,
  type MentionRowForProfile,
  type ProfileCity,
} from "@/lib/operators";
import { isTableReading } from "@/lib/earnings-table";
import { toMention, type PublicMention } from "@/lib/earnings-types";
import { EMERGING_PROGRAMS, figuresForProgram, isStale, RANKED_PROGRAMS } from "@/lib/scoreboard-data";

let failures = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const city = (name: string, status: string, launch_date: string | null = null): ProfileCity => ({
  name,
  country: "US",
  status,
  launch_date,
});

const pub = (quoteText: string): PublicMention => ({
  id: "p",
  mentionType: "commentary",
  quoteText,
  speaker: "A speaker",
  confidence: "high",
  annotation: null,
  metricSlug: null,
  metricValue: null,
  metricUnit: null,
  metricPeriod: null,
  promoted: false,
  locator: null,
  subjectName: null,
});

const mention = (over: Partial<MentionRowForProfile> & { date?: string } = {}): MentionRowForProfile => ({
  id: over.id ?? "m1",
  review_status: over.review_status ?? "approved",
  subject_company_id: over.subject_company_id === undefined ? null : over.subject_company_id,
  mention: over.mention ?? pub("quote"),
  event: over.event ?? {
    id: "e1",
    subject_company_id: "waymo",
    fiscal_period: "Q1 2026",
    event_type: "earnings_call",
    event_date: over.date ?? "2026-04-24",
    filer_slug: "alphabet",
    filer_name: "Alphabet",
  },
});

async function main() {
  // Acceptance test 1
  await test("cities group in the fixed status order, whatever order they arrive in", () => {
    const groups = groupCitiesByStatus([
      city("E", "paused"),
      city("D", "announced"),
      city("A", "public"),
      city("C", "employee"),
      city("B", "waitlist"),
    ]);
    assert.deepEqual(groups.map((g) => g.status), ["public", "waitlist", "employee", "announced", "paused"]);
  });

  await test("an unknown status goes last under its own name", () => {
    const groups = groupCitiesByStatus([city("X", "testing_only"), city("E", "paused"), city("A", "public")]);
    assert.deepEqual(groups.map((g) => g.status), ["public", "paused", "testing_only"]);
    assert.equal(groups[2].label, "testing_only");
    assert.equal(groups[2].explain, null);
  });

  await test("an empty group is omitted", () => {
    const groups = groupCitiesByStatus([city("A", "public"), city("B", "public")]);
    assert.equal(groups.length, 1);
    assert.deepEqual(groupCitiesByStatus([]), []);
  });

  await test("within a group, dated cities come oldest first and undated ones last", () => {
    const [g] = groupCitiesByStatus([
      city("Zeta", "announced"),
      city("Late", "announced", "2027-03-01"),
      city("Alpha", "announced"),
      city("Early", "announced", "2026-11-01"),
    ]);
    assert.deepEqual(g.cities.map((c) => c.name), ["Early", "Late", "Alpha", "Zeta"]);
  });

  // Codex review, pull request 17
  await test("a city's launch date is never presented as the date of its current status", () => {
    assert.equal(
      cityDateLine({ ...city("SF", "public", "2023-08-21"), public_access_date: "2024-06-25" }),
      "launched Aug 2023, open to all Jun 2024",
    );
    assert.equal(cityDateLine({ ...city("PHX", "public", "2020-10-08"), public_access_date: "2020-10-08" }), "launched Oct 2020");
    assert.equal(cityDateLine(city("X", "public", "2025-03-01")), "launched Mar 2025");
    assert.equal(cityDateLine(city("Y", "paused", "2022-05-01")), "launched May 2022");
    assert.equal(cityDateLine({ ...city("W", "waitlist", "2026-03-01"), public_access_date: "2026-09-01" }), "launched Mar 2026");
    assert.equal(cityDateLine(city("Z", "announced")), "announced only, no date");
    assert.equal(cityDateLine(city("Z", "announced", "2027-02-01")), "Feb 2027");
    assert.equal(cityDateLine(city("Q", "waitlist")), "date not on record");
  });

  // Acceptance test 2
  await test("mentionSubjectId returns the mention's own subject when set", () => {
    assert.equal(mentionSubjectId({ subject_company_id: "tesla" }, { subject_company_id: "waymo" }), "tesla");
  });

  await test("mentionSubjectId falls back to the event's subject when the mention has none", () => {
    assert.equal(mentionSubjectId({ subject_company_id: null }, { subject_company_id: "waymo" }), "waymo");
  });

  // Acceptance test 3
  await test("a mention that is not approved never reaches the profile", () => {
    const { mentions, total } = selectProfileMentions(
      [
        mention({ id: "ok" }),
        mention({ id: "pending", review_status: "pending" }),
        mention({ id: "rejected", review_status: "rejected" }),
      ],
      "waymo",
    );
    assert.deepEqual(mentions.map((m) => m.id), ["ok"]);
    assert.equal(total, 1);
  });

  await test("the mentions query itself asks only for approved rows", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("lib/operators.ts", "utf8");
    const query = src.slice(src.indexOf('.from("waymo_mentions")'));
    assert.ok(query.indexOf('.eq("review_status", "approved")') > 0, "the waymo_mentions read must filter on review_status");
    assert.ok(src.includes("createSupabasePublicClient()"), "reads must go through the anon client");
    assert.ok(!src.includes("supabase/admin"), "the service-role client must not be used here");
  });

  await test("a mention about another operator on the same call is left out, and one about this operator on another's call is kept", () => {
    const { mentions } = selectProfileMentions(
      [
        mention({ id: "about-tesla-on-alphabet-call", subject_company_id: "tesla" }),
        mention({ id: "about-waymo-by-fallback" }),
        mention({
          id: "about-waymo-on-uber-call",
          subject_company_id: "waymo",
          event: {
            id: "e1",
            subject_company_id: "uber",
            fiscal_period: "Q2 2026",
            event_type: "earnings_call",
            event_date: "2026-08-05",
            filer_slug: "uber",
            filer_name: "Uber",
          },
        }),
      ],
      "waymo",
    );
    assert.deepEqual(mentions.map((m) => m.id), ["about-waymo-on-uber-call", "about-waymo-by-fallback"]);
    assert.equal(mentions[0].sourceCompany, "Uber");
    assert.equal(mentions[0].eventType, "earnings_call");
    assert.equal(mentions[0].href, "/earnings/uber-q2-2026-earnings-call");
  });

  await test("mentions are newest first and capped, with the full count kept", () => {
    const rows = Array.from({ length: 14 }, (_, i) =>
      mention({ id: `m${String(i).padStart(2, "0")}`, date: `2026-01-${String(i + 1).padStart(2, "0")}` }),
    );
    const { mentions, total } = selectProfileMentions(rows, "waymo");
    assert.equal(total, 14);
    assert.equal(mentions.length, 10);
    assert.equal(mentions[0].id, "m13");
    assert.equal(mentions[9].id, "m04");
  });

  // Codex review, pull request 17: a row read from a financial table is not
  // a quotation and a filing is not a call.
  await test("a table reading from a filing keeps its classification and its document type", () => {
    const row = "[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793";
    const { mentions } = selectProfileMentions(
      [
        mention({
          id: "table",
          mention: pub(row),
          event: {
            id: "e1",
            subject_company_id: "waymo",
            fiscal_period: "Q2 2026",
            event_type: "10-Q",
            event_date: "2026-07-24",
            filer_slug: "alphabet",
            filer_name: "Alphabet",
          },
        }),
        mention({ id: "spoken", mention: pub("We are scaling the service."), date: "2026-04-24" }),
      ],
      "waymo",
    );
    assert.equal(isTableReading(mentions[0].mention.quoteText), true);
    assert.equal(mentions[0].eventType, "10-Q");
    assert.equal(isTableReading(mentions[1].mention.quoteText), false);
    assert.equal(profileSourceLine(mentions[0]), "Alphabet, Quarterly report (10-Q), Q2 2026");
    assert.equal(profileSourceLine(mentions[1]), "Alphabet, Earnings call, Q1 2026");
  });

  await test("toMention maps a database row to the public shape", () => {
    const m = toMention({ id: "x", mention_type: "metric", quote_text: "q", speaker: null, confidence: "high", kyle_annotation: null, extracted_metric: { metric: "paid_rides", value: 5, unit: "rides" }, disclosed_metric_id: "d", page_or_timestamp: "p. 4" });
    assert.equal(m.quoteText, "q");
    assert.equal(m.metricValue, 5);
    assert.equal(m.promoted, true);
    assert.equal(m.locator, "p. 4");
  });

  // Acceptance test 4
  await test("only the six ranked programs have a profile", () => {
    for (const slug of RANKED_PROGRAMS) assert.ok(isRankedSlug(slug), slug);
    for (const slug of EMERGING_PROGRAMS) assert.ok(!isRankedSlug(slug), slug);
    assert.ok(!isRankedSlug("waymo"));
    assert.ok(!isRankedSlug(""));
  });

  await test("an unranked slug returns null without reading the database", async () => {
    // No Supabase environment is set in this test, so any read would throw.
    assert.equal(await getOperatorProfile("motional"), null);
    assert.equal(await getOperatorProfile("../admin"), null);
  });

  // Acceptance test 5
  await test("a program with no snapshot is four undisclosed figures and 0 of 4", () => {
    const f = profileFigures(null, "2026-12-22");
    assert.equal(f.disclosedCount, 0);
    assert.deepEqual(Object.values(f.cells).map((c) => c.value), [null, null, null, null]);
    assert.deepEqual(f.stale, []);
    assert.deepEqual(f.withheld, []);
  });

  await test("figures count only what is disclosed and mark old ones stale", () => {
    const f = profileFigures(
      {
        snapshot_date: "2026-08-15",
        vehicle_count: 100,
        cities_serving_public: null,
        autonomous_miles_cumulative: null,
        weekly_rides: 50,
        supervision: "driverless",
        disclosure_quality: "company_disclosed",
        source_url: "https://example.com/a",
      },
      "2026-12-22",
    );
    assert.equal(f.disclosedCount, 2);
    assert.deepEqual(f.stale, ["fleet_size", "paid_rides"]);
    // Exactly at the threshold is not stale; one day past it is.
    assert.equal(isStale("2026-09-13", "2026-12-22"), false);
    assert.equal(isStale("2026-09-12", "2026-12-22"), true);
  });

  await test("the N of 4 grade counts what the company or a regulator disclosed, as the scoreboard does; press figures are shown and not counted", () => {
    const press = { snapshot_date: "2026-08-15", vehicle_count: 105, cities_serving_public: 3, autonomous_miles_cumulative: 3000000, weekly_rides: null, supervision: null, disclosure_quality: "press_reported", source_url: "https://example.com/p" };
    const f = profileFigures(press, "2026-12-22");
    assert.equal(f.disclosedCount, 0, "Zoox read 3 of 4 here and 0 of 4 on the scoreboard");
    assert.equal(MEASURES.filter((m) => f.cells[m].value !== null).length, 3, "the three figures are still shown");
    assert.deepEqual(f.stale, ["fleet_size", "cities_live", "driverless_miles"], "and still marked when old");
    // The same number the scoreboard prints for the same operator.
    const board = buildScoreboard([{ slug: "zoox", name: "Zoox", cells: f.cells }]);
    assert.equal(board.columns[0].disclosedCount, f.disclosedCount);
    // One company figure among press ones counts one.
    const mixed = profileFigures(press, "2026-12-22", [{ metric: "fleet_size", value: 2768, as_of: "2026-09-30", source_tier: "company_disclosed", scope: "US", source_url: "https://example.com/filing" }]);
    assert.equal(mixed.disclosedCount, 1);
    // The line under the heading says who stated the rest, so "0 of 4
    // disclosed" never sits unexplained above three figures.
    assert.equal(f.shownCount, 3);
    assert.equal(disclosedLine(f), "0 of 4 disclosed by the company or a regulator. 3 more are shown from press or community sources, labeled as such.");
    assert.equal(disclosedLine(mixed), "1 of 4 disclosed by the company or a regulator. 2 more are shown from press or community sources, labeled as such.");
    assert.equal(disclosedLine({ disclosedCount: 2, shownCount: 3 }), "2 of 4 disclosed by the company or a regulator. 1 more is shown from press or community sources, labeled as such.");
    assert.equal(disclosedLine({ disclosedCount: 2, shownCount: 2 }), "2 of 4 disclosed", "nothing else shown: the short line, as before");
    assert.equal(disclosedLine({ disclosedCount: 0, shownCount: 0 }), "0 of 4 disclosed");
  });

  await test("an unsourced snapshot's figures are withheld on the profile as on the scoreboard", () => {
    const f = profileFigures(
      {
        snapshot_date: "2026-08-15",
        vehicle_count: 100,
        cities_serving_public: 2,
        autonomous_miles_cumulative: null,
        weekly_rides: null,
        supervision: null,
        disclosure_quality: "company_disclosed",
        source_url: null,
      },
      "2026-12-22",
    );
    assert.equal(f.disclosedCount, 0);
    assert.deepEqual(f.withheld, ["fleet_size", "cities_live"]);
  });

  await test("the profile's figures are the scoreboard's: same cells, same dates, from the same rows", () => {
    const snapshot = { snapshot_date: "2026-08-15", vehicle_count: 100, cities_serving_public: 3, autonomous_miles_cumulative: null, weekly_rides: null, supervision: null, disclosure_quality: "company_disclosed", source_url: "https://example.com/a" };
    const metrics = [{ metric: "fleet_size", value: 2768, as_of: "2026-09-30", source_tier: "company_disclosed", scope: "US", source_url: "https://example.com/filing" }];
    const f = profileFigures(snapshot, "2026-12-22", metrics);
    const board = figuresForProgram(snapshot, metrics);
    assert.deepEqual(f.cells, board.cells);
    assert.equal(f.cells.fleet_size.value, 2768);
    assert.deepEqual(f.datedAsOf, ["fleet_size"]);
    assert.deepEqual(f.scopeNotes, { fleet_size: "Scope: US" });
    assert.equal(f.disclosedCount, 2);
    // September 30 is within 100 days of December 22; August 15 is not.
    assert.deepEqual(f.stale, ["cities_live"]);
  });

  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall operator profile tests passed");
}

main();
