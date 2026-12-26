// lib/review/triage.ts
// A recommendation for each thing waiting in the owner's review queues, so
// his review takes minutes. Pure. The job that prints the list
// (scripts/report-review-inbox.ts) reads the database and writes nothing.
// A recommendation is advice in a report. It approves and rejects nothing.

import { reasonText, type StoredReading } from "@/lib/review/mention-flags";
import { statementTier } from "@/lib/statement-tier";
import { isBareFragment } from "@/lib/prose";

export type Advice = "approve" | "approve_quote_only" | "reject" | "look";

export interface Recommendation {
  advice: Advice;
  why: string;
}

export const ADVICE_LABEL: Record<Advice, string> = {
  approve: "Approve",
  approve_quote_only: "Approve the quote (no figure will publish)",
  reject: "Reject",
  look: "Needs your eye",
};

// Reasons that mean the two readings differ, or the figure clashes with
// what is published: only a person can settle these.
const NEEDS_EYE = new Set([
  "value_mismatch",
  "unit_mismatch",
  "metric_mismatch",
  "subject_mismatch",
  "scope_mismatch",
  "coverage_mismatch",
  "achieved_mismatch",
  "as_of_mismatch",
  "conflicts_with_published",
  "cumulative_decreased",
  "definition_unclear",
  "quote_states_another_date",
  "low_confidence",
]);

export interface PendingMention {
  quote_text: string;
  reading: StoredReading | null;
  filerSlug: string | null;
  subjectSlug: string | null;
}

export function recommendMention(m: PendingMention): Recommendation {
  if (isBareFragment(m.quote_text)) return { advice: "reject", why: "the quote is a table fragment or heading, not a statement" };
  const r = m.reading;
  const hasFigure = !!r && typeof r.value === "number";
  if (!hasFigure) return { advice: "approve", why: "a verified quote with no figure attached" };
  const reasons = r.gate?.reasons ?? [];
  if (reasons.includes("previously_rejected")) return { advice: "reject", why: "you rejected this figure before" };
  if (reasons.includes("quote_unverified")) return { advice: "reject", why: "the quote did not verify against the source" };
  if (m.filerSlug && m.subjectSlug && statementTier(m.filerSlug, m.subjectSlug) !== "company_disclosed") {
    return { advice: "approve_quote_only", why: "another company's statement about the operator; the figure is not the operator's own" };
  }
  if (r.coverage === "part") return { advice: "approve_quote_only", why: "the figure covers part of the service, not the operator's total" };
  if (r.achieved === false) return { advice: "approve_quote_only", why: "the figure is a target or forecast" };
  if (r.metric === "other") return { advice: "approve_quote_only", why: "the number is not one of the site's four scoreboard measures" };
  const eye = reasons.filter((x) => NEEDS_EYE.has(x));
  if (eye.length > 0) return { advice: "look", why: eye.map(reasonText).join("; ") };
  if (r.gate?.decision === "publish") return { advice: "approve", why: "both models agreed on every point" };
  if (reasons.length > 0) return { advice: "look", why: reasons.map(reasonText).join("; ") };
  return { advice: "look", why: "a figure that was never checked by the second model" };
}

export interface PendingProposal {
  tier: string | null;
  gate_reasons: readonly string[];
  hasQuote: boolean;
}

export function recommendProposal(p: PendingProposal): Recommendation {
  const reasons = [...p.gate_reasons];
  if (!p.hasQuote || reasons.includes("quote_unverified")) return { advice: "reject", why: "no verified quote behind it" };
  if (reasons.includes("rejected_before") || reasons.includes("previously_rejected")) return { advice: "reject", why: "you rejected this figure before" };
  const eye = reasons.filter((x) => NEEDS_EYE.has(x));
  if (eye.length > 0) return { advice: "look", why: eye.map(reasonText).join("; ") };
  if (reasons.includes("conflicts_with_published")) return { advice: "look", why: "it would change a figure already published" };
  if (p.tier === "press_reported" || p.tier === "community_tracked") return { advice: "look", why: "a press or community figure; the quote verified, the judgment is whether to show it" };
  if (reasons.includes("source_not_the_operators_own")) return { advice: "approve", why: "the quote verified; held only because it was read from a copy of the company's release" };
  if (reasons.includes("converted_figure")) return { advice: "approve", why: "the quote verified; held only because the figure was converted from another unit" };
  if (reasons.includes("no_second_reading") || reasons.includes("second_reading_failed")) return { advice: "look", why: "the second model did not confirm it" };
  return { advice: "approve", why: "the quote verified and nothing else is flagged" };
}

const ORDER: Advice[] = ["approve", "approve_quote_only", "reject", "look"];

export function groupByAdvice<T extends { rec: Recommendation }>(items: readonly T[]): { advice: Advice; items: T[] }[] {
  return ORDER.map((advice) => ({ advice, items: items.filter((i) => i.rec.advice === advice) })).filter((g) => g.items.length > 0);
}
