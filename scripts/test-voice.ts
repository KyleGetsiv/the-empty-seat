// The voice guide's mechanical rules, the wording they are held to, and the
// first sentences computed from data. No database.
// Run: npx tsx scripts/test-voice.ts
// Guide: plans/voice.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangelogBody, logYoungerThan, recentKinds } from "@/components/changelog/ChangelogBody";
import { fleetLead } from "@/components/fleet/FleetView";
import { LinkedSentence } from "@/components/ui/LinkedSentence";
import { visibleText } from "@/lib/checks/live-site";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { summarizeCorpus } from "@/lib/earnings-public";
import { PRESENCE_COPY, noPassagesNote, type PublicEarningsEvent } from "@/lib/earnings-types";
import { fleetCounts, type FleetRow } from "@/lib/fleet-page";
import { glossary } from "@/lib/glossary";
import { EARNINGS_INTRO_DRAFT, EARNINGS_METHOD_DRAFT, PAGE_COPY, allPageCopy } from "@/lib/page-copy";
import type { Scoreboard } from "@/lib/scoreboard";
import { capital, changelogTakeaway, citiesTakeaway, countWord, dataTakeaway, earningsTakeaway, fleetTakeaway, nameList, scoreboardTakeaway } from "@/lib/takeaways";
import { TX_EXPLAIN, TX_SHORT } from "@/lib/texas-authorized";
import { LIMITS, UNUSED_WORDS, plain, sentences, voiceProblems, words, type CopyKind } from "@/lib/voice";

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

const clean = (text: string, kind: CopyKind, where: string) => assert.deepEqual(voiceProblems(text, kind), [], `${where}: ${text}`);
const flags = (text: string, kind: CopyKind, re: RegExp) => assert.ok(voiceProblems(text, kind).some((p) => re.test(p)), `not flagged: ${text} -> ${JSON.stringify(voiceProblems(text, kind))}`);

