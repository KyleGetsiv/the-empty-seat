// scripts/test-earnings-subjects.ts
// Who a public earnings mention is about
// (plans/lane-3-earnings-eight-companies.md, part A2). No database.
// Run with: npx tsx scripts/test-earnings-subjects.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { isMixedSubject, joinNames, subjectsOf, toMention } from "@/lib/earnings-types";
import { cardHeadline } from "@/lib/earnings-card";
import type { PublicEarningsEvent, PublicMention } from "@/lib/earnings-types";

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

const row = (over: Record<string, unknown> = {}) => ({
  id: "m",
  mention_type: "strategic_commentary",
  quote_text: "q",
  speaker: null,
  confidence: "high",
  kyle_annotation: null,
  extracted_metric: null,
  disclosed_metric_id: null,
  page_or_timestamp: null,
  ...over,
});
const about = (subjectName: string | null): Pick<PublicMention, "subjectName"> => ({ subjectName });

test("a mention with its own subject is about that subject, whatever the event's is", () => {
  assert.equal(toMention(row({ subject: { display_name: "Tesla" } }), "Waymo").subjectName, "Tesla");
});

test("a mention with no subject of its own falls back to the event's subject", () => {
  assert.equal(toMention(row({ subject: null }), "Waymo").subjectName, "Waymo");
  assert.equal(toMention(row(), "Waymo").subjectName, "Waymo");
});

test("with neither, the subject is null, never a guessed company", () => {
  assert.equal(toMention(row()).subjectName, null);
});

test("an event's subjects are who its mentions are about, most mentioned first, ties by name", () => {
  assert.deepEqual(subjectsOf([about("Tesla"), about("Waymo"), about("Waymo"), about("Zoox")], "Uber"), ["Waymo", "Tesla", "Zoox"]);
  assert.deepEqual(subjectsOf([about("Zoox"), about("Tesla")], "Uber"), ["Tesla", "Zoox"]);
});

test("an event with no approved mentions is about its own subject", () => {
  assert.deepEqual(subjectsOf([], "Waymo"), ["Waymo"]);
});

test("a mention with a null subject counts toward the event's subject", () => {
  assert.deepEqual(subjectsOf([about(null), about(null), about("Tesla")], "Waymo"), ["Waymo", "Tesla"]);
});

test("names are joined as a reader would write them", () => {
  assert.equal(joinNames(["Waymo"]), "Waymo");
  assert.equal(joinNames(["Waymo", "Tesla"]), "Waymo and Tesla");
  assert.equal(joinNames(["Waymo", "Tesla", "Zoox"]), "Waymo, Tesla and Zoox");
  assert.equal(joinNames([]), "");
});

test("only a document about more than one operator is mixed", () => {
  assert.equal(isMixedSubject(["Waymo"]), false);
  assert.equal(isMixedSubject(["Waymo", "Tesla"]), true);
});

// The plan's mixed-subject fixture: one Uber call, approved mentions about
// two operators.
test("a mixed-subject event names both operators and keeps each mention under its own", () => {
  const mentions = [
    toMention(row({ id: "a", subject: { display_name: "Waymo" } }), "Waymo"),
    toMention(row({ id: "b", subject: { display_name: "Tesla" } }), "Waymo"),
    toMention(row({ id: "c" }), "Waymo"),
  ];
  const subjects = subjectsOf(mentions, "Waymo");
  assert.deepEqual(subjects, ["Waymo", "Tesla"]);
  assert.equal(isMixedSubject(subjects), true);
  assert.deepEqual(mentions.map((m) => `${m.id}:${m.subjectName}`), ["a:Waymo", "b:Tesla", "c:Waymo"]);
});

test("the share card names the filer and the real subjects, not a fixed company", () => {
  // Mentions exist but none is prose and none carries a figure: the card
  // falls through to its last line, which names filer and subjects.
  const event = {
    filerName: "Uber",
    subjectName: "Waymo",
    subjects: ["Waymo", "Tesla"],
    presence: "has_mentions",
    mentions: [toMention(row({ quote_text: "[Three Months Ended | Revenues:] Other Bets 373 382" }), "Waymo")],
  } as unknown as PublicEarningsEvent;
  assert.deepEqual(cardHeadline(event), { text: "What Uber said about Waymo and Tesla", kind: "silent", subject: null });
  // Codex review, pull request 27: a quote or figure lifted onto a card
  // carries its own operator, not the document's list.
  const quoteAboutTesla = { ...event, mentions: [toMention(row({ quote_text: "We expanded the service to two more cities.", subject: { display_name: "Tesla" } }), "Waymo")] } as PublicEarningsEvent;
  assert.equal(cardHeadline(quoteAboutTesla).kind, "quote");
  assert.equal(cardHeadline(quoteAboutTesla).subject, "Tesla");
  const legacyQuote = { ...event, mentions: [toMention(row({ quote_text: "We expanded the service to two more cities." }), "Waymo")] } as PublicEarningsEvent;
  assert.equal(cardHeadline(legacyQuote).subject, "Waymo");
  const figureAboutTesla = {
    ...event,
    mentions: [toMention(row({ quote_text: "[Three Months Ended | Fleet:] Vehicles 300", extracted_metric: { metric: "fleet_size", value: 300, unit: "vehicles" }, subject: { display_name: "Tesla" } }), "Waymo")],
  } as PublicEarningsEvent;
  assert.equal(cardHeadline(figureAboutTesla).kind, "figure");
  assert.equal(cardHeadline(figureAboutTesla).subject, "Tesla");
  const og = readFileSync("app/api/og/[kind]/[id]/route.tsx", "utf8");
  assert.ok((og.match(/headline\.subject/g) ?? []).length >= 3, "the card renders the headline's own subject for quotes and figures");
  assert.ok(!readFileSync("lib/earnings-card.ts", "utf8").includes("What Alphabet said"));
});

test("no public earnings surface hardcodes who a document is about", () => {
  const page = readFileSync("app/(public)/earnings/[slug]/page.tsx", "utf8");
  assert.ok(!/on Waymo`|about Waymo,/.test(page), "the permalink's title and description must be derived");
  assert.ok(page.includes("joinNames(event.subjects)"));
  assert.ok((page.match(/mixed && <SubjectTag/g) ?? []).length >= 2, "statements and table figures both tag their subject");
  assert.ok(readFileSync("components/earnings/EventCard.tsx", "utf8").includes("mixed && <SubjectTag"));
  // Codex review, pull request 27: a single-subject card must still say
  // who it is about; its header is the only place that can.
  assert.ok(/\{event\.filerName\} on \{joinNames\(event\.subjects\)\}/.test(readFileSync("components/earnings/EventCard.tsx", "utf8")), "the timeline card names its filer and subjects");
  assert.ok(readFileSync("app/api/og/[kind]/[id]/route.tsx", "utf8").includes("joinNames(event.subjects)"));
  const read = readFileSync("lib/earnings-public.ts", "utf8");
  assert.ok(!read.includes('?? "Waymo"'), "no fallback to a named company");
  assert.equal((read.match(/subject:companies\(display_name\)/g) ?? []).length, 2, "both mention reads carry the subject");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall earnings subject tests passed");
