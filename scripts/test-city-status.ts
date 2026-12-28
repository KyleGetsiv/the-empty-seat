// scripts/test-city-status.ts
// Lane 12: the rules for giving a city status its evidence, and the checks
// that hold the script and the data file to them. No network, no database.
// Run with: npx tsx scripts/test-city-status.ts

import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import { checkQuote } from "@/lib/review/apply-plan";
import { SHARED_QUOTE_MIN, confirmOnPage, isHeadingQuote, listUnderHeading, QUOTE_MIN, QUOTE_MIN_WITH_LIST, cityRunFailed, containsWholeName, entryProblems, placeProblems, saysHumanDrives, explainList, itemNamesCity, listItemFollows, planCityUpdate, type CityRowOnFile, type CityStatusEntry } from "@/lib/refresh/city-status";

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

const TODAY = "2026-12-24";
const entry = (over: Partial<CityStatusEntry> = {}): CityStatusEntry => ({
  company: "waymo",
  city: "Dallas",
  status: "public",
  status_as_of: "2026-08-04",
  tier: "company_disclosed",
  url: "https://waymo.com/blog/shorts/dallas-open-to-all/",
  publisher: "Waymo",
  title: "Dallas open to all",
  published: "2026-08-04",
  quote: "Starting today, anyone in Dallas can download the Waymo app and hail a fully autonomous ride.",
  ...over,
});
const row = (over: Partial<CityRowOnFile> = {}): CityRowOnFile => ({
  id: "c1", status: "public", public_access_date: "2026-08-04", status_source_id: null, status_as_of: null, status_source_tier: null, notes: "Existing note.", ...over,
});

test("a well-formed entry has no problems", () => {
  assert.deepEqual(entryProblems(entry(), TODAY), []);
});

test("an entry is refused for a bad status, tier, date, link or quote", () => {
  const has = (over: Partial<CityStatusEntry>, text: string) => assert.ok(entryProblems(entry(over), TODAY).some((p) => p.includes(text)), `${text}: ${entryProblems(entry(over), TODAY).join("; ")}`);
  has({ status: "testing" }, 'status "testing"');
  has({ tier: "rumour" }, 'tier "rumour"');
  has({ status_as_of: "2026-13-40" }, "status_as_of is not a date");
  has({ status_as_of: "2027-01-01" }, "in the future");
  has({ status_as_of: "2026-08-01" }, "before the page was published");
  has({ published: "August 4" }, "published is not a date");
  has({ quote: "anyone can ride" }, "too short");
  has({ url: "http://waymo.com/x" }, "not https");
  has({ url: "waymo blog" }, "not a URL");
  has({ city: " " }, "city is missing");
  has({ public_access_date: "2026-08-04" }, "without changes_status");
  has({ public_access_date: "2026-08-04", changes_status: true, status: "waitlist" }, "status is not public");
  // A regulator's record may report an earlier state.
  assert.deepEqual(entryProblems(entry({ tier: "regulatory", status_as_of: "2026-08-01" }), TODAY), []);
});

// --- a city named only as an item of a list ---------------------------------

const INTRO = "Anyone can take a fully autonomous ride in the following cities.";
const FAQ = `<html><body>
<h3>How do I get a ride?</h3>
<div><p>${INTRO} Just download the Waymo app and ride right away:</p>
<ul><li><p>Dallas</p></li><li>Denver</li><li>Metro Phoenix</li><li>Los Angeles</li></ul>
<p>We&rsquo;re also welcoming riders in Las Vegas. Download the app to be among the first to ride.</p>
<h4>Coming soon</h4>
<ul><li>Boston</li></ul>
<p>Up next</p><p>Chicago</p></div>
</body></html>`;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

