// lib/disclosed-metric-slugs.ts
// The metric slugs disclosed_metrics rows may carry. One list, used by the
// admin editor, the scoreboard mapping and the refresh proposer, so a slug
// one of them writes is always a slug the others know. Client-safe.
//
// (Reference: the editor's own list lacked the miles slug; opening a miles
// row would have preselected weekly_rides and a save would have rewritten
// the row as rides. Codex review, pull request 24.)

export const DISCLOSED_METRIC_SLUGS = [
  "weekly_rides",
  "cumulative_trips",
  "fleet_size",
  "cities_count",
  "autonomous_miles_cumulative",
] as const;

// The options an editor offers for a row: every known slug, plus the row's
// own if it is one this list does not know. A select must always be able
// to show the value it was given, or saving silently changes it.
export function metricOptionsFor(current?: string | null): string[] {
  const known: string[] = [...DISCLOSED_METRIC_SLUGS];
  return current && !known.includes(current) ? [...known, current] : known;
}
