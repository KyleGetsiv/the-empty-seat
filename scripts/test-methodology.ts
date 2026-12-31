// Which methodology text is shown, and that the draft keeps the house rules.
// No database. Run: npx tsx scripts/test-methodology.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { editorText, ownerHasEdited, ownerTextOrDraft } from "@/lib/methodology";
import { COPY_DRAFTS, draftFor } from "@/lib/copy-drafts";
import { publisherGroup, publisherNote } from "@/lib/sources-page";
import { chipTypeLabel, figureCurrency, figureWithLabel, formatMetricValue, storedUnit } from "@/lib/earnings-mentions";
import { toMention } from "@/lib/earnings-types";
import { EXTRACTION_VERSION_ALL, WideExtractedMetricSchema } from "@/lib/extraction/schema";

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

test("the database text is shown only once the owner has edited it since the rebuild", () => {
  assert.equal(ownerHasEdited(null), false);
  assert.equal(ownerHasEdited({ markdown_body: "old Waymo text", updated_at: "2026-08-20T10:00:00+00:00" }), false);
  assert.equal(ownerHasEdited({ markdown_body: "old", updated_at: "2026-12-25T00:00:00+00:00" }), false, "exactly the rebuild date is not after it");
  assert.equal(ownerHasEdited({ markdown_body: "new text", updated_at: "2026-12-26T18:30:00.123+00:00" }), true);
  assert.equal(ownerHasEdited({ markdown_body: "new text", updated_at: "2026-12-25T16:00:00-08:00" }), true, "a time zone offset is read as a time, not as text");
  assert.equal(ownerHasEdited({ markdown_body: "   ", updated_at: "2027-01-01T00:00:00Z" }), false, "an emptied row falls back to the draft");
  assert.equal(ownerHasEdited({ markdown_body: "x", updated_at: "not a date" }), false);
  assert.equal(ownerHasEdited({ markdown_body: "x", updated_at: null }), false);
});

// The draft moved from the page file to lib/copy-drafts.ts (lane 22), so
// the admin editor can read it. The same four checks, on its new file.
test("the draft is marked as a placeholder, has no em dash, and no longer says old figures are marked", () => {
  const drafts = readFileSync("lib/copy-drafts.ts", "utf8");
  assert.ok(drafts.includes("// TODO: user to replace with final copy (edit via /admin/site-content/methodology_body)"));
  assert.ok(!drafts.includes("\u2014"), "no em dashes");
  // The sentence saying old figures are marked went with the marks (the owner, 2026-12-30, lane 71a).
  assert.ok(!drafts.includes("days old is marked"));
  assert.ok(!/\bWaymo-first\b|tracks Waymo\b/.test(drafts));
  const page = readFileSync("app/(public)/methodology/page.tsx", "utf8");
  assert.ok(page.includes("ownerTextOrDraft(row ?? null, COPY_DRAFTS.methodology_body)"));
});

// --- lane 22: the same rule for the other texts written before the rebuild ---

test("a text written before the rebuild gives way to the draft until the owner edits it", () => {
  assert.equal(ownerTextOrDraft(null, "draft"), "draft");
  assert.equal(ownerTextOrDraft({ markdown_body: "Waymo is the focus of this project today", updated_at: "2026-08-20T10:00:00Z" }, "draft"), "draft");
  assert.equal(ownerTextOrDraft({ markdown_body: "the owner's new text", updated_at: "2026-12-27T09:00:00Z" }, "draft"), "the owner's new text");
  assert.equal(ownerTextOrDraft({ markdown_body: "  ", updated_at: "2026-12-27T09:00:00Z" }, "draft"), "draft");
});