test("a list item counts only when it is in the HTML list that directly follows the quote", () => {
  assert.equal(listItemFollows(FAQ, INTRO, "Denver", norm), true);
  assert.equal(listItemFollows(FAQ, INTRO, "metro phoenix", norm), true);
  assert.equal(listItemFollows(FAQ, INTRO, "Dallas", norm), true, "an item wrapped in a paragraph");
  // Part of an item is not the item.
  assert.equal(listItemFollows(FAQ, INTRO, "Phoenix", norm), false);
  // A second list after a short heading is not this list (Codex review, pull request 63).
  assert.equal(listItemFollows(FAQ, INTRO, "Boston", norm), false);
  // A short block that is not in any list.
  assert.equal(listItemFollows(FAQ, INTRO, "Chicago", norm), false);
  // Named only inside the sentence after the list.
  assert.equal(listItemFollows(FAQ, INTRO, "Las Vegas", norm), false);
  // The quote is not the text directly before a list, or not on the page.
  assert.equal(listItemFollows(FAQ, "How do I get a ride?", "Denver", norm), false);
  assert.equal(listItemFollows(FAQ, "Everyone can ride in these cities", "Denver", norm), false);
  assert.equal(listItemFollows(FAQ, INTRO, " ", norm), false);
  // An entry is its whole text: a qualified entry is not the bare city
  // (Codex review, pull request 63), and a nested list belongs to its entry.
  const qualified = `<p>${INTRO}</p><ul><li><p>Boston</p><p>(coming soon)</p></li><li>Austin <span>(on Uber)</span></li><li>Miami<ul><li>Doral</li></ul></li><li>Tampa</li></ul>`;
  assert.equal(listItemFollows(qualified, INTRO, "Boston", norm), false);
  assert.equal(listItemFollows(qualified, INTRO, "Boston (coming soon)", norm), true);
  assert.equal(listItemFollows(qualified, INTRO, "Austin", norm), false);
  assert.equal(listItemFollows(qualified, INTRO, "Miami", norm), false, "an entry with a nested list is more than its first line");
  assert.equal(listItemFollows(qualified, INTRO, "Doral", norm), false);
  assert.equal(listItemFollows(qualified, INTRO, "Tampa", norm), true);
  // The page is itself a list of questions, with the city list inside one
  // entry (the shape of Waymo's FAQ).
  const accordion = `<ul><li><h3>What is Waymo?</h3><p>A company.</p></li><li><h3>How do I get a ride?</h3><div><p>${INTRO}</p><ul><li>Dallas</li><li>Denver</li></ul><p>We are also welcoming riders in Las Vegas.</p></div></li><li><h3>Where next?</h3><ul><li>Boston</li></ul></li></ul>`;
  assert.equal(listItemFollows(accordion, INTRO, "Denver", norm), true);
  assert.equal(listItemFollows(accordion, INTRO, "Boston", norm), false, "another question's list");
  assert.equal(listItemFollows(accordion, INTRO, "Las Vegas", norm), false);
  assert.equal(listItemFollows(accordion, "Where next?", "Boston", norm), true);
  // The second list answers to its own heading.
  assert.equal(listItemFollows(FAQ, "Coming soon", "Boston", norm), true);
});

test("a failed list check can say what the page has after the quote", () => {
  const divs = `<p>${INTRO}</p><div class="x"><div>Dallas</div><div>Denver</div></div>`;
  assert.equal(listItemFollows(divs, INTRO, "Denver", norm), false, "a run of divs is not a list");
  const why = explainList(divs, INTRO, norm);
  assert.ok(why.includes('next blocks: "Dallas", "Denver"') && why.includes("lists on the page (0)"), why);
  const withList = explainList(`<p>Up next</p><ul><li>Boston</li></ul><p>${INTRO}</p><div>Dallas</div>`, INTRO, norm);
  assert.ok(withList.includes('lists on the page (1): [after "Up next": "Boston"]'), withList);
  assert.equal(explainList(divs, "not on the page at all", norm), "the quote is not in any block of the page's text");
});

test("a list item must name the entry's own city", () => {
  assert.equal(itemNamesCity("Metro Phoenix", "Phoenix"), true);
  assert.equal(itemNamesCity("San Francisco", "San Francisco Bay Area"), true);
  assert.equal(itemNamesCity("Los Angeles", "Boston"), false);
  assert.equal(itemNamesCity("San Diego", "San Antonio"), false);
  assert.equal(itemNamesCity("Phoenixville", "Phoenix"), false, "whole words only");
  const borrowed = entry({ city: "Boston", quote: INTRO, list_item: "Los Angeles" });
  assert.ok(entryProblems(borrowed, TODAY).some((p) => p.includes('does not name the city "Boston"')));
});

