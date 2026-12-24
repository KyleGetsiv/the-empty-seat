// lib/extraction/agree.ts
// Decides what happens to one extracted figure once a second model has read
// the same passage (lane 3 part C). Pure: no network, no database.
//
// The rule (AGENTS.md, decided 2026-12-21): a company-disclosed figure may
// publish without an owner click only when two models from different
// families independently agree on it and the quote verifies against the
// stored source. Everything else waits in the review inbox. This wraps
// lib/publish-gate.ts, which owns the comparison, and adds the checks that
// are specific to a figure read out of a document.

import { isPromotableMetric } from "@/lib/earnings-mentions";
import { decidePublish, type PublishedFact } from "@/lib/publish-gate";
import type { SecondFigure } from "./second-reader";

export interface PrimaryFigure {
  subject_company_slug: string;
  metric: string;
  value: number;
  unit: string | null;
  period: string | null;
  scope: string;
  // 'whole_service' or 'part'. Absent (a mention read before this field
  // existed) is treated as a part.
  coverage?: string | null;
  // True only if the model said the number has already happened. Absent is
  // treated as not achieved.
  achieved?: boolean | null;
  // The mention's classification, when known.
  mention_type?: string | null;
  confidence: "high" | "medium" | "low";
  quote: string;
}

export type GateReason =
  | "quote_unverified"
  | "tier_requires_review"
  | "no_second_reading"
  | "second_reading_failed"
  | "subject_mismatch"
  | "scope_mismatch"
  | "covers_part_of_service"
  | "coverage_mismatch"
  | "not_an_achieved_figure"
  | "achieved_mismatch"
  | "no_source"
  | "previously_rejected"
  | "rejections_check_failed"
  | "metric_mismatch"
  | "value_mismatch"
  | "unit_mismatch"
  | "as_of_mismatch"
  | "conflicts_with_published"
  | "cumulative_decreased"
  | "low_confidence"
  | "segment_figure"
  | "metric_not_publishable"
  | "definition_unclear"
  | "unit_needs_conversion"
  | "metric_requires_review"
  | "published_check_failed"
  | "publish_failed"
  | "already_published";

export interface GateResult {
  decision: "publish" | "inbox" | "noop";
  reasons: GateReason[];
}

const CUMULATIVE = new Set(["cumulative_trips", "autonomous_miles_cumulative"]);

// A backstop behind the models' own 'achieved' reading.
const SOUNDS_FUTURE = /\b(expects?|expected|expecting|targets?|targeting|plans?|planned|planning|aims?|aiming|goals?|forecasts?|anticipates?|on track to|will (?:reach|exceed|hit|be|have|grow)|by (?:year[- ]end|the end of|20\d\d)|next (?:year|quarter))\b/i;

// The quantities that may publish without the owner's click. On 2026-12-23
// the owner limited this to rides and trips; on 2026-12-24 he widened it to
// every scoreboard row (plans/lane-10-auto-review.md), having approved
// nearly everything by hand. Cities and fleet are the counts companies
// stretch, so their wording guards below carry more weight now.
export const AUTO_PUBLISH_METRICS: ReadonlySet<string> = new Set([
  "weekly_rides",
  "cumulative_trips",
  "fleet_size",
  "cities_count",
  "autonomous_miles_cumulative",
]);

