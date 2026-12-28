// lib/scoreboard-data.ts
// Turns what is already in the database into scoreboard input.
// Spec: plans/lane-1-scoreboard-live.md.
//
// Source: the latest competitor_snapshots row per operator program, the same
// read /landscape uses. Nothing here invents, fills or carries forward a
// number: a null column is a "not disclosed" cell, and a ranked program with
// no snapshot is a column of them.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import { TX_METRIC } from "@/lib/scrapers/txdmv";
import { texasLatest, type TexasPoint } from "@/lib/texas-authorized";
import type { DisclosureQuality, Supervision } from "@/lib/landscape-types";
import { testingCities, TESTING_STATUS, type TestingLine } from "@/lib/testing-cities";
import { MEASURES, type Measure, type ScoreboardCell, type ScoreboardOperatorInput, type SourceTier } from "@/lib/scoreboard";

// The rebuild plan's launch set, by program slug. Order here is not display
// order; buildScoreboard decides that.
export const RANKED_PROGRAMS = ["waymo-one", "tesla-robotaxi", "zoox", "apollo-go", "pony-ai", "weride"] as const;
// Listed under the table without ranks.
export const EMERGING_PROGRAMS = ["uber-nuro-lucid", "motional", "avride", "may-mobility"] as const;

// A cell older than this, measured from the reference date, is flagged.
// 100 days, from the data refresh plan: a figure must be within 100 days or
// say visibly that nothing newer has been disclosed. (It was 120 in lane 1;
// tightened so one rule covers both. Codex review, pull request 24.)
export const STALE_AFTER_DAYS = 100;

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

// A reviewed, per-figure disclosure (disclosed_metrics): one measure, its
// own as-of date, its own source and its own tier. This is what the review
// inbox publishes (plans/lane-6-data-refresh.md).
export interface MetricForScoreboard {
  metric: string;
  value: number;
  as_of: string;
  source_tier: string;
  scope: string;
  source_url: string | null;
  // The reviewed caveats on this figure: a floor, an approximation, a
  // conversion, a definition that differs from the row's.
  notes?: string | null;
}

