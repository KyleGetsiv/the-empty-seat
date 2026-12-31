// The vehicles section of the deep dives (lane 66c). No database, no network.
// Run: npx tsx scripts/test-vehicle-views.ts
// Plan: plans/lane-66-vehicles.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { CARD_FACTS, FACT_TERM, HEADER_VEHICLE, buildVehicleViews, cardFacts, headerVehicle, cardLabel, factText, monthYear, sourceDetail, vehiclesLine, type VehicleFactRow, type VehicleRow } from "@/lib/vehicles";
import { glossary } from "@/lib/glossary";
import { PAGE_COPY } from "@/lib/page-copy";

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

const SRC = { url: "https://example.com/a", publisher: "TechCrunch" };
const fact = (over: Partial<VehicleFactRow> = {}): VehicleFactRow => ({ fact: "cameras", value: 13, bound: "exact", is_estimate: false, stated_by: "TechCrunch", as_of: "2026-05-28", source_tier: "press_reported", source: SRC, ...over });
const row = (over: Partial<VehicleRow> = {}): VehicleRow => ({
  id: "v1", slug: "ojai", name: "Ojai", status: "in_service", maker: "Zeekr", base_vehicle: null, driver_system: "Sixth-generation Waymo Driver", summary: null,
  image_path: "/vehicles/waymo-ojai.png", as_of: "2026-05-28", source_tier: "press_reported", sort_order: 1, source: SRC, facts: [fact()], ...over,
});

test("1. a number prints with its unit and with the bound its quote gave it", () => {
  assert.equal(factText("cameras", 13, "exact"), "13");
  assert.equal(factText("top_speed_mph", 75, "at_most"), "up to 75 mph");
  assert.equal(factText("battery_kwh", 133, "exact"), "133 kWh");
  // "~" for approximate (the owner, 2026-12-29).
  assert.equal(factText("cost_usd", 125000, "approximate"), "~$125,000");
  assert.equal(factText("seats", 4, "at_least"), "at least 4");
  assert.equal(monthYear("2026-05-28"), "May 2026");
});

test("2. a card carries the vehicle's source and each number's own; a press figure says press, a company's says nothing", () => {
  const [v] = buildVehicleViews([row({ facts: [fact({ fact: "radars", value: 6 }), fact(), fact({ fact: "cost_usd", value: 125000, bound: "approximate", is_estimate: true, stated_by: "Morgan Stanley", source: { url: "https://example.com/b", publisher: "The Next Web" } })] })]);
  assert.deepEqual(v.source, { url: "https://example.com/a", label: "TechCrunch, May 2026", tierWord: "press", detail: "TechCrunch, May 2026, press" });
  // Numbers come in the site's order, whatever order the rows arrive in.
  assert.deepEqual(v.facts.map((f) => [f.label, f.text]), [["Cameras", "13"], ["Radars", "6"], ["Cost per vehicle", "~$125,000"]]);
  assert.equal(v.facts[2].estimateBy, "estimate by Morgan Stanley");
  assert.equal(v.facts[2].source.url, "https://example.com/b");
  assert.equal(v.facts[0].estimateBy, null);
  const [own] = buildVehicleViews([row({ source_tier: "company_disclosed", source: { url: "https://example.com/w", publisher: "Waymo" } })]);
  assert.deepEqual(own.source, { url: "https://example.com/w", label: "Waymo, May 2026", tierWord: null, detail: "Waymo, May 2026" });
  // On a card a third party's cost is "Estimated cost", and its link's hover text says who made it, the source, the date and the tier.
  assert.equal(cardLabel(v.facts[2]), "Estimated cost");
  assert.equal(sourceDetail(v.facts[2]), "Morgan Stanley estimate, The Next Web, May 2026, press");
  assert.equal(cardLabel(v.facts[0]), "Cameras");
  assert.equal(sourceDetail(v.facts[0]), "TechCrunch, May 2026, press");
});