test("the Waymo page and the landscape page use that rule, and their drafts carry no stale claim", () => {
  const thesis = readFileSync("components/sections/Thesis.tsx", "utf8");
  assert.ok(thesis.includes("ownerTextOrDraft(content, COPY_DRAFTS.thesis_paragraphs)"));
  const landscape = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  for (const use of ["ownerTextOrDraft(intro, COPY_DRAFTS.landscape_intro)", "ownerTextOrDraft(regulatoryCopy, COPY_DRAFTS.landscape_regulatory)", "ownerTextOrDraft(china, COPY_DRAFTS.landscape_china)"]) assert.ok(landscape.includes(use), use);
  const drafts = readFileSync("lib/copy-drafts.ts", "utf8");
  assert.equal(drafts.split("// TODO: user to replace with final copy (edit via /admin/site-content/").length - 1, Object.keys(COPY_DRAFTS).length, "every draft is marked");
  for (const [name, src] of [["drafts", drafts], ["thesis", thesis], ["landscape", landscape], ["operations", readFileSync("components/sections/Operations.tsx", "utf8")], ["shell", readFileSync("components/sections/PageShell.tsx", "utf8")]] as const) {
    assert.ok(!src.includes("\u2014"), `${name}: no em dashes`);
    for (const stale of ["half a million paid riders", "eleven US metros", "focus of this project today", "A live look", "this spring", "When Nuro's first filing lands", "with Waymo, Alphabet, or any mentioned company"]) {
      assert.ok(!src.includes(stale), `${name}: "${stale}"`);
    }
  }
  for (const [key, text] of Object.entries(COPY_DRAFTS)) assert.ok(text.trim().length > 200, `${key} has a draft`);
});

test("the admin editor shows the draft the site is showing, so saving cannot put the old text back", () => {
  const old = { markdown_body: "Waymo carries half a million riders", updated_at: "2026-08-20T10:00:00Z" };
  // A row from before the rebuild, with a draft: the box holds the draft.
  assert.deepEqual(editorText(old, "the draft"), { text: "the draft", isDraft: true });
  // Once saved (edited after the rebuild) the box holds the owner's text.
  assert.deepEqual(editorText({ markdown_body: "mine", updated_at: "2026-12-27T09:00:00Z" }, "the draft"), { text: "mine", isDraft: false });
  // A key with no draft is edited as it always was.
  assert.deepEqual(editorText(old, null), { text: old.markdown_body, isDraft: false });
  assert.equal(draftFor("thesis_paragraphs"), COPY_DRAFTS.thesis_paragraphs);
  assert.equal(draftFor("landscape_methodology"), null);
  assert.equal(draftFor("toString"), null, "an inherited property is not a draft");
  // What the page shows and what the editor holds are the same text, for every key.
  for (const key of Object.keys(COPY_DRAFTS)) assert.equal(editorText(old, draftFor(key)).text, ownerTextOrDraft(old, draftFor(key)!), key);
  const admin = readFileSync("app/admin/(protected)/site-content/[key]/page.tsx", "utf8");
  assert.ok(admin.includes("const editor = row ? editorText(row, draft) : { text: draft as string, isDraft: true };") && admin.includes("const draft = draftFor(key);") && admin.includes("defaultValue={editor.text}"));
  assert.ok(!admin.includes("defaultValue={row.markdown_body}"));
  for (const path of ["/waymo", "/landscape", "/methodology"]) assert.ok(admin.includes(`revalidatePath("${path}")`), path);
});

test("a figure's unit is not said twice when the label is the same word", () => {
  assert.equal(figureWithLabel(3, "cities", "cities_count"), "3 cities");
  assert.equal(figureWithLabel(3, "Cities", "cities_count"), "3 cities");
  assert.equal(figureWithLabel(3, null, "cities_count"), "3 cities");
  assert.equal(figureWithLabel(2768, "vehicles", "fleet_size"), "2,768 vehicles fleet size");
  assert.equal(figureWithLabel(925000, "rides", "weekly_rides"), "925,000 weekly rides");
  assert.equal(figureWithLabel(372000000, "USD", "revenue_usd"), "$372,000,000 revenue");
  // "other" has no label to add when the unit already says what the number is.
  assert.equal(figureWithLabel(30, "cities", "other"), "30 cities");
  assert.equal(figureWithLabel(34000000, "kilometers (autonomous)", "other"), "34,000,000 kilometers (autonomous)");
  assert.equal(figureWithLabel(5, null, "other"), "5 figure");
  assert.equal(figureWithLabel(5000000000, "USD", "other"), "$5,000,000,000");
  const chip = readFileSync("components/earnings/MentionQuote.tsx", "utf8");
  assert.ok(chip.includes("figureWithLabel(mention.metricValue!, mention.metricUnit, mention.metricSlug!, mention.quoteText)"));
});

