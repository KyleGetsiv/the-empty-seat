// lib/landscape-types.ts
// Types and pure display helpers for the competitive landscape. Client-safe:
// no Supabase imports. Server data access lives in lib/landscape.ts.

export type Supervision =
  | "driverless"
  | "safety_operator"
  | "mixed"
  | "human_is_legal_driver";

export type DisclosureQuality =
  | "regulatory"
  | "company_disclosed"
  | "earnings_disclosed"
  | "press_reported"
  | "estimated";

export type Role = "av_developer" | "vehicle_platform" | "fleet_operator" | "network";

export interface LandscapeCompany {
  id: string;
  slug: string;
  display_name: string;
  hq_country: string | null;
  ownership: string | null;
  status_summary: string | null;
}

export interface LandscapeSnapshot {
  snapshot_date: string;
  cities_serving_public: number | null;
  cities_operating_total: number | null;
  vehicle_count: number | null;
  weekly_rides: number | null;
  cumulative_rides: number | null;
  autonomous_miles_cumulative: number | null;
  funding_total_usd: number | null;
  implied_valuation_usd: number | null;
  supervision: Supervision | null;
  disclosure_quality: DisclosureQuality;
  notes: string | null;
  source: { url: string; publisher: string; title: string } | null;
}

export interface LandscapeProgram {
  id: string;
  slug: string;
  display_name: string;
  summary: string | null;
  lead: LandscapeCompany;
  roles: { company: LandscapeCompany; role: Role }[];
  snapshot: LandscapeSnapshot | null;
}

export interface LandscapeCity {
  id: string;
  program_slug: string;
  program_name: string;
  name: string;
  country: string;
  status: string;
  launch_date: string | null;
  latitude: number;
  longitude: number;
  notes: string | null;
  // Migration 0022: a human drives every car of this service in this city.
  human_driver?: boolean;
}

// Display helpers shared by landscape components.

export const SUPERVISION_LABEL: Record<Supervision, string> = {
  driverless: "Driverless",
  safety_operator: "Safety operator",
  mixed: "Mixed",
  human_is_legal_driver: "Human is legal driver",
};

export const QUALITY_LABEL: Record<DisclosureQuality, string> = {
  regulatory: "Regulatory filing",
  company_disclosed: "Company disclosed",
  earnings_disclosed: "Earnings disclosure",
  press_reported: "Press reported",
  estimated: "Estimate",
};

export const ROLE_LABEL: Record<Role, string> = {
  av_developer: "AV developer",
  vehicle_platform: "Vehicle",
  fleet_operator: "Fleet operator",
  network: "Network",
};

// Programs whose latest snapshot indicates a paid, public, driverless service
// somewhere. Used by the supervision strip.
export function isDriverlessPublic(p: LandscapeProgram): boolean {
  const s = p.snapshot;
  if (!s) return false;
  return (
    (s.supervision === "driverless" || s.supervision === "mixed") &&
    (s.cities_serving_public ?? 0) > 0
  );
}

// CPUC regulatory comparison series (module 3.4).
export interface CpucSeriesPoint {
  quarter: string;
  period_start: string;
  trips: number;
  vmt: number | null;
  // The filing this quarter was read from, where the row names one.
  source_url?: string | null;
  // True when `trips` is the filing's own count (trips_total). False when it
  // was rebuilt from a weekly rate, which can be a few trips off.
  trips_filed?: boolean;
}

export interface CpucComparisonSeries {
  key: string;
  label: string;
  tier: "deployment" | "pilot";
  points: CpucSeriesPoint[];
}

// The newest quarter each carrier has filed (lane 58). The regulator
// paragraph used to carry these figures in fixed text and went two quarters
// stale. Counts are the filings' own, to the last digit.
//
// A count is given only with the filing it was read from. A carrier whose
// newest row names no filing is left out: an older quarter is never put in
// its place as if it were the newest, and a row typed in by hand is never
// called a filing (Codex review, pull request 170). The same holds for a row
// whose trip count was rebuilt from a weekly rate.
export interface RegulatorLatest {
  name: string;
  quarter: string;
  trips: number;
  sourceUrl: string;
}

