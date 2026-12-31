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
import { COPY_DRAFTS, missingDraftKeys } from "@/lib/copy-drafts";
import { DEEP_DIVES, DEEP_DIVE_COPY, cityRecordsNote, deepDiveFacts, deepDiveForCompany, deepDiveForProgram, quarterRowsFor } from "@/lib/deep-dives";
import type { CpucComparisonSeries } from "@/lib/landscape-types";
import type { OperatorProfile } from "@/lib/operators";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";
import type { ScoreboardCell } from "@/lib/scoreboard";
import { voiceProblems } from "@/lib/voice";
import { PAGE_COPY } from "@/lib/page-copy";
import { SectionNav } from "@/components/sections/SectionNav";
import { WaymoFinancialsTeaser } from "@/components/sections/WaymoFinancialsTeaser";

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
    { name: "Las Vegas", country: "US", status: "public", launch_date: "2025-09-10", public_access_date: "2026-08-10", human_driver: false, status_as_of: "2026-08-10", status_source_tier: "press_reported", status_source_url: "https://example.com/lv" },
    { name: "Miami", country: "US", status: "employee", launch_date: null, public_access_date: null, human_driver: false, status_as_of: "2026-04-29", status_source_tier: "company_disclosed", status_source_url: "https://example.com/mia" },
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
  for (const shown of ["Deep dives", "Zoox", "Subsidiary of Amazon", "built only to be a robotaxi", "Disclosed figures", "105", "When each city opened", "Las Vegas", "Miami", "What Zoox does not disclose", "No company figure.", "Zoox first carried riders in Las Vegas in September 2025.", "is open to the public in one city and carries only employees in one city", "Fleet size. No figure from the company or a regulator. The one shown is a press report.", "Paid rides. Not disclosed.", "City records counted:", "Aug 10, 2026", "Apr 29, 2026"]) {
    assert.ok(out.includes(shown), shown);
  }
  // Nothing on file: no heading with nothing under it.
  for (const absent of ["Milestones", "Partners", "What it has filed with a regulator"]) assert.ok(!out.includes(absent), absent);
  // The line under the name says whose subsidiary it is and nothing else (the owner, 2026-12-30, lane 73a):
  // no "part of", and no supervision level there.
  assert.ok(!out.includes("part of Amazon") && !/<h1[^>]*>Zoox<\/h1><p[^>]*>[^<]*Supervision/.test(out));
  assert.deepEqual(DEEP_DIVES.map((d) => [d.key, d.under]), [["waymo", "Subsidiary of Alphabet"], ["tesla", null], ["zoox", "Subsidiary of Amazon"]]);
  const title = readFileSync("components/deepdive/DeepDiveTitle.tsx", "utf8");
  assert.ok(title.includes('{under && <p className="mt-3 text-sm text-muted">{under}</p>}') && !title.includes("Supervision"));
  const withMore = render({
    milestones: [{ id: "m1", event_date: "2026-08-10", headline: "Zoox begins charging fares in Las Vegas", body: "The first paid rides.", tags: null, kyle_annotation: null, source_publisher: "TechCrunch" }],
    profile: { ...profile, partners: [{ name: "Uber", role: "network" as never }] },
  });
  // Each milestone names who published its source, on the card.
  for (const shown of ["Milestones", "Zoox begins charging fares in Las Vegas", "August 10, 2026", "Source: TechCrunch", "Partners", "Uber"]) assert.ok(withMore.includes(shown), shown);
  // A city with no launch date cannot be placed on the timeline, and a
  // profile with none has no timeline at all.
  // A record with no status source is not grouped, counted or put on the
  // timeline; it is named apart.
  const partSourced = render({ profile: { ...profile, cities: [profile.cities[0], { ...profile.cities[1], status_source_url: null }] } });
  assert.ok(partSourced.includes("Not counted above, no source on file for the status: Miami."));
  assert.ok(!partSourced.includes("Employees only") && partSourced.includes("Open to the public"));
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
  assert.ok(page.includes('series.filter((s) => s.key === "zoox")') && !page.includes('s.key === "waymo"'), "no comparison line without its filings");
  assert.ok(readFileSync("lib/landscape.ts", "utf8").includes("source:sources(url)"));
});

