// lib/extraction/schema.ts
//
// The contract between the extraction model and the waymo_mentions table.
// The Zod schema is the single source of truth: it is converted to the JSON
// Schema handed to the model as a tool definition, and it validates what
// comes back before anything touches the database.
//
// EXTRACTION_VERSION is bumped whenever the prompt, schema, chunking, or
// verification rules change in a way that could alter output. Events carry
// the version they were processed with, so a future re-run can target only
// stale ones.

import { z } from "zod";
import { MENTION_TYPES } from "@/lib/earnings-mentions";
import { SUBJECTS, type ExtractionScope } from "./subjects";

export const EXTRACTION_VERSION = 1;

// The eight-speaker extraction (lane 3 part A): a different prompt and a
// schema with a subject on every mention, so a different version. Events
// record the version they were read with; the two never mix silently.
export const EXTRACTION_VERSION_ALL = 2;

export function extractionVersionFor(scope: ExtractionScope): number {
  return scope === "all" ? EXTRACTION_VERSION_ALL : EXTRACTION_VERSION;
}

// Model decision recorded in CLAUDE.md (Phase 4). Overridable per
// environment so a re-run can be pinned to a specific dated snapshot.
export const EXTRACTION_MODEL = process.env.EXTRACTION_MODEL || "claude-sonnet-5";

// Estimated pricing per million tokens, used only for the Slack cost line.
// Real billing is what Anthropic charges; these are labelled "est." in
// every message that shows them.
export const PRICE_USD_PER_MTOK_IN = Number(process.env.EXTRACTION_PRICE_IN || 3);
export const PRICE_USD_PER_MTOK_OUT = Number(process.env.EXTRACTION_PRICE_OUT || 15);

// The mention vocabulary lives in lib/earnings-mentions.ts (client-safe, so
// the review queue's client components can read it without pulling zod into
// the browser bundle). Re-exported here because the extraction pipeline has
// always imported it from this module.
export { MENTION_TYPES };
export type { MentionType } from "@/lib/earnings-mentions";

// Metric slugs the model may attach to a mention. The first four are the
// disclosed_metrics slugs (the review queue promotes ride_count -> weekly_rides
// and so on); the financial ones feed the Other Bets walk (4.8).
export const METRIC_SLUGS = [
  "weekly_rides",
  "cumulative_trips",
  "fleet_size",
  "cities_count",
  "revenue_usd",
  "operating_loss_usd",
  "capex_usd",
  "other",
] as const;

export const ExtractedMetricSchema = z.object({
  metric: z.enum(METRIC_SLUGS).describe("Which quantity the number measures."),
  value: z
    .number()
    .describe(
      "The number as a plain numeric value in base units: rides per week as a count (250000 not 250K), dollars as dollars (1800000000 not 1.8B)."
    ),
  unit: z
    .string()
    .nullable()
    .describe("Unit as stated, e.g. 'paid rides per week', 'USD', 'cities', or null."),
  period: z
    .string()
    .nullable()
    .describe(
      "The period the figure applies to as stated in the text, e.g. 'Q1 2026', 'as of April 2026', 'full year 2025', or null if not stated."
    ),
  scope: z
    .enum(["waymo", "other_bets"])
    .describe(
      "'waymo' if the figure is explicitly about Waymo; 'other_bets' if it is an Other Bets segment figure (which contains Waymo but is not Waymo alone)."
    ),
});
export type ExtractedMetric = z.infer<typeof ExtractedMetricSchema>;

export const MentionSchema = z.object({
  locator: z
    .string()
    .describe("The bracketed passage id the quote comes from, exactly as labelled in the input, e.g. 't42' or 'p118'."),
  quote_text: z
    .string()
    .min(10)
    .describe(
      "A verbatim, contiguous excerpt from the labelled passage: the sentence or sentences that mention Waymo. Copy characters exactly; do not paraphrase, abbreviate, or stitch non-adjacent sentences together."
    ),
  speaker: z
    .string()
    .nullable()
    .describe("For call transcripts, the speaker's name as labelled on the passage. Null for filings and press releases."),
  mention_type: z.enum(MENTION_TYPES),
  extracted_metric: ExtractedMetricSchema.nullable().describe(
    "Populate only when the quote states a specific number for a Waymo or Other Bets quantity. Otherwise null."
  ),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe(
      "high: the quote is unambiguously about Waymo and, if a metric is attached, the number and its meaning are explicit. medium: some interpretation was needed (e.g. 'the business' clearly refers back to Waymo). low: plausible but uncertain."
    ),
});
export type ExtractedMention = z.infer<typeof MentionSchema>;

// --- the eight-speaker schema (scope "all") --------------------------------
//
// Same shape plus the operator each statement is about, chosen from a closed
// list built from lib/extraction/subjects.ts: the list the passage filter is
// built from, so a term that lets a passage through always has a subject.

export const SUBJECT_SLUGS = SUBJECTS.map((s) => s.slug) as [string, ...string[]];

// What a figure covers. 'operator': the robotaxi business itself.
// 'parent_segment': a reporting segment that contains it and other things
// (Alphabet's Other Bets). The Waymo-only schema calls these 'waymo' and
// 'other_bets'; those names would be wrong on a Baidu figure.
export const WIDE_METRIC_SCOPES = ["operator", "parent_segment"] as const;

