import { storedUnit } from "@/lib/earnings-mentions";
// lib/earnings-types.ts
//
// Client-safe view types for the public earnings pages (module 4.6a),
// following the lib/landscape.ts + lib/landscape-types.ts split: the server
// queries live in lib/earnings-public.ts, the shapes and pure helpers live
// here so client components (and 4.6b's search filter) can import them
// without dragging in supabase.

export interface PublicMention {
  id: string;
  mentionType: string;
  quoteText: string;
  speaker: string | null;
  confidence: string;
  annotation: string | null;
  metricSlug: string | null;
  metricValue: number | null;
  metricUnit: string | null;
  metricPeriod: string | null;
  promoted: boolean;
  locator: string | null;
  // Who the mention is about: its own subject when it has one, otherwise
  // the subject of the event it came from. Null only where the caller gave
  // neither (the operator profile, which already knows its operator).
  subjectName: string | null;
}

// Why an event shows no quotes. These are four different facts and the
// timeline says which one applies. Collapsing them was the hole found at
// 4.6a planning: RLS exposes every earnings_events row to anon regardless of
// processing_status, and the daily EDGAR action means an unreviewed filing
// exists most weeks. Rendering that as "no Waymo mentions" would state that
// Alphabet said nothing when the truth is that nobody has looked yet, which
// is the same quiet-failure-as-success pattern the CPUC scraper was fixed for.
export type EventPresence =
  | "has_mentions"
  | "awaiting_review"
  | "no_relevant_passages"
  | "no_approved_mentions";

export interface SluggableEventFields {
  companySlug: string;
  fiscalPeriod: string;
  eventType: string;
  // The document's date (YYYY-MM-DD). Part of an 8-K's permalink; see
  // lib/earnings-slug.ts.
  eventDate?: string;
  // The event's own id. The first characters end a 6-K's permalink, because
  // a foreign filer can furnish two on one day; see lib/earnings-slug.ts.
  id?: string;
}

export interface PublicEarningsEvent extends SluggableEventFields {
  id: string;
  slug: string;
  filerName: string;
  // The event's own subject (earnings_events.subject_company_id).
  subjectName: string;
  // Who the event's approved mentions are actually about, most mentioned
  // first; the event's own subject when it has no approved mentions. A call
  // can discuss several operators, so titles and headings use this, never a
  // fixed company name (plans/lane-3-earnings-eight-companies.md, part A2).
  subjects: string[];
  eventDate: string;
  processingStatus: string;
  reviewComplete: boolean;
  extractionChunks: number | null;
  extractionModel: string | null;
  extractionVersion: number | null;
  sourceUrl: string | null;
  sourceTitle: string | null;
  sourcePublisher: string | null;
  mentions: PublicMention[];
  presence: EventPresence;
}

export function presenceFor(
  processingStatus: string,
  extractionChunks: number | null,
  approvedCount: number
): EventPresence {
  if (approvedCount > 0) return "has_mentions";
  if (processingStatus === "pending" || processingStatus === "failed") return "awaiting_review";
  if (extractionChunks === 0) return "no_relevant_passages";
  return "no_approved_mentions";
}

// The line the timeline and the permalink both show when there is nothing to
// quote. Written as sentences rather than labels because each one is a
// different claim about the document, and the difference is the point.
export const PRESENCE_COPY: Record<Exclude<EventPresence, "has_mentions">, string> = {
  awaiting_review:
    "Stored, not yet read. Nothing from this document is published yet.",
  // "Matched the search", not "mentions no operator": an older reading
  // searched only for Waymo and Other Bets, a newer one for every operator,
  // and this line has to be true of both (plans/voice.md, lane 42c).
  no_relevant_passages: "No passage in this document matched the search.",
  // Deliberately does not say "nothing survived review". That would claim
  // statements were extracted and then rejected, and this page cannot tell
  // that apart from nothing having been extracted at all: earnings_events
  // records extraction_chunks and mentions_dropped but no extracted total,
  // and RLS shows anon approved mentions only. Adding a mentions_extracted
  // column would let the two be distinguished honestly; until then the
  // wording has to be true in both cases.
  no_approved_mentions: "Reviewed. Nothing from this document is published.",
};

// The provenance line for a document read in zero passages. The first
// reading (schema v1) searched only for Waymo and Other Bets, so it can say
// so. Every later reading searched for every operator, and for those the
// line names no company: on a Tesla or Baidu document "no Waymo passages"
// was true and beside the point (found on the live site, 2026-12-28).
export function noPassagesNote(extractionVersion: number | null): string {
  return extractionVersion === 1 ? "no Waymo or Other Bets passages found in the document" : "no passage in the document matched the search";
}

type MetricJson = { metric?: string; value?: number; unit?: string; currency?: string | null; period?: string } | null;

// A waymo_mentions row as the public pages show it. Lives here, not in
// earnings-public.ts, so every surface that shows a mention (timeline,
// permalink, operator profile) builds the same shape from the same columns.
// eventSubjectName: the display name of the event's subject, used when the
// mention row carries no subject of its own (every mention before 0014).
export function toMention(row: Record<string, unknown>, eventSubjectName: string | null = null): PublicMention {
  const own = (row.subject ?? null) as { display_name?: string } | null;
  const em = (row.extracted_metric ?? null) as MetricJson;
  return {
    id: row.id as string,
    mentionType: row.mention_type as string,
    quoteText: row.quote_text as string,
    speaker: (row.speaker as string | null) ?? null,
    confidence: row.confidence as string,
    annotation: (row.kyle_annotation as string | null) ?? null,
    metricSlug: em?.metric ?? null,
    metricValue: typeof em?.value === "number" ? em.value : null,
    metricUnit: storedUnit(em?.unit, em?.currency),
    metricPeriod: em?.period ?? null,
    promoted: Boolean(row.disclosed_metric_id),
    locator: (row.page_or_timestamp as string | null) ?? null,
    subjectName: own?.display_name ?? eventSubjectName,
  };
}

// The operators an event's approved mentions are about: most mentioned
// first, ties by name. With no mentions, the event's own subject.
export function subjectsOf(mentions: readonly Pick<PublicMention, "subjectName">[], eventSubjectName: string): string[] {
  const counts = new Map<string, number>();
  for (const m of mentions) {
    const name = m.subjectName ?? eventSubjectName;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size === 0) return [eventSubjectName];
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

// "Waymo", "Waymo and Tesla", "Waymo, Tesla and Zoox".
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// True when a list of mentions is about more than one operator, in which
// case each one has to say which.
export function isMixedSubject(subjects: readonly string[]): boolean {
  return subjects.length > 1;
}

