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
}

// The largest fleet a company or a regulator stands behind, and how many
// operators have one at all.
export function fleetTakeaway(lead: FleetLead | null, counts: { ranked: number; reportedOnly: number; silent: number }): string {
  const total = counts.ranked + counts.reportedOnly + counts.silent;
  const first = lead ? `${lead.name} states the largest fleet: ${lead.shown} vehicles, ${lead.dated}.` : "No operator has a fleet figure from the company or a regulator.";
  if (total === 0) return first;
  const parts: string[] = [];
  if (lead) parts.push(`${share(counts.ranked, total)} operators have a figure from the company or a regulator`);
  if (counts.reportedOnly > 0) parts.push(`${countWord(counts.reportedOnly)} ${counts.reportedOnly === 1 ? "has" : "have"} only a press figure`);
  if (counts.silent > 0) parts.push(`${countWord(counts.silent)} ${counts.silent === 1 ? "has" : "have"} disclosed none`);
  return parts.length > 0 ? `${first} ${capital(parts.join("; "))}.` : first;
}

// --- Cities -----------------------------------------------------------------

// The city, or cities, where the most operators carry public riders.
export function citiesTakeaway(cities: readonly { name: string; carrying: number }[]): string {
  if (cities.length === 0) return "No cities are on record yet.";
  const most = Math.max(...cities.map((c) => c.carrying));
  if (most === 0) return "No city has an operator confirmed as carrying public riders.";
  const top = cities.filter((c) => c.carrying === most).map((c) => c.name);
  const riders = `${countWord(most)} ${most === 1 ? "operator" : "operators"} carrying public riders`;
  if (top.length === 1) return `${top[0]} has the most: ${riders}.`;
  if (top.length <= 3) return `${nameList(top)} each have ${riders}, the most of any city.`;
  return `${capital(countWord(top.length))} cities each have ${riders}, the most of any city.`;
}

// --- Earnings ---------------------------------------------------------------

// How much of what was read says nothing, and how much the rest says.
export function earningsTakeaway(stats: { documents: number; documentsWithMentions: number; approvedMentions: number; awaitingReview: number }): string {
  if (stats.documents === 0) return "No documents have been read yet.";
  // A document still waiting for review is not silent; it is not yet known.
  const silent = Math.max(0, stats.documents - stats.documentsWithMentions - stats.awaitingReview);
  const docs = stats.documents.toLocaleString("en-US");
  const said = `${stats.approvedMentions.toLocaleString("en-US")} ${stats.approvedMentions === 1 ? "statement" : "statements"}`;
  if (silent === 0) return `All ${docs} documents on file say something about robotaxis: ${said} in total.`;
  return `${silent.toLocaleString("en-US")} of ${docs} documents say nothing about robotaxis. The rest hold ${said}.`;
}

// --- Changelog --------------------------------------------------------------

// What moved in the window, by kind.
export function changelogTakeaway(kinds: readonly string[], days: number): string {
  if (kinds.length === 0) return `Nothing has changed in the last ${days} days.`;
  const count = (k: string) => kinds.filter((x) => x === k).length;
  const n = kinds.length;
  const parts = [
    [count("New"), "new"],
    [count("Update"), n === 1 ? "an update" : "updated"],
    [count("Correction"), "corrected"],
    [count("Removed"), "removed"],
  ] as const;
  const listed = parts.filter(([k]) => k > 0).map(([k, word]) => `${countWord(k)} ${word}`);
  const corrections = count("Correction") === 0 && n > 1 ? " None is a correction." : "";
  return `${capital(countWord(n))} ${n === 1 ? "change" : "changes"} in the last ${days} days: ${listed.join(", ")}.${corrections}`;
}

// --- Data -------------------------------------------------------------------

export function dataTakeaway(rows: readonly { status: string }[], operators: number): string {
  const figures = rows.filter((r) => r.status === "figure").length;
  const blank = rows.filter((r) => r.status === "not disclosed").length;
  return `The scoreboard as two files: ${countWord(operators)} operators, ${countWord(figures)} figures, ${countWord(blank)} blanks. Each figure has its date, who stated it and a link to the source.`;
}
