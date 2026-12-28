// lib/operators.ts
// Data behind /operators/[slug]. Spec: plans/lane-2-operator-profiles.md.
//
// Same structure for every operator. Nothing is filled in: a missing
// snapshot is four "Not disclosed" figures, an operator with no reviewed
// mentions gets an empty list, and both are shown as findings.

import { shownAsQuote } from "@/lib/prose";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { eventTypeLabel } from "@/lib/earnings-mentions";
import { eventSlug } from "@/lib/earnings-slug";
import { toMention, type PublicMention } from "@/lib/earnings-types";
import type { Role, Supervision } from "@/lib/landscape-types";
import { MEASURES, isDisclosed, type Measure, type ScoreboardCell } from "@/lib/scoreboard";
import {
  figuresForProgram,
  isStale,
  RANKED_PROGRAMS,
  readMetricsByCompany,
  type MetricForScoreboard,
  type SnapshotForScoreboard,
} from "@/lib/scoreboard-data";

export function isRankedSlug(slug: string): boolean {
  return (RANKED_PROGRAMS as readonly string[]).includes(slug);
}

// Cities ------------------------------------------------------------------

export const CITY_STATUS_ORDER = ["public", "waitlist", "employee", "announced", "paused"] as const;

export const CITY_STATUS_LABEL: Record<string, { label: string; explain: string }> = {
  public: { label: "Open to the public", explain: "Anyone can request a ride." },
  waitlist: { label: "Waitlist", explain: "Public riders are admitted from a waitlist." },
  employee: { label: "Employees only", explain: "Driverless operations with employee riders only." },
  announced: { label: "Announced", explain: "The operator has said it will launch here. No riders yet." },
  paused: { label: "Paused", explain: "Service ran here and is currently suspended." },
};

export interface ProfileCity {
  name: string;
  country: string;
  status: string;
  // First riders of any kind (schema.md). Not the date of the current status.
  launch_date: string | null;
  // When access opened to everyone, where that came later than launch.
  public_access_date?: string | null;
  // A human driver is in every car of this service in this city (lane 17).
  human_driver?: boolean | null;
  // Where the status comes from (lane 34). A sentence that counts cities
  // counts only rows that carry all three.
  status_as_of?: string | null;
  status_source_tier?: string | null;
  status_source_url?: string | null;
  // A point for the deep dive's map (lane 43c). Not a service area.
  latitude?: number | string | null;
  longitude?: number | string | null;
}

