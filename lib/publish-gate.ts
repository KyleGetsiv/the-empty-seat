// lib/publish-gate.ts
// Decides whether a model-extracted, company-disclosed fact may go live
// without the owner, or must wait in the review inbox.
// Spec: plans/bakeoff-b-publish-gate.md. Rule decided 2026-12-21: a fact
// publishes when two model families independently agree and the quote
// verifies against the stored source.
//
// Pure: no I/O, no clock, inputs not mutated. Nothing calls this yet; wiring
// it into the extraction pipeline is a separate workstream.

export type SourceTier = "company_disclosed" | "regulatory" | "press_reported" | "community_tracked";

export interface Reading {
  metric: string;
  value: number;
  unit: string;
  asOf: string; // ISO date, YYYY-MM-DD
  quote: string;
}

export interface PublishedFact {
  value: number;
  unit: string;
  asOf: string; // ISO date, YYYY-MM-DD
}

export interface PublishGateInput {
  primary: Reading;
  // The second model family's independent reading of the same passage.
  secondary: Reading | null;
  // Result of verifyQuote for the primary quote against the stored source.
  quoteVerified: boolean;
  tier: SourceTier;
  // Facts already live for the same company and metric.
  published: readonly PublishedFact[];
  // True when the metric can only grow over time (cumulative trips or miles).
  cumulative: boolean;
}

// In rule order. decidePublish reports every reason that applies, in this
// order, so the inbox can show the owner the whole picture at once.
export const INBOX_REASONS = [
  "quote_unverified",
  "tier_requires_review",
  "no_second_reading",
  "metric_mismatch",
  "value_mismatch",
  "unit_mismatch",
  "as_of_mismatch",
  "conflicts_with_published",
  "cumulative_decreased",
] as const;

export type InboxReason = (typeof INBOX_REASONS)[number];
export type PublishReason = InboxReason | "already_published";

export interface PublishDecision {
  decision: "publish" | "inbox" | "noop";
  reasons: PublishReason[];
}

function normUnit(unit: string): string {
  return unit.trim().toLowerCase();
}

export function decidePublish(input: PublishGateInput): PublishDecision {
  const { primary, secondary, quoteVerified, tier, published, cumulative } = input;
  const found = new Set<InboxReason>();

  if (!quoteVerified) found.add("quote_unverified");
  if (tier !== "company_disclosed") found.add("tier_requires_review");

  // A non-finite value is never agreement, whichever reading carries it and
  // whether or not there is a second reading: NaN must not reach a page.
  if (!Number.isFinite(primary.value)) found.add("value_mismatch");

  if (secondary === null) {
    found.add("no_second_reading");
  } else {
    if (primary.metric !== secondary.metric) found.add("metric_mismatch");
    // Exact equality, no tolerance: two models rounding the same sentence
    // differently is a disagreement the owner should see.
    if (!Number.isFinite(secondary.value) || primary.value !== secondary.value) found.add("value_mismatch");
    if (normUnit(primary.unit) !== normUnit(secondary.unit)) found.add("unit_mismatch");
    if (primary.asOf !== secondary.asOf) found.add("as_of_mismatch");
  }

  const primaryUnit = normUnit(primary.unit);
  const sameDate = published.filter((p) => p.asOf === primary.asOf);
  if (sameDate.some((p) => p.value !== primary.value || normUnit(p.unit) !== primaryUnit)) {
    found.add("conflicts_with_published");
  }

  // ISO dates compare correctly as strings.
  if (
    cumulative &&
    published.some(
      (p) => (p.asOf < primary.asOf && primary.value < p.value) || (p.asOf > primary.asOf && primary.value > p.value),
    )
  ) {
    found.add("cumulative_decreased");
  }

  if (found.size > 0) {
    return { decision: "inbox", reasons: INBOX_REASONS.filter((r) => found.has(r)) };
  }
  if (sameDate.some((p) => p.value === primary.value && normUnit(p.unit) === primaryUnit)) {
    return { decision: "noop", reasons: ["already_published"] };
  }
  return { decision: "publish", reasons: [] };
}
