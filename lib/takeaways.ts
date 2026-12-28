// lib/takeaways.ts
// The first sentence of a page: what its data shows. Spec: plans/voice.md,
// rule 1.
//
// Pure: no I/O, no clock. Every sentence here is computed from the same
// built data the page renders, so it cannot disagree with the table under
// it, and it changes when a figure does. Nothing here states a number,
// a name or a date that is not passed in.

import { MEASURES, type Scoreboard } from "@/lib/scoreboard";

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

// Small counts read better as words; anything else as a figure.
export function countWord(n: number): string {
  return Number.isInteger(n) && n >= 0 && n <= 10 ? WORDS[n] : n.toLocaleString("en-US");
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "A", "A and B", "A, B and C".
export function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// "three of four", "all four".
function share(k: number, n: number): string {
  return k === n ? `all ${countWord(n)}` : `${countWord(k)} of ${countWord(n)}`;
}

// --- Homepage ---------------------------------------------------------------

// Who leads, who discloses everything, and how thin the rest is.
export function scoreboardTakeaway(board: Scoreboard): string {
  const total = MEASURES.length;
  if (board.columns.length === 0) return "No operator has a figure on file.";
  const most = Math.max(...board.columns.map((c) => c.rowsLed));
  const leaders = board.columns.filter((c) => c.rowsLed === most && most > 0);
  const full = board.columns.filter((c) => c.disclosedCount === total);
  const sentences: string[] = [];

  if (leaders.length === 0) {
    sentences.push("No measure has a figure that can be ranked.");
  } else if (leaders.length === 1) {
    const leader = leaders[0];
    let first = `${leader.name} leads ${share(most, total)} measures`;
    if (full.length === 1 && full[0].slug === leader.slug) first += ` and is the only operator that discloses ${share(total, total)}`;
    else if (full.some((c) => c.slug === leader.slug)) first += ` and is one of ${countWord(full.length)} operators that disclose ${share(total, total)}`;
    sentences.push(`${first}.`);
  } else {
    sentences.push(`${nameList(leaders.map((c) => c.name))} each lead ${share(most, total)} measures.`);
  }

  // Full disclosure, when the first sentence did not already cover it.
  const coveredByFirst = leaders.length === 1 && full.some((c) => c.slug === leaders[0].slug);
  if (!coveredByFirst) {
    if (full.length === 0) sentences.push(`No operator discloses ${share(total, total)}.`);
    else if (full.length === 1) sentences.push(`${full[0].name} is the only operator that discloses ${share(total, total)}.`);
    else sentences.push(`${capital(countWord(full.length))} operators disclose ${share(total, total)}.`);
  }

  // How thin the rest is: the others that disclose one measure or none.
  const leaderSlugs = new Set(leaders.length === 1 ? [leaders[0].slug] : []);
  const others = board.columns.filter((c) => !leaderSlugs.has(c.slug));
  const thin = others.filter((c) => c.disclosedCount <= 1).length;
  if (leaders.length === 1 && others.length >= 2 && thin >= 1) {
    const who = thin < others.length ? `${capital(countWord(thin))} of the other ${countWord(others.length)}` : others.length === 2 ? "Both others" : `All ${countWord(others.length)} others`;
    sentences.push(`${who} ${thin === 1 && thin < others.length ? "discloses" : "disclose"} one or none.`);
  }
  return sentences.join(" ");
}

// --- Fleet ------------------------------------------------------------------

export interface FleetLead {
  name: string;
  value: number;
  // "7,000+" or "~4,000" where the source gives a floor or a rounded number.
  shown: string;
  // "as of Dec 22, 2026" or "recorded Aug 15, 2026".
  dated: string;
  // Who stands behind the figure. A regulator's count is not something the
  // company stated, and the evidence column beside it says which it is
  // (Codex review, pull request 140).
  source: "company" | "regulator";
}

// The largest fleet a company or a regulator stands behind, and how many
// operators have one at all. Press and community figures are never ordered
// against these, and a larger one can be on the same page, so the sentence
// says which figures it is the largest among (Codex review, pull request 140).
export function fleetTakeaway(lead: FleetLead | null, counts: { ranked: number; pressOnly: number; communityOnly: number; silent: number }): string {
  const total = counts.ranked + counts.pressOnly + counts.communityOnly + counts.silent;
  if (total > 0 && counts.silent === total) return "No operator has disclosed a fleet size.";
  const first = lead
    ? `Among company and regulator figures, ${lead.name}'s fleet is the largest: ${lead.shown} vehicles (${lead.source}, ${lead.dated}).`
    : "No operator has a fleet figure from the company or a regulator.";
  if (total === 0) return first;
  if (counts.ranked === total) return `${first} ${capital(share(total, total))} operators have a company or regulator figure.`;
  // One sentence, one shape: the verb is stated once and carried.
  const kinds: [number, string][] = [
    // The opening sentence has just named the kind, so "such a figure".
    [counts.ranked, lead ? "such a figure" : "a company or regulator figure"],
    [counts.pressOnly, "only a press figure"],
    [counts.communityOnly, "only a community estimate"],
    [counts.silent, "none"],
  ];
  const parts = kinds.filter(([n]) => n > 0).map(([n, what], i) => `${countWord(n)} ${i === 0 ? `${n === 1 ? "has" : "have"} ` : ""}${what}`);
  return `${first} Of ${countWord(total)} operators, ${nameList(parts)}.`;
}

// --- Cities -----------------------------------------------------------------

// The city, or cities, where the most operators carry public riders. The
// count is the page's ranking count: statuses a company or a regulator
// confirms, with no human driver. The sentence says "confirmed" so it claims
// no more than that count does.
export function citiesTakeaway(cities: readonly { name: string; carrying: number }[]): string {
  if (cities.length === 0) return "No cities are on record yet.";
  const most = Math.max(...cities.map((c) => c.carrying));
  if (most === 0) return "No city has an operator confirmed as carrying public riders.";
  const top = cities.filter((c) => c.carrying === most).map((c) => c.name);
  const riders = `${countWord(most)} ${most === 1 ? "operator" : "operators"} confirmed as carrying public riders`;
  if (top.length === 1) return `${top[0]} has the most: ${riders}.`;
  if (top.length === 2) return `${nameList(top)} each have ${riders}, the most of any city.`;
  return `${capital(countWord(top.length))} cities each have ${riders}, the most of any city.`;
}

// --- Earnings ---------------------------------------------------------------

// How many documents hold published statements, and what is known about the
// rest. Each count is one of the page's own document states, never a
// remainder: a document that has not been read, or was read and has nothing
// published, is not called silent (Codex review, pull request 140).
export interface EarningsCounts {
  documents: number;
  documentsWithMentions: number;
  approvedMentions: number;
  noRelevantPassages: number;
  nothingPublished: number;
  awaitingReview: number;
}

export function earningsTakeaway(stats: EarningsCounts): string {
  if (stats.documents === 0) return "No documents are on file yet.";
  const num = (n: number) => n.toLocaleString("en-US");
  const docs = `${num(stats.documents)} ${stats.documents === 1 ? "document" : "documents"}`;
  const said = `${num(stats.approvedMentions)} published ${stats.approvedMentions === 1 ? "statement" : "statements"} about robotaxis`;
  const first =
    stats.documentsWithMentions === 0
      ? `No document on file has a published statement about robotaxis.`
      : stats.documentsWithMentions === stats.documents
        ? `${stats.documents === 1 ? "The one document on file holds" : `All ${docs} on file hold`} ${said}.`
        : `${num(stats.documentsWithMentions)} of ${docs} ${stats.documentsWithMentions === 1 ? "holds" : "hold"} ${said}.`;
  const has = (n: number) => (n === 1 ? "has" : "have");
  const parts: string[] = [];
  // "Matched the search", not "says nothing": an older reading searched for
  // fewer operators, so no match is a fact about the search (Codex review,
  // pull request 140).
  if (stats.noRelevantPassages > 0) parts.push(`${countWord(stats.noRelevantPassages)} ${has(stats.noRelevantPassages)} no passage that matched the search`);
  if (stats.nothingPublished > 0) parts.push(`${countWord(stats.nothingPublished)} ${stats.nothingPublished === 1 ? "was" : "were"} read and ${has(stats.nothingPublished)} nothing published`);
  if (stats.awaitingReview > 0) parts.push(`${countWord(stats.awaitingReview)} ${has(stats.awaitingReview)} not been read yet`);
  return parts.length > 0 ? `${first} ${capital(parts.join("; "))}.` : first;
}

// --- Changelog --------------------------------------------------------------

// What the log holds for the window, by kind. "Logged", because edits to
// notes and wording are not logged. sinceStart: the log is younger than the
// window, so the count covers only the days since it began and says so.
export function changelogTakeaway(kinds: readonly string[], days: number, sinceStart = false): string {
  const span = sinceStart ? "since the log began" : `in the last ${days} days`;
  if (kinds.length === 0) return `No change has been logged ${span}.`;
  const count = (k: string) => kinds.filter((x) => x === k).length;
  const n = kinds.length;
  const parts = [
    [count("New"), "new"],
    [count("Update"), "updated"],
    [count("Correction"), "corrected"],
    [count("Removed"), "removed"],
  ] as const;
  const listed = parts.filter(([k]) => k > 0).map(([k, word]) => `${countWord(k)} ${word}`);
  const corrections = count("Correction") === 0 && n > 1 ? " None is a correction." : "";
  return `${capital(countWord(n))} ${n === 1 ? "change" : "changes"} logged ${span}: ${listed.join(", ")}.${corrections}`;
}

// --- Data -------------------------------------------------------------------

export function dataTakeaway(rows: readonly { status: string }[], operators: number): string {
  const figures = rows.filter((r) => r.status === "figure").length;
  const blank = rows.filter((r) => r.status === "not disclosed").length;
  return `The scoreboard as two files: ${countWord(operators)} operators, ${countWord(figures)} figures and ${countWord(blank)} cells marked not disclosed. Each figure has its date, who stated it and a link to the source.`;
}