// The wide reading can also name cumulative miles without a human driving,
// a scoreboard measure the Waymo-only list never had. Added after the first
// real evaluation (Tesla, 2026-12-23) filed "nearly two million cumulative
// unsupervised miles" under 'other'. Not promotable yet: lib/earnings-mentions
// decides that, and a valid slug it does not list promotes nothing.
export const WIDE_METRIC_SLUGS = [
  "weekly_rides",
  "cumulative_trips",
  "fleet_size",
  "cities_count",
  "revenue_usd",
  "operating_loss_usd",
  "capex_usd",
  "autonomous_miles_cumulative",
  "other",
] as const;

export const WideExtractedMetricSchema = ExtractedMetricSchema.extend({
  metric: z
    .enum(WIDE_METRIC_SLUGS)
    .describe(
      "Which quantity the number measures. 'autonomous_miles_cumulative' is cumulative miles driven with no human driving (driverless, unsupervised, rider-only). 'fleet_size' is vehicles in the robotaxi service, never factory capacity, production or deliveries."
    ),
  scope: z
    .enum(WIDE_METRIC_SCOPES)
    .describe(
      "'operator' if the figure is explicitly about the robotaxi operator named in subject_company_slug; 'parent_segment' if it is a figure for a larger reporting segment that contains that operator (for example Alphabet's Other Bets, which contains Waymo but is not Waymo alone)."
    ),
});

export const WideMentionSchema = MentionSchema.extend({
  subject_company_slug: z
    .enum(SUBJECT_SLUGS)
    .describe(
      "The robotaxi operator this statement is about, from the closed list in the instructions. One operator per mention. If a sentence is about two operators, record it once per operator."
    ),
  quote_text: z
    .string()
    .min(10)
    .describe(
      "A verbatim, contiguous excerpt from the labelled passage: the sentence or sentences about the operator. Copy characters exactly; do not paraphrase, abbreviate, or stitch non-adjacent sentences together."
    ),
  extracted_metric: WideExtractedMetricSchema.nullable().describe(
    "Populate only when the quote states a specific number for a quantity of the operator or of a reporting segment that contains it. Otherwise null."
  ),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe(
      "high: the quote is unambiguously about the operator and, if a metric is attached, the number and its meaning are explicit. medium: some interpretation was needed (for example 'the service' clearly refers back to the operator). low: plausible but uncertain, including when which operator is meant is uncertain."
    ),
});
export type WideExtractedMention = z.infer<typeof WideMentionSchema>;

export const WideExtractionOutputSchema = z.object({
  mentions: z.array(WideMentionSchema).describe("Every qualifying passage in the input. Empty array if none qualify."),
});

export function mentionSchemaFor(scope: ExtractionScope) {
  return scope === "all" ? WideMentionSchema : MentionSchema;
}

export const ExtractionOutputSchema = z.object({
  mentions: z.array(MentionSchema).describe("Every qualifying passage in the input. Empty array if none qualify."),
});
export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;

// Repairs the shapes the model gets wrong in practice without failing the
// whole event: a stringified mentions array, an unknown metric slug (mapped
// to 'other'), an unknown mention_type (mapped to 'other'), a stringified
// or malformed extracted_metric (set to null). Per-mention validation then
// runs in extract.ts and drops individual mentions that still fail.
//
// The subject is deliberately NOT repaired: an unknown or missing
// subject_company_slug has no safe default (guessing one would attribute a
// statement to the wrong company), so that mention fails validation and is
// dropped and logged.
export function coerceExtractionOutput(raw: unknown, scope: ExtractionScope = "waymo"): { mentions: unknown[] } | null {
  let obj = raw;
  if (typeof obj === "string") {
    try { obj = JSON.parse(obj); } catch { return null; }
  }
  if (!obj || typeof obj !== "object") return null;
  let mentions = (obj as { mentions?: unknown }).mentions;
  if (typeof mentions === "string") {
    try { mentions = JSON.parse(mentions); } catch { return null; }
  }
  if (!Array.isArray(mentions)) return null;
  const out = mentions.map((m) => {
    if (!m || typeof m !== "object") return m;
    const mm = { ...(m as Record<string, unknown>) };
    if (typeof mm.extracted_metric === "string") {
      try { mm.extracted_metric = JSON.parse(mm.extracted_metric); } catch { mm.extracted_metric = null; }
    }
    if (mm.extracted_metric && typeof mm.extracted_metric === "object") {
      const em = { ...(mm.extracted_metric as Record<string, unknown>) };
      const known: readonly string[] = scope === "all" ? WIDE_METRIC_SLUGS : METRIC_SLUGS;
      if (typeof em.metric === "string" && !known.includes(em.metric)) em.metric = "other";
      if (typeof em.value === "string") { const n = Number(String(em.value).replace(/[,$]/g, "")); em.value = Number.isFinite(n) ? n : em.value; }
      if (scope === "all") {
        if (em.scope !== "operator" && em.scope !== "parent_segment") em.scope = "operator";
      } else if (em.scope !== "waymo" && em.scope !== "other_bets") em.scope = "waymo";
      if (em.unit === undefined) em.unit = null;
      if (em.period === undefined) em.period = null;
      mm.extracted_metric = em;
    } else if (mm.extracted_metric === undefined) {
      mm.extracted_metric = null;
    }
    if (typeof mm.mention_type === "string" && !(MENTION_TYPES as readonly string[]).includes(mm.mention_type)) mm.mention_type = "other";
    if (mm.speaker === undefined) mm.speaker = null;
    return mm;
  });
  return { mentions: out };
}

// JSON Schema for the tool definition. Zod 4 ships a converter; the model
// sees the same descriptions the validator enforces.
export function extractionToolInputSchema(scope: ExtractionScope = "waymo"): Record<string, unknown> {
  return z.toJSONSchema(scope === "all" ? WideExtractionOutputSchema : ExtractionOutputSchema) as Record<string, unknown>;
}