export function regulatorLatest(series: readonly CpucComparisonSeries[]): RegulatorLatest[] {
  const out: RegulatorLatest[] = [];
  for (const s of series) {
    const p = [...s.points].sort((a, b) => a.period_start.localeCompare(b.period_start)).at(-1);
    if (!p || !Number.isFinite(p.trips) || p.trips <= 0) continue;
    if (!p.source_url || !/^https:\/\/\S+$/.test(p.source_url)) continue;
    // "Filed" is said only of the filing's own total. A count rebuilt from
    // the weekly rate is close and is not the number in the filing
    // (Codex review, pull request 170).
    if (p.trips_filed !== true) continue;
    out.push({ name: s.label.replace(/\s*\([^)]*\)\s*$/, ""), quarter: p.quarter, trips: Math.round(p.trips), sourceUrl: p.source_url });
  }
  return out;
}

// One sentence per carrier. The page links the count to its filing; this is
// the same sentence as text, for tests and for readers without links.
export const regulatorCount = (l: RegulatorLatest): string => l.trips.toLocaleString("en-US");
export function regulatorSentence(l: RegulatorLatest): string {
  return `For ${l.quarter}, ${l.name} filed ${regulatorCount(l)} trips in California.`;
}

// --- Who is in the driver's seat (lane 26) -----------------------------------
// Three bands. A program sits in one band by its latest snapshot, as before.
// A program in the first band that also has a city where a human drives
// every car (the cities table's human-driver mark) is ALSO listed in the
// second band, "Supervised, or not yet public", for that city. Before
// 2026-12-26 Tesla was listed as driverless with no word about the Bay
// Area. The mark says a person is driving; it does not say what the law
// calls that person (it is also set for a safety operator), so it never
// puts a program in the third band. Only a snapshot's
// `human_is_legal_driver` does that (Codex review, pull request 105).

export type SupervisionBand = "driverless_public" | "supervised_or_limited" | "legal_driver";

export interface BandEntry {
  id: string;
  name: string;
  // Said after the name, in muted type.
  qualifier: string | null;
}

export function bandOf(p: LandscapeProgram): SupervisionBand {
  if (p.snapshot?.supervision === "human_is_legal_driver") return "legal_driver";
  if (isDriverlessPublic(p)) return "driverless_public";
  return "supervised_or_limited";
}

export function supervisionBands(
  programs: readonly LandscapeProgram[],
  cities: readonly Pick<LandscapeCity, "program_slug" | "name" | "human_driver" | "status">[],
): Record<SupervisionBand, BandEntry[]> {
  // Cities open to riders where a human drives, by program.
  const humanDriven = new Map<string, string[]>();
  for (const c of cities) {
    if (c.human_driver !== true || c.status === "announced" || c.status === "paused") continue;
    const list = humanDriven.get(c.program_slug) ?? [];
    if (!list.includes(c.name)) list.push(c.name);
    humanDriven.set(c.program_slug, list.sort());
  }
  const out: Record<SupervisionBand, BandEntry[]> = { driverless_public: [], supervised_or_limited: [], legal_driver: [] };
  for (const p of programs) {
    const band = bandOf(p);
    const where = humanDriven.get(p.slug) ?? [];
    const mixed = p.snapshot?.supervision === "mixed";
    if (band !== "driverless_public") {
      out[band].push({ id: p.id, name: p.display_name, qualifier: band === "supervised_or_limited" && mixed ? "mixed by market" : null });
      continue;
    }
    out.driverless_public.push({ id: p.id, name: p.display_name, qualifier: where.length > 0 ? `not in ${where.join(", ")}` : mixed ? "mixed by market" : null });
    if (where.length > 0) out.supervised_or_limited.push({ id: `${p.id}:human`, name: p.display_name, qualifier: `in ${where.join(", ")}, where a human drives` });
  }
  return out;
}