test("the evidence must name the city: in the quote or as a list item", () => {
  const generic = entry({ quote: "Anyone can take a fully autonomous ride in the following cities." });
  assert.ok(entryProblems(generic, TODAY).some((p) => p.includes("does not name the city")));
  assert.deepEqual(entryProblems({ ...generic, list_item: "Dallas" }, TODAY), []);
  assert.ok(entryProblems({ ...generic, list_item: " " }, TODAY).some((p) => p.includes("list_item")));
  assert.ok(entryProblems({ ...generic, list_item: "x".repeat(60) }, TODAY).some((p) => p.includes("list_item")));
  // The whole name, not one shared word (Codex review, pull request 63).
  const sd = "Anyone in San Diego can now ride with us today, no invite code.";
  assert.ok(entryProblems(entry({ city: "San Antonio", quote: sd }), TODAY).some((p) => p.includes("does not name the city")));
  assert.deepEqual(entryProblems(entry({ city: "San Diego", quote: sd }), TODAY), []);
  assert.equal(containsWholeName("available from South Atlanta, to Downtown", "Atlanta"), true);
  assert.equal(containsWholeName("riders in Phoenixville can ride", "Phoenix"), false);
  // A different name for the same place is stated in the file and must be in the quote.
  const bay = "Riders across the Bay Area can now hail a ride with a safety driver.";
  assert.ok(entryProblems(entry({ city: "San Francisco Bay Area", quote: bay }), TODAY).some((p) => p.includes("does not name the city")));
  assert.deepEqual(entryProblems(entry({ city: "San Francisco Bay Area", quote: bay, named_as: "the Bay Area" }), TODAY), []);
  assert.ok(entryProblems(entry({ city: "San Francisco Bay Area", quote: bay, named_as: "Oakland" }), TODAY).some((p) => p.includes('does not name "Oakland"')));
  assert.ok(entryProblems(entry({ quote: bay, named_as: "a" }), TODAY).some((p) => p.includes("named_as")));
});

test("evidence is attached to a row whose status already matches, and nothing else changes", () => {
  const plan = planCityUpdate(entry(), row(), "s1");
  assert.equal(plan.action, "update");
  if (plan.action !== "update") return;
  assert.deepEqual(plan.fields, { status_as_of: "2026-08-04", status_source_tier: "company_disclosed", status_source_id: "s1" });
  assert.ok(plan.summary.startsWith("status stays public"));
});

test("a status that differs from the one on file is never changed unless the entry says it is a change", () => {
  const plan = planCityUpdate(entry(), row({ status: "waitlist" }), "s1");
  assert.equal(plan.action, "skip");
  if (plan.action === "skip") assert.ok(plan.reason.includes('"waitlist"') && plan.reason.includes("not marked as a change"));
});

test("a marked change sets the status, the open date and the note together", () => {
  const e = entry({ changes_status: true, public_access_date: "2026-10-14", status_as_of: "2026-10-14", published: "2026-10-14", note: "Opened to everyone October 14, 2026." });
  const plan = planCityUpdate(e, row({ status: "waitlist", public_access_date: null }), "s1");
  assert.equal(plan.action, "update");
  if (plan.action !== "update") return;
  assert.deepEqual(plan.fields, {
    status_as_of: "2026-10-14",
    status_source_tier: "company_disclosed",
    status_source_id: "s1",
    status: "public",
    public_access_date: "2026-10-14",
    notes: "Existing note. Opened to everyone October 14, 2026.",
  });
  assert.ok(plan.summary.startsWith("status waitlist -> public"));
  // The note is not appended twice.
  const again = planCityUpdate(e, row({ status: "waitlist", notes: "Existing note. Opened to everyone October 14, 2026." }), "s1");
  assert.ok(again.action === "update" && !("notes" in again.fields));
});

// Changed 2026-12-26 (lane 17, owner's yes of 2026-12-24): a row may be
// created, but only when the entry asks for it. An entry that does not ask
// still never creates one.
test("a city is not created unless the entry asks, and newer evidence is never replaced by older", () => {
  const none = planCityUpdate(entry(), null, "s1");
  assert.ok(none.action === "skip" && none.reason.includes("does not ask for one to be created"));
  const newer = planCityUpdate(entry(), row({ status_as_of: "2026-11-01", status_source_id: "s9", status_source_tier: "regulatory" }), "s1");
  assert.ok(newer.action === "skip" && newer.reason.includes("newer"));
});

test("a second run changes nothing", () => {
  const inPlace = row({ status_source_id: "s1", status_as_of: "2026-08-04", status_source_tier: "company_disclosed" });
  assert.deepEqual(planCityUpdate(entry(), inPlace, "s1"), { action: "already" });
  // A different source for the same date is a change, not a repeat.
  assert.equal(planCityUpdate(entry(), inPlace, "s2").action, "update");
});