test("4. the header links to the deep dives, and the index and the profile link on", () => {
  const shell = readFileSync("components/sections/PageShell.tsx", "utf8");
  assert.ok(shell.includes('{ label: "Deep dives", href: "/deep-dives" }'));
  assert.ok(!shell.includes('href: "/waymo"'));
  const index = readFileSync("app/(public)/deep-dives/page.tsx", "utf8");
  assert.ok(index.includes("DEEP_DIVES.map(") && index.includes("href={d.href}"));
  // The sentence under the scoreboard that pointed to the deep dives was removed (the owner, 2026-12-29, lane 70c); the header link above is the way in.
  assert.ok(!readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8").includes("PAGE_COPY.home.deepDives"));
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
  assert.ok(lib.includes("source:sources(publisher)"));
});

test("6. the four drafts are real, marked, and free of em dashes", () => {
  const src = readFileSync("lib/copy-drafts.ts", "utf8");
  for (const op of ["tesla", "zoox"] as const) {
    for (const key of [DEEP_DIVE_COPY[op].intro, DEEP_DIVE_COPY[op].gaps]) {
      const text = COPY_DRAFTS[key];
      assert.ok(text.trim().length > 150, key);
      assert.ok(!text.includes("\u2014"), key);
      assert.ok(src.includes(`// TODO: user to replace with final copy (edit via /admin/site-content/${key})`), key);
    }
  }
});

test("8. counts, dates and statuses in the prose come from the rows, not from the drafts", () => {
  const none = { value: null, asOf: null, tier: null, sourceUrl: null };
  const cell = (tier: "company_disclosed" | "press_reported" | "regulatory" | "community_tracked") => ({ value: 5, asOf: "2026-11-09", tier, sourceUrl: "https://example.com/x" });
  const src = { status_as_of: "2026-11-09", status_source_tier: "press_reported", status_source_url: "https://example.com/cities" };
  const tesla = deepDiveFacts(
    "Tesla Robotaxi",
    [
      { name: "Austin", status: "public", launch_date: "2025-06-22", ...src },
      { name: "San Francisco Bay Area", status: "public", launch_date: "2025-07-31", human_driver: true, ...src },
      { name: "Dallas", status: "public", launch_date: "2026-04-18", ...src },
      { name: "Phoenix", status: "announced", launch_date: null },
    ],
    { fleet_size: none, cities_live: cell("press_reported"), driverless_miles: cell("company_disclosed"), paid_rides: none },
  );
  assert.deepEqual(tesla.lead, [
    "Tesla Robotaxi first carried riders in Austin in June 2025.",
    "By the city records on this page, it is open to the public in three cities (in San Francisco Bay Area a human drives every car).",
    "Of the four scoreboard measures, the company or a regulator has disclosed one: cumulative miles.",
  ]);
  assert.deepEqual(tesla.gaps.map((g) => g.text), [
    "**Fleet size.** Not disclosed.",
    "**Cities live.** No figure from the company or a regulator. The one shown is a press report.",
    "**Paid rides.** Not disclosed.",
  ]);
  // A corrected row corrects the sentence: one more public city, one fewer gap.
  const later = deepDiveFacts("Tesla Robotaxi", [{ name: "Austin", status: "public", launch_date: "2025-06-22", ...src }, { name: "Miami", status: "waitlist", launch_date: "2026-07-03", ...src }], { fleet_size: cell("regulatory"), cities_live: cell("company_disclosed"), driverless_miles: cell("company_disclosed"), paid_rides: none });
  assert.equal(later.lead[1], "By the city records on this page, it is open to the public in one city and runs a waitlist in one city.");
  assert.equal(later.lead[2], "Of the four scoreboard measures, the company or a regulator has disclosed three: fleet size, cities live and cumulative miles.");
  assert.deepEqual(later.gaps.map((g) => g.measure), ["paid_rides"]);
  // A city record with no source, no date or an unknown tier is not counted
  // or named; the page says how many were left out and shows what it counted.
  const mixed = deepDiveFacts(
    "Zoox",
    [
      { name: "Las Vegas", status: "public", launch_date: "2025-09-10", ...src },
      { name: "San Francisco", status: "waitlist", launch_date: "2025-01-01" },
      { name: "Austin", status: "employee", launch_date: null, ...src, status_source_url: null },
      { name: "Miami", status: "employee", launch_date: null, ...src, status_source_tier: "rumor" },
      { name: "Tokyo", status: "announced", launch_date: null },
    ],
    { fleet_size: none, cities_live: none, driverless_miles: none, paid_rides: none },
  );
  // An unsourced record dated earlier (San Francisco, January 2025) means the
  // page cannot say where the operator went first, so it does not.
  assert.equal(mixed.lead[0], "By the city records on this page, it is open to the public in one city.");
  assert.equal(mixed.lead[1], "Three more city records have no source on file and are not counted here.");
  assert.ok(!mixed.lead.some((l) => l.includes("first carried riders")));
  const laterOnly = deepDiveFacts("Zoox", [{ name: "Las Vegas", status: "public", launch_date: "2025-09-10", ...src }, { name: "Austin", status: "employee", launch_date: "2026-03-01" }], { fleet_size: none, cities_live: none, driverless_miles: none, paid_rides: none });
  assert.equal(laterOnly.lead[0], "Zoox first carried riders in Las Vegas in September 2025.");
  const undatedOut = deepDiveFacts("Zoox", [{ name: "Las Vegas", status: "public", launch_date: "2025-09-10", ...src }, { name: "Miami", status: "employee", launch_date: null }], { fleet_size: none, cities_live: none, driverless_miles: none, paid_rides: none });
  assert.ok(!undatedOut.lead.some((l) => l.includes("first carried riders")));
  assert.deepEqual(mixed.counted, [{ name: "Las Vegas", status: "public", asOf: "2026-11-09", tier: "press_reported", sourceUrl: "https://example.com/cities" }]);
  assert.equal(mixed.uncounted, 3);
  assert.equal(tesla.counted.length, 3);
  const view = readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8");
  assert.ok(view.includes("City records counted:") && view.includes("href={c.sourceUrl}") && view.includes("CITY_TIER_WORD[c.tier]"));
  assert.ok(readFileSync("lib/operators.ts", "utf8").includes("status_as_of, status_source_tier, latitude, longitude, status_source:sources(url)"));
  // Nothing on file: nothing is said about cities, and the gaps are all four.
  const blank = deepDiveFacts("Nobody", [], { fleet_size: none, cities_live: none, driverless_miles: none, paid_rides: none });
  assert.deepEqual(blank.lead, ["None of the four scoreboard measures has been disclosed."]);
  assert.equal(blank.gaps.length, 4);
  assert.ok(deepDiveFacts("Z", [], { fleet_size: cell("community_tracked"), cities_live: none, driverless_miles: none, paid_rides: none }).lead[0].includes("come from elsewhere and are labeled"));
  // The drafts hold no figure, date or count for a row to contradict.
  for (const op of ["tesla", "zoox"] as const) {
    for (const key of [DEEP_DIVE_COPY[op].intro, DEEP_DIVE_COPY[op].gaps]) {
      assert.ok(!/\b(19|20)\d{2}\b|\b\d[\d,]*\b|\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(COPY_DRAFTS[key]), `${key} states a number or a year`);
    }
  }
});

test("9. a draft with no row can be found and saved in the admin", () => {
  assert.deepEqual(missingDraftKeys(["methodology_body", "thesis_paragraphs", "landscape_intro", "landscape_china", "landscape_regulatory"]), ["deepdive_tesla_intro", "deepdive_tesla_gaps", "deepdive_zoox_intro", "deepdive_zoox_gaps"]);
  assert.deepEqual(missingDraftKeys(Object.keys(COPY_DRAFTS)), []);
  const index = readFileSync("app/admin/(protected)/site-content/page.tsx", "utf8");
  assert.ok(index.includes("missingDraftKeys((rows ?? []).map((r) => r.key))"));
  const editor = readFileSync("app/admin/(protected)/site-content/[key]/page.tsx", "utf8");
  assert.ok(editor.includes("if (!row && draft === null) notFound();"), "an unknown key is still a 404");
  assert.ok(editor.includes('.upsert({ key, markdown_body: formData.get("markdown_body") as string }, { onConflict: "key" })'));
  for (const path of ["/tesla", "/zoox"]) assert.ok(editor.includes(`revalidatePath("${path}")`), path);
});

test("8. a press count of cities live carries the page's own city records beside it when they differ", () => {
  const cell = (over: Partial<ScoreboardCell> = {}) => ({ value: 3, asOf: "2026-08-15", tier: "press_reported", sourceUrl: "https://example.com/c", ...over }) as ScoreboardCell;
  const lv = profile.cities[0];
  const mia = profile.cities[1];
  // One sourced city open to the public, a press count of three.
  assert.equal(cityRecordsNote(cell(), [lv, mia]), "This page's city records show one city open to the public.");
  assert.equal(cityRecordsNote(cell({ tier: "community_tracked" }), [lv, mia]), "This page's city records show one city open to the public.");
  assert.equal(cityRecordsNote(cell(), [mia]), "This page's city records show no city open to the public.");
  assert.equal(cityRecordsNote(cell({ value: 3 }), [lv, { ...lv, name: "Austin" }, mia]), "This page's city records show two cities open to the public.");
  // The count agrees: nothing to say.
  assert.equal(cityRecordsNote(cell({ value: 1 }), [lv, mia]), null);
  // A figure the company or a regulator stated is the operator's own claim and is left as stated.
  assert.equal(cityRecordsNote(cell({ tier: "company_disclosed", value: 28 }), [lv, mia]), null);
  assert.equal(cityRecordsNote(cell({ tier: "regulatory" }), [lv, mia]), null);
  // No figure, no sourced record, or an open city with no source: the records' count is absent or partial.
  assert.equal(cityRecordsNote(cell({ value: null }), [lv, mia]), null);
  assert.equal(cityRecordsNote(cell(), []), null);
  assert.equal(cityRecordsNote(cell(), [{ ...lv, status_source_url: null }]), null);
  assert.equal(cityRecordsNote(cell(), [mia, { ...lv, status_source_url: null }]), null);
  for (const line of [cityRecordsNote(cell(), [lv, mia]), cityRecordsNote(cell(), [mia])]) assert.deepEqual(voiceProblems(line as string, "line"), []);
  // On the page: under the cities cell, and only there.
  const withPress = { ...profile, metrics: [...profile.metrics, { metric: "cities_count", value: 3, as_of: "2026-08-15", source_tier: "press_reported", scope: "worldwide", notes: null, source_url: "https://example.com/c" }] } as OperatorProfile;
  const page = render({ profile: withPress });
  assert.equal(page.split("This page's city records show one city open to the public.").length - 1, 1);
  assert.ok(!render().includes("This page's city records show"));
});

test("9. a deep dive links to its own sections, and every link lands on something", () => {
  const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(OperatorDeepDive, { profile, today: "2026-12-27", intro: "Zoox runs a vehicle built only to be a robotaxi.", gaps: "- **Fleet.** No company figure." })));
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  assert.ok(nav.includes(`aria-label="${PAGE_COPY.deepDiveSections.navLabel}"`));
  const targets = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  // This fixture has no Texas series, no regulator data and no milestones: those three get no link.
  assert.deepEqual(targets, ["figures-heading", "map-heading", "cities-heading", "mentions-heading", "gaps-heading"]);
  for (const id of targets) assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
  // The nav sits above the first section.
  assert.ok(html.indexOf("<nav") < html.indexOf('id="figures-heading"'));
  // With milestones on file the link appears, in page order.
  const withMilestone = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(OperatorDeepDive, { profile, today: "2026-12-27", intro: "x", gaps: "y", milestones: [{ id: "m1", event_date: "2026-08-05", headline: "A dated event", body: "What happened that day, in a sentence long enough.", tags: ["operations"], source_url: "https://example.com/m", source_publisher: "Example" }] as never })));
  const order = [...withMilestone.slice(withMilestone.indexOf("<nav"), withMilestone.indexOf("</nav>")).matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["figures-heading", "map-heading", "cities-heading", "mentions-heading", "milestones-heading", "gaps-heading"]);
  assert.ok(withMilestone.includes('id="milestones-heading"'));
  // Regulator data: linked only when the page says its headed section is drawn. The node alone proves nothing.
  const navOf = (h: string) => [...h.slice(h.indexOf("<nav"), h.indexOf("</nav>")).matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  const deep = (over: Record<string, unknown>) => renderToStaticMarkup(createElement(TooltipProvider, null, createElement(OperatorDeepDive, { profile, today: "2026-12-27", intro: "x", gaps: "y", ...over } as never)));
  const empty = deep({ regulator: createElement("div", null, "Miles only") });
  assert.ok(!navOf(empty).includes("regulator-heading") && !empty.includes('id="regulator-heading"'));
  const drawn = deep({ regulator: createElement("h2", { id: "regulator-heading" }, "What it has filed"), regulatorHasQuarters: true });
  assert.ok(navOf(drawn).includes("regulator-heading"));
  for (const id of navOf(drawn)) assert.equal(drawn.split(`id="${id}"`).length - 1, 1, id);
  // The page passes the same condition RegulatorQuarters draws on.
  const zooxPage = readFileSync("app/(public)/zoox/page.tsx", "utf8");
  assert.ok(zooxPage.includes("regulatorHasQuarters={quarters.rows.length > 0}"));
  assert.ok(readFileSync("components/deepdive/RegulatorQuarters.tsx", "utf8").includes("rows.length === 0"));
  // An empty list draws nothing.
  assert.equal(renderToStaticMarkup(createElement(SectionNav, { label: "x", links: [] })), "");
});

