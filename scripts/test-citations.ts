// Citations on profile figures and earnings permalinks. No database.
// Run: npx tsx scripts/test-citations.ts
// Plan: plans/lane-38-data-download.md (part 38b).

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OperatorProfileView } from "@/components/operators/OperatorProfileView";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { FIGURE_ANCHOR, eventCitation, figureCitation } from "@/lib/citations";
import { visibleText, warnings } from "@/lib/checks/live-site";
import type { OperatorProfile } from "@/lib/operators";
import { MEASURES, type ScoreboardCell } from "@/lib/scoreboard";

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

const ORIGIN = "https://example.test";
const FLOOR = 'A floor: the source says "more than" or similar, so the true figure is higher.';
const APPROX = "Approximate: the source rounds the figure.";
const cell = (over: Partial<ScoreboardCell> = {}): ScoreboardCell => ({ value: 7000, asOf: "2026-12-22", tier: "company_disclosed", sourceUrl: "https://waymo.test/year", ...over });
const base = { operator: "Waymo One", slug: "waymo-one", measure: "fleet_size" as const, datedAsOf: true, origin: ORIGIN };

test("10. a company figure's citation holds the operator, measure, number, date, source and anchored permalink", () => {
  const c = figureCitation({ ...base, cell: cell() })!;
  assert.equal(c, "Waymo One, fleet size: 7,000 (stated by the company, as of December 22, 2026). Source: https://waymo.test/year Via The Empty Seat, https://example.test/operators/waymo-one#fleet-size");
  assert.ok(figureCitation({ ...base, measure: "paid_rides", cell: cell({ value: 925000 }) })!.includes("paid rides per week: 925,000"));
  assert.ok(figureCitation({ ...base, measure: "driverless_miles", cell: cell() })!.endsWith("/operators/waymo-one#autonomous-miles"));
  // A trailing slash on the origin does not double up.
  assert.ok(figureCitation({ ...base, origin: `${ORIGIN}/`, cell: cell() })!.includes("https://example.test/operators/waymo-one#fleet-size"));
});

test("11. a floor is 7,000+, a rounding is ~2,000,000, and a press figure says press", () => {
  assert.ok(figureCitation({ ...base, cell: cell(), caveat: FLOOR })!.includes(": 7,000+ ("));
  assert.ok(figureCitation({ ...base, cell: cell({ value: 2000000 }), caveat: APPROX })!.includes(": ~2,000,000 ("));
  const press = figureCitation({ ...base, cell: cell({ tier: "press_reported" }) })!;
  assert.ok(press.includes("reported by press, not stated by the company"));
  assert.ok(!press.includes("(stated by the company"), "a press figure must not read as the company's");
  assert.ok(figureCitation({ ...base, cell: cell({ tier: "regulatory" }) })!.includes("from a regulator's filing"));
  assert.ok(figureCitation({ ...base, cell: cell({ tier: "community_tracked" }) })!.includes("community tracked"));
});

test("11b. the citation carries the scope and the reviewed caveat, so it claims no more than the page", () => {
  // A US-only fleet is not the whole fleet.
  const scoped = figureCitation({ ...base, cell: cell({ value: 2500 }), scope: "Scope: US only" })!;
  assert.ok(scoped.includes("(stated by the company, as of December 22, 2026; covers US only)."), scoped);
  // "Rides" the source never called paid must not be cited as paid rides without saying so.
  const caveat = 'Stated as "rides", not as paid rides; counted here as paid';
  const rides = figureCitation({ ...base, measure: "paid_rides", cell: cell({ value: 925000 }), caveat })!;
  assert.ok(rides.includes(`Note: ${caveat}. Source: https://waymo.test/year`), rides);
  // A floor note is both the mark on the number and a sentence in the citation.
  const floor = figureCitation({ ...base, cell: cell(), caveat: FLOOR })!;
  assert.ok(floor.includes(": 7,000+ (") && floor.includes(`Note: ${FLOOR} Source:`), floor);
  // The supervision note on the miles figure travels too.
  const miles = figureCitation({ ...base, measure: "driverless_miles", cell: cell({ value: 150000000 }), note: "Supervision: safety operator", scope: "China" })!;
  assert.ok(miles.includes("; covers China).") && miles.includes("Note: Supervision: safety operator. Source:"), miles);
  // Nothing extra when there is nothing to add.
  assert.ok(!figureCitation({ ...base, cell: cell(), scope: null, caveat: null, note: null })!.includes("Note:"));
  assert.ok(!figureCitation({ ...base, cell: cell(), scope: "  " })!.includes("covers"));
});

test("12. a figure dated by its recording day says recorded, not as of", () => {
  const c = figureCitation({ ...base, datedAsOf: false, cell: cell() })!;
  assert.ok(c.includes("recorded December 22, 2026"));
  assert.ok(!c.includes("as of"));
});

test("13. nothing to cite: undisclosed, withheld (no source) or no tier", () => {
  assert.equal(figureCitation({ ...base, cell: { value: null, asOf: null, tier: null, sourceUrl: null } }), null);
  assert.equal(figureCitation({ ...base, cell: cell({ sourceUrl: null }) }), null);
  assert.equal(figureCitation({ ...base, cell: cell({ tier: null }) }), null);
});

