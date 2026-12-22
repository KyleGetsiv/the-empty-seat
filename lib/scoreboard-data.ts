// lib/scoreboard-data.ts
// Turns what is already in the database into scoreboard input.
// Spec: plans/lane-1-scoreboard-live.md.
//
// Source: the latest competitor_snapshots row per operator program, the same
// read /landscape uses. Nothing here invents, fills or carries forward a
// number: a null column is a "not disclosed" cell, and a ranked program with
// no snapshot is a column of them.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { DisclosureQuality, Supervision } from "@/lib/landscape-types";
import { MEASURES, type Measure, type ScoreboardCell, type ScoreboardOperatorInput, type SourceTier } from "@/lib/scoreboard";

// The rebuild plan's launch set, by program slug. Order here is not display
// order; buildScoreboard decides that.
export const RANKED_PROGRAMS = ["waymo-one", "tesla-robotaxi", "zoox", "apollo-go", "pony-ai", "weride"] as const;
// Listed under the table without ranks.
export const EMERGING_PROGRAMS = ["uber-nuro-lucid", "motional", "avride", "may-mobility"] as const;

// A cell older than this, measured from the reference date, is flagged.
export const STALE_AFTER_DAYS = 120;

const TIER_FOR_QUALITY: Record<DisclosureQuality, SourceTier> = {
  regulatory: "regulatory",
  company_disclosed: "company_disclosed",
  // Said on an earnings call or in a filing: still the company's own figure.
  earnings_disclosed: "company_disclosed",
  press_reported: "press_reported",
  // An estimate must never lead a row, and community_tracked is the tier
  // buildScoreboard excludes from leading.
  estimated: "community_tracked",
};

export function tierForQuality(quality: string): SourceTier {
  const tier = TIER_FOR_QUALITY[quality as DisclosureQuality];
  if (!tier) throw new Error(`unknown disclosure_quality "${quality}": add it to TIER_FOR_QUALITY before it can reach the scoreboard`);
  return tier;
}

export interface SnapshotForScoreboard {
  snapshot_date: string;
  vehicle_count: number | null;
  cities_serving_public: number | null;
  autonomous_miles_cumulative: number | null;
  weekly_rides: number | null;
  supervision: Supervision | null;
  disclosure_quality: string;
  source_url: string | null;
}

export interface ProgramForScoreboard {
  slug: string;
  display_name: string;
  snapshot: SnapshotForScoreboard | null;
}

const COLUMN_FOR_MEASURE: Record<Measure, keyof Pick<SnapshotForScoreboard, "vehicle_count" | "cities_serving_public" | "autonomous_miles_cumulative" | "weekly_rides">> = {
  fleet_size: "vehicle_count",
  cities_live: "cities_serving_public",
  driverless_miles: "autonomous_miles_cumulative",
  paid_rides: "weekly_rides",
};

const NOT_DISCLOSED: ScoreboardCell = { value: null, asOf: null, tier: null, sourceUrl: null };

// A snapshot may be shown only if it names where its figures come from.
// source_id is nullable on competitor_snapshots and the admin form accepts an
// empty source, so an unsourced row can exist; it must not be presented as a
// disclosed fact or decide a row leader (Codex review, pull request 15).
export function hasUsableSource(snapshot: SnapshotForScoreboard): boolean {
  return /^https?:\/\/\S+$/i.test((snapshot.source_url ?? "").trim());
}

// One tier per snapshot: disclosure_quality is recorded per row, so all four
// cells of an operator share it. A null column is not disclosed; it does not
// borrow the row's date, tier or source. A figure from an unsourced snapshot
// is withheld: the cell is empty, and withheldMeasures() says which.
export function snapshotToCells(snapshot: SnapshotForScoreboard | null): Record<Measure, ScoreboardCell> {
  const cells = {} as Record<Measure, ScoreboardCell>;
  const tier = snapshot ? tierForQuality(snapshot.disclosure_quality) : null;
  const sourced = snapshot ? hasUsableSource(snapshot) : false;
  for (const measure of MEASURES) {
    const value = snapshot ? snapshot[COLUMN_FOR_MEASURE[measure]] : null;
    cells[measure] =
      snapshot && sourced && value !== null && value !== undefined
        ? { value, asOf: snapshot.snapshot_date, tier, sourceUrl: snapshot.source_url!.trim() }
        : { ...NOT_DISCLOSED };
  }
  return cells;
}

// Measures a snapshot holds a figure for but that are withheld because the
// snapshot has no usable source. Empty for a sourced or missing snapshot.
export function withheldMeasures(snapshot: SnapshotForScoreboard | null): Measure[] {
  if (!snapshot || hasUsableSource(snapshot)) return [];
  return MEASURES.filter((m) => {
    const v = snapshot[COLUMN_FOR_MEASURE[m]];
    return v !== null && v !== undefined;
  });
}

export interface ScoreboardLiveInput {
  ranked: ScoreboardOperatorInput[];
  emerging: { slug: string; name: string }[];
  // Supervision per ranked slug, for the note on the miles row.
  supervision: Record<string, Supervision | null>;
  // Ranked or emerging slugs the database has no program row for. Logged by
  // the caller; never invented.
  missing: string[];
  // "slug:measure" keys of figures that exist but are held back because
  // their snapshot has no source on file.
  withheld: string[];
}

