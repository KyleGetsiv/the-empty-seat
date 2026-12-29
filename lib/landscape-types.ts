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
}

export interface CpucComparisonSeries {
  key: string;
  label: string;
  tier: "deployment" | "pilot";
  points: CpucSeriesPoint[];
}

// The newest quarter each carrier has filed, as sentences (lane 58). The
// regulator paragraph used to carry these figures in fixed text and went two
// quarters stale. Counts are the filings' own, to the last digit: nothing is
// rounded and nothing is compared that the filings do not both hold.
export function regulatorLatest(series: readonly CpucComparisonSeries[]): string | null {
  const latest = series
    .map((s) => {
      const p = [...s.points].sort((a, b) => a.period_start.localeCompare(b.period_start)).at(-1);
      return p ? { name: s.label.replace(/\s*\([^)]*\)\s*$/, ""), quarter: p.quarter, trips: p.trips } : null;
    })
    .filter((x): x is { name: string; quarter: string; trips: number } => x !== null && Number.isFinite(x.trips) && x.trips > 0);
  if (latest.length === 0) return null;
  const count = (n: number) => Math.round(n).toLocaleString("en-US");
  const sameQuarter = latest.every((l) => l.quarter === latest[0].quarter);
  if (sameQuarter && latest.length > 1) {
    const parts = latest.map((l, i) => `${l.name} filed ${count(l.trips)}${i === 0 ? " trips in California" : ""}`);
    const joined = parts.length === 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
    return `For ${latest[0].quarter}, ${joined}.`;
  }
  return latest.map((l) => `For ${l.quarter}, ${l.name} filed ${count(l.trips)} trips in California.`).join(" ");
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