test("10. the Waymo deep dive: its title, the four-figure ribbon, section links, then the sections with Financials last", () => {
  const page = readFileSync("app/(public)/waymo/page.tsx", "utf8");
  const body = page.slice(page.indexOf("return ("));
  const at = (x: string) => {
    const i = body.indexOf(x);
    assert.ok(i >= 0, `${x} is on the page`);
    return i;
  };
  // The page opens on its title, "Waymo", in place of the big ride count, which moved into the ribbon (the owner, 2026-12-30, lane 73a).
  const sequence = ["<DeepDiveTitle name={dive?.name ?? \"Waymo\"}", "<KeyStats />", "<SectionNav", "<Thesis />", "<NationalTrajectory />", "<Operations />", "<RecentMilestones />", "<WaymoFinancialsTeaser tiles={tiles} />"].map(at);
  assert.deepEqual([...sequence].sort((a, b) => a - b), sequence);
  // Each link names a section that carries that id.
  const ids: Record<string, string> = { trajectory: "components/sections/NationalTrajectory.tsx", operations: "components/sections/Operations.tsx", milestones: "components/sections/RecentMilestones.tsx", financials: "components/sections/WaymoFinancialsTeaser.tsx" };
  for (const [id, file] of Object.entries(ids)) {
    assert.ok(body.includes(`{ id: "${id}", label: PAGE_COPY.waymoSections.${id} }`), id);
    assert.ok(new RegExp(`id="${id}"`).test(readFileSync(file, "utf8")), `${file} carries #${id}`);
  }
  // No linked section can be absent: none of the four returns nothing.
  for (const file of Object.values(ids)) assert.ok(!/return null/.test(readFileSync(file, "utf8")), `${file} always draws its section`);
  assert.ok(readFileSync("components/sections/RecentMilestones.tsx", "utf8").includes("No milestones are on file."));
  // The ribbon holds all four figures, weekly rides first (the owner, 2026-12-30, lane 73a).
  const stats = readFileSync("components/sections/KeyStats.tsx", "utf8");
  assert.ok(!stats.includes("ridesShownAbove") && stats.indexOf("Tile 1: Weekly rides") < stats.indexOf("Tile 2: Cities served"));
  assert.ok(stats.includes('"grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4 md:gap-x-8"'));
  assert.equal(DEEP_DIVES.find((d) => d.key === "waymo")?.name, "Waymo");
  // The Financials section: a heading, what the page holds, one button to it, and no figure of its own.
  const teaser = renderToStaticMarkup(createElement(WaymoFinancialsTeaser));
  assert.ok(teaser.includes('id="financials"') && teaser.includes(`>${PAGE_COPY.waymoFinancialsTeaser.heading}<`));
  assert.equal(teaser.split('href="/waymo/financials"').length - 1, 1);
  assert.ok(teaser.includes(`>${PAGE_COPY.waymoFinancialsTeaser.button}<`));
  // With no tiles passed it prints no figure. With tiles (lane 68b, the owner's ribbon) each figure sits beside the word "model" and is never bold.
  assert.ok(!/\d/.test(visibleText(teaser)), "no figure without tiles");
  const withTiles = renderToStaticMarkup(createElement(WaymoFinancialsTeaser, { tiles: [{ key: "runRate", value: "$962M", label: "Run-rate revenue", basis: "925,000 paid rides a week at $20" }, { key: "payback", value: "0.7 years", label: "Fastest payback", basis: "Ojai, before costs not listed" }] }));
  assert.ok(withTiles.includes(">$962M<") && withTiles.includes(">0.7 years<") && withTiles.split(">model<").length - 1 === 2);
  assert.ok(withTiles.indexOf(">$962M<") < withTiles.indexOf('href="/waymo/financials"'), "the ribbon is above the button");
  assert.ok(!/font-(bold|semibold|medium)[^"]*"[^>]*>\$962M/.test(withTiles) && withTiles.includes(PAGE_COPY.waymoFinancialsTeaser.ribbonNote.replace(/'/g, "&#x27;")));
  assert.deepEqual(voiceProblems(PAGE_COPY.waymoFinancialsTeaser.ribbonNote, "line"), []);
  const copy = PAGE_COPY.waymoFinancialsTeaser;
  for (const line of [copy.lead, copy.holdsReported, copy.holdsBuild, copy.holdsUtilization, copy.holdsMiles, copy.button]) assert.deepEqual(voiceProblems(line, "line"), [], line);
  assert.deepEqual(voiceProblems(copy.heading, "heading"), []);
  for (const v of [...Object.values(PAGE_COPY.waymoSections), ...Object.values(PAGE_COPY.deepDiveSections)]) assert.deepEqual(voiceProblems(v, "heading"), [], v);
});

test("7. the site check starts from the new pages", () => {
  for (const p of ["/deep-dives", "/tesla", "/zoox", "/waymo"]) assert.ok((START_PAGES as readonly string[]).includes(p), p);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall deep-dives tests passed");
