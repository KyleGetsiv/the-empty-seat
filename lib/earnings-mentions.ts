// lib/earnings-mentions.ts
//
// Client-safe vocabulary for the earnings review queue. No zod, no supabase,
// no process.env: the review queue's client components import from here, and
// lib/extraction/schema.ts builds its zod enums on top of the same lists so
// there is one source of truth for the mention vocabulary.

export const MENTION_TYPES = [
  "revenue_reference",
  "city_count",
  "ride_count",
  "fleet_size",
  "capex",
  "operating_loss",
  "strategic_commentary",
  "forward_guidance",
  "competitive_reference",
  "safety_reference",
  "other",
] as const;
export type MentionType = (typeof MENTION_TYPES)[number];

// Mention types that promote to a disclosed_metrics row on approval, and the
// disclosed_metrics.metric slug each maps to. A mention of one of these types
// with no number attached cannot promote, which is what the needs-a-number
// prompt in the review queue is for.
export const METRIC_PROMOTION: Record<string, string> = {
  ride_count: "weekly_rides",
  city_count: "cities_count",
  fleet_size: "fleet_size",
};

// --- promotion slug resolution (4.12) --------------------------------------
//
// The disclosed_metrics slugs a mention may promote to. Note what is absent:
// revenue_usd, operating_loss_usd and capex_usd are valid extraction slugs
// but have no disclosed_metrics home until the Other Bets walk (4.8), so a
// mention carrying one promotes NOTHING rather than falling through.
// autonomous_miles_cumulative joined on 2026-12-24 (lane 10): the owner
// chose to let all four scoreboard rows publish from filings, and miles is
// one of them. Only the eight-company reading can name it.
export const PROMOTABLE_METRICS = [
  "weekly_rides",
  "cumulative_trips",
  "fleet_size",
  "cities_count",
  "autonomous_miles_cumulative",
] as const;

export function isPromotableMetric(slug: string): boolean {
  return (PROMOTABLE_METRICS as readonly string[]).includes(slug);
}

// Which disclosed_metrics slug an approved mention publishes as.
//
// The model's own reading wins. `mention_type` is only a fallback for when
// the model named no quantity, because that type is too coarse to decide
// with: `ride_count` covers both "more than 400,000 rides every week" and
// "more than 4 million passenger trips to date", and METRIC_PROMOTION forced
// the weekly reading on both. That single ambiguity produced both bad rows
// fix(4.5) corrected, and in both cases the model had already read
// `cumulative_trips` correctly; only the map overrode it.
//
// A model slug that is valid but not promotable returns null rather than
// falling back. Falling back would file a revenue figure as weekly rides,
// which is the original bug wearing a different hat.
export function resolvePromotionSlug(
  metricSlug: string | null | undefined,
  mentionType: string
): string | null {
  if (metricSlug && metricSlug !== "other") {
    return isPromotableMetric(metricSlug) ? metricSlug : null;
  }
  return METRIC_PROMOTION[mentionType] ?? null;
}

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const EVENT_TYPES = [
  "10-K",
  "10-Q",
  "8-K",
  "earnings_call",
  "shareholder_letter",
  "investor_day",
  "press_release",
] as const;

export const PROCESSING_STATUSES = ["pending", "extracted", "reviewed", "failed"] as const;

export function isMetricType(mentionType: string): boolean {
  return Boolean(METRIC_PROMOTION[mentionType]);
}

// --- display vocabulary (4.6a) ---------------------------------------------
//
// Labels for the public earnings pages. They live here rather than in the
// page files so the timeline, the permalink, and 4.6b's client-side filter
// all read one list, and so a new mention_type cannot ship with a label on
// one surface and a raw slug on another.

export const EVENT_TYPE_LABELS: Record<string, string> = {
  "10-K": "Annual report (10-K)",
  "10-Q": "Quarterly report (10-Q)",
  "8-K": "Earnings release (8-K)",
  earnings_call: "Earnings call",
  shareholder_letter: "Shareholder letter",
  investor_day: "Investor day",
  press_release: "Press release",
};

// The short form, for chips and page titles where the parenthetical is noise.
export const EVENT_TYPE_SHORT: Record<string, string> = {
  "10-K": "10-K",
  "10-Q": "10-Q",
  "8-K": "8-K",
  earnings_call: "Earnings call",
  shareholder_letter: "Shareholder letter",
  investor_day: "Investor day",
  press_release: "Press release",
};

