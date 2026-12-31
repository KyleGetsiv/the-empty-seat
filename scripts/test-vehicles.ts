// The vehicles route's rules (lane 66b). No database, no network.
// Run: npx tsx scripts/test-vehicles.ts
// Plan: plans/lane-66-vehicles.md.

import { strict as assert } from "assert";
import { existsSync, readFileSync, readdirSync } from "fs";
import { VEHICLE_FACT_ORDER, factFields, factProblems, factSource, factStatesValue, pageNamesVehicle, statedBound, vehicleFields, vehicleProblems, vehicleRunFailed, type FactEntry, type VehicleEntry } from "@/lib/refresh/vehicles";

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

const TODAY = "2026-12-29";
const fact = (over: Partial<FactEntry> = {}): FactEntry => ({ fact: "cameras", value: 13, stated_by: "TechCrunch", as_of: "2026-05-28", tier: "press_reported", quote: "13 cameras, four lidar sensors, six radar units", ...over });
const entry = (over: Partial<VehicleEntry> = {}): VehicleEntry => ({
  company: "waymo", program: "waymo-one", slug: "ojai", name: "Ojai", status: "in_service", maker: "Zeekr", image_path: "/vehicles/waymo-ojai.png",
  url: "https://example.com/ojai", publisher: "Example", title: "A page about the Ojai", published: "2026-05-28", as_of: "2026-05-28", tier: "press_reported",
  quote: "a modified Zeekr-made minivan called the Ojai", facts: [fact()], ...over,
});

