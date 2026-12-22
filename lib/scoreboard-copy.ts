// lib/scoreboard-copy.ts
// Wording shared by /scoreboard and the operator profiles, so the two pages
// cannot describe the same figure differently. Client-safe.

// The date on a snapshot is when the figure was recorded here, not when the
// operator disclosed it. Per-figure as-of dates arrive with lane 6.
export const RECORDED_DATE_LABEL = {
  prefix: "recorded",
  explain:
    "The date this figure was recorded here, from the source linked beside it. A record can carry forward an older disclosure, so the figure itself may describe an earlier date.",
};

// A per-figure row carries the disclosure's own date.
export const AS_OF_DATE_LABEL = {
  prefix: "as of",
  explain: "The date the figure describes, as stated in the source linked beside it.",
};

// The miles column holds each operator's own definition of autonomous miles.
export const AUTONOMOUS_MILES_LABEL = {
  label: "Autonomous miles",
  note: "Cumulative",
  explain:
    "Cumulative autonomous miles as each operator defines and reports them. Definitions differ, and some programs run with a safety operator on board, so this row is not like for like.",
};