export interface ProgramForScoreboard {
  slug: string;
  display_name: string;
  snapshot: SnapshotForScoreboard | null;
  // Figures for the program's lead company. Optional so older callers and
  // fixtures without any still work.
  metrics?: readonly MetricForScoreboard[];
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

// disclosed_metrics slug for each scoreboard measure.
export const METRIC_FOR_MEASURE: Record<Measure, string> = {
  fleet_size: "fleet_size",
  cities_live: "cities_count",
  driverless_miles: "autonomous_miles_cumulative",
  paid_rides: "weekly_rides",
};

const SOURCE_TIERS: readonly SourceTier[] = ["company_disclosed", "regulatory", "press_reported", "community_tracked"];

// A figure from the company or a regulator outranks one from the press or
// a community tracker, whatever their dates. (Reference: third-party
// figures never drive headline surfaces; Tiger Global 450K.)
function trustClass(tier: SourceTier | null): number {
  return tier === "company_disclosed" || tier === "regulatory" ? 0 : 1;
}

export interface ProgramFigures {
  cells: Record<Measure, ScoreboardCell>;
  // Figures on file but held back for lack of a source.
  withheld: Measure[];
  // Cells whose date is the figure's own as-of date (a disclosed_metrics
  // row). The rest carry a snapshot's recording date.
  datedAsOf: Measure[];
  // A note for a figure whose scope is narrower than worldwide.
  scopeNotes: Partial<Record<Measure, string>>;
  // The reviewed caveats on a per-figure row, shown with the figure. A
  // caveat approved in the inbox must not vanish on the public page
  // (Codex review, pull request 24).
  caveats: Partial<Record<Measure, string>>;
}

// One operator's four cells, from its latest snapshot and its per-figure
// rows. For each measure the better figure is shown: higher trust class
// first, then the newer date, and on a tie the per-figure row, because its
// date is the disclosure's own. A per-figure row with no usable source or
// an unknown tier is never shown. Nothing is combined or carried forward.
export function figuresForProgram(
  snapshot: SnapshotForScoreboard | null,
  metrics: readonly MetricForScoreboard[] = [],
): ProgramFigures {
  const fromSnapshot = snapshotToCells(snapshot);
  const snapshotWithheld = withheldMeasures(snapshot);
  const cells = {} as Record<Measure, ScoreboardCell>;
  const withheld: Measure[] = [];
  const datedAsOf: Measure[] = [];
  const scopeNotes: Partial<Record<Measure, string>> = {};
  const caveats: Partial<Record<Measure, string>> = {};

  for (const measure of MEASURES) {
    const rows = metrics.filter((m) => m.metric === METRIC_FOR_MEASURE[measure] && Number.isFinite(m.value));
    const usable = rows
      .filter((m) => /^https?:\/\/\S+$/i.test((m.source_url ?? "").trim()) && (SOURCE_TIERS as readonly string[]).includes(m.source_tier))
      .sort(
        (a, b) =>
          trustClass(a.source_tier as SourceTier) - trustClass(b.source_tier as SourceTier) || b.as_of.localeCompare(a.as_of),
      );
    const best = usable[0] ?? null;
    const snap = fromSnapshot[measure];
    const metricWins =
      best !== null &&
      (snap.value === null ||
        trustClass(best.source_tier as SourceTier) < trustClass(snap.tier) ||
        (trustClass(best.source_tier as SourceTier) === trustClass(snap.tier) && best.as_of.slice(0, 10) >= (snap.asOf ?? "").slice(0, 10)));

    if (best && metricWins) {
      cells[measure] = { value: best.value, asOf: best.as_of.slice(0, 10), tier: best.source_tier as SourceTier, sourceUrl: best.source_url!.trim() };
      datedAsOf.push(measure);
      const scope = best.scope.trim();
      if (scope !== "" && scope.toLowerCase() !== "worldwide") scopeNotes[measure] = `Scope: ${scope}`;
      const note = (best.notes ?? "").trim();
      if (note !== "") caveats[measure] = note;
    } else {
      cells[measure] = snap;
      // Something is on file for this cell and none of it can be shown.
      if (snap.value === null && (snapshotWithheld.includes(measure) || rows.length > 0)) withheld.push(measure);
    }
  }
  return { cells, withheld, datedAsOf, scopeNotes, caveats };
}

// What is known of a cell that has no figure: one city, one vehicle type.
// Stored under its own metric name so it can never fill or rank the cell
// (plans/lane-33-partial-figure.md).
export const PARTIAL_METRIC_FOR_MEASURE: Partial<Record<Measure, string>> = { fleet_size: "fleet_size_partial" };

export interface PartialLine {
  value: number;
  // What the number covers, as reviewed: "Cybercabs in Austin".
  covers: string;
  asOf: string;
  tier: SourceTier;
  sourceUrl: string;
  notes: string | null;
}

// The newest sourced partial row per measure, and only for a measure whose
// cell is empty: beside a real figure a partial one would only confuse.
export function partialLines(
  cells: Record<Measure, ScoreboardCell>,
  metrics: readonly MetricForScoreboard[],
): Partial<Record<Measure, PartialLine>> {
  const out: Partial<Record<Measure, PartialLine>> = {};
  for (const measure of MEASURES) {
    const slug = PARTIAL_METRIC_FOR_MEASURE[measure];
    if (!slug || cells[measure].value !== null) continue;
    const best = metrics
      .filter(
        (m) =>
          m.metric === slug &&
          Number.isFinite(m.value) &&
          m.value > 0 &&
          /^https?:\/\/\S+$/i.test((m.source_url ?? "").trim()) &&
          (SOURCE_TIERS as readonly string[]).includes(m.source_tier) &&
          m.scope.trim() !== "" &&
          m.scope.trim().toLowerCase() !== "worldwide",
      )
      .sort((a, b) => b.as_of.localeCompare(a.as_of))[0];
    if (best) {
      out[measure] = {
        value: best.value,
        covers: best.scope.trim(),
        asOf: best.as_of.slice(0, 10),
        tier: best.source_tier as SourceTier,
        sourceUrl: best.source_url!.trim(),
        notes: (best.notes ?? "").trim() || null,
      };
    }
  }
  return out;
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
  // "slug:measure" keys of cells whose date is the figure's own as-of date.
  asOfCells: string[];
  // Scope notes by slug then measure, for figures narrower than worldwide.
  scopeNotes: Record<string, Partial<Record<Measure, string>>>;
  // Reviewed caveats by slug then measure.
  caveats: Record<string, Partial<Record<Measure, string>>>;
  // Partial figures under an empty cell, by slug then measure.
  partials: Record<string, Partial<Record<Measure, PartialLine>>>;
  // The newest Texas DMV count of authorized vehicles, by slug, for every
  // ranked operator that has one, whether or not its fleet cell is empty.
  // The scoreboard shows it only under an empty cell; the data files carry
  // it for every operator. Never a fleet size (plans/lane-36-texas-dmv.md).
  authorized: Record<string, TexasPoint>;
  // Sourced, dated, fresh test cities by ranked slug (lib/testing-cities.ts).
  // Filled by the database read; empty from the pure function.
  testing: Record<string, TestingLine>;
}

export function programsToScoreboardInput(programs: readonly ProgramForScoreboard[]): ScoreboardLiveInput {
  const bySlug = new Map(programs.map((p) => [p.slug, p]));
  const ranked: ScoreboardOperatorInput[] = [];
  const emerging: { slug: string; name: string }[] = [];
  const supervision: Record<string, Supervision | null> = {};
  const missing: string[] = [];
  const withheld: string[] = [];
  const asOfCells: string[] = [];
  const scopeNotes: Record<string, Partial<Record<Measure, string>>> = {};
  const caveats: Record<string, Partial<Record<Measure, string>>> = {};
  const partials: Record<string, Partial<Record<Measure, PartialLine>>> = {};
  const authorized: Record<string, TexasPoint> = {};

  for (const slug of RANKED_PROGRAMS) {
    const p = bySlug.get(slug);
    if (!p) {
      missing.push(slug);
      continue;
    }
    const figures = figuresForProgram(p.snapshot, p.metrics ?? []);
    ranked.push({ slug, name: p.display_name, cells: figures.cells });
    for (const m of figures.withheld) withheld.push(`${slug}:${m}`);
    for (const m of figures.datedAsOf) asOfCells.push(`${slug}:${m}`);
    if (Object.keys(figures.scopeNotes).length > 0) scopeNotes[slug] = figures.scopeNotes;
    if (Object.keys(figures.caveats).length > 0) caveats[slug] = figures.caveats;
    const partial = partialLines(figures.cells, p.metrics ?? []);
    if (Object.keys(partial).length > 0) partials[slug] = partial;
    const texas = texasLatest(p.metrics ?? []);
    if (texas) authorized[slug] = texas;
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
  return { ranked, emerging, supervision, missing, withheld, asOfCells, scopeNotes, caveats, partials, authorized, testing: {} };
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

// Per-figure rows for the given companies, for the four scoreboard metrics.
// Shared with the operator profile so both pages read the same rows.
export async function readMetricsByCompany(
  supabase: ReturnType<typeof createSupabasePublicClient>,
  companyIds: readonly string[],
): Promise<Map<string, MetricForScoreboard[]>> {
  const out = new Map<string, MetricForScoreboard[]>();
  if (companyIds.length === 0) return out;
  const res = await supabase
    .from("disclosed_metrics")
    .select("company_id, metric, value, as_of, source_tier, scope, notes, source:sources(url)")
    .in("company_id", [...companyIds])
    // The Texas DMV's authorized count rides along (lane 36b). It has its
    // own metric name, so nothing that picks a cell's figure can pick it.
    .in("metric", [...Object.values(METRIC_FOR_MEASURE), ...Object.values(PARTIAL_METRIC_FOR_MEASURE), TX_METRIC])
    .order("as_of", { ascending: false });
  if (res.error) throw new Error(`scoreboard: disclosed_metrics read failed: ${res.error.message}`);
  for (const r of res.data ?? []) {
    const list = out.get(r.company_id) ?? [];
    list.push({
      metric: r.metric,
      value: Number(r.value),
      as_of: r.as_of,
      source_tier: r.source_tier,
      scope: r.scope,
      notes: r.notes,
      source_url: (r.source as unknown as { url: string } | null)?.url ?? null,
    });
    out.set(r.company_id, list);
  }
  return out;
}

// Reads through the anon client (lib/supabase/public.ts): the page renders
// the same bytes for everyone, and RLS decides what is visible.
export async function getScoreboardLiveInput(today = new Date().toISOString().slice(0, 10)): Promise<ScoreboardLiveInput> {
  const supabase = createSupabasePublicClient();
  const slugs = [...RANKED_PROGRAMS, ...EMERGING_PROGRAMS];
  const [programs, snapshots] = await Promise.all([
    supabase.from("operator_programs").select("id, slug, display_name, lead_company_id").in("slug", slugs),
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

  const metricsByCompany = await readMetricsByCompany(supabase, [...new Set((programs.data ?? []).map((p) => p.lead_company_id))]);

  const testCities = await supabase
    .from("cities")
    .select("name, program_id, company_id, status, status_as_of, status_source_tier, status_source:sources(url)")
    .eq("status", TESTING_STATUS);
  if (testCities.error) throw new Error(`scoreboard: cities read failed: ${testCities.error.message}`);
  const testing = testingCities(
    (testCities.data ?? []).map((c) => ({
      name: c.name,
      program_id: c.program_id,
      company_id: c.company_id,
      status: c.status,
      status_as_of: c.status_as_of,
      status_source_tier: c.status_source_tier,
      status_source_url: (c.status_source as unknown as { url: string } | null)?.url ?? null,
    })),
    (programs.data ?? []).filter((p) => (RANKED_PROGRAMS as readonly string[]).includes(p.slug)),
    today,
  );
  if (testing.uncounted.length > 0) {
    console.warn(`[scoreboard] test cities on file but not counted: ${testing.uncounted.join("; ")}`);
  }

  const input = programsToScoreboardInput(
    (programs.data ?? []).map((p) => ({
      slug: p.slug,
      display_name: p.display_name,
      snapshot: latest.get(p.id) ?? null,
      metrics: metricsByCompany.get(p.lead_company_id) ?? [],
    })),
  );
  if (input.withheld.length > 0) {
    console.warn(`[scoreboard] figures withheld, snapshot has no source: ${input.withheld.join(", ")}`);
  }
  if (input.missing.length > 0) {
    console.warn(`[scoreboard] no operator_programs row for: ${input.missing.join(", ")}`);
  }
  return { ...input, testing: testing.bySlug };
}