test("1. a quote states a count only when the number sits beside the thing counted", () => {
  const q = "13 cameras, four lidar sensors, six radar units";
  assert.ok(factStatesValue("cameras", 13, q) && factStatesValue("lidars", 4, q) && factStatesValue("radars", 6, q));
  // The right numbers on the wrong things.
  for (const [f, v] of [["lidars", 13], ["cameras", 4], ["radars", 4], ["cameras", 6], ["lidars", 6], ["seats", 4]] as const) assert.ok(!factStatesValue(f, v, q), `${f} ${v}`);
  // A number inside a longer number is another number.
  assert.ok(!factStatesValue("cameras", 3, q) && !factStatesValue("cameras", 1, q) && !factStatesValue("cameras", 13, "113 cameras") && !factStatesValue("cameras", 13, "1,013 cameras"));
  assert.ok(factStatesValue("seats", 2, "the two-seat car relies solely on cameras") && !factStatesValue("cameras", 2, "the two-seat car relies solely on cameras"));
  const zoox = "capable of transporting four people at speeds of up to 75 miles per hour";
  assert.ok(factStatesValue("seats", 4, zoox) && factStatesValue("top_speed_mph", 75, zoox) && !factStatesValue("seats", 75, zoox) && !factStatesValue("top_speed_mph", 4, zoox));
  assert.ok(factStatesValue("battery_kwh", 133, "equipped with a 133 kilowatt-hour battery") && factStatesValue("battery_kwh", 133, "a 133 kWh pack"));
  assert.ok(factStatesValue("cameras", 29, "29 cameras on the fifth-generation I-PACE fleet"));
  // At most two words between the number and the thing.
  assert.ok(factStatesValue("lidars", 4, "four short-range lidar units") && !factStatesValue("lidars", 4, "four of the new and much cheaper lidar units"));
  // A cost is dollars: the number with a dollar sign, whole.
  assert.ok(factStatesValue("cost_usd", 75000, "is estimated to cost $75,000 delivered") && factStatesValue("cost_usd", 75000, "about $75000 each"));
  assert.ok(!factStatesValue("cost_usd", 75000, "75,000 vehicles") && !factStatesValue("cost_usd", 75000, "$175,000") && !factStatesValue("cost_usd", 75000, "$75,000,000") && !factStatesValue("cost_usd", 7500, "$75,000"));
  // A number inside a larger number expression is another number (Codex
  // review, pull request 179), and the words between must not change the count.
  for (const q of ["twenty-four cameras", "twenty four cameras", "one hundred four cameras", "four of five cameras", "four to six cameras", "four or five cameras", "four more cameras", "four additional cameras", "4 million cameras", "four dozen cameras", "fourteen cameras", "sixty-four cameras"]) assert.ok(!factStatesValue("cameras", 4, q), q);
  assert.ok(factStatesValue("cameras", 24, "24 cameras") && factStatesValue("cameras", 4, "Four cameras and one lidar") && factStatesValue("lidars", 1, "Four cameras and one lidar"));
  assert.ok(factStatesValue("cameras", 4, "twenty-four radars and four cameras"));
  // A cost is not a difference, a range or a multiple.
  for (const q of ["costs roughly $75,000 less per unit", "$75,000 more than the Jaguar", "$75,000-$100,000 per unit", "$75,000 to $100,000", "between $50,000-$75,000", "$75,000 million", "$75,000k"]) assert.ok(!factStatesValue("cost_usd", 75000, q), q);
  assert.ok(factStatesValue("cost_usd", 75000, "up to $75,000 per vehicle") && factStatesValue("cost_usd", 125000, "about $125,000 per Ojai versus about $200,000"));
  // Nor the second figure of a pair (Codex review, pull request 179).
  for (const q of ["between $50,000 and $75,000 per vehicle", "from $50,000 to $75,000", "$50,000 or $75,000", "$50k to $75,000"]) assert.ok(!factStatesValue("cost_usd", 75000, q), q);
  assert.ok(factStatesValue("cost_usd", 75000, "the Jaguar costs $150,000 while the Ojai costs $75,000"));
  // The words before the number say what kind of number it is.
  assert.equal(statedBound("top_speed_mph", 75, zoox), "at_most");
  assert.equal(statedBound("seats", 4, zoox), "exact");
  assert.equal(statedBound("cost_usd", 125000, "about $125,000 per Ojai"), "approximate");
  assert.equal(statedBound("cost_usd", 30000, "priced under $30,000"), "at_most");
  assert.equal(statedBound("cameras", 13, "at least 13 cameras"), "at_least");
  assert.equal(statedBound("cameras", 13, "more than 13 cameras"), "at_least");
  assert.equal(statedBound("cameras", 13, "roughly 13 cameras"), "approximate");
  assert.equal(statedBound("cameras", 13, "13 cameras"), "exact");
  // A phrase is read whole: its tail can mean the opposite (Codex review, pull request 179).
  for (const ph of ["no fewer than", "no less than", "not fewer than", "not less than", "upwards of", "just over"]) assert.equal(statedBound("cameras", 13, `${ph} 13 cameras`), "at_least", ph);
  for (const ph of ["no more than", "not more than", "fewer than", "less than", "as many as", "just under"]) assert.equal(statedBound("cameras", 13, `${ph} 13 cameras`), "at_most", ph);
  assert.equal(statedBound("cost_usd", 125000, "~$125,000 each"), "approximate");
  assert.equal(statedBound("cameras", 13, "the rover has 13 cameras"), "exact");
  assert.equal(statedBound("cameras", 14, "13 cameras"), null);
  // Neither end of a range is an exact count (Codex review, pull request 179).
  for (const [v, q] of [[5, "four or five cameras"], [6, "four to six cameras"], [6, "between 4 and 6 cameras"], [4, "between 4 and 6 cameras"], [6, "4-6 cameras"], [4, "4-6 cameras"], [6, "4 to 6 cameras"]] as const) assert.ok(!factStatesValue("cameras", v, q), `${v} in ${q}`);
  assert.ok(factStatesValue("radars", 6, "13 cameras, four lidar sensors, six radar units") && factStatesValue("radars", 6, "four lidar sensors and six radar units"));
  // A battery is energy: kilowatt-hours, not a motor's kilowatts.
  assert.ok(!factStatesValue("battery_kwh", 133, "powered by a 133 kilowatt motor") && !factStatesValue("battery_kwh", 133, "a 133 kw motor") && factStatesValue("battery_kwh", 133, "133 kilowatt hours of energy"));
  // Another currency, or a price per month, is not this cost.
  for (const q of ["c$75,000 per vehicle", "hk$75,000", "$75,000 per year to lease", "$75,000 a month", "$75,000 annually"]) assert.ok(!factStatesValue("cost_usd", 75000, q), q);
  assert.ok(factStatesValue("cost_usd", 75000, "US$75,000 per vehicle") && factStatesValue("cost_usd", 75000, "the Ojai costs $75,000 and the Jaguar $150,000") && factStatesValue("cost_usd", 75000, "$75,000 per unit"));
  // A fact the route does not know states nothing.
  assert.ok(!factStatesValue("wheels", 4, "four wheels"));
});