export const MENTION_TYPE_LABELS: Record<string, string> = {
  revenue_reference: "Revenue",
  city_count: "Cities",
  ride_count: "Rides",
  fleet_size: "Fleet",
  capex: "Capex",
  operating_loss: "Operating loss",
  strategic_commentary: "Strategy",
  forward_guidance: "Guidance",
  competitive_reference: "Competition",
  safety_reference: "Safety",
  other: "Other",
};

// Every slug in METRIC_SLUGS (lib/extraction/schema.ts). The first four
// promote to disclosed_metrics; the financial ones feed the Other Bets walk
// (4.8). Without an entry here the fallback renders the raw slug, which is
// how "operating loss usd" reached the browser in 4.6a.
export const METRIC_LABELS: Record<string, string> = {
  weekly_rides: "weekly rides",
  cumulative_trips: "cumulative trips",
  fleet_size: "fleet size",
  cities_count: "cities",
  revenue_usd: "revenue",
  operating_loss_usd: "operating loss",
  capex_usd: "capital expenditure",
  other: "figure",
};

export function eventTypeLabel(eventType: string): string {
  return EVENT_TYPE_LABELS[eventType] ?? eventType;
}

export function eventTypeShort(eventType: string): string {
  return EVENT_TYPE_SHORT[eventType] ?? eventType;
}

export function mentionTypeLabel(mentionType: string): string {
  return MENTION_TYPE_LABELS[mentionType] ?? mentionType;
}

// The kind chip beside a figure. The model files a mention under one type
// and reads a metric from it, and the two can disagree: "Revenue" beside
// "$7,500,000,000 operating loss" (Alphabet's FY 2025 10-K, on the live
// page 2026-12-26). Where the stored type is a money type or "other", the
// metric knows better what the figure is. A type such as Guidance or
// Strategy is kept: it says something the metric does not.
const METRIC_KIND: Record<string, string> = {
  revenue_usd: "revenue_reference",
  operating_loss_usd: "operating_loss",
  capex_usd: "capex",
  weekly_rides: "ride_count",
  cumulative_trips: "ride_count",
  fleet_size: "fleet_size",
  cities_count: "city_count",
};
const YIELDS_TO_METRIC = new Set(["revenue_reference", "operating_loss", "capex", "other"]);

export function chipTypeLabel(mentionType: string, metricSlug: string | null | undefined): string {
  const kind = metricSlug ? METRIC_KIND[metricSlug] : undefined;
  return mentionTypeLabel(kind && YIELDS_TO_METRIC.has(mentionType) ? kind : mentionType);
}

export function metricLabel(metric: string): string {
  return METRIC_LABELS[metric] ?? metric.replace(/_/g, " ");
}

// A figure with its label, for a chip or a card: "2,768 vehicles fleet
// size", "$372 revenue". Where the unit and the label are the same word the
// unit is said once: "3 cities", where the profile pages showed "3 cities
// cities" (found reading the live site, 2026-12-26).
export function figureWithLabel(value: number, unit: string | null | undefined, metricSlug: string, quote?: string | null): string {
  // A number that is none of the site's measures has no label worth
  // saying: with a unit it read "30 cities figure" on the live profile
  // (2026-12-26). The unit says what it is.
  if (metricSlug === "other" && unit && unit.trim() !== "") return formatMetricValue(value, unit, metricSlug, quote);
  const label = metricLabel(metricSlug);
  const words = label.toLowerCase().split(/\s+/);
  // "20,000 rides cumulative trips": a ride and a trip are one thing here.
  const journeys = /\b(?:rides?|trips?)$/i;
  const repeats = !!unit && (words.includes(unit.trim().toLowerCase()) || (journeys.test(unit.trim()) && journeys.test(label)));
  // A share of revenue is not a revenue figure: no label that calls it one.
  if (metricSlug.endsWith("_usd") && figureCurrency(unit, quote) === "percent") return formatMetricValue(value, unit, metricSlug, quote);
  return `${formatMetricValue(value, repeats ? null : unit, metricSlug, quote)} ${label}`;
}