function formatMonth(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

// What the dates on a city row can honestly say. launch_date is the first
// launch, so it is labeled "launched" under every status: a city that opened
// with a waitlist did not open to the public on that date, and a paused
// city's launch is not when its pause began (Codex review, pull request 17).
export function cityDateLine(city: ProfileCity): string {
  if (!city.launch_date) return city.status === "announced" ? "announced only, no date" : "date not on record";
  // The meaning of a date on an announced row is not documented, so it is
  // shown bare, without calling it a plan.
  if (city.status === "announced") return formatMonth(city.launch_date);
  const launched = `launched ${formatMonth(city.launch_date)}`;
  if (
    city.status === "public" &&
    city.public_access_date &&
    city.public_access_date.slice(0, 7) !== city.launch_date.slice(0, 7)
  ) {
    return `${launched}, open to all ${formatMonth(city.public_access_date)}`;
  }
  return launched;
}

export interface CityGroup {
  status: string;
  label: string;
  explain: string | null;
  cities: ProfileCity[];
}

// Fixed order for known statuses; an unknown status goes last under its own
// name, so a new value added in the database shows up instead of vanishing.
// Empty groups are omitted. Within a group: dated cities oldest first, then
// undated ones by name.
export function groupCitiesByStatus(cities: readonly ProfileCity[]): CityGroup[] {
  const byStatus = new Map<string, ProfileCity[]>();
  for (const c of cities) {
    const list = byStatus.get(c.status) ?? [];
    list.push(c);
    byStatus.set(c.status, list);
  }
  const known = CITY_STATUS_ORDER.filter((s) => byStatus.has(s));
  const unknown = [...byStatus.keys()].filter((s) => !(CITY_STATUS_ORDER as readonly string[]).includes(s)).sort();
  return [...known, ...unknown].map((status) => ({
    status,
    label: CITY_STATUS_LABEL[status]?.label ?? status,
    explain: CITY_STATUS_LABEL[status]?.explain ?? null,
    cities: [...byStatus.get(status)!].sort((a, b) => {
      if (a.launch_date && b.launch_date) return a.launch_date.localeCompare(b.launch_date) || a.name.localeCompare(b.name);
      if (a.launch_date) return -1;
      if (b.launch_date) return 1;
      return a.name.localeCompare(b.name);
    }),
  }));
}

// Earnings mentions -------------------------------------------------------

export const PROFILE_MENTIONS_CAP = 10;

// Who a mention is about: its own subject when set (0014), otherwise the
// subject of the event it came from.
export function mentionSubjectId(
  mention: { subject_company_id: string | null },
  event: { subject_company_id: string },
): string {
  return mention.subject_company_id ?? event.subject_company_id;
}

export interface MentionRowForProfile {
  id: string;
  review_status: string;
  subject_company_id: string | null;
  // The row as the earnings pages show it (quote, speaker, extracted figure).
  mention: PublicMention;
  event: {
    id: string;
    subject_company_id: string;
    fiscal_period: string;
    event_type: string;
    event_date: string;
    filer_slug: string;
    filer_name: string;
  };
}

export interface ProfileMention {
  id: string;
  // Rendered by components/earnings/Mention.tsx, which tells a spoken or
  // written quotation from a row read out of a financial table.
  mention: PublicMention;
  // The company whose document this is, and what kind of document.
  sourceCompany: string;
  eventType: string;
  fiscalPeriod: string;
  eventDate: string;
  href: string;
}

// The third guard on review status, after RLS on the anon client and the
// query's own filter: a row that is not approved is dropped here too.
export function selectProfileMentions(
  rows: readonly MentionRowForProfile[],
  companyId: string,
  cap = PROFILE_MENTIONS_CAP,
): { mentions: ProfileMention[]; total: number } {
  const mine = rows
    .filter((r) => r.review_status === "approved" && mentionSubjectId(r, r.event) === companyId)
    .sort((a, b) => b.event.event_date.localeCompare(a.event.event_date) || a.id.localeCompare(b.id));
  return {
    total: mine.length,
    mentions: mine.slice(0, cap).map((r) => ({
      id: r.id,
      mention: r.mention,
      sourceCompany: r.event.filer_name,
      eventType: r.event.event_type,
      fiscalPeriod: r.event.fiscal_period,
      eventDate: r.event.event_date,
      href: `/earnings/${eventSlug({ companySlug: r.event.filer_slug, fiscalPeriod: r.event.fiscal_period, eventType: r.event.event_type, eventDate: r.event.event_date, id: r.event.id })}`,
    })),
  };
}

// "Alphabet, Quarterly report (10-Q), Q2 2026": whose document, what kind,
// which period. A filing is never described as a call.
export function profileSourceLine(m: Pick<ProfileMention, "sourceCompany" | "eventType" | "fiscalPeriod">): string {
  return `${m.sourceCompany}, ${eventTypeLabel(m.eventType)}, ${m.fiscalPeriod}`;
}

// Figures -----------------------------------------------------------------

export interface ProfileFigures {
  cells: Record<Measure, ScoreboardCell>;
  disclosedCount: number;
  // Cells with any value, whoever stated it. Never below disclosedCount.
  shownCount: number;
  stale: Measure[];
  withheld: Measure[];
  // Cells dated by the figure's own as-of date, not a recording date.
  datedAsOf: Measure[];
  scopeNotes: Partial<Record<Measure, string>>;
  caveats: Partial<Record<Measure, string>>;
}

// The same mapping the scoreboard uses, so a figure here always matches
// /scoreboard. A program with no snapshot is four empty cells.
export function profileFigures(
  snapshot: SnapshotForScoreboard | null,
  referenceDate: string,
  metrics: readonly MetricForScoreboard[] = [],
): ProfileFigures {
  const { cells, withheld, datedAsOf, scopeNotes, caveats } = figuresForProgram(snapshot, metrics);
  // Every cell with a value is shown and can be stale. The grade counts
  // only what the company or a regulator disclosed, by the scoreboard's own
  // rule. Before 2026-12-26 this counted press figures too, so Zoox read
  // "3 of 4 disclosed" here and "0 of 4 disclosed" on the scoreboard.
  const shown = MEASURES.filter((m) => cells[m].value !== null);
  return {
    cells,
    disclosedCount: MEASURES.filter((m) => isDisclosed(cells[m])).length,
    shownCount: shown.length,
    stale: shown.filter((m) => cells[m].asOf !== null && isStale(cells[m].asOf!, referenceDate)),
    withheld,
    datedAsOf,
    scopeNotes,
    caveats,
  };
}

// The line under "Disclosed figures". The grade counts only what the
// company or a regulator stated; when press or community figures are also
// shown, the line says so, or "0 of 4 disclosed" sits above three figures.
export function disclosedLine(f: Pick<ProfileFigures, "disclosedCount" | "shownCount">): string {
  const others = f.shownCount - f.disclosedCount;
  if (others <= 0) return `${f.disclosedCount} of ${MEASURES.length} disclosed`;
  return `${f.disclosedCount} of ${MEASURES.length} disclosed by the company or a regulator. ${others} more ${others === 1 ? "is" : "are"} shown from press or community sources, labeled as such.`;
}

// Read --------------------------------------------------------------------

export interface OperatorProfile {
  slug: string;
  name: string;
  summary: string | null;
  lead: { name: string; parent: string | null; statusSummary: string | null };
  // The lead company's id, for reads keyed by company (milestones). Absent
  // in fixtures.
  leadCompanyId?: string;
  supervision: Supervision | null;
  snapshot: SnapshotForScoreboard | null;
  // Per-figure rows for the lead company (the same read /scoreboard makes).
  metrics: MetricForScoreboard[];
  cities: ProfileCity[];
  mentions: ProfileMention[];
  mentionsTotal: number;
  partners: { name: string; role: Role }[];
}

type CompanyJoin = { id: string; slug: string; display_name: string; parent_company: string | null; status_summary: string | null };

// Returns null for a slug outside the ranked set, before touching the
// database, and for a ranked slug the database has no program row for.
export async function getOperatorProfile(slug: string): Promise<OperatorProfile | null> {
  if (!isRankedSlug(slug)) return null;
  const supabase = createSupabasePublicClient();

  const program = await supabase
    .from("operator_programs")
    .select(
      "id, slug, display_name, summary, lead:companies!operator_programs_lead_company_id_fkey(id, slug, display_name, parent_company, status_summary)",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (program.error) throw new Error(`operator profile: operator_programs read failed: ${program.error.message}`);
  if (!program.data) {
    console.warn(`[operators] no operator_programs row for ${slug}`);
    return null;
  }
  const lead = program.data.lead as unknown as CompanyJoin;
  const programId = program.data.id;

  const [metricsByCompany, snapshots, cities, roles, mentions] = await Promise.all([
    readMetricsByCompany(supabase, [lead.id]),
    supabase
      .from("competitor_snapshots")
      .select(
        "snapshot_date, vehicle_count, cities_serving_public, autonomous_miles_cumulative, weekly_rides, supervision, disclosure_quality, source:sources(url)",
      )
      .eq("program_id", programId)
      .order("snapshot_date", { ascending: false })
      .limit(1),
    // A city belongs to the program it names. Rows with no program (Waymo's
    // predate the program column) belong to their company's program.
    supabase
      .from("cities")
      .select("name, country, status, launch_date, public_access_date, human_driver, status_as_of, status_source_tier, latitude, longitude, status_source:sources(url)")
      .or(`program_id.eq.${programId},and(program_id.is.null,company_id.eq.${lead.id})`),
    supabase
      .from("operator_program_roles")
      .select("role, company:companies(id, display_name)")
      .eq("program_id", programId),
    supabase
      .from("waymo_mentions")
      .select(
        "id, review_status, subject_company_id, mention_type, quote_text, speaker, confidence, kyle_annotation, extracted_metric, disclosed_metric_id, page_or_timestamp, event:earnings_events!inner(id, subject_company_id, fiscal_period, event_type, event_date, filer:companies!earnings_events_company_id_fkey(slug, display_name))",
      )
      .eq("review_status", "approved")
      .or(`subject_company_id.eq.${lead.id},subject_company_id.is.null`),
  ]);
  if (snapshots.error) throw new Error(`operator profile: competitor_snapshots read failed: ${snapshots.error.message}`);
  if (cities.error) throw new Error(`operator profile: cities read failed: ${cities.error.message}`);
  if (roles.error) throw new Error(`operator profile: operator_program_roles read failed: ${roles.error.message}`);
  if (mentions.error) throw new Error(`operator profile: waymo_mentions read failed: ${mentions.error.message}`);

  const s = snapshots.data?.[0] ?? null;
  const snapshot: SnapshotForScoreboard | null = s
    ? {
        snapshot_date: s.snapshot_date,
        vehicle_count: s.vehicle_count,
        cities_serving_public: s.cities_serving_public,
        autonomous_miles_cumulative: s.autonomous_miles_cumulative === null ? null : Number(s.autonomous_miles_cumulative),
        weekly_rides: s.weekly_rides,
        supervision: (s.supervision as Supervision | null) ?? null,
        disclosure_quality: s.disclosure_quality,
        source_url: (s.source as unknown as { url: string } | null)?.url ?? null,
      }
    : null;

  // A table fragment is not shown as a statement (lib/prose.ts).
  const mentionRows: MentionRowForProfile[] = (mentions.data ?? []).filter((m) => shownAsQuote(m)).map((m) => {
    const e = m.event as unknown as {
      id: string;
      subject_company_id: string;
      fiscal_period: string;
      event_type: string;
      event_date: string;
      filer: { slug: string; display_name: string } | null;
    };
    return {
      id: m.id,
      review_status: m.review_status,
      subject_company_id: m.subject_company_id,
      mention: toMention(m as unknown as Record<string, unknown>),
      event: {
        id: e.id,
        subject_company_id: e.subject_company_id,
        fiscal_period: e.fiscal_period,
        event_type: e.event_type,
        event_date: e.event_date,
        filer_slug: e.filer?.slug ?? "unknown",
        filer_name: e.filer?.display_name ?? "Unknown filer",
      },
    };
  });
  const selected = selectProfileMentions(mentionRows, lead.id);

  return {
    slug,
    name: program.data.display_name,
    summary: program.data.summary,
    lead: { name: lead.display_name, parent: lead.parent_company, statusSummary: lead.status_summary },
    leadCompanyId: lead.id,
    supervision: snapshot?.supervision ?? null,
    snapshot,
    metrics: metricsByCompany.get(lead.id) ?? [],
    cities: (cities.data ?? []).map(({ status_source, ...c }) => ({
      ...c,
      status_source_url: (status_source as unknown as { url: string } | null)?.url ?? null,
    })),
    mentions: selected.mentions,
    mentionsTotal: selected.total,
    partners: (roles.data ?? [])
      .map((r) => ({ company: r.company as unknown as { id: string; display_name: string } | null, role: r.role as Role }))
      .filter((r) => r.company && r.company.id !== lead.id)
      .map((r) => ({ name: r.company!.display_name, role: r.role }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