test("3. nothing without a source, a date and a tier reaches a card", () => {
  assert.equal(buildVehicleViews([row({ source: null })]).length, 0);
  assert.equal(buildVehicleViews([row({ as_of: null })]).length, 0);
  assert.equal(buildVehicleViews([row({ source_tier: null })]).length, 0);
  assert.equal(buildVehicleViews([row({ source_tier: "rumor" })]).length, 0);
  assert.equal(buildVehicleViews([row({ status: "retired" })]).length, 0);
  const drop = (f: Partial<VehicleFactRow>) => assert.equal(buildVehicleViews([row({ facts: [fact(f)] })])[0].facts.length, 0, JSON.stringify(f));
  drop({ source: null });
  drop({ source_tier: "rumor" });
  drop({ fact: "wheels" });
  drop({ bound: "roughly" });
  // A vehicle with no numbers still has a card: its words are sourced.
  assert.equal(buildVehicleViews([row({ facts: [] })]).length, 1);
});

test("4. vehicles keep their set order, and the first sentence is counted from the cards", () => {
  const views = buildVehicleViews([row({ id: "c", slug: "ioniq", name: "Hyundai Ioniq 5", status: "announced", sort_order: 3 }), row({ id: "b", slug: "ipace", name: "Jaguar I-PACE", sort_order: 2 }), row()]);
  assert.deepEqual(views.map((v) => v.name), ["Ojai", "Jaguar I-PACE", "Hyundai Ioniq 5"]);
  assert.equal(vehiclesLine(views), "2 in service, 1 announced.");
  assert.equal(vehiclesLine(views.slice(0, 1)), "1 in service.");
  assert.equal(vehiclesLine(views.slice(2)), "1 announced.");
  assert.equal(vehiclesLine([]), "");
});

