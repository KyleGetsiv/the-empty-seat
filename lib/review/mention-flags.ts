// lib/review/mention-flags.ts
// What the earnings review queue tells the owner about one mention, and
// whether approving it may publish its figure. Pure and client-safe.
//
// Two problems found on 2026-12-23 in the approve-by-hand path, which the
// automatic path already refuses:
//   - approving a partner's statement (Uber about Waymo) published the
//     figure labeled as the operator's own disclosure;
//   - approving a figure for one city published it with scope "worldwide".
// Approving such a mention still approves the quote. It no longer publishes
// the figure, and the card says why.

import { statementTier } from "@/lib/statement-tier";

export interface StoredGate {
  decision?: string;
  reasons?: string[];
  second_model?: string;
  second?: { value?: number; unit?: string | null; period?: string | null } | null;
  checked_at?: string;
  applied?: boolean;
  created_figure?: boolean;
}

export interface StoredReading {
  metric?: string;
  value?: number;
  unit?: string | null;
  period?: string | null;
  scope?: string;
  coverage?: string | null;
  achieved?: boolean | null;
  gate?: StoredGate | null;
}

// Why the gate sent a figure to the inbox, in the owner's words.
export const REASON_TEXT: Record<string, string> = {
  quote_unverified: "the quote did not verify against the source",
  tier_requires_review: "it is not the operator's own statement",
  no_second_reading: "the second model did not find this figure in the passage",
  second_reading_failed: "the second model could not be asked",
  subject_mismatch: "the second model attributed this number to a different operator",
  scope_mismatch: "the models disagree on whether this is the operator's figure or a wider segment's",
  covers_part_of_service: "it covers part of the service, not the operator's total",
  coverage_mismatch: "the models disagree on whether it covers the whole service",
  not_an_achieved_figure: "it is a target or forecast, not something that has happened",
  achieved_mismatch: "the models disagree on whether it has already happened",
  metric_mismatch: "the models disagree on what is being measured",
  value_mismatch: "the models read different numbers",
  unit_mismatch: "the models read different units",
  as_of_mismatch: "the models read different periods",
  conflicts_with_published: "it conflicts with a figure already published for the same date",
  cumulative_decreased: "a running total would go down",
  low_confidence: "the first model was not confident",
  segment_figure: "it is a figure for a wider reporting segment",
  metric_not_publishable: "this kind of figure is not published from filings yet",
  metric_requires_review: "this kind of figure always needs your decision",
  definition_unclear: "the wording does not match the row's definition (a footprint or cities not said to carry the public, rides not said to be paid, one period's trips, vehicles not said to be robotaxis in service, or miles that are supervised, for one period, or not said to be a running total)",
  unit_needs_conversion: "it is in kilometers and needs a checked conversion",
  published_check_failed: "published figures could not be read",
  no_source: "the document has no source record",
  previously_rejected: "you rejected this figure before",
  rejections_check_failed: "past rejections could not be read",
  publish_failed: "publishing was attempted and failed",
};

export function reasonText(reason: string): string {
  return REASON_TEXT[reason] ?? reason.replace(/_/g, " ");
}

// Why approving this mention must not publish its figure, or null if it may.
// Only readings that positively say so block: a mention read before these
// fields existed (Alphabet's, read by the Waymo-only reading) is unaffected.
export function promotionBlock(reading: StoredReading | null, filerSlug: string | null, subjectSlug: string | null): string | null {
  if (filerSlug && subjectSlug && statementTier(filerSlug, subjectSlug) !== "company_disclosed") {
    return "This is another company's statement about the operator. Approving keeps the quote but does not publish the figure as the operator's own. To publish it, add it under Disclosed metrics with the right attribution.";
  }
  if (reading?.coverage === "part") {
    return "This figure covers part of the service (one city, one partner's app). Approving keeps the quote but does not publish the figure as the operator's total.";
  }
  if (reading?.achieved === false) {
    return "This is a target or forecast. Approving keeps the quote but does not publish the figure as something that happened.";
  }
  return null;
}

// Short notes shown on the card, most important first.
export function reviewerNotes(reading: StoredReading | null, opts: { filerName: string | null; subjectName: string | null; filerSlug: string | null; subjectSlug: string | null }): string[] {
  const notes: string[] = [];
  const gate = reading?.gate ?? null;
  if (gate?.applied) notes.push("Published automatically: two models agreed and the quote verified.");
  if (opts.filerSlug && opts.subjectSlug && statementTier(opts.filerSlug, opts.subjectSlug) !== "company_disclosed" && opts.filerName && opts.subjectName) {
    notes.push(`${opts.filerName} speaking about ${opts.subjectName}, not ${opts.subjectName}'s own statement.`);
  }
  if (reading?.coverage === "part") notes.push("Covers part of the service, not the operator's total.");
  if (reading?.achieved === false) notes.push("A target or forecast, not an achieved figure.");
  // The eight-company reading marks a number 'other' when it does not fit a
  // row's definition (a footprint that includes test cities, one quarter's
  // distance). The type select can still publish it; say so first.
  if (reading?.metric === "other" && typeof reading.value === "number" && (reading.coverage !== undefined || gate)) {
    notes.push("The model did not read this number as one of the site's standard figures (for example, a footprint that includes test cities). Check the quote against the row's definition before approving it as one.");
  }
  if (gate && !gate.applied) {
    const agreed = gate.decision === "publish";
    if (agreed) notes.push("Second model agreed on every point. Not published because automatic publishing was off.");
    else if (gate.reasons && gate.reasons.length > 0) notes.push(`Waiting for you because ${gate.reasons.map(reasonText).join("; ")}.`);
    if (gate.second && typeof gate.second.value === "number") {
      notes.push(`Second model read ${gate.second.value.toLocaleString("en-US")}${gate.second.unit ? ` ${gate.second.unit}` : ""}${gate.second.period ? `, ${gate.second.period}` : ""}.`);
    }
  }
  return notes;
}