test("lane 31: a ride and a trip are one word, and the kind chip agrees with the figure", () => {
  assert.equal(figureWithLabel(20000, "rides", "cumulative_trips"), "20,000 cumulative trips");
  assert.equal(figureWithLabel(4000000, "passenger trips", "cumulative_trips"), "4,000,000 cumulative trips");
  assert.equal(figureWithLabel(925000, "paid rides", "weekly_rides"), "925,000 weekly rides");
  // Not a ride or a trip: the unit stays.
  assert.equal(figureWithLabel(21, "daily orders per vehicle", "weekly_rides"), "21 daily orders per vehicle weekly rides");
  assert.equal(figureWithLabel(2768, "vehicles", "fleet_size"), "2,768 vehicles fleet size");

  assert.equal(chipTypeLabel("revenue_reference", "operating_loss_usd"), "Operating loss");
  assert.equal(chipTypeLabel("operating_loss", "revenue_usd"), "Revenue");
  assert.equal(chipTypeLabel("other", "cumulative_trips"), "Rides");
  assert.equal(chipTypeLabel("other", "fleet_size"), "Fleet");
  // A type that says something the metric does not is kept.
  assert.equal(chipTypeLabel("forward_guidance", "fleet_size"), "Guidance");
  assert.equal(chipTypeLabel("strategic_commentary", "cities_count"), "Strategy");
  // No figure, or a figure that is none of the measures: the stored type.
  assert.equal(chipTypeLabel("revenue_reference", null), "Revenue");
  assert.equal(chipTypeLabel("other", "other"), "Other");
  assert.equal(chipTypeLabel("revenue_reference", "revenue_usd"), "Revenue");
  const chip = readFileSync("components/earnings/MentionQuote.tsx", "utf8");
  assert.ok(chip.includes("chipTypeLabel(mention.mentionType, hasMetric ? mention.metricSlug : null)"));
  assert.ok(readFileSync("components/earnings/TableReading.tsx", "utf8").includes("chipTypeLabel(mention.mentionType, mention.metricSlug)"));
});

test("the sources page lists one publisher under one heading", () => {
  assert.equal(publisherGroup("waymo.com"), "Waymo");
  assert.equal(publisherGroup("Waymo"), "Waymo");
  assert.equal(publisherGroup("Waymo Help"), "Waymo");
  for (const p of ["Pony AI (GlobeNewswire)", "Pony AI Inc. (Form 6-K, exhibit 99.1)", "Pony.ai (PR Newswire)", "Pony AI (release of November 18, 2026, as carried by Finviz)"]) assert.equal(publisherGroup(p), "Pony.ai", p);
  assert.equal(publisherGroup("Baidu, Inc. (PR Newswire release, Finviz copy)"), "Baidu");
  assert.equal(publisherGroup("WeRide Inc. (GlobeNewswire release, Finviz copy)"), "WeRide");
  assert.equal(publisherGroup("WeRide (release of February 6, 2026, as carried by Finviz)"), "WeRide");
  assert.equal(publisherGroup("nhtsa.gov"), "NHTSA");
  // Different publishers stay apart, and a name is otherwise left as typed.
  for (const p of ["SEC EDGAR", "TechCrunch", "Uber and WeRide", "KSNV News 3 Las Vegas", "California Public Utilities Commission", "The Motley Fool", "Built In"]) assert.equal(publisherGroup(p), p);
  // How the document reached us is kept, beside the entry.
  assert.equal(publisherNote("Baidu, Inc. (PR Newswire release, Finviz copy)"), "PR Newswire release, Finviz copy");
  assert.equal(publisherNote("Waymo"), null);
  const page = readFileSync("app/(public)/methodology/sources/page.tsx", "utf8");
  assert.ok(page.includes("publisherGroup(s.publisher)") && page.includes("publisherNote(s.publisher)"));
});

