// The Tesla and Zoox deep dives. No database.
// Run: npx tsx scripts/test-deep-dives.ts
// Plan: plans/lane-34-deep-dives.md.

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OperatorDeepDive } from "@/components/deepdive/OperatorDeepDive";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { START_PAGES, visibleText } from "@/lib/checks/live-site";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { DEEP_DIVES, DEEP_DIVE_COPY, deepDiveForCompany, deepDiveForProgram, quarterRowsFor } from "@/lib/deep-dives";
import type { CpucComparisonSeries } from "@/lib/landscape-types";
import type { OperatorProfile } from "@/lib/operators";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";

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

const profile: OperatorProfile = {
  slug: "zoox",
  name: "Zoox",
  summary: null,
  lead: { name: "Zoox", parent: "Amazon", statusSummary: null },
  supervision: "driverless",
  snapshot: null,
  metrics: [{ metric: "fleet_size", value: 105, as_of: "2026-08-15", source_tier: "press_reported", scope: "worldwide", notes: null, source_url: "https://example.com/fleet" }],
  cities: [
    { name: "Las Vegas", country: "US", status: "public", launch_date: "2025-09-10", public_access_date: "2026-08-10", human_driver: false },
    { name: "Miami", country: "US", status: "employee", launch_date: null, public_access_date: null, human_driver: false },
  ],
  mentions: [],
  mentionsTotal: 0,
  partners: [],
};
const render = (over: Partial<Parameters<typeof OperatorDeepDive>[0]> = {}) =>
  visibleText(
    renderToStaticMarkup(
      createElement(TooltipProvider, null, createElement(OperatorDeepDive, { profile, today: "2026-12-27", intro: "Zoox runs a vehicle built only to be a robotaxi.", gaps: "- **Fleet.** No company figure.", ...over })),
    ),
  ).replace(/\s+/g, " ");

test("1. three deep dives, each a ranked program with a page that exists", () => {
  assert.deepEqual(DEEP_DIVES.map((d) => d.key), ["waymo", "tesla", "zoox"]);
  for (const d of DEEP_DIVES) {
    assert.ok((RANKED_PROGRAMS as readonly string[]).includes(d.program), d.program);
    assert.ok(existsSync(`app/(public)${d.href}/page.tsx`), d.href);
    assert.ok(d.blurb.length > 40 && !d.blurb.includes("\u2014"));
    assert.equal(deepDiveForProgram(d.program)?.href, d.href);
  }
  assert.equal(deepDiveForProgram("weride"), null);
  for (const page of ["tesla", "zoox"]) {
    const src = readFileSync(`app/(public)/${page}/page.tsx`, "utf8");
    assert.ok(src.includes("getOperatorProfile(") && src.includes("getMilestonesForCompany(profile.leadCompanyId)") && src.includes("notFound()"), page);
  }
});

test("2. the page, from a profile: what is there is shown, what is not is left out", () => {
  const out = render();
  for (const shown of ["Deep dives", "Zoox", "part of Amazon", "built only to be a robotaxi", "Disclosed figures", "105", "When each city opened", "Las Vegas", "Miami", "What Zoox does not disclose", "No company figure."]) {
    assert.ok(out.includes(shown), shown);
  }
  // Nothing on file: no heading with nothing under it.
  for (const absent of ["Milestones", "Partners", "What it has filed with a regulator"]) assert.ok(!out.includes(absent), absent);
  const withMore = render({
    milestones: [{ id: "m1", event_date: "2026-08-10", headline: "Zoox begins charging fares in Las Vegas", body: "The first paid rides.", tags: null, kyle_annotation: null }],
    profile: { ...profile, partners: [{ name: "Uber", role: "network" as never }] },
  });
  for (const shown of ["Milestones", "Zoox begins charging fares in Las Vegas", "August 10, 2026", "Partners", "Uber"]) assert.ok(withMore.includes(shown), shown);
  // A city with no launch date cannot be placed on the timeline, and a
  // profile with none has no timeline at all.
  const undated = render({ profile: { ...profile, cities: [profile.cities[1]] } });
  assert.ok(!undated.includes("When each city opened") && undated.includes("Miami"));
});