test("2. an entry needs a vehicle, a dated source, a tier, a quote, and facts whose quotes state them", () => {
  assert.deepEqual(vehicleProblems(entry(), TODAY), []);
  const bad = (over: Partial<VehicleEntry>, re: RegExp) => assert.ok(vehicleProblems(entry(over), TODAY).some((m) => re.test(m)), `${JSON.stringify(over).slice(0, 90)} -> ${vehicleProblems(entry(over), TODAY).join(" | ")}`);
  bad({ status: "retired" }, /in_service or announced/);
  bad({ status: "testing" }, /in_service or announced/);
  bad({ slug: "Ojai" }, /slug/);
  bad({ url: "http://example.com/x" }, /https/);
  bad({ published: "2027-01-01" }, /future/);
  bad({ as_of: "2027-01-01" }, /future/);
  bad({ tier: "rumor" }, /unknown tier/);
  bad({ quote: "short" }, /quote is missing/);
  bad({ image_path: "https://elsewhere.example/x.png" }, /under \/vehicles\//);
  bad({ summary: "A sentence with a dash \u2014 in the middle of it." }, /em dash/);
  bad({ facts: [fact(), fact()] }, /listed twice/);
  bad({ facts: [fact({ fact: "wheels" })] }, /not a fact this route enters/);
  bad({ facts: [fact({ value: 14 })] }, /does not state 14/);
  bad({ facts: [fact({ fact: "lidars", value: 13 })] }, /does not state 13/);
  // The entry's bound is the quote's.
  bad({ facts: [fact({ quote: "at least 13 cameras on the roof" })] }, /states it as at_least, the entry as exact/);
  bad({ facts: [fact({ bound: "approximate" })] }, /states it as exact, the entry as approximate/);
  assert.deepEqual(vehicleProblems(entry({ facts: [fact({ quote: "up to 13 cameras on the roof", bound: "at_most" })] }), TODAY), []);
  bad({ facts: [fact({ stated_by: "" })] }, /stated_by/);
  bad({ facts: [fact({ tier: "rumor" })] }, /unknown tier/);
  bad({ facts: [fact({ url: "https://example.com/other" })] }, /together, or none/);
  // An estimate is a third party's, and a cost nobody at the company stated must be one.
  const cost = (over: Partial<FactEntry>) => fact({ fact: "cost_usd", value: 75000, quote: "is estimated to cost $75,000 delivered", stated_by: "An analyst", ...over });
  assert.deepEqual(vehicleProblems(entry({ facts: [cost({ is_estimate: true, bound: "approximate" })] }), TODAY), []);
  bad({ facts: [cost({})] }, /must be marked is_estimate/);
  bad({ facts: [cost({ is_estimate: true, tier: "company_disclosed" })] }, /is not an estimate/);
  assert.deepEqual(vehicleProblems(entry({ facts: [cost({ tier: "company_disclosed", stated_by: "The company" })] }), TODAY), []);
});

test("3. a fact cites its own page or the vehicle's, and the page must name the vehicle", () => {
  const e = entry();
  assert.equal(factSource(fact(), e).url, e.url);
  const own = fact({ url: "https://example.com/own", publisher: "Other", title: "Another page", published: "2026-06-01" });
  assert.deepEqual(vehicleProblems(entry({ facts: [own] }), TODAY), []);
  assert.deepEqual(factSource(own, e), { url: "https://example.com/own", publisher: "Other", title: "Another page", published: "2026-06-01" });
  assert.ok(pageNamesVehicle("Waymo's Jaguar I-Pace fleet", "Jaguar I-PACE") && pageNamesVehicle("the Ojai (pronounced oh-hi)", "Ojai"));
  assert.ok(!pageNamesVehicle("the Ojais of the world", "Ojai") && !pageNamesVehicle("a Zeekr minivan", "Ojai"));
  // Another name the vehicle goes by counts; an empty or unrelated one does not.
  assert.ok(pageNamesVehicle("The Zoox vehicle doesn't have one", ["Zoox robotaxi", "Zoox vehicle"]) && !pageNamesVehicle("the electric, autonomous robotaxi", ["Zoox robotaxi", "Zoox vehicle"]) && !pageNamesVehicle("anything at all", ["--"]));
  assert.ok(vehicleProblems(entry({ also_called: [] }), TODAY).some((m) => /also_called/.test(m)) && vehicleProblems(entry({ also_called: ["a"] }), TODAY).some((m) => /also_called/.test(m)));
  assert.deepEqual(vehicleProblems(entry({ also_called: ["Zeekr minivan"] }), TODAY), []);
});

test("4. what is written: the words on the vehicle, the number on its own row, and a run that skipped anything fails", () => {
  assert.deepEqual(vehicleFields(entry()), { name: "Ojai", status: "in_service", maker: "Zeekr", base_vehicle: null, driver_system: null, summary: null, image_path: "/vehicles/waymo-ojai.png", sort_order: 0, as_of: "2026-05-28", source_tier: "press_reported", is_published: true });
  assert.deepEqual(factFields(fact()), { fact: "cameras", value: 13, bound: "exact", is_estimate: false, stated_by: "TechCrunch", as_of: "2026-05-28", source_tier: "press_reported", quote_text: "13 cameras, four lidar sensors, six radar units", note: null });
  assert.equal(vehicleRunFailed({ written: [], already: [], skipped: [] }, 0), "the file has no entries");
  assert.equal(vehicleRunFailed({ written: ["a"], already: [], skipped: [] }, 1), null);
  assert.equal(vehicleRunFailed({ written: [], already: ["a"], skipped: [] }, 1), null);
  assert.ok(/1 item\(s\) could not be applied/.test(vehicleRunFailed({ written: ["a"], already: [], skipped: ["b"] }, 2) ?? ""));
});

test("5. the script confirms every quote before the first write, and writes only vehicles, facts and their sources", () => {
  const src = readFileSync("scripts/update-vehicles.ts", "utf8");
  const firstWrite = Math.min(...[".insert(", ".update(", ".upload("].map((w) => src.indexOf(w, src.indexOf("async function main"))).filter((i) => i > 0));
  assert.ok(src.indexOf("quoteInPage(page.html, q)") > 0 && src.indexOf("quoteInPage(page.html, q)") < firstWrite, "quotes are confirmed first");
  // Every cited page is checked for the vehicle's name, inside the loop over pages, before any write.
  const nameCheck = src.indexOf("pageNamesVehicle(pageText, vehicleNames(e))");
  assert.ok(nameCheck > src.indexOf("for (const [url, { quotes }] of byUrl)") && nameCheck < src.indexOf("html.set(url, page.html)") && nameCheck < firstWrite && src.indexOf("vehicleProblems(e, today)") < firstWrite);
  // The stored copy of a source must hold the quotes too.
  assert.ok(src.includes("quoteInPage(storedHtml, q)"));
  const written = [...src.matchAll(/from\("([a-z_]+)"\)\s*\.(insert|update|delete|upsert)\(/g)].map((m) => `${m[1]}.${m[2]}`).sort();
  assert.deepEqual([...new Set(written)], ["sources.insert", "sources.update", "vehicle_facts.insert", "vehicle_facts.update", "vehicles.insert", "vehicles.update"]);
  assert.ok(src.includes("if (!db) {") && src.indexOf("if (!db) {") < src.indexOf('db.from("companies")'), "a dry run reads and writes no database");
  const wf = readFileSync(".github/workflows/update-vehicles.yml", "utf8");
  assert.ok(wf.includes("workflow_dispatch") && !wf.includes("schedule:") && wf.includes("data/vehicles/*.json)") && wf.includes("scripts/update-vehicles.ts"));
});

test("7. a list price: the maker's posted price in dollars, citable from a press page, never an estimate and never bounded", () => {
  const price = (over: Partial<FactEntry> = {}) => fact({ fact: "list_price_usd", value: 29990, stated_by: "Tesla", quote: "The order page lists the Cybercab at $29,990 before taxes", ...over });
  const problems = (f: FactEntry) => factProblems(f, entry({ slug: "cybercab", name: "Cybercab" }), TODAY);
  // A press page reporting the maker's price is allowed, unlike a cost, which at press tier must be an estimate.
  assert.deepEqual(problems(price()), []);
  assert.ok(problems(fact({ fact: "cost_usd", value: 29990, stated_by: "Tesla", quote: "The order page lists the Cybercab at $29,990 before taxes" })).some((m) => /must be marked is_estimate/.test(m)));
  assert.ok(problems(price({ is_estimate: true })).some((m) => /not an estimate/.test(m)));
  assert.ok(problems(price({ bound: "approximate" })).some((m) => /no bound/.test(m)));
  // The dollar rules of a cost apply: a range, a monthly price, another figure.
  for (const quote of ["priced between $25,000 and $29,990 before taxes", "a subscription of $29,990 per year is required", "the car is listed at $29,990 less than the Model 3", "the order page lists it at 29,990 units"]) {
    assert.ok(problems(price({ quote })).some((m) => /does not state/.test(m)), quote);
  }
  assert.equal(factStatesValue("list_price_usd", 39990, "The base variant starts at $39,990."), true);
  assert.equal(factStatesValue("list_price_usd", 39990, "The Model Y L is now priced at $63,990."), false);
});

test("6. every file in data/vehicles is valid, and every picture it names is in the site's files", () => {
  const files = readdirSync("data/vehicles").filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 1);
  for (const file of files) {
    const doc = JSON.parse(readFileSync(`data/vehicles/${file}`, "utf8")) as { researched_on: string; note: string; entries: VehicleEntry[] };
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(doc.researched_on) && doc.note.length > 40 && !doc.note.includes("\u2014"), file);
    assert.ok(doc.entries.length >= 1, file);
    const keys = new Set<string>();
    for (const e of doc.entries) {
      assert.deepEqual(vehicleProblems(e, doc.researched_on), [], `${file} ${e.slug}`);
      assert.ok(!keys.has(`${e.company}/${e.slug}`), `${file}: ${e.slug} twice`);
      keys.add(`${e.company}/${e.slug}`);
      if (e.image_path) assert.ok(existsSync(`public${e.image_path}`), `${file}: ${e.image_path} is not in public/`);
      for (const f of e.facts ?? []) assert.ok((VEHICLE_FACT_ORDER as string[]).includes(f.fact));
    }
  }
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall vehicles tests passed");