test("a run that applies nothing fails loudly", () => {
  assert.equal(cityRunFailed({ updated: [], already: [], skipped: [] }, 0), "the file has no entries");
  assert.ok(cityRunFailed({ updated: [], already: [], skipped: ["x", "y"] }, 2)!.includes("none of the 2 entries"));
  assert.equal(cityRunFailed({ updated: ["a"], already: [], skipped: ["x"] }, 2), null);
  assert.equal(cityRunFailed({ updated: [], already: ["a"], skipped: [] }, 1), null);
});

test("every committed status file is well-formed, and a company source is on the company's own site", () => {
  const files = readdirSync("data/cities").filter((f) => f.endsWith(".json"));
  assert.ok(files.length > 0);
  for (const f of files) {
    const doc = JSON.parse(readFileSync(`data/cities/${f}`, "utf8")) as { researched_on: string; entries: CityStatusEntry[] };
    assert.ok(doc.entries.length > 0, f);
    const seen = new Set<string>();
    for (const e of doc.entries) {
      assert.deepEqual(entryProblems(e, doc.researched_on), [], `${f}: ${e.company} ${e.city}`);
      const key = `${e.company}|${e.city}`;
      assert.ok(!seen.has(key), `${f}: ${key} appears twice`);
      seen.add(key);
      assert.ok(!e.quote.includes("\u2014") && !(e.note ?? "").includes("\u2014"), `${f}: no em dash in ${key}`);
      if (e.company === "waymo" && e.tier === "company_disclosed") {
        const host = new URL(e.url).host;
        assert.ok(host === "waymo.com" || host === "support.google.com", `${f}: ${key} cites ${host} as Waymo's own statement`);
      }
    }
  }
});