test("the methodology says one thing about community data, and gives the pointer other pages promise", () => {
  const m = COPY_DRAFTS.methodology_body;
  // The evidence section describes the tier; it must not read as if a
  // community figure is on the site while a later section says none is used.
  assert.ok(m.includes("A community estimate, where one is shown, is there for context") && m.includes("None is shown today."));
  assert.ok(!m.includes("A community estimate is displayed for context"));
  assert.ok(m.includes("are not used for any figure on this site"));
  // /waymo says twice that the methodology page has "a pointer to live
  // community-tracked data". It had none (found 2026-12-26).
  assert.ok(m.includes("[Robotaxi Tracker](https://robotaxitracker.com)"));
  for (const f of ["components/sections/Operations.tsx", "components/operations/QuarterlyTripsChart.tsx"]) assert.ok(readFileSync(f, "utf8").includes("community-tracked"), f);
  // The city page links the map and claims nothing of it.
  const city = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(city.includes("This page does not map where each operator runs within the city.") && city.includes("are not used for any figure here"));
});

// --- money figures are not all dollars ---------------------------------------

test("a money figure takes its currency from the stated unit, then from the quote, and never assumes dollars over the evidence", () => {
  // The live cases of 2026-12-26 (WeRide's Q3 2026 release).
  const rmb100 = "Record High Quarterly Robotaxi Revenue of Over RMB100 Million;";
  assert.equal(figureWithLabel(100000000, "RMB", "revenue_usd", rmb100), "RMB 100,000,000 revenue");
  assert.equal(figureWithLabel(100000000, "USD", "revenue_usd", rmb100), "RMB 100,000,000 revenue", "a unit of USD beside a quote that states only RMB is the measure's name, not a currency");
  assert.equal(figureWithLabel(100000000, null, "revenue_usd", rmb100), "RMB 100,000,000 revenue");
  assert.equal(figureWithLabel(321500000, "RMB", "revenue_usd", "This quarter, revenue grew by 88% to RMB321.5 million, gross margin reached 43%"), "RMB 321,500,000 revenue");
  // A share is not money and is not called revenue.
  const share = "Overseas markets now generate nearly half of our total revenue and more than 90% of our Robotaxi revenue.";
  assert.equal(figureWithLabel(90, "percent", "revenue_usd", share), "90%");
  assert.equal(figureWithLabel(90, "%", "revenue_usd", share), "90%");
  // Dollars stay dollars: Alphabet, and a quote that gives both.
  assert.equal(figureWithLabel(372000000, "USD", "revenue_usd", "[Quarter Ended September 30, 2025 2026] Other Bets 344 372"), "$372,000,000 revenue");
  assert.equal(figureWithLabel(372000000, null, "revenue_usd", "Other Bets revenues were $372 million"), "$372,000,000 revenue");
  assert.equal(figureWithLabel(17700000, "USD", "capex_usd", "Capital expenditures were US$17.7 million (RMB118.7 million) in the third quarter of 2026"), "$17,700,000 capital expenditure");
  // A table headed in both currencies with no unit on the figure: no sign.
  assert.equal(formatMetricValue(99539000, null, "revenue_usd", "[Three Months Ended September 30, 2025 2026 2026 RMB RMB US$ | Revenue:] Revenue 170,983 321,543 45,166"), "99,539,000");
  // No unit and both currencies in a sentence, with a bare dollar sign: undecided, no sign, never relabelled.
  const both = "Capital expenditures were $17.7 million (RMB118.7 million).";
  assert.equal(figureCurrency(null, both), "ambiguous");
  assert.equal(formatMetricValue(17700000, null, "capex_usd", both), "17,700,000");
  assert.equal(figureCurrency(null, "Capital expenditures were US$17.7 million (RMB118.7 million)."), "ambiguous");
  assert.equal(figureCurrency("USD", both), "usd", "a stated unit still decides");
  assert.equal(figureCurrency(null, "revenue of RMB321.5 million"), "rmb");
  assert.equal(figureCurrency(null, "revenue of RMB$321.5 million"), "rmb", "a dollar sign inside an RMB prefix is not dollars");
  // Dollars however the unit is dressed (Alphabet's table readings), and a loss with its sign in front.
  for (const unit of ["USD (millions)", "USD millions", "US$ in thousands", "US dollars", "$", "usd"]) assert.equal(formatMetricValue(370000000, unit, "revenue_usd", "Other Bets 400 370"), "$370,000,000", unit);
  assert.equal(figureCurrency("used cars", null), "other", "a unit that merely starts with the letters is not dollars");
  assert.equal(formatMetricValue(-863000000, "USD", "operating_loss_usd", "Operating income (loss) (863)"), "-$863,000,000");
  assert.equal(formatMetricValue(-5, "RMB", "operating_loss_usd", "x"), "-RMB 5");
  assert.equal(figureCurrency(null, null), "unstated");
  assert.equal(figureCurrency("HKD", "x"), "other");
  assert.equal(formatMetricValue(5, "HKD", "revenue_usd", "x"), "5 HKD");
  // A measure that is not money is untouched by any of this.
  assert.equal(formatMetricValue(2768, "vehicles", "fleet_size", "RMB"), "2,768 vehicles");
  for (const file of ["components/earnings/MentionQuote.tsx", "components/earnings/TableReading.tsx", "components/earnings/DisclosurePosture.tsx", "lib/earnings-card.ts"]) {
    assert.ok(/(?:formatMetricValue|figureWithLabel)\([^)]*quoteText\)/.test(readFileSync(file, "utf8")), `${file} passes the quote`);
  }
});