export function programsToScoreboardInput(programs: readonly ProgramForScoreboard[]): ScoreboardLiveInput {
  const bySlug = new Map(programs.map((p) => [p.slug, p]));
  const ranked: ScoreboardOperatorInput[] = [];
  const emerging: { slug: string; name: string }[] = [];
  const supervision: Record<string, Supervision | null> = {};
  const missing: string[] = [];
  const withheld: string[] = [];

  for (const slug of RANKED_PROGRAMS) {
    const p = bySlug.get(slug);
    if (!p) {
      missing.push(slug);
      continue;
    }
    ranked.push({ slug, name: p.display_name, cells: snapshotToCells(p.snapshot) });
    for (const m of withheldMeasures(p.snapshot)) withheld.push(`${slug}:${m}`);
    supervision[slug] = p.snapshot?.supervision ?? null;
  }
  for (const slug of EMERGING_PROGRAMS) {
    const p = bySlug.get(slug);
    if (!p) {
      missing.push(slug);
      continue;
    }
    emerging.push({ slug, name: p.display_name });
  }
  return { ranked, emerging, supervision, missing, withheld };
}

function dayNumber(iso: string): number {
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`not an ISO date: "${iso}"`);
  return Math.floor(t / 86_400_000);
}

// referenceDate is a parameter so the rule can be tested and so the page
// decides what "today" means. Exactly STALE_AFTER_DAYS old is not stale.
export function isStale(asOf: string, referenceDate: string, afterDays = STALE_AFTER_DAYS): boolean {
  return dayNumber(referenceDate) - dayNumber(asOf) > afterDays;
}

// Keys ("slug:measure") of disclosed cells that are stale on referenceDate.
export function staleCellKeys(
  operators: readonly ScoreboardOperatorInput[],
  referenceDate: string,
  afterDays = STALE_AFTER_DAYS,
): string[] {
  const keys: string[] = [];
  for (const op of operators) {
    for (const measure of MEASURES) {
      const cell = op.cells[measure];
      if (cell && cell.value !== null && cell.asOf && isStale(cell.asOf, referenceDate, afterDays)) {
        keys.push(`${op.slug}:${measure}`);
      }
    }
  }
  return keys;
}

// Oldest and newest as-of dates among disclosed cells, or null if none.
export function asOfRange(operators: readonly ScoreboardOperatorInput[]): { oldest: string; newest: string } | null {
  const dates: string[] = [];
  for (const op of operators) {
    for (const measure of MEASURES) {
      const cell = op.cells[measure];
      if (cell && cell.value !== null && cell.asOf) dates.push(cell.asOf.slice(0, 10));
    }
  }
  if (dates.length === 0) return null;
  dates.sort();
  return { oldest: dates[0], newest: dates[dates.length - 1] };
}

// Reads through the anon client (lib/supabase/public.ts): the page renders
// the same bytes for everyone, and RLS decides what is visible.
export async function getScoreboardLiveInput(): Promise<ScoreboardLiveInput> {
  const supabase = createSupabasePublicClient();
  const slugs = [...RANKED_PROGRAMS, ...EMERGING_PROGRAMS];
  const [programs, snapshots] = await Promise.all([
    supabase.from("operator_programs").select("id, slug, display_name").in("slug", slugs),
    supabase
      .from("competitor_snapshots")
      .select(
        "program_id, snapshot_date, vehicle_count, cities_serving_public, autonomous_miles_cumulative, weekly_rides, supervision, disclosure_quality, source:sources(url)",
      )
      .order("snapshot_date", { ascending: false }),
  ]);
  if (programs.error) throw new Error(`scoreboard: operator_programs read failed: ${programs.error.message}`);
  if (snapshots.error) throw new Error(`scoreboard: competitor_snapshots read failed: ${snapshots.error.message}`);

  // Date-descending, so the first row seen per program is its latest.
  const latest = new Map<string, SnapshotForScoreboard>();
  for (const s of snapshots.data ?? []) {
    if (latest.has(s.program_id)) continue;
    const source = s.source as unknown as { url: string } | null;
    latest.set(s.program_id, {
      snapshot_date: s.snapshot_date,
      vehicle_count: s.vehicle_count,
      cities_serving_public: s.cities_serving_public,
      autonomous_miles_cumulative: s.autonomous_miles_cumulative === null ? null : Number(s.autonomous_miles_cumulative),
      weekly_rides: s.weekly_rides,
      supervision: (s.supervision as Supervision | null) ?? null,
      disclosure_quality: s.disclosure_quality,
      source_url: source?.url ?? null,
    });
  }

  const input = programsToScoreboardInput(
    (programs.data ?? []).map((p) => ({ slug: p.slug, display_name: p.display_name, snapshot: latest.get(p.id) ?? null })),
  );
  if (input.withheld.length > 0) {
    console.warn(`[scoreboard] figures withheld, snapshot has no source: ${input.withheld.join(", ")}`);
  }
  if (input.missing.length > 0) {
    console.warn(`[scoreboard] no operator_programs row for: ${input.missing.join(", ")}`);
  }
  return input;
}
