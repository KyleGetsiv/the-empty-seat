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

// The only quantities that may publish without the owner's click (owner,
// 2026-12-23). Cities and fleet counts can be promoted, but always by hand:
// they are the counts companies stretch (a footprint, a fleet on order).
export const AUTO_PUBLISH_METRICS: ReadonlySet<string> = new Set(["weekly_rides", "cumulative_trips"]);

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

export function definitionUnclear(metric: string, quote: string): boolean {
  if (metric === "cities_count") return WIDER_THAN_LIVE.test(quote);
  if (metric === "weekly_rides") return !SAYS_PAID.test(quote);
  return false;
}

// The site's distance rows are in miles. A figure stated in kilometers needs
// a conversion a person has checked before it is published as miles.
export function unitNeedsConversion(unit: string | null): boolean {
  return /\b(km|kilomet(?:er|re)s?)\b/i.test(unit ?? "");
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
  if (match && normalizeText(match.period) !== normalizeText(primary.period)) extra.push("as_of_mismatch");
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