test("5. the section: the drawing floats with no box or caption, a source is one word with its detail in the link, nothing when no vehicle is on file", () => {
  const src = readFileSync("components/deepdive/Vehicles.tsx", "utf8");
  assert.ok(src.includes("if (vehicles.length === 0) return null;"));
  assert.ok(src.includes('target="_blank"') && src.includes('rel="noopener noreferrer"'));
  // The owner, 2026-12-29: no caption, no white box, no border, no credit line; the word "source" after each data point.
  assert.ok(!src.includes("figcaption") && !src.includes("bg-white") && !/aspect-\[3\/2\][^"]*border/.test(src));
  assert.ok(!/image_credit|imageCredit|Credit:|credit\}/.test(src));
  assert.ok(/>\s*source\s*<\/a>/.test(src) && src.includes("title={detail}") && src.includes("aria-label={`Source: ${detail}`}"));
  assert.ok(src.includes("alt={`${copy.illustration}: ${vehicle.name}`}"), "the drawing still has a name for a screen reader");
  assert.ok(src.includes('id="vehicles-heading"') && !src.includes('"use client"'));
  // The card leaves off the driving system, top speed and battery; they stay on file.
  // List price joined the card in lane 72a (the owner, 2026-12-30); the card now asks cardFacts for its numbers.
  assert.deepEqual([...CARD_FACTS], ["seats", "cameras", "lidars", "radars", "cost_usd", "list_price_usd"]);
  assert.ok(!src.includes("driverSystem") && src.includes("cardFacts(vehicle.facts)"));
  assert.ok(!("lead" in PAGE_COPY.vehicles) && !("driverSystem" in PAGE_COPY.vehicles));
});

test("7. labels a reader may not know carry a glossary term, and every term named exists", () => {
  for (const key of Object.values(FACT_TERM)) assert.ok(glossary[key as string]?.shortDefinition, `glossary has no ${key}`);
  const [v] = buildVehicleViews([row({ facts: [fact(), fact({ fact: "lidars", value: 4 }), fact({ fact: "radars", value: 6 }), fact({ fact: "battery_kwh", value: 133 })] })]);
  assert.deepEqual(v.facts.map((f) => [f.fact, f.term]), [["cameras", null], ["lidars", "lidar"], ["radars", "radar"], ["battery_kwh", "battery_capacity"]]);
  const src = readFileSync("components/deepdive/Vehicles.tsx", "utf8");
  assert.ok(src.includes("<Term term={term}>{label}</Term>") && src.includes("term={f.term}"));
  // The older entry no longer puts the sixth generation on the Jaguar.
  assert.ok(!/powers the Jaguar/.test(glossary.waymo_driver_gen6.longDefinition ?? "") && !/2023/.test(glossary.waymo_driver_gen6.shortDefinition));
});

test("8. each deep dive's title carries the owner's pick of drawing, and none when it is not on file", () => {
  assert.deepEqual(HEADER_VEHICLE, { waymo: "jaguar-i-pace", tesla: "cybercab", zoox: "zoox-robotaxi" });
  const views = buildVehicleViews([row(), row({ id: "v2", slug: "jaguar-i-pace", name: "Jaguar I-PACE", image_path: "/vehicles/waymo-jaguar-i-pace.png", sort_order: 2 })]);
  assert.equal(headerVehicle("waymo", views)?.name, "Jaguar I-PACE");
  assert.equal(headerVehicle("tesla", views), null, "the pick is not among the vehicles on file");
  assert.equal(headerVehicle("baidu", views), null, "no pick");
  const noDrawing = buildVehicleViews([row({ slug: "jaguar-i-pace", image_path: null })]);
  assert.equal(headerVehicle("waymo", noDrawing), null);
  // The drawing floats: no border, box or caption, like the cards.
  const sketch = readFileSync("components/deepdive/HeaderSketch.tsx", "utf8");
  assert.ok(!/border|bg-|figcaption|shadow|rounded/.test(sketch));
  // Since lane 73a all three pages draw it through one title component.
  assert.ok(readFileSync("components/deepdive/DeepDiveTitle.tsx", "utf8").includes("<HeaderSketch vehicle={vehicle} />"));
  assert.ok(readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8").includes('vehicle={headerVehicle(dive?.company ?? "", vehicles)}'));
  assert.ok(readFileSync("app/(public)/waymo/page.tsx", "utf8").includes('vehicle={headerVehicle("waymo", vehicles)}'));
  for (const file of ["waymo-jaguar-i-pace", "tesla-cybercab", "zoox-robotaxi"]) assert.ok(readFileSync(`public/vehicles/${file}.png`).length > 1000, file);
});

test("9. a list price prints as one, and where it is on file the card leaves a third party's cost estimate off", () => {
  const estimate = fact({ fact: "cost_usd", value: 50000, bound: "approximate", is_estimate: true, stated_by: "Wells Fargo" });
  const price = fact({ fact: "list_price_usd", value: 29990, stated_by: "Tesla", source: { url: "https://example.com/p", publisher: "Electrek" }, as_of: "2026-11-13" });
  const [both] = buildVehicleViews([row({ slug: "cybercab", name: "Cybercab", facts: [fact({ fact: "seats", value: 2 }), estimate, price] })]);
  const shown = cardFacts(both.facts);
  assert.deepEqual(shown.map((f) => [cardLabel(f), f.text]), [["Seats", "2"], ["List price", "$29,990"]]);
  assert.ok(both.facts.some((f) => f.fact === "cost_usd"), "the estimate is still in the view, only off the card");
  // With no list price the estimate shows as before.
  const [only] = buildVehicleViews([row({ facts: [estimate] })]);
  assert.deepEqual(cardFacts(only.facts).map((f) => [cardLabel(f), f.text]), [["Estimated cost", "~$50,000"]]);
  assert.ok(CARD_FACTS.includes("list_price_usd"));
  assert.ok(readFileSync("components/deepdive/Vehicles.tsx", "utf8").includes("cardFacts(vehicle.facts)"));
});

test("6. each of the three deep dives draws the section and links to it only when there is a vehicle", () => {
  const waymo = readFileSync("app/(public)/waymo/page.tsx", "utf8");
  assert.ok(waymo.includes('getVehiclesForCompanySlug("waymo")') && waymo.includes('...(vehicles.length > 0 ? [{ id: "vehicles-heading"') && waymo.includes("{vehicles.length > 0 && ("));
  assert.ok(waymo.indexOf("<Operations />") < waymo.indexOf("<Vehicles ") && waymo.indexOf("<Vehicles ") < waymo.indexOf("<RecentMilestones />"));
  const dive = readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8");
  assert.ok(dive.includes('...(vehicles.length > 0 ? [{ id: "vehicles-heading", label: names.vehicles }] : [])') && dive.includes('<Vehicles vehicles={vehicles} variant="operator" />'));
  for (const page of ["tesla", "zoox"]) {
    const p = readFileSync(`app/(public)/${page}/page.tsx`, "utf8");
    assert.ok(p.includes("getVehiclesForCompany(profile.leadCompanyId)") && p.includes("vehicles={vehicles}"), page);
  }
  // The loader reads through the public client: the table's own policy decides what is public.
  const lib = readFileSync("lib/vehicles.ts", "utf8");
  assert.ok(lib.includes("createSupabasePublicClient") && !lib.includes("supabase/admin"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall vehicle view tests passed");