test("1. the checker catches each rule it claims to, and passes plain sentences", () => {
  clean("Waymo One leads three of four measures.", "takeaway", "plain");
  clean("Authorized, not in service. The count is not a fleet size.", "line", "a label that prevents a misreading is allowed");
  clean("Zoox may carry passengers but not charge them.", "long", "permission");
  clean("Figures from the US and from May 2026 are listed.", "line", "the country and the month are not a speaker or a hedge");
  clean("It powers the Jaguar I-PACE fleet in the U.S. today.", "line", "a car's name is not a speaker");
  // A speaker.
  flags("We read every filing.", "line", /speaker/);
  flags("Here is what I found.", "line", /speaker/);
  flags("It is our best estimate.", "line", /speaker/);
  // Emphasis and hedging.
  for (const w of UNUSED_WORDS) flags(`The fleet is ${w} large.`, "line", /uses "/);
  // The reversal, in the shapes it takes.
  flags("The field is no longer a one-company story, but it is still lopsided.", "long", /reversal/);
  flags("This is not a fleet size, it is a count of permits.", "long", /reversal/);
  flags("Silence is a fact about disclosure, not about the business, but about what a company chose to say.", "long", /reversal/);
  flags("The cars are not tested but sold.", "long", /reversal/);
  // Punctuation and questions.
  flags("Waymo leads \u2014 by a lot.", "line", /dash/);
  flags("Pages 3\u20135 are listed.", "line", /dash/);
  flags("Who is ahead?", "line", /question/);
  flags("Figures: TODO.", "line", /placeholder/);
  // Length.
  const long = `${Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ")}.`;
  flags(long, "long", /a sentence is 30 words/);
  flags("One. Two. Three. Four.", "takeaway", /4 sentences/);
  flags(`${Array.from({ length: 21 }, () => "ab").join(" ")}. ${Array.from({ length: 21 }, () => "cd").join(" ")}.`, "takeaway", /42 words/);
  flags("Fleet size as each operator states it today", "heading", /heading is 8 words/);
  flags("x".repeat(161), "description", /161 characters/);
});

test("2. counting words and sentences ignores markup and does not split inside a number", () => {
  assert.equal(words("**Company.** The [scoreboard](/) has 4 rows."), 6);
  assert.equal(plain("## The scoreboard\n\n- **Press.** A report."), "The scoreboard Press. A report.");
  assert.deepEqual(sentences("## The scoreboard\n\nSix operators are compared.\n\n- **Press.** A report.\n- **Company.** A filing."), ["The scoreboard", "Six operators are compared.", "Press.", "A report.", "Company.", "A filing."]);
  // A soft wrap inside a paragraph or a list item does not end a sentence,
  // so wrapping a long sentence does not get it past the limit.
  const thirty = Array.from({ length: 30 }, (_, i) => `word${i}`);
  const wrapped = `${thirty.slice(0, 15).join(" ")}\n${thirty.slice(15).join(" ")}.`;
  assert.equal(sentences(wrapped).length, 1);
  assert.ok(voiceProblems(wrapped, "long").some((p) => p.includes("a sentence is 30 words")));
  assert.ok(voiceProblems(`- ${thirty.slice(0, 15).join(" ")}\n  ${thirty.slice(15).join(" ")}.`, "long").some((p) => p.includes("a sentence is 30 words")));
  assert.deepEqual(sentences("One line\nwraps here. Two.\n\nThree."), ["One line wraps here.", "Two.", "Three."]);
  assert.deepEqual(sentences("## Heading\nBody starts here."), ["Heading", "Body starts here."]);
  assert.deepEqual(sentences("Revenue rose 171.5% in the quarter. It fell after."), ["Revenue rose 171.5% in the quarter.", "It fell after."]);
  assert.deepEqual(sentences('It is marked "old". Three are.'), ['It is marked "old".', "Three are."]);
  assert.equal(sentences("One sentence, no more").length, 1);
});

test("3. every fixed piece of page wording passes, by its kind", () => {
  const all = allPageCopy();
  assert.ok(all.length >= 20);
  for (const { where, text } of all) {
    const kind: CopyKind = where.endsWith(".heading") ? "heading" : where.endsWith(".description") ? "description" : "line";
    clean(text, kind, where);
  }
  // The long drafts the owner can replace are held to the sentence limit and
  // the word rules.
  for (const [key, text] of Object.entries(COPY_DRAFTS)) clean(text, "long", key);
  clean(EARNINGS_INTRO_DRAFT, "long", "earnings intro draft");
  clean(EARNINGS_METHOD_DRAFT, "long", "earnings method draft");
  for (const [key, text] of Object.entries(PRESENCE_COPY)) clean(text, "line", `document state ${key}`);
  // The provenance line names Waymo only for the reading that searched only
  // for Waymo.
  assert.equal(noPassagesNote(1), "no Waymo or Other Bets passages found in the document");
  for (const v of [2, 5, 6, null]) assert.equal(noPassagesNote(v), "no passage in the document matched the search");
  assert.ok(readFileSync("app/(public)/earnings/[slug]/page.tsx", "utf8").includes("? noPassagesNote(event.extractionVersion)"));
  // What the drafts say about how things are published matches the rule in
  // force: verified quotes by rule, figures when two models agree. Nothing
  // here claims a person checked every quote.
  for (const text of [EARNINGS_INTRO_DRAFT, EARNINGS_METHOD_DRAFT, COPY_DRAFTS.methodology_body, ...Object.values(PRESENCE_COPY)]) {
    assert.ok(!/by hand, one at a time|checked again by a human|until a human has checked/.test(text), text.slice(0, 60));
  }
  assert.ok(COPY_DRAFTS.methodology_body.includes("Texas Department of Motor Vehicles") && !COPY_DRAFTS.methodology_body.includes("are not shown on the comparison pages yet"));
  // Glossary tooltips: the same rules, one entry at a time.
  for (const [key, entry] of Object.entries(glossary)) {
    clean(entry.shortDefinition, "long", `glossary ${key} (short)`);
    if (entry.longDefinition) clean(entry.longDefinition, "long", `glossary ${key} (long)`);
  }
  // The Texas caveat and the small print that travels with it.
  clean(TX_EXPLAIN, "long", "TX_EXPLAIN");
  clean(TX_SHORT, "line", "TX_SHORT");
  // The file says its wording is a draft, so the owner can find it.
  assert.ok(readFileSync("lib/page-copy.ts", "utf8").includes("TODO: user to replace with final copy"));
});

const col = (slug: string, name: string, rowsLed: number, disclosedCount: number) => ({ slug, name, rowsLed, disclosedCount, isOverallLeader: false });
const board = (...columns: ReturnType<typeof col>[]): Scoreboard => ({ rows: [], columns });

test("4. the homepage's first sentences say who leads and who discloses, from the table alone", () => {
  // The board as it stood on 2026-12-27.
  assert.equal(
    scoreboardTakeaway(board(col("w", "Waymo One", 3, 4), col("b", "Baidu Apollo Go", 1, 2), col("p", "Pony.ai", 0, 1), col("t", "Tesla Robotaxi", 0, 1), col("wr", "WeRide", 0, 1), col("z", "Zoox", 0, 0))),
    "Waymo One leads three of four measures and is the only operator that discloses all four. Four of the other five disclose one or none.",
  );
  // It follows the data: a second full discloser, a tie, nobody ranked, nobody at all.
  assert.equal(scoreboardTakeaway(board(col("w", "Waymo One", 2, 4), col("b", "Baidu", 1, 4), col("p", "Pony.ai", 1, 2))), "Waymo One leads two of four measures and is one of two operators that disclose all four.");
  assert.equal(scoreboardTakeaway(board(col("w", "Waymo One", 2, 4), col("b", "Baidu", 2, 4), col("p", "Pony.ai", 0, 3))), "Waymo One and Baidu each lead two of four measures. Two operators disclose all four.");
  assert.equal(scoreboardTakeaway(board(col("w", "Waymo One", 4, 3), col("b", "Baidu", 0, 0), col("p", "Pony.ai", 0, 1))), "Waymo One leads all four measures. No operator discloses all four. Both others disclose one or none.");
  assert.equal(scoreboardTakeaway(board(col("w", "Waymo One", 1, 3), col("b", "Baidu", 0, 2), col("p", "Pony.ai", 0, 3), col("t", "Tesla", 0, 1))), "Waymo One leads one of four measures. No operator discloses all four. One of the other three discloses one or none.");
  assert.equal(scoreboardTakeaway(board(col("w", "Waymo One", 0, 0))), "No measure has a figure that can be ranked. No operator discloses all four.");
  assert.equal(scoreboardTakeaway(board()), "No operator has a figure on file.");
  // A different leader is named: nothing here knows the name Waymo.
  assert.ok(scoreboardTakeaway(board(col("t", "Tesla Robotaxi", 3, 4), col("w", "Waymo One", 1, 2))).startsWith("Tesla Robotaxi leads three of four measures and is the only operator"));
  assert.ok(!readFileSync("lib/takeaways.ts", "utf8").match(/Waymo|Tesla|Zoox|Baidu/), "no operator's name is written into the sentences");
});

test("5. the fleet, cities, earnings, changelog and data sentences follow their data", () => {
  const lead = { name: "Waymo One", value: 7000, shown: "7,000+", dated: "as of Dec 22, 2026", source: "company" as const };
  // A regulator's count is not put in the company's mouth.
  assert.ok(fleetTakeaway({ ...lead, source: "regulator" }, { ranked: 1, pressOnly: 0, communityOnly: 0, silent: 0 }).startsWith("Among company and regulator figures, Waymo One's fleet is the largest: 7,000+ vehicles (regulator, as of Dec 22, 2026)."));
  const headed = (tier: string) => fleetLead([{ name: "Zoox", ranked: true, headline: { tier, value: 85, asOf: "2026-12-14", dated: true, note: null } } as unknown as FleetRow]);
  assert.equal(headed("regulatory")?.source, "regulator");
  assert.equal(headed("company_disclosed")?.source, "company");
  assert.equal(fleetTakeaway(lead, { ranked: 3, pressOnly: 1, communityOnly: 0, silent: 2 }), "Among company and regulator figures, Waymo One's fleet is the largest: 7,000+ vehicles (company, as of Dec 22, 2026). Of six operators, three have such a figure, one only a press figure and two none.");
  assert.equal(fleetTakeaway(lead, { ranked: 6, pressOnly: 0, communityOnly: 0, silent: 0 }), "Among company and regulator figures, Waymo One's fleet is the largest: 7,000+ vehicles (company, as of Dec 22, 2026). All six operators have a company or regulator figure.");
  assert.equal(fleetTakeaway(null, { ranked: 0, pressOnly: 1, communityOnly: 0, silent: 5 }), "No operator has a fleet figure from the company or a regulator. Of six operators, one has only a press figure and five none.");
  assert.equal(fleetTakeaway(null, { ranked: 0, pressOnly: 0, communityOnly: 0, silent: 6 }), "No operator has disclosed a fleet size.");
  assert.equal(fleetTakeaway(null, { ranked: 0, pressOnly: 0, communityOnly: 0, silent: 0 }), "No operator has a fleet figure from the company or a regulator.");
  // A community estimate is never called a press figure.
  assert.equal(fleetTakeaway(lead, { ranked: 2, pressOnly: 1, communityOnly: 2, silent: 1 }), "Among company and regulator figures, Waymo One's fleet is the largest: 7,000+ vehicles (company, as of Dec 22, 2026). Of six operators, two have such a figure, one only a press figure, two only a community estimate and one none.");
  assert.equal(fleetTakeaway(lead, { ranked: 1, pressOnly: 0, communityOnly: 1, silent: 0 }), "Among company and regulator figures, Waymo One's fleet is the largest: 7,000+ vehicles (company, as of Dec 22, 2026). Of two operators, one has such a figure and one only a community estimate.");
  // A larger press or community figure on the same page does not make the
  // sentence false: it names the group it is the largest among.
  const mixedRows = [
    { name: "Waymo One", ranked: true, headline: { tier: "company_disclosed", value: 7000, asOf: "2026-12-22", dated: true, note: null } },
    { name: "Tesla Robotaxi", ranked: false, headline: { tier: "press_reported", value: 9000, asOf: "2026-10-10", dated: true, note: null } },
    { name: "Zoox", ranked: false, headline: { tier: "community_tracked", value: 50000, asOf: "2026-10-10", dated: true, note: null } },
  ] as unknown as FleetRow[];
  const mixed = fleetTakeaway(fleetLead(mixedRows), fleetCounts(mixedRows));
  assert.ok(mixed.startsWith("Among company and regulator figures, Waymo One's fleet is the largest: 7,000"), mixed);
  assert.ok(mixed.endsWith("Of three operators, one has such a figure, one only a press figure and one only a community estimate."), mixed);
  assert.ok(!/largest fleet on file|has the largest fleet/.test(mixed));
  const fleetRow = (tier: string | null, ranked: boolean) => ({ ranked, headline: tier === null ? null : { tier } }) as unknown as FleetRow;
  assert.deepEqual(
    fleetCounts([fleetRow("company_disclosed", true), fleetRow("regulatory", true), fleetRow("press_reported", false), fleetRow("community_tracked", false), fleetRow("community_tracked", false), fleetRow(null, false)]),
    { ranked: 2, pressOnly: 1, communityOnly: 2, silent: 1 },
  );

  const city = (name: string, carrying: number) => ({ name, carrying });
  assert.equal(citiesTakeaway([city("Austin", 3), city("Phoenix", 2), city("Dallas", 1)]), "Austin has the most: three operators confirmed as carrying public riders.");
  assert.equal(citiesTakeaway([city("Austin", 2), city("Phoenix", 2), city("Dallas", 1)]), "Austin and Phoenix each have two operators confirmed as carrying public riders, the most of any city.");
  assert.equal(citiesTakeaway([city("A", 2), city("B", 2), city("C", 2)]), "Three cities each have two operators confirmed as carrying public riders, the most of any city.");
  assert.equal(citiesTakeaway([city("A", 1), city("B", 1), city("C", 1), city("D", 1), city("E", 0)]), "Four cities each have one operator confirmed as carrying public riders, the most of any city.");
  assert.equal(citiesTakeaway([city("Austin", 0)]), "No city has an operator confirmed as carrying public riders.");
  assert.equal(citiesTakeaway([]), "No cities are on record yet.");

  const corpus = (documentsWithMentions: number, approvedMentions: number, noRelevantPassages: number, nothingPublished: number, awaitingReview: number) => ({
    documents: documentsWithMentions + noRelevantPassages + nothingPublished + awaitingReview, documentsWithMentions, approvedMentions, noRelevantPassages, nothingPublished, awaitingReview,
  });
  assert.equal(earningsTakeaway(corpus(41, 443, 27, 2, 0)), "41 of 70 documents hold 443 published statements about robotaxis. 27 have no passage that matched the search; two were read and have nothing published.");
  assert.equal(earningsTakeaway(corpus(41, 443, 27, 1, 1)), "41 of 70 documents hold 443 published statements about robotaxis. 27 have no passage that matched the search; one was read and has nothing published; one has not been read yet.");
  assert.equal(earningsTakeaway(corpus(3, 5, 0, 0, 0)), "All 3 documents on file hold 5 published statements about robotaxis.");
  // The two cases the review named. One unread document is not "all say
  // something", and a document whose quotes were turned down is not silent.
  assert.equal(earningsTakeaway(corpus(0, 0, 0, 0, 1)), "No document on file has a published statement about robotaxis. One has not been read yet.");
  assert.equal(earningsTakeaway(corpus(1, 2, 0, 1, 0)), "1 of 2 documents holds 2 published statements about robotaxis. One was read and has nothing published.");
  assert.ok(!earningsTakeaway(corpus(1, 2, 0, 1, 0)).includes("no passage"));
  // No sentence here says a document "says nothing": a search that found no
  // match is all that is known.
  assert.ok(!/say(s)? nothing|silent/.test(earningsTakeaway(corpus(41, 443, 27, 2, 3)) + PAGE_COPY.earnings.read));
  assert.equal(earningsTakeaway(corpus(1, 1, 0, 0, 0)), "The one document on file holds 1 published statement about robotaxis.");
  assert.equal(earningsTakeaway(corpus(0, 0, 0, 0, 0)), "No documents are on file yet.");
  // The counts come from each document's own state, with nothing left over.
  const ev = (presence: string, mentions: number) => ({ presence, mentions: Array(mentions).fill({ promoted: false }), eventDate: "2026-01-01", extractionModel: null }) as unknown as PublicEarningsEvent;
  const stats = summarizeCorpus([ev("has_mentions", 3), ev("no_relevant_passages", 0), ev("no_approved_mentions", 0), ev("awaiting_review", 0), ev("awaiting_review", 0)]);
  assert.deepEqual([stats.documents, stats.documentsWithMentions, stats.noRelevantPassages, stats.nothingPublished, stats.awaitingReview], [5, 1, 1, 1, 2]);
  assert.equal(earningsTakeaway(stats), "1 of 5 documents holds 3 published statements about robotaxis. One has no passage that matched the search; one was read and has nothing published; two have not been read yet.");

  assert.equal(changelogTakeaway(Array(24).fill("New"), 30), "24 changes logged in the last 30 days: 24 new. None is a correction.");
  // A log younger than the window says so and does not speak for days it did not exist.
  assert.equal(changelogTakeaway(Array(24).fill("New"), 30, true), "24 changes logged since the log began: 24 new. None is a correction.");
  assert.equal(changelogTakeaway([], 30, true), "No change has been logged since the log began.");
  assert.equal(logYoungerThan("2026-12-28"), true);
  assert.equal(logYoungerThan("2027-01-26"), true);
  assert.equal(logYoungerThan("2027-01-27"), false);
  assert.equal(changelogTakeaway(["New", "New", "Correction", "Update", "Removed"], 30), "Five changes logged in the last 30 days: two new, one updated, one corrected, one removed.");
  assert.equal(changelogTakeaway(["Correction"], 30), "One change logged in the last 30 days: one corrected.");
  assert.equal(changelogTakeaway([], 30), "No change has been logged in the last 30 days.");

  const rows = [...Array(9).fill({ status: "figure" }), ...Array(14).fill({ status: "not disclosed" }), { status: "partial" }, { status: "authorized" }];
  assert.equal(dataTakeaway(rows, 6), "The scoreboard as two files: six operators, nine figures and 14 cells marked not disclosed. Each figure has its date, who stated it and a link to the source.");

  assert.equal(countWord(0), "no");
  assert.equal(countWord(10), "ten");
  assert.equal(countWord(11), "11");
  assert.equal(countWord(2500), "2,500");
  assert.equal(nameList(["A", "B", "C"]), "A, B and C");
  assert.equal(capital("three"), "Three");
});

test("6. across a grid of inputs, every computed sentence stays inside the rules and the budget", () => {
  let checked = 0;
  const names = ["Waymo One", "Baidu Apollo Go", "Pony.ai", "Tesla Robotaxi", "WeRide", "Zoox"];
  for (let seed = 0; seed < 400; seed++) {
    const n = 1 + (seed % 6);
    const columns = names.slice(0, n).map((name, i) => col(`s${i}`, name, (seed >> i) % 5 === 0 ? 0 : ((seed + i * 3) % 5), (seed * (i + 2) + i) % 5));
    clean(scoreboardTakeaway(board(...columns)), "takeaway", `board ${seed}`);
    checked++;
  }
  for (let ranked = 0; ranked <= 6; ranked++) {
    for (let pressOnly = 0; ranked + pressOnly <= 6; pressOnly++) {
      for (let communityOnly = 0; ranked + pressOnly + communityOnly <= 6; communityOnly++) {
        const silent = 6 - ranked - pressOnly - communityOnly;
        const lead = ranked > 0 ? { name: "Baidu Apollo Go", value: 242334, shown: "242,334+", dated: "recorded Aug 15, 2026", source: (pressOnly % 2 === 0 ? "company" : "regulator") as "company" | "regulator" } : null;
        clean(fleetTakeaway(lead, { ranked, pressOnly, communityOnly, silent }), "takeaway", `fleet ${ranked}/${pressOnly}/${communityOnly}/${silent}`);
        checked++;
      }
    }
  }
  for (let top = 1; top <= 6; top++) {
    for (const most of [0, 1, 2, 5]) {
      clean(citiesTakeaway(Array.from({ length: top + 2 }, (_, i) => ({ name: `San Francisco Bay Area ${i}`, carrying: i < top ? most : 0 }))), "takeaway", `cities ${top}/${most}`);
      checked++;
    }
  }
  for (const withQuotes of [0, 1, 41, 1200]) for (const none of [0, 1, 27, 900]) for (const unpublished of [0, 1, 12]) for (const unread of [0, 1, 30]) {
    clean(earningsTakeaway({ documents: withQuotes + none + unpublished + unread, documentsWithMentions: withQuotes, approvedMentions: withQuotes * 11, noRelevantPassages: none, nothingPublished: unpublished, awaitingReview: unread }), "takeaway", `earnings ${withQuotes}/${none}/${unpublished}/${unread}`);
    checked++;
  }
  const kinds = ["New", "Update", "Correction", "Removed"];
  for (let mask = 0; mask < 81; mask++) {
    const list = kinds.flatMap((k, i) => Array(Math.floor(mask / 3 ** i) % 3).fill(k));
    clean(changelogTakeaway(list, 30, mask % 2 === 0), "takeaway", `changelog ${mask}`);
    checked++;
  }
  clean(dataTakeaway(Array(25).fill({ status: "figure" }), 6), "takeaway", "data");
  assert.ok(checked > 500);
  assert.ok(LIMITS.takeaway.words <= 40 && LIMITS.sentenceWords <= 28, "the budgets were not loosened to pass");
});

test("7. each page renders its computed sentence first, from the same data as its table", () => {
  const uses = (file: string, ...needles: string[]) => {
    const src = readFileSync(file, "utf8");
    for (const n of needles) assert.ok(src.includes(n), `${file} lacks ${n}`);
  };
  uses("components/scoreboard/WhoIsAhead.tsx", "{scoreboardTakeaway(data)}", "<Scoreboard\n          data={data}");
  // The line under the scoreboard heading that explained bold and the missing blended score was removed (the owner, 2026-12-29, lane 70b).
  assert.ok(!readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8").includes("PAGE_COPY.home.read"));
  uses("components/fleet/FleetView.tsx", "{fleetTakeaway(fleetLead(rows), fleetCounts(rows))}", "{PAGE_COPY.fleet.read}");
  uses("components/cities/CityViews.tsx", "{citiesTakeaway(all)}", "{PAGE_COPY.cities.read}");
  uses("app/(public)/earnings/page.tsx", "{earningsTakeaway(stats)}", "const stats = summarizeCorpus(events);");
  uses("components/data/DataPageBody.tsx", "{dataTakeaway(rows, operators)}");
  uses("components/changelog/ChangelogBody.tsx", "changelogTakeaway(recentKinds(days, today), CHANGED_WITHIN_DAYS, logYoungerThan(today))");
  uses("app/(public)/deep-dives/page.tsx", "{PAGE_COPY.deepDives.intro}");
  // The old openings are gone.
  for (const [file, old] of [
    ["components/scoreboard/WhoIsAhead.tsx", "Six robotaxi operators on four measures"],
    ["components/fleet/FleetView.tsx", "One number per operator hides"],
    ["components/cities/CityViews.tsx", "Cities ranked by how many operators"],
    ["app/(public)/earnings/page.tsx", "quote by quote, silence by silence"],
    ["components/changelog/ChangelogBody.tsx", "not by hand"],
  ] as const) assert.ok(!readFileSync(file, "utf8").includes(old), `${file} still holds: ${old}`);
});

test("8. the changelog counts only the window, says nothing when the page is cut short, and still passes the site check", () => {
  const entry = (id: string, kind: "New" | "Correction") => ({ id, kind, who: "Waymo One", whoHref: null, what: "Fleet size", whatHref: null, from: null, to: "7,000", asOf: "Dec 22, 2026", tier: "company", sourceUrl: "https://waymo.test/x" });
  const days = [
    { date: "2027-01-20", entries: [entry("a", "New"), entry("b", "Correction")] },
    { date: "2026-12-28", entries: [entry("c", "New")] },
    { date: "2026-11-01", entries: [entry("d", "New")] },
  ];
  assert.deepEqual(recentKinds(days, "2027-01-25"), ["New", "Correction", "New"]);
  assert.deepEqual(recentKinds(days, "2027-03-01"), []);
  // A day after "today" (clock skew) is not counted.
  assert.deepEqual(recentKinds(days, "2027-01-19"), ["New"]);
  const html = renderToStaticMarkup(createElement(ChangelogBody, { days, truncated: false, today: "2027-01-25" }));
  const text = visibleText(html);
  assert.ok(text.includes("Three changes logged since the log began: two new, one corrected."));
  const later = [{ date: "2027-03-20", entries: [entry("e", "New")] }, ...days];
  assert.ok(visibleText(renderToStaticMarkup(createElement(ChangelogBody, { days: later, truncated: false, today: "2027-03-25" }))).includes("One change logged in the last 30 days: one new."));
  // The line under the heading that explained the log was removed (the owner, 2026-12-29, lane 70b); the computed sentence still comes before the small print.
  assert.ok(text.indexOf("Three changes") >= 0 && text.indexOf("Three changes") < text.indexOf(PAGE_COPY.changelog.limits));
  assert.ok(text.includes("The log began on December 28, 2026."));
  const cut = visibleText(renderToStaticMarkup(createElement(ChangelogBody, { days, truncated: true, today: "2027-01-25" })));
  assert.ok(!cut.includes("changes logged"), "no count when older entries are not on the page");
  const empty = visibleText(renderToStaticMarkup(createElement(ChangelogBody, { days: [], truncated: false })));
  assert.ok(!empty.includes("has been logged") && !empty.includes("changes logged") && empty.includes("No changes have been recorded since the log began."), "an empty log says so once");
  assert.ok(readFileSync("app/(public)/changelog/page.tsx", "utf8").includes("today={new Date().toISOString().slice(0, 10)}"));
});

test("9. a linked sentence keeps its words and links the phrase it is given", () => {
  // The homepage's two linked sentences were removed (the owner, 2026-12-29, lane 70c); the Waymo page's is the one in use.
  const sentence = PAGE_COPY.waymoFinancials.fromWaymo;
  const html = renderToStaticMarkup(createElement(LinkedSentence, { text: sentence, phrase: "financials page", href: "/waymo/financials" }));
  assert.equal(visibleText(html).replace(/\s+/g, " ").replace(/ ([.,])/g, "$1"), sentence);
  assert.ok(html.includes('<a class="underline underline-offset-2 hover:text-accent" href="/waymo/financials">financials page</a>'));
  // Every phrase a page links is in the sentence it links it in.
  assert.ok(sentence.includes("financials page"));
  const traj = readFileSync("components/sections/NationalTrajectory.tsx", "utf8");
  assert.ok(traj.includes('text={PAGE_COPY.waymoFinancials.fromWaymo} phrase="financials page" href="/waymo/financials"'));
  // A phrase that is not there shows the sentence unlinked, never a broken one.
  assert.equal(renderToStaticMarkup(createElement(LinkedSentence, { text: "No link here.", phrase: "absent", href: "/x" })), "No link here.");
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall voice tests passed");