test("3. one program's regulator quarters, in date order, each with its filing, and no one else's", () => {
  const series: CpucComparisonSeries[] = [
    { key: "waymo", label: "Waymo (deployment tier)", tier: "deployment", points: [{ quarter: "Q1 2026", period_start: "2026-01-01", trips: 3900000, vmt: 1 }] },
    { key: "zoox", label: "Zoox (pilot tier)", tier: "pilot", points: [
      { quarter: "Q2 2026", period_start: "2026-04-01", trips: 41000, vmt: null, source_url: "https://www.cpuc.ca.gov/q2.zip" },
      { quarter: "Q1 2026", period_start: "2026-01-01", trips: 23000, vmt: 61000.4, source_url: "https://www.cpuc.ca.gov/q1.zip" },
      { quarter: "Q3 2026", period_start: "2026-07-01", trips: 50000, vmt: 1, source_url: null },
      { quarter: "Q4 2025", period_start: "2025-10-01", trips: 9000, vmt: 1 },
      { quarter: "Q3 2025", period_start: "2025-07-01", trips: 8000, vmt: 1, source_url: "see filing" },
    ] },
  ];
  const zoox = quarterRowsFor(series, "zoox");
  assert.deepEqual(zoox.rows, [
    { quarter: "Q1 2026", trips: 23000, miles: 61000.4, sourceUrl: "https://www.cpuc.ca.gov/q1.zip" },
    { quarter: "Q2 2026", trips: 41000, miles: null, sourceUrl: "https://www.cpuc.ca.gov/q2.zip" },
  ]);
  // A quarter with no link to its filing is counted and not shown.
  assert.equal(zoox.withheld, 3);
  assert.deepEqual(quarterRowsFor(series, "tesla-robotaxi"), { rows: [], withheld: 0 });
  assert.equal(series[1].points[0].quarter, "Q2 2026", "the input is not reordered");
  const table = readFileSync("components/deepdive/RegulatorQuarters.tsx", "utf8");
  assert.ok(table.includes("<a href={r.sourceUrl}") && table.includes("withheld > 0"));
  const page = readFileSync("app/(public)/zoox/page.tsx", "utf8");
  assert.ok(page.includes("listed.has(p.quarter)"), "the chart draws only the quarters the table lists");
  assert.ok(readFileSync("lib/landscape.ts", "utf8").includes("source:sources(url)"));
});

test("4. the header links to the deep dives, and the index and the profile link on", () => {
  const shell = readFileSync("components/sections/PageShell.tsx", "utf8");
  assert.ok(shell.includes('{ label: "Deep dives", href: "/deep-dives" }'));
  assert.ok(!shell.includes('href: "/waymo"'));
  const index = readFileSync("app/(public)/deep-dives/page.tsx", "utf8");
  assert.ok(index.includes("DEEP_DIVES.map(") && index.includes("href={d.href}"));
  assert.ok(readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8").includes('href="/deep-dives"'));
  assert.ok(readFileSync("components/operators/OperatorProfileView.tsx", "utf8").includes("deepDiveForProgram(profile.slug)"));
});

test("5. milestones are read by company, and /waymo no longer links to the stale index", () => {
  const recent = readFileSync("components/sections/RecentMilestones.tsx", "utf8");
  assert.ok(recent.includes('.eq("slug", "waymo")') && recent.includes('.eq("company_id", waymo.id)'));
  assert.ok(!recent.includes('href="/milestones"'));
  const index = readFileSync("app/(public)/milestones/page.tsx", "utf8");
  assert.ok(index.includes('.eq("slug", "waymo")') && index.includes('.eq("company_id",'));
  // A milestone's own page goes back to its operator, and its tags no
  // longer link into the Waymo-only index.
  const detail = readFileSync("app/(public)/milestones/[id]/page.tsx", "utf8");
  assert.ok(detail.includes("deepDiveForCompany(") && !detail.includes('href="/milestones"') && !detail.includes("/milestones?tag="));
  assert.equal(deepDiveForCompany("tesla")?.href, "/tesla");
  assert.equal(deepDiveForCompany("waymo")?.href, "/waymo");
  assert.equal(deepDiveForCompany("uber"), null);
  assert.equal(deepDiveForCompany(null), null);
  const lib = readFileSync("lib/deep-dives.ts", "utf8");
  assert.ok(lib.includes('.eq("company_id", companyId)') && lib.includes('.eq("is_published", true)'));
});

test("6. the four drafts are real, marked, and free of em dashes", () => {
  const src = readFileSync("lib/copy-drafts.ts", "utf8");
  for (const op of ["tesla", "zoox"] as const) {
    for (const key of [DEEP_DIVE_COPY[op].intro, DEEP_DIVE_COPY[op].gaps]) {
      const text = COPY_DRAFTS[key];
      assert.ok(text.trim().length > 200, key);
      assert.ok(!text.includes("\u2014"), key);
      assert.ok(src.includes(`// TODO: user to replace with final copy (edit via /admin/site-content/${key})`), key);
    }
  }
});

test("7. the site check starts from the new pages", () => {
  for (const p of ["/deep-dives", "/tesla", "/zoox", "/waymo"]) assert.ok((START_PAGES as readonly string[]).includes(p), p);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall deep-dives tests passed");