// Event dates are stored as a plain date, so they are formatted in UTC. Doing
// it in local time renders "April 28" for a filing dated the 29th to anyone
// west of Greenwich, which is the kind of quiet inaccuracy this site exists
// to avoid.
export function formatEventDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatEventDateShort(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Metric values are stored in base units. Grouping separators and a currency
// symbol only; never rounded to "$382M", because the disclosed figure is the
// fact and the rounding would be ours. Dollar figures drop the redundant
// "USD" that otherwise reads as "$382,000,000 USD revenue usd".
// What a money figure is counted in, read from the evidence and never
// assumed. The measures are named "_usd" because the pipeline was built on
// Alphabet's filings; Baidu and WeRide report in renminbi, and until
// 2026-12-26 their figures were shown with a dollar sign ("$100,000,000
// revenue" beside a quote that says "RMB100 Million"). The stated unit
// decides first, then the quote's own wording. "percent" means the number
// was never money ("more than 90% of our Robotaxi revenue").
export type FigureCurrency = "usd" | "rmb" | "percent" | "other" | "ambiguous" | "unstated";

// Dollars, however the unit is dressed: "USD", "US$", "USD (millions)",
// "US dollars in thousands". Alphabet's table readings carry the second
// kind, and for a day (2026-12-26) they read "370,000,000 USD (millions)".
const USD_UNIT = /^(?:usd|us\$|\$|u\.s\. dollars?|us dollars?|dollars?)(?![a-z])/i;
// "RMB100 Million" has no word boundary after RMB, so the test is "not followed by a letter".
const RMB_WORD = /\b(?:RMB|CNY|renminbi|yuan)(?![a-z])|\u00a5/i;
const PERCENT_UNIT = /^(?:%|percent(?:age)?(?:\s.*)?|pct)$/i;

// The unit a figure is displayed with. A reading from extraction version 6
// on carries its own currency code; when it does, that code is the unit of
// a money figure, whatever the free-text unit says. Older readings have
// none and fall back to the unit, then to the quote (figureCurrency).
export function storedUnit(unit: string | null | undefined, currency: string | null | undefined): string | null {
  const code = (currency ?? "").trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) return code === "CNY" ? "RMB" : code;
  return unit ?? null;
}

// A dollar amount in the quote: "US$", "USD", or a bare "$" that is not
// part of an "RMB$" prefix.
function mentionsDollars(quote: string): boolean {
  return /US\$|\bUSD\b|\$/.test(quote.replace(/RMB\s*\$/gi, "RMB"));
}

export function figureCurrency(unit: string | null | undefined, quote?: string | null): FigureCurrency {
  const u = (unit ?? "").trim();
  const q = quote ?? "";
  if (PERCENT_UNIT.test(u)) return "percent";
  if (RMB_WORD.test(u)) return "rmb";
  if (USD_UNIT.test(u)) {
    // A unit of "USD" beside a quote that speaks only of renminbi is the
    // measure's name leaking into the unit, not a currency anybody stated.
    return RMB_WORD.test(q) && !mentionsDollars(q) ? "rmb" : "usd";
  }
  if (u !== "") return "other";
  // No unit on the figure. Renminbi alone in the quote decides it. Both
  // currencies in the quote ("$17.7 million (RMB118.7 million)", or a table
  // headed with a convenience column) leave it undecided: which amount the
  // number is, is not on record, so no currency sign is put on it (Codex
  // review, pull request 98: a bare "$" was not counted as dollars here,
  // and a dollar amount was relabelled renminbi).
  if (RMB_WORD.test(q)) return mentionsDollars(q) ? "ambiguous" : "rmb";
  return "unstated";
}

export function formatMetricValue(
  value: number,
  unit?: string | null,
  metricSlug?: string | null,
  quote?: string | null
): string {
  const n = value.toLocaleString("en-US");
  const money = Boolean(metricSlug?.endsWith("_usd"));
  if (money || /^usd$/i.test(unit ?? "")) {
    const currency = figureCurrency(unit, quote);
    if (currency === "rmb") return value < 0 ? `-RMB ${Math.abs(value).toLocaleString("en-US")}` : `RMB ${n}`;
    if (currency === "percent") return `${n}%`;
    if (currency === "other") return `${n} ${(unit ?? "").trim()}`;
    if (currency === "ambiguous") return n;
    // A loss stated as a negative number: the sign goes before the
    // currency sign ("-$863,000,000", where the page read "$-863,000,000").
    return value < 0 ? `-$${Math.abs(value).toLocaleString("en-US")}` : `$${n}`;
  }
  return unit ? `${n} ${unit}` : n;
}
