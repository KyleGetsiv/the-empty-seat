// scripts/test-city-status.ts
// Lane 12: the rules for giving a city status its evidence, and the checks
// that hold the script and the data file to them. No network, no database.
// Run with: npx tsx scripts/test-city-status.ts

import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import { cityRunFailed, containsWholeName, entryProblems, explainList, itemNamesCity, listItemFollows, planCityUpdate, type CityRowOnFile, type CityStatusEntry } from "@/lib/refresh/city-status";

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

test("a city is never created, and newer evidence is never replaced by older", () => {
  const none = planCityUpdate(entry(), null, "s1");
  assert.ok(none.action === "skip" && none.reason.includes("never creates a city"));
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

test("the script confirms the quote before it writes, never creates a city, and a dry run builds no database client", () => {
  const src = readFileSync("scripts/update-city-status-sources.ts", "utf8");
  const verify = src.indexOf("quoteInPage(html, e.quote)");
  assert.ok(verify > 0);
  for (const marker of ['.from("sources")', ".storage.from(STORAGE_BUCKET)", '.from("cities").update(']) {
    assert.ok(src.indexOf(marker) > verify, `${marker} must come after the quote check`);
  }
  // A source already on file is checked in its stored copy before it is reused.
  const reuse = src.slice(src.indexOf("if (existing.data[0]?.storage_key) {"), src.indexOf("} else {", src.indexOf("if (existing.data[0]?.storage_key) {")));
  assert.ok(reuse.includes(".download(existing.data[0].storage_key)") && reuse.includes("quoteInPage(storedHtml, e.quote)"));
  assert.ok(reuse.includes("listItemFollows(storedHtml, e.quote"), "and the list item, where one is claimed");
  assert.equal((reuse.match(/continue;/g) ?? []).length, 3, "an unreadable copy, or one without the quote or the list item, refuses the entry");
  assert.ok(src.indexOf("quoteInPage(storedHtml, e.quote)") < src.indexOf('.from("cities").update('));
  // On the live page too, before anything else happens.
  assert.ok(src.indexOf("listItemFollows(html, e.quote") > verify && src.indexOf("listItemFollows(html, e.quote") < src.indexOf("if (!client) {"));
  assert.ok(!/\.from\("cities"\)\s*\.insert/.test(src) && !src.includes('.from("cities").upsert'));
  assert.ok(/const client = write\s*\?/.test(src) && src.includes(": null;"));
  assert.equal((src.match(/[^a-zA-Z]fetch\(/g) ?? []).length, 0, "pages are fetched only through fetchAllowed");
  const wf = readFileSync(".github/workflows/update-city-status-sources.yml", "utf8");
  assert.ok(wf.includes("default: false"), "the workflow starts as a dry run");
  const dry = wf.slice(wf.indexOf("- name: Dry run"), wf.indexOf("- name: Write"));
  assert.ok(!dry.includes("SUPABASE_SERVICE_ROLE_KEY"), "a dry run is never given the database key");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall city status tests passed");
