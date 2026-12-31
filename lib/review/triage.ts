// lib/review/triage.ts
// A recommendation for each thing waiting in the owner's review queues, so
// his review takes minutes. Pure. The job that prints the list
// (scripts/report-review-inbox.ts) reads the database and writes nothing.
// A recommendation is advice in a report. It approves and rejects nothing.

import { promotionBlock, reasonText, type StoredReading } from "@/lib/review/mention-flags";
import { resolvePromotionSlug } from "@/lib/earnings-mentions";
import { isBareFragment, readsAsProse } from "@/lib/prose";
import { readingColumnProblem } from "@/lib/review/reading-audit";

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
  // Decides, with the reading's metric, whether approval publishes a
  // figure at all (resolvePromotionSlug), exactly as the admin page does.
  mention_type: string;
  reading: StoredReading | null;
  filerSlug: string | null;
  subjectSlug: string | null;
}

export function recommendMention(m: PendingMention): Recommendation {
  if (isBareFragment(m.quote_text)) return { advice: "reject", why: "the quote is a table fragment or heading, not a statement" };
  const r = m.reading;
  const hasFigure = !!r && typeof r.value === "number";
  if (!hasFigure) {
    // A short label can have three words and still not be a sentence
    // ("Cybercab &gt;125,000 Production", recommended for approval by the
    // first live report, 2026-12-26). The rule that approves quotes with no
    // person looking is readsAsProse; a quote that fails it is not one to
    // wave through here either.
    if (!readsAsProse(m.quote_text)) return { advice: "look", why: "short, and may be a label or a table cell and not a sentence" };
    return { advice: "approve", why: "a verified quote with no figure attached" };
  }
  const reasons = r.gate?.reasons ?? [];
  // A table figure under the wrong period's column is a wrong number with a
  // verified quote. Nothing below would catch it (plans/lane-29).
  const column = readingColumnProblem({ quote_text: m.quote_text, value: r.value, period: r.period });
  if (column && !reasons.includes("previously_rejected") && !reasons.includes("quote_unverified")) return { advice: "look", why: column };
  if (reasons.includes("previously_rejected")) return { advice: "reject", why: "you rejected this figure before" };
  if (reasons.includes("quote_unverified")) return { advice: "reject", why: "the quote did not verify against the source" };
  // "No figure will publish" is said only where the admin's own approve
  // path would publish none: its promotion block, or no promotable measure
  // (Codex review, pull request 84).
  const block = promotionBlock(r, m.filerSlug, m.subjectSlug);
  if (block) {
    const why =
      r.coverage === "part" ? "the figure covers part of the service, not the operator's total"
      : r.achieved === false ? "the figure is a target or forecast"
      : "another company's statement about the operator; the figure is not the operator's own";
    // The block's order: a partner's statement first.
    const partner = block.startsWith("This is another company's statement");
    return { advice: "approve_quote_only", why: partner ? "another company's statement about the operator; the figure is not the operator's own" : why };
  }
  if (!resolvePromotionSlug(r.metric, m.mention_type)) return { advice: "approve_quote_only", why: "the number is not a measure the site publishes from a quote" };
  const eye = reasons.filter((x) => NEEDS_EYE.has(x));
  if (eye.length > 0) return { advice: "look", why: eye.map(reasonText).join("; ") };
  if (r.gate?.decision === "publish") return { advice: "approve", why: "both models agreed on every point" };
  if (reasons.length > 0) return { advice: "look", why: reasons.map(reasonText).join("; ") };
  return { advice: "look", why: "a figure that was never checked by the second model" };
}

// Would approving this quote in Admin put a figure on the scoreboard? The
// admin's own test (app/admin/(protected)/earnings/[id]/page.tsx): a
// promotable measure, a positive number, and no promotion block. The fix
// route approves a quote only where this is false (lane 54).
export function approvalPublishesFigure(m: PendingMention): boolean {
  const r = m.reading;
  if (!r || typeof r.value !== "number" || !(r.value > 0)) return false;
  if (!resolvePromotionSlug(r.metric, m.mention_type)) return false;
  return !promotionBlock(r, m.filerSlug, m.subjectSlug);
}

// Why approving this quote in Admin publishes the quote and not its number,
// or null when the number may go up with it. Lane 77b, the owner's yes of
// 2026-12-31: clearing the inbox with Approve had published a peak week as a
// weekly rate, kilometers as miles and "nearly 2 million" as exact, each of
// which this file's own advice had marked "needs your eye". Approve now
// publishes a number only where that advice is a plain approve (both models
// agreed on every point). Anything else is held, with the reason shown on
// the card, and the owner can still publish it there by ticking a box.
export function figureHold(m: PendingMention): string | null {
  if (!approvalPublishesFigure(m)) return null;
  const rec = recommendMention(m);
  return rec.advice === "approve" ? null : rec.why;
}

// Holds that, alone, still leave a verified company figure approvable.
const MILD_HOLD = new Set(["source_not_the_operators_own", "converted_figure", "tier_requires_review"]);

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
  // Every hold is weighed before any approve: a mild hold never hides a
  // missing second reading or any reason this file does not know (Codex
  // review, pull request 84).
  if (reasons.includes("no_second_reading") || reasons.includes("second_reading_failed")) return { advice: "look", why: "the second model did not confirm it" };
  const unknown = reasons.filter((x) => !MILD_HOLD.has(x));
  if (unknown.length > 0) return { advice: "look", why: unknown.map(reasonText).join("; ") };
  // A mild hold stops the proposer before the second model reads the
  // figure (decideAutoApply returns at the hold), so nothing on the row
  // says a second reading agreed. The quote verified; the number has had
  // one reader. That is the owner's to check, never a recommended approve
  // (Codex review, pull request 84).
  if (reasons.includes("source_not_the_operators_own")) return { advice: "look", why: "the quote verified, but it was read from a copy of the company's release and no second model checked the number" };
  if (reasons.includes("converted_figure")) return { advice: "look", why: "the quote verified, but the figure was converted from another unit and no second model checked the number" };
  return { advice: "approve", why: "the quote verified and nothing else is flagged" };
}

const ORDER: Advice[] = ["approve", "approve_quote_only", "reject", "look"];

export function groupByAdvice<T extends { rec: Recommendation }>(items: readonly T[]): { advice: Advice; items: T[] }[] {
  return ORDER.map((advice) => ({ advice, items: items.filter((i) => i.rec.advice === advice) })).filter((g) => g.items.length > 0);
}