test("a reading that records its currency is displayed in it, and one that does not falls back as before", () => {
  assert.equal(storedUnit("RMB million", "CNY"), "RMB");
  assert.equal(storedUnit("USD", "USD"), "USD");
  assert.equal(storedUnit(null, "hkd"), "HKD");
  assert.equal(storedUnit("vehicles", null), "vehicles");
  assert.equal(storedUnit("vehicles", undefined), "vehicles");
  assert.equal(storedUnit(null, ""), null);
  assert.equal(storedUnit("USD", "dollars"), "USD", "anything but a three-letter code is ignored");
  // Through to the page: the stored code decides even where the unit and the quote say nothing.
  assert.equal(figureWithLabel(99539000, storedUnit(null, "CNY"), "revenue_usd", "Revenue 170,983 321,543 45,166"), "RMB 99,539,000 revenue");
  assert.equal(figureWithLabel(45166000, storedUnit(null, "USD"), "revenue_usd", "[RMB RMB US$] Revenue 170,983 321,543 45,166"), "$45,166,000 revenue");
  const m = toMention({ id: "1", mention_type: "revenue", quote_text: "Revenue was RMB321.5 million.", confidence: "high", extracted_metric: { metric: "revenue_usd", value: 321500000, unit: null, currency: "CNY" } });
  assert.equal(m.metricUnit, "RMB");
  assert.equal(toMention({ id: "2", mention_type: "fleet_size", quote_text: "A fleet of 2,768 vehicles.", confidence: "high", extracted_metric: { metric: "fleet_size", value: 2768, unit: "vehicles" } }).metricUnit, "vehicles");
  // The schema: a three-letter code or null, optional so older readings still validate.
  const base = { metric: "revenue_usd", value: 1, unit: null, period: null, scope: "operator", achieved: true, coverage: "whole_service" };
  const ok = (extra: object) => WideExtractedMetricSchema.safeParse({ ...base, ...extra }).success;
  assert.equal(ok({}), true, "a reading with no currency still validates");
  assert.equal(ok({ currency: "CNY" }), true);
  assert.equal(ok({ currency: null }), true);
  assert.equal(ok({ currency: "RMB100" }), false);
  assert.equal(ok({ currency: "usd" }), false);
  assert.equal(EXTRACTION_VERSION_ALL, 6);
  assert.ok(readFileSync("lib/extraction/extract.ts", "utf8").includes("also set currency to the ISO code of the currency the passage states for that number"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall methodology tests passed");