// Free text compared as text: case, surrounding space and runs of space do
// not matter, words do. "unsupervised miles" and "miles" are different
// claims and must not be treated as agreement.
export function normalizeText(s: string | null): string {
  return (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

// A unit, reduced to the words that make it a claim. Two models rarely write
// a unit identically, so filler words are dropped and order is ignored.
// Every other word must match: "paid", "unsupervised", "per week" and any
// place name are the claim. "U.S. cities" and "cities" count different
// things for an operator in more than one country, so geography is kept
// (Codex review, pull request 41); that pair is a unit mismatch.
const NEUTRAL_UNIT_WORDS = new Set(["the", "of", "total", "a"]);
export function unitKey(unit: string | null): string {
  return normalizeText(unit)
    .split(/[\s/(),]+/)
    .filter((w) => w && !NEUTRAL_UNIT_WORDS.has(w))
    .sort()
    .join(" ");
}

// Words that mean a count is wider than the row it would publish under.
// Two models agreeing on "footprint has reached 30 cities" agree on what the
// sentence says, not on whether a footprint is a count of cities open to
// riders. The owner ruled on 2026-12-22 that it is not. Found on Baidu's
// 6-K, where the gate would otherwise have published it.
const WIDER_THAN_LIVE = /\b(footprint|presence|operating in|operates in|testing|test(?:s|ed)? in|pilots?|announced|planned|plans to)\b/i;

// The site's rides row is PAID rides per week. "925,000 rides last week"
// does not say they were paid, and was kept off that row by hand on
// 2026-12-22. A weekly rides figure must say so itself.
const SAYS_PAID = /\b(paid|paying|fared?|revenue[- ]generating)\b/i;

// A fleet is vehicles in service. Vehicles built, ordered, deliverable or
// planned are not, however both models tagged the number.
const NOT_IN_SERVICE = /\b(capacity|production|produc(?:e|ed|ing)|manufactur\w+|buil[dt]|building|assembl\w+|rolled off|deliver(?:y|ies|ed|ing)|orders?|ordered|purchas\w+|acquir\w+|commit\w+|agreement|backlog|planned|plans? to|will (?:deploy|add|reach|have)|targets?|targeting|expects?|expected)\b/i;
// A list of words that disqualify can never be complete (Codex review, pull
// request 55: "has built 1,000 robotaxis"). So the quote must also say, in
// its own words, that the vehicles are a fleet or are in service.
const IN_SERVICE = /\b(fleet|in service|in operation|in commercial (?:service|operation)|operat(?:es|ed|ing)|deployed|on the road|carrying (?:riders|passengers)|serving (?:riders|passengers|customers))\b/i;

const DRIVERLESS_WORDS = /\b(driverless|unsupervised|rider[- ]only|fully autonomous|autonomous|without (?:a |any )?(?:safety )?(?:driver|operator|monitor)s?)\b/i;
// \bsupervised does not match inside "unsupervised".
const SUPERVISED_WORDS = /\b(supervised|FSD|safety (?:driver|operator|monitor)s? (?:on board|in the|behind))\b/i;
const ONE_PERIOD = /\b(?:(?:this|last|per|each|every|during the|in the|over the|for the) (?:past |last |full |fiscal )?(?:quarter|week|month|year|period|(?:three|six|nine|twelve) months)|quarterly|weekly|monthly|annual(?:ly)?|(?:in|during|for|throughout) (?:(?:fiscal|calendar|full[- ]year) )?(?:19|20)\d{2}|in (?:the )?(?:first|second|third|fourth) (?:quarter|half)|in Q[1-4]|(?:year|quarter|months|period) ended)\b/i;
// As with fleet, excluding words is not enough (Codex review, pull request
// 55: "2 million driverless miles in 2025"). The quote must itself say the
// miles are a running total.
const RUNNING_TOTAL = /\b(cumulative(?:ly)?|to date|in total|total|lifetime|all[- ]time|so far|since (?:launch|inception|its launch|we launched|the launch)|(?:has|have) (?:now |already )?(?:driven|completed|logged|surpassed|passed|reached|crossed|exceeded))\b/i;

const CARRIES_PUBLIC = /\b(riders?|passengers?|the public|public(?:ly)? (?:available|service|riders)|paid|commercial(?:ly)?|customers?|serv(?:es|ing))\b/i;

// The fleet row is robotaxis. Several operators also report a wider count
// (WeRide's "L4 fleet" of about 2,800 in Q1 2026 included robobuses and
// robovans, beside a robotaxi fleet of about 1,300). The quote must name
// robotaxis, and a quote that also names the wider count waits for a
// person, since either number could have been read.
const ROBOTAXI_FLEET = /\b(robotaxis?|robo-taxis?|cybercabs?|ride-?hail(?:ing)? (?:fleet|vehicles))\b/i;
const WIDER_FLEET = /\b(L4|level[- ]4|robobus(?:es)?|robovans?|robosweepers?|minibus(?:es)?|trucks?|shuttles?)\b/i;

export function definitionUnclear(metric: string, quote: string): boolean {
  // Cities live means cities where the public can ride. The quote must say
  // so, and must not use the wider words.
  if (metric === "cities_count") return WIDER_THAN_LIVE.test(quote) || !CARRIES_PUBLIC.test(quote);
  if (metric === "fleet_size") return NOT_IN_SERVICE.test(quote) || !IN_SERVICE.test(quote) || !ROBOTAXI_FLEET.test(quote) || WIDER_FLEET.test(quote);
  // The scoreboard row is driverless miles, a running total. The quote must
  // say the miles were driverless (or autonomous), must not say they were
  // supervised, and must not be one period's distance.
  if (metric === "autonomous_miles_cumulative") {
    return !DRIVERLESS_WORDS.test(quote) || SUPERVISED_WORDS.test(quote) || ONE_PERIOD.test(quote) || !RUNNING_TOTAL.test(quote);
  }
  if (metric === "weekly_rides") return !SAYS_PAID.test(quote);
  // A running total of trips, not one period's.
  if (metric === "cumulative_trips") return ONE_PERIOD.test(quote);
  return false;
}

// The site's distance rows are in miles. A figure stated in kilometers needs
// a conversion a person has checked before it is published as miles.
export function unitNeedsConversion(unit: string | null): boolean {
  return /\b(km|kilomet(?:er|re)s?)\b/i.test(unit ?? "");
}

// Do two stated periods name different times? The models rarely word a
// period identically ("now" against nothing, "Q3 2026" against "third
// quarter of 2026"), and a figure is dated by its document, not by this
// wording, so exact text comparison sent almost every agreed figure to the
// inbox. They conflict only when both name a year, a quarter, a half or a
// month and the names differ. One stating a period and the other none is
// not a conflict.
const QUARTER_WORDS: Record<string, string> = { first: "q1", second: "q2", third: "q3", fourth: "q4", "1st": "q1", "2nd": "q2", "3rd": "q3", "4th": "q4" };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// A period as calendar facts: the years it names, and the months it covers
// (a quarter is three months, a half six, a named month or a written date
// one). Compared as months so that "Q2 2026" against "September 2026", or
// two different dates in one year, is a disagreement (Codex review, pull
// request 55), while "Q3 2026" against "three months ended September 30,
// 2026" is not.
export function periodMarkers(period: string | null): { years: Set<string>; spans: [number, number][] } {
  const t = normalizeText(period);
  const years = new Set<string>(t.match(/\b(?:19|20)\d{2}\b/g) ?? []);
  const spans: [number, number][] = [];
  const quarter = (n: number) => spans.push([(n - 1) * 3 + 1, n * 3]);
  for (const m of t.matchAll(/\bq([1-4])\b/g)) quarter(Number(m[1]));
  for (const m of t.matchAll(/\b(first|second|third|fourth|1st|2nd|3rd|4th)[- ]quarter\b/g)) quarter(Number(QUARTER_WORDS[m[1]].slice(1)));
  for (const m of t.matchAll(/\b(first|second|1st|2nd)[- ]half\b/g)) spans.push(m[1].startsWith("f") || m[1] === "1st" ? [1, 6] : [7, 12]);
  for (const m of t.matchAll(/\bh([12])\b/g)) spans.push(m[1] === "1" ? [1, 6] : [7, 12]);
  MONTHS.forEach((mo, i) => {
    if (new RegExp(`\\b${mo}\\b`).test(t)) spans.push([i + 1, i + 1]);
  });
  // Written dates: 2026-09-30 or 2026/09/30.
  for (const m of t.matchAll(/\b(?:19|20)\d{2}[-/](0[1-9]|1[0-2])[-/]\d{2}\b/g)) spans.push([Number(m[1]), Number(m[1])]);
  return { years, spans };
}

export function periodsConflict(a: string | null, b: string | null): boolean {
  const pa = periodMarkers(a);
  const pb = periodMarkers(b);
  if (pa.years.size > 0 && pb.years.size > 0 && ![...pa.years].some((y) => pb.years.has(y))) return true;
  if (pa.spans.length === 0 || pb.spans.length === 0) return false;
  // Some stretch of months both sides could mean.
  return !pa.spans.some(([s1, e1]) => pb.spans.some(([s2, e2]) => s1 <= e2 && s2 <= e1));
}

// The date a figure is true as of, when the quote itself states one.
// A release dated May 13 that says "As of April 30, 2026, our fleet had
// reached 1,300" was published as of May 13, the filing day (found
// 2026-12-24 on the first fleet figure published by rule). The date is taken
// only from the verified quote, never from a model's reading of it, and
// only when the quote states exactly one full date, directly after "as
// of", on or before the
// document's date and within 120 days of it. Anything else: null, and the
// document's date is used as before.
export function statedAsOf(quote: string, documentDate: string): string | null {
  const found = new Set<string>();
  const dateRe = `(${MONTHS.join("|")})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:19|20)\\d{2})\\b`;
  // Any other full date in the quote (a launch date, "since April 30", a
  // comparison date) makes it unclear which date the figure holds at, so
  // the quote must state one date in all, and that one must directly
  // follow "as of" (Codex review, pull request 60).
  const allDates = [...quote.matchAll(new RegExp(`\\b${dateRe}`, "gi"))].length;
  if (allDates !== 1) return null;
  const re = new RegExp(`\\bas (?:of|at)\\s+${dateRe}`, "gi");
  for (const m of quote.matchAll(re)) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const day = Number(m[2]);
    const iso = `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.getUTCDate() !== day) continue;
    found.add(iso);
  }
  if (found.size !== 1) return null;
  const iso = [...found][0];
  const doc = new Date(`${documentDate.slice(0, 10)}T00:00:00Z`).getTime();
  const days = (doc - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000;
  return days >= 0 && days <= 120 ? iso : null;
}

// Which of the second model's figures answers the first model's figure.
// Same operator and same quantity; if it gave several, the one with the same
// value, so two figures in one passage are not compared crosswise.
export function matchingSecond(primary: PrimaryFigure, second: readonly SecondFigure[]): SecondFigure | null {
  const same = second.filter((f) => f.subject_company_slug === primary.subject_company_slug && f.metric === primary.metric);
  return same.find((f) => f.value === primary.value) ?? same[0] ?? null;
}

export function gateFigure(input: {
  primary: PrimaryFigure;
  // The second model's figures for the passage. null: it was not asked.
  second: readonly SecondFigure[] | null;
  // True when the second model was asked and its answer could not be used.
  secondFailed?: boolean;
  quoteVerified: boolean;
  tier: "company_disclosed" | "regulatory" | "press_reported" | "community_tracked";
  // The date the figure would be published under (the event's date), ISO.
  asOf: string;
  // Published figures for the same company and metric.
  published: readonly PublishedFact[];
}): GateResult {
  const { primary, second } = input;
  const extra: GateReason[] = [];
  if (primary.confidence !== "high") extra.push("low_confidence");
  if (primary.scope !== "operator") extra.push("segment_figure");
  if (!isPromotableMetric(primary.metric)) extra.push("metric_not_publishable");
  else if (!AUTO_PUBLISH_METRICS.has(primary.metric)) extra.push("metric_requires_review");
  if (input.secondFailed) extra.push("second_reading_failed");
  if (definitionUnclear(primary.metric, primary.quote)) extra.push("definition_unclear");
  if (unitNeedsConversion(primary.unit)) extra.push("unit_needs_conversion");

  const match = second && !input.secondFailed ? matchingSecond(primary, second) : null;
  if (second && !input.secondFailed && !match) {
    // The second model saw the same number under another operator: the two
    // disagree about who it belongs to, which is the worst error to publish.
    const elsewhere = second.some((f) => f.metric === primary.metric && f.value === primary.value && f.subject_company_slug !== primary.subject_company_slug);
    if (elsewhere) extra.push("subject_mismatch");
  }

  // Whether the figure is the operator's own or a wider segment's is part
  // of the reading: the two models must agree on that too.
  if (match && match.scope !== primary.scope) extra.push("scope_mismatch");
  // A published figure is the operator's total. A number for one city or
  // one partner's app must never be published as that total, and both
  // models have to have read it as the whole service.
  if (primary.coverage !== "whole_service") extra.push("covers_part_of_service");
  if (match && match.coverage !== (primary.coverage === "whole_service" ? "whole_service" : "part")) extra.push("coverage_mismatch");
  // A published figure is something that happened. A target both models
  // read identically ("we expect 100,000 paid rides per week next year") is
  // still a target (Codex review, pull request 44).
  if (primary.achieved !== true || primary.mention_type === "forward_guidance" || SOUNDS_FUTURE.test(primary.quote)) extra.push("not_an_achieved_figure");
  if (match && match.achieved !== (primary.achieved === true)) extra.push("achieved_mismatch");
  // The two models must read the same period out of the passage. The gate
  // itself is given the date the figure would be published under for both
  // readings, so its comparison with published figures is date against date.
  if (match && periodsConflict(primary.period, match.period)) extra.push("as_of_mismatch");
  const reading = (f: { metric: string; value: number; unit: string | null }) => ({
    metric: f.metric,
    value: f.value,
    unit: unitKey(f.unit),
    asOf: input.asOf,
    quote: primary.quote,
  });
  const base = decidePublish({
    primary: reading(primary),
    secondary: match ? reading(match) : null,
    quoteVerified: input.quoteVerified,
    tier: input.tier,
    // Published units go through the same reduction, so a figure already
    // on the site is recognized however its unit was typed.
    published: input.published.map((f) => ({ ...f, unit: unitKey(f.unit) })),
    cumulative: CUMULATIVE.has(primary.metric),
  });

  const reasons = [...(base.decision === "inbox" ? base.reasons : []), ...extra] as GateReason[];
  if (reasons.length > 0) return { decision: "inbox", reasons };
  if (base.decision === "noop") return { decision: "noop", reasons: ["already_published"] };
  return { decision: "publish", reasons: [] };
}
