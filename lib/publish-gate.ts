export type PublishedFact = {
  value: number;
  unit: string;
  asOf: string; // ISO calendar date (YYYY-MM-DD)
};

export type Reading = PublishedFact & {
  metric: string;
  quote: string;
};

export type PublishInput = {
  primary: Reading;
  secondary: Reading | null;
  quoteVerified: boolean;
  tier: "company_disclosed" | "regulatory" | "press_reported" | "community_tracked";
  published: readonly PublishedFact[]; // Same company and metric as primary
  cumulative: boolean;
};

type InboxReason =
  | "quote_unverified"
  | "tier_requires_review"
  | "no_second_reading"
  | "metric_mismatch"
  | "value_mismatch"
  | "unit_mismatch"
  | "as_of_mismatch"
  | "conflicts_with_published"
  | "cumulative_decreased";

export type PublishDecision =
  | { decision: "publish"; reasons: [] }
  | { decision: "inbox"; reasons: InboxReason[] }
  | { decision: "noop"; reasons: ["already_published"] };

function normalizeUnit(unit: string): string {
  return unit.trim().toLowerCase();
}

export function decidePublish({
  primary,
  secondary,
  quoteVerified,
  tier,
  published,
  cumulative,
}: PublishInput): PublishDecision {
  const reasons: InboxReason[] = [];
  const unit = normalizeUnit(primary.unit);

  if (!quoteVerified) reasons.push("quote_unverified");
  if (tier !== "company_disclosed") reasons.push("tier_requires_review");
  if (secondary === null) {
    reasons.push("no_second_reading");
  } else {
    if (primary.metric !== secondary.metric) reasons.push("metric_mismatch");
    if (
      !Number.isFinite(primary.value) ||
      !Number.isFinite(secondary.value) ||
      primary.value !== secondary.value
    ) {
      reasons.push("value_mismatch");
    }
    if (unit !== normalizeUnit(secondary.unit)) reasons.push("unit_mismatch");
    if (primary.asOf !== secondary.asOf) reasons.push("as_of_mismatch");
  }

  // Check all dates before deciding on a duplicate. History can arrive in any order.
  let alreadyPublished = false;
  let conflict = false;
  let decreased = false;
  for (const fact of published) {
    if (fact.asOf === primary.asOf) {
      if (fact.value === primary.value && normalizeUnit(fact.unit) === unit) {
        alreadyPublished = true;
      } else {
        conflict = true;
      }
    } else if (cumulative) {
      if (fact.asOf < primary.asOf && fact.value > primary.value) decreased = true;
      if (fact.asOf > primary.asOf && fact.value < primary.value) decreased = true;
    }
  }
  if (conflict) reasons.push("conflicts_with_published");
  if (decreased) reasons.push("cumulative_decreased");

  if (reasons.length) return { decision: "inbox", reasons };
  if (alreadyPublished) return { decision: "noop", reasons: ["already_published"] };
  return { decision: "publish", reasons: [] };
}