const profile: OperatorProfile = {
  slug: "zoox",
  name: "Zoox",
  summary: null,
  lead: { name: "Zoox", parent: "Amazon", statusSummary: null },
  supervision: "driverless",
  // A snapshot with a figure and no source: withheld.
  snapshot: { snapshot_date: "2026-08-10", vehicle_count: null, cities_serving_public: null, autonomous_miles_cumulative: 1000000, weekly_rides: null, supervision: "driverless", disclosure_quality: "company_disclosed", source_url: null },
  metrics: [
    { metric: "fleet_size", value: 105, as_of: "2026-08-15", source_tier: "press_reported", scope: "worldwide", notes: FLOOR, source_url: "https://example.com/fleet" },
    { metric: "cities_count", value: 1, as_of: "2026-08-10", source_tier: "company_disclosed", scope: "US only", notes: "Las Vegas only; San Francisco riders are on a waitlist", source_url: "https://zoox.test/vegas" },
  ],
  cities: [],
  mentions: [],
  mentionsTotal: 0,
  partners: [],
};
const renderProfile = (origin?: string) => renderToStaticMarkup(createElement(TooltipProvider, null, createElement(OperatorProfileView, { profile, today: "2026-12-27", origin })));

test("14. the profile has four anchors, and a Cite disclosure only where there is a figure to cite", () => {
  const html = renderProfile(ORIGIN);
  for (const m of MEASURES) assert.ok(html.includes(`id="${FIGURE_ANCHOR[m]}"`), FIGURE_ANCHOR[m]);
  assert.equal(new Set(Object.values(FIGURE_ANCHOR)).size, 4);
  // Fleet (press) and cities (company) can be cited; miles is withheld; rides is not disclosed.
  assert.equal((html.match(/<details/g) ?? []).length, 2);
  assert.equal((html.match(/data-citation/g) ?? []).length, 2);
  const text = visibleText(html);
  assert.ok(text.includes("Source: https://example.com/fleet Via The Empty Seat, https://example.test/operators/zoox#fleet-size"));
  assert.ok(text.includes("Zoox, cities open to public riders: 1 (stated by the company, as of August 10, 2026; covers US only). Note: Las Vegas only; San Francisco riders are on a waitlist. Source: https://zoox.test/vegas"), text);
  assert.ok(text.includes(`105+ (reported by press, not stated by the company, as of August 15, 2026). Note: ${FLOOR} Source:`));
  assert.ok(!text.includes("autonomous miles, cumulative:"), "a withheld figure must not be cited");
  assert.ok(!text.includes("1,000,000"), "a withheld figure must not appear anywhere");
  // Without an origin (fixtures, the deep dives) nothing is offered and nothing breaks.
  assert.ok(!renderProfile().includes("<details"));
  // The citation adds no raw date and no em dash to the page.
  // (The fixture's figures are months old, so "stale figures" is expected and is not about the citation.)
  assert.deepEqual(warnings("/operators/zoox", `<main>${html}</main>`).map((w) => w.check).filter((c) => c !== "stale figures"), []);
});

test("15. an earnings document's citation, with and without published quotes", () => {
  const input = { filer: "Alphabet", typeLabel: "Earnings call", fiscalPeriod: "Q3 2026", eventDate: "2026-10-27", sourceUrl: "https://abc.xyz/q3-call", slug: "alphabet-q3-2026-earnings-call", origin: ORIGIN };
  assert.equal(
    eventCitation({ ...input, quotes: 6 }),
    "Alphabet, Earnings call, Q3 2026 (October 27, 2026). https://abc.xyz/q3-call Quotes checked word for word against the source by The Empty Seat, https://example.test/earnings/alphabet-q3-2026-earnings-call",
  );
  const none = eventCitation({ ...input, quotes: 0 });
  assert.ok(none.includes("Listed by The Empty Seat, https://example.test/earnings/alphabet-q3-2026-earnings-call"));
  assert.ok(!/quotes/i.test(none), "a document with nothing published must not claim checked quotes");
  assert.ok(!eventCitation({ ...input, quotes: 1, sourceUrl: null }).includes("null"));
  const page = readFileSync("app/(public)/earnings/[slug]/page.tsx", "utf8");
  assert.ok(page.includes("eventCitation(") && page.includes("data-citation") && page.includes("quotes: event.mentions.length"));
  assert.ok(readFileSync("app/(public)/operators/[slug]/page.tsx", "utf8").includes("origin={siteOrigin()}"));
  // The sentence lives with the rest of the page wording since the voice pass (plans/voice.md).
  // The sentence telling a reader where to find citations was removed (the owner, 2026-12-29, lane 70c); the downloads stay.
  assert.ok(readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8").includes('href="/data/scoreboard.csv"'));
  // The homepage sentence that said where citations are was removed (the owner, 2026-12-29, lane 70c). The citations themselves are tested above.
  assert.ok(!readFileSync("lib/page-copy.ts", "utf8").includes("To cite a figure, open the operator's page"));
});

test("16. no citation contains an em dash or a raw ISO date", () => {
  const all = [
    figureCitation({ ...base, cell: cell(), caveat: FLOOR })!,
    figureCitation({ ...base, datedAsOf: false, cell: cell({ tier: "press_reported" }) })!,
    eventCitation({ filer: "Baidu", typeLabel: "Earnings release (8-K)", fiscalPeriod: "Q3 2026", eventDate: "2026-11-18", sourceUrl: null, quotes: 2, slug: "baidu-q3-2026-8-k", origin: ORIGIN }),
  ];
  for (const c of all) {
    assert.ok(!c.includes("\u2014"), c);
    assert.ok(!/\b\d{4}-\d{2}-\d{2}\b/.test(c.replace(/https?:\/\/\S+/g, "")), c);
  }
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall citation tests passed");