test("the script confirms the quote before it writes, creates a city only inside the create plan, and a dry run builds no database client", () => {
  const src = readFileSync("scripts/update-city-status-sources.ts", "utf8");
  const verify = src.indexOf("confirmOnPage(html, e, normalizeForMatch, quoteInPage)");
  assert.ok(verify > 0);
  for (const marker of ['.from("sources")', ".storage.from(STORAGE_BUCKET)", '.from("cities").update(']) {
    assert.ok(src.indexOf(marker) > verify, `${marker} must come after the quote check`);
  }
  // A source already on file is checked in its stored copy before it is reused.
  const reuse = src.slice(src.indexOf("if (existing.data[0]?.storage_key) {"), src.indexOf("} else {", src.indexOf("if (existing.data[0]?.storage_key) {")));
  assert.ok(reuse.includes(".download(existing.data[0].storage_key)") && reuse.includes("confirmOnPage(storedHtml, e, normalizeForMatch, quoteInPage)"));
  // The list item, where one is claimed, is checked in the stored copy by
  // the same function (its own test is further down), and a copy without
  // it refuses the entry with its own message.
  assert.ok(reuse.includes("is in the list on the live page but not in the stored copy of this source"), "and the list item, where one is claimed");
  assert.equal((reuse.match(/continue;/g) ?? []).length, 3, "an unreadable copy, or one without the quote or the list item, refuses the entry");
  assert.ok(src.indexOf("confirmOnPage(storedHtml, e, normalizeForMatch, quoteInPage)") > 0 && src.indexOf("confirmOnPage(storedHtml, e, normalizeForMatch, quoteInPage)") < src.indexOf('.from("cities").update('));
  // On the live page too, before anything else happens.
  // The live check (quote and list item together, in confirmOnPage) comes
  // before the dry run's early exit, and both of its refusals are handled.
  assert.ok(verify < src.indexOf("if (!client) {"));
  const liveBlock = src.slice(verify, src.indexOf("if (!client) {"));
  assert.ok(liveBlock.includes("quote not confirmed:") && liveBlock.includes("is not in the list that follows the quote on the page"));
  assert.equal((liveBlock.match(/continue;/g) ?? []).length, 2);
  // One insert into cities, inside the create branch, after the quote check
  // and after the plan; never an upsert.
  const inserts = [...src.matchAll(/\.from\("cities"\)\s*\.insert/g)];
  assert.equal(inserts.length, 1);
  const createAt = src.indexOf('if (plan.action === "create") {');
  assert.ok(createAt > verify && inserts[0].index! > createAt && inserts[0].index! < src.indexOf('const upd = await client.from("cities").update('));
  assert.ok(!src.includes('.from("cities").upsert') && !src.includes('.from("cities")\n        .upsert'));
  assert.ok(/const client = write\s*\?/.test(src) && src.includes(": null;"));
  assert.equal((src.match(/[^a-zA-Z]fetch\(/g) ?? []).length, 0, "pages are fetched only through fetchAllowed");
  const wf = readFileSync(".github/workflows/update-city-status-sources.yml", "utf8");
  assert.ok(wf.includes("default: false"), "the workflow starts as a dry run");
  const dry = wf.slice(wf.indexOf("- name: Dry run"), wf.indexOf("- name: Write"));
  assert.ok(!dry.includes("SUPABASE_SERVICE_ROLE_KEY"), "a dry run is never given the database key");
});

// --- lane 17: the human-driver mark and creating a row ----------------------

const BAY = "Tesla\u2019s Bay Area \u201cRobotaxi\u201d still has a human behind the wheel.";

test("the human-driver mark needs a quote that says a human is driving, and can only be set", () => {
  const e = entry({ company: "tesla", city: "Bay Area", quote: BAY, human_driver: true });
  assert.deepEqual(entryProblems(e, TODAY), []);
  for (const q of [BAY, "Every ride in the Bay Area has a human driver in the driver\u2019s seat.", "In the Bay Area a safety driver sits in the car on every trip.", "The Bay Area service is operated by a human in the driver's seat."]) {
    assert.equal(saysHumanDrives(q), true, q);
  }
  for (const q of ["Tesla offers rides to the public across the Bay Area today.", "Bay Area rides run with no safety driver on board.", "The Bay Area cars operate without a human driver.", "Tesla removed the safety driver from its Bay Area cars.", "Bay Area robotaxis have no human behind the wheel.", "There is nobody in the driver\u2019s seat of a Bay Area robotaxi.", "The Bay Area cars don\u2019t have a safety driver.", "Bay Area rides never have a human in the driver's seat.", "Tesla dropped the safety monitor and the human driver in the Bay Area."]) {
    assert.equal(saysHumanDrives(q), false, q);
    assert.ok(entryProblems(entry({ company: "tesla", city: "Bay Area", quote: q, human_driver: true }), TODAY).some((m) => m.includes("human is driving")), q);
  }
  assert.ok(entryProblems({ ...e, human_driver: false }, TODAY).some((m) => m.includes("never clears")));
});

test("a marked entry sets the mark once, keeps the status, and is then already in place", () => {
  const e = entry({ company: "tesla", city: "Bay Area", quote: BAY, human_driver: true, status_as_of: "2026-12-10" });
  const plan = planCityUpdate(e, row({ human_driver: false }), "s1");
  assert.equal(plan.action, "update");
  assert.ok(plan.action === "update" && plan.fields.human_driver === true && plan.fields.status === undefined && plan.summary.includes("marked human-driven"));
  const again = planCityUpdate(e, row({ human_driver: true, status_as_of: "2026-12-10", status_source_tier: "company_disclosed", status_source_id: "s1" }), "s1");
  assert.equal(again.action, "already");
  // An entry without the mark never touches it.
  const plain = planCityUpdate(entry({ status_as_of: "2026-12-10" }), row({ human_driver: true }), "s1");
  assert.ok(plain.action === "update" && !("human_driver" in plain.fields));
});

test("a row is created only when the entry asks for it, and carries only what the evidence supplies", () => {
  const e = entry({ company: "tesla", city: "San Antonio", quote: "Tesla will make its robotaxis available in San Antonio starting at 5 a.m. local time on Monday.", tier: "press_reported", status_as_of: "2026-11-09", published: "2026-11-09" });
  const without = planCityUpdate(e, null, "s1");
  assert.ok(without.action === "skip" && without.reason.includes("does not ask for one to be created"));
  const withCreate = { ...e, create: { metro_like: "San Antonio", launch_date: "2026-11-09" } };
  assert.deepEqual(entryProblems(withCreate, TODAY), []);
  const plan = planCityUpdate(withCreate, null, "s1");
  assert.equal(plan.action, "create");
  assert.deepEqual(plan.action === "create" && plan.fields, { name: "San Antonio", status: "public", status_as_of: "2026-11-09", status_source_tier: "press_reported", status_source_id: "s1", launch_date: "2026-11-09" });
  // When the row exists, create is ignored and the row is updated as usual.
  assert.equal(planCityUpdate(withCreate, row(), "s1").action, "update");
  // Rules on the entry.
  assert.ok(entryProblems({ ...withCreate, create: { metro_like: "" } }, TODAY).some((m) => m.includes("metro_like")));
  assert.ok(entryProblems({ ...withCreate, changes_status: true }, TODAY).some((m) => m.includes("cannot both be set")));
  assert.ok(entryProblems({ ...withCreate, status: "paused" }, TODAY).some((m) => m.includes("paused")));
  assert.ok(entryProblems({ ...withCreate, create: { metro_like: "San Antonio", launch_date: "soon" } }, TODAY).some((m) => m.includes("launch_date")));
});

test("the script creates a row only after the quote is confirmed and the plan says create, in the metro of a city already on file", () => {
  const src = readFileSync("scripts/update-city-status-sources.ts", "utf8");
  const create = src.indexOf('if (plan.action === "create") {');
  assert.ok(create > src.indexOf("quoteInPage(") && create > src.indexOf("const plan = planCityUpdate(e, row, sourceId);"));
  assert.equal(src.split('.from("cities")\n        .insert(').length - 1, 1, "one place a city row can be created");
  assert.ok(src.includes('.eq("name", e.create!.metro_like!)') && src.includes("no city named"));
  assert.ok(src.includes("where = { metro_area: like.data[0].metro_area, country: like.data[0].country };"));
  // Or from the entry's own place, which is the only other way in.
  assert.ok(src.includes("where = { metro_area: p.metro_area.trim(), country: p.country, latitude: p.latitude, longitude: p.longitude };"));
  assert.ok(src.includes("program_id: led.data.length === 1 ? led.data[0].id : null, ...where })"));
});

// --- lane 43b: Waymo's own list of upcoming cities --------------------------

// Laid out as waymo.com/rides was on 2026-12-28: a map list of every city,
// then two headed lists, each entry a button with the city and its state.
const RIDES = `
<section aria-label="Where Waymo is driving">
  <ul aria-label="Interactive map highlighting all the cities where Waymo is available.">
    <li><button><span>Dallas, TX</span></button></li><li><button><span>Chicago, IL</span></button></li><li><button><span>St. Louis, MO</span></button></li>
  </ul>
  <h2><span>Where</span> <span>Waymo</span> <span>is</span> <span>driving</span></h2>
  <ul>
    <li><div><h3><span>Serving Riders In</span></h3>
      <ul><li><button>Atlanta, GA</button><a href="../waymo-on-uber">Ride on Uber</a></li><li><button>Dallas, TX</button></li></ul>
      <p>Download and ride</p></div></li>
    <li><div><h3><span>Up Next</span></h3>
      <ul><li><button>Baltimore, MD</button></li><li><button>Chicago, IL</button></li><li><button>St. Louis, MO</button></li><li><button>Tokyo, Japan</button></li></ul>
      <a href="../updates">Sign up for updates</a></div></li>
  </ul>
</section>`;

test("a city on Waymo's 'Up Next' list is confirmed, and a city it already serves is not", () => {
  for (const item of ["Chicago, IL", "Baltimore, MD", "St. Louis, MO", "Tokyo, Japan"]) assert.equal(listItemFollows(RIDES, "Up Next", item, norm), true, item);
  // Dallas is on the page twice, in the map list and under "Serving Riders
  // In". Neither is the list under "Up Next".
  assert.equal(listItemFollows(RIDES, "Up Next", "Dallas, TX", norm), false);
  assert.equal(listItemFollows(RIDES, "Up Next", "Atlanta, GA", norm), false);
  // Part of an entry is not the entry, and a city not on the page is not found.
  assert.equal(listItemFollows(RIDES, "Up Next", "Chicago", norm), false);
  assert.equal(listItemFollows(RIDES, "Up Next", "Boston, MA", norm), false);
  // And the other way: an upcoming city is not confirmed as served.
  assert.equal(listItemFollows(RIDES, "Serving Riders In", "Chicago, IL", norm), false);
  assert.equal(listItemFollows(RIDES, "Serving Riders In", "Dallas, TX", norm), true);
});

test("a heading too short for the shared quote check is confirmed by a stricter list check, never a looser one", () => {
  // The shared check is untouched and still refuses it.
  assert.deepEqual(checkQuote("Up Next", ["Up Next"], norm), { notVerified: "the quote is too short to prove anything." });
  assert.equal(checkQuote("Up Next x", ["Up Next x"], norm) === "verified", false);
  assert.equal(checkQuote("Up Next xy", ["Up Next xy"], norm), "verified");
  assert.equal(SHARED_QUOTE_MIN, 10);
  assert.equal(isHeadingQuote("Up Next", norm), true);
  assert.equal(isHeadingQuote("Serving Riders In", norm), false);
  // Under the heading, as a whole entry.
  for (const item of ["Chicago, IL", "Baltimore, MD", "St. Louis, MO", "Tokyo, Japan"]) assert.equal(listUnderHeading(RIDES, "Up Next", item, norm), true, item);
  for (const item of ["Dallas, TX", "Atlanta, GA", "Chicago", "Boston, MA"]) assert.equal(listUnderHeading(RIDES, "Up Next", item, norm), false, item);
  // Stricter than the sentence check: the heading must be the whole block.
  const inSentence = "<p>Here is what is Up Next for riders</p><ul><li>Chicago, IL</li></ul>";
  assert.equal(listItemFollows(inSentence, "Up Next", "Chicago, IL", norm), true);
  assert.equal(listUnderHeading(inSentence, "Up Next", "Chicago, IL", norm), false);
  // A heading with text between it and the list does not head that list.
  assert.equal(listUnderHeading("<h3>Up Next</h3><p>Cities we left</p><ul><li>Chicago, IL</li></ul>", "Up Next", "Chicago, IL", norm), false);
  assert.equal(listUnderHeading(RIDES, "", "Chicago, IL", norm), false);
  // One function decides for a copy of the page, and the script calls it
  // for today's page and again for the stored copy.
  const quoteCheck = (html: string, quote: string) => checkQuote(quote, [html.replace(/<[^>]+>/g, " ")], norm) as "verified" | { notVerified: string };
  assert.deepEqual(confirmOnPage(RIDES, { quote: "Up Next", list_item: "Chicago, IL" }, norm, quoteCheck), { ok: true });
  assert.deepEqual(confirmOnPage(RIDES, { quote: "Up Next", list_item: "Dallas, TX" }, norm, quoteCheck), { ok: false, what: "list" });
  // A stored copy from before the city was listed does not confirm it.
  const older = RIDES.replace("<li><button>Chicago, IL</button></li>", "");
  assert.deepEqual(confirmOnPage(older, { quote: "Up Next", list_item: "Chicago, IL" }, norm, quoteCheck), { ok: false, what: "list" });
  // A full sentence still goes through the shared check first, as before.
  assert.deepEqual(confirmOnPage(FAQ, { quote: INTRO, list_item: "Denver" }, norm, quoteCheck), { ok: true });
  assert.deepEqual(confirmOnPage("<p>Nothing here.</p>", { quote: INTRO, list_item: "Denver" }, norm, quoteCheck), { ok: false, what: "quote", why: "the quote does not appear word for word in the stored source document." });
  // A short quote with no list is never let past the shared check.
  assert.deepEqual(confirmOnPage(RIDES, { quote: "Up Next" }, norm, quoteCheck), { ok: false, what: "quote", why: "the quote is too short to prove anything." });
  const src = readFileSync("scripts/update-city-status-sources.ts", "utf8");
  assert.ok(src.includes("const live = confirmOnPage(html, e, normalizeForMatch, quoteInPage);"));
  assert.ok(src.includes("const inStored = confirmOnPage(storedHtml, e, normalizeForMatch, quoteInPage);"));
  assert.equal(src.split("quoteInPage(").length - 1, 0, "no check of a page goes around confirmOnPage");
});

test("a list item names its city across punctuation, and a short quote passes only as a list's heading", () => {
  assert.equal(itemNamesCity("Chicago, IL", "Chicago"), true);
  assert.equal(itemNamesCity("St. Louis, MO", "St. Louis"), true);
  assert.equal(itemNamesCity("New York, NY", "New York"), true);
  assert.equal(itemNamesCity("Tokyo, Japan", "Tokyo"), true);
  assert.equal(itemNamesCity("Metro Phoenix", "Phoenix"), true);
  assert.equal(itemNamesCity("San Diego, CA", "San Antonio"), false);
  assert.equal(itemNamesCity("Portland, OR", "Port"), false);
  const upNext = entry({ company: "waymo", city: "Chicago", status: "announced", quote: "Up Next", list_item: "Chicago, IL", create: { place: { metro_area: "Chicago Metro", country: "US", latitude: 41.8781, longitude: -87.6298 } } });
  assert.deepEqual(entryProblems(upNext, TODAY), []);
  assert.ok(QUOTE_MIN === 20 && QUOTE_MIN_WITH_LIST === 6, "the limits were not lowered further");
  // The same short quote with no list is still refused, and so is one word.
  const { list_item: _drop, ...alone } = upNext;
  void _drop;
  assert.ok(entryProblems(alone as CityStatusEntry, TODAY).some((m) => m.includes("too short")));
  assert.ok(entryProblems({ ...upNext, quote: "Upcoming" }, TODAY).some((m) => m.includes("too short")));
  assert.ok(entryProblems({ ...upNext, quote: "Next" }, TODAY).some((m) => m.includes("too short")));
});

test("a new row in a metro area nobody is on file for states its own place, and only a whole one", () => {
  const good = { metro_area: "Chicago Metro", country: "US", latitude: 41.8781, longitude: -87.6298 };
  assert.deepEqual(placeProblems(good), []);
  assert.ok(placeProblems({ ...good, country: "USA" }).some((m) => m.includes("country")));
  assert.ok(placeProblems({ ...good, country: "us" }).some((m) => m.includes("country")));
  assert.ok(placeProblems({ ...good, latitude: 141.8 }).some((m) => m.includes("latitude")));
  assert.ok(placeProblems({ ...good, longitude: "-87" }).some((m) => m.includes("longitude")));
  assert.ok(placeProblems({ ...good, latitude: 0, longitude: 0 }).some((m) => m.includes("latitude 0")));
  assert.ok(placeProblems({ ...good, metro_area: "" }).some((m) => m.includes("metro_area")));
  assert.ok(placeProblems(null).length > 0);
  const base = entry({ company: "waymo", city: "Chicago", status: "announced", quote: "Up Next", list_item: "Chicago, IL" });
  // Exactly one of the two ways to place a new row.
  assert.ok(entryProblems({ ...base, create: {} }, TODAY).some((m) => m.includes("exactly one")));
  assert.ok(entryProblems({ ...base, create: { metro_like: "Dallas", place: good } }, TODAY).some((m) => m.includes("exactly one")));
  assert.deepEqual(entryProblems({ ...base, create: { place: good } }, TODAY), []);
  // The plan carries what the evidence supplies. The place is added by the
  // script, inside the one create branch.
  const plan = planCityUpdate({ ...base, create: { place: good }, note: "Listed under 'Up Next'." }, null, "s1");
  assert.equal(plan.action, "create");
  assert.deepEqual(plan.action === "create" && plan.fields, { name: "Chicago", status: "announced", status_as_of: base.status_as_of, status_source_tier: base.tier, status_source_id: "s1", notes: "Listed under 'Up Next'." });
  // A row already on file is never re-created or moved by an entry with a place.
  assert.notEqual(planCityUpdate({ ...base, create: { place: good } }, row({ status: "announced" }), "s1").action, "create");
});

test("the committed 'Up Next' file is Waymo's fourteen new cities, each announced, each with a place on the map", () => {
  const doc = JSON.parse(readFileSync("data/cities/2026-12-up-next.json", "utf8")) as { researched_on: string; entries: CityStatusEntry[] };
  assert.equal(doc.entries.length, 14);
  assert.deepEqual(doc.entries.map((e) => e.city).sort(), ["Baltimore", "Boston", "Charlotte", "Chicago", "London", "Minneapolis", "New Orleans", "New York", "Philadelphia", "Pittsburgh", "Portland", "Seattle", "St. Louis", "Tokyo"]);
  for (const e of doc.entries) {
    assert.equal(e.company, "waymo");
    assert.equal(e.status, "announced", `${e.city}: an upcoming city is never entered as live`);
    assert.equal(e.tier, "company_disclosed");
    assert.equal(e.url, "https://waymo.com/rides/");
    assert.equal(e.quote, "Up Next");
    assert.ok(e.create?.place && !e.create.metro_like && !e.create.launch_date, `${e.city}: a place, and no launch date`);
    assert.equal(e.public_access_date, undefined);
    assert.equal(e.changes_status, undefined);
  }
  // The three Waymo already announced in its own posts are not in the file.
  for (const kept of ["Detroit", "Sacramento", "Washington DC"]) assert.ok(!doc.entries.some((e) => e.city === kept));
  // US points are inside the lower 48's box; the two abroad are abroad.
  for (const e of doc.entries) {
    const p = e.create!.place!;
    if (p.country === "US") assert.ok(p.latitude > 24 && p.latitude < 50 && p.longitude > -125 && p.longitude < -66, e.city);
  }
  const abroad = doc.entries.filter((e) => e.create!.place!.country !== "US").map((e) => `${e.city} ${e.create!.place!.country}`).sort();
  assert.deepEqual(abroad, ["London GB", "Tokyo JP"]);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall city status tests passed");
