// lib/fleet-page.ts
// The fleet comparison page. Spec: plans/lane-13-fleet-comparison.md.
//
// The headline figure for each operator is the scoreboard's own fleet cell,
// so the two pages cannot disagree. Beneath it: every fleet figure on file
// for the operator, each with its date, source and kind of evidence.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import { getScoreboardLiveInput, isStale, RANKED_PROGRAMS, STALE_AFTER_DAYS } from "@/lib/scoreboard-data";
import type { ScoreboardCell, ScoreboardOperatorInput, SourceTier } from "@/lib/scoreboard";

export const FLEET_TIERS = ["company_disclosed", "regulatory", "press_reported", "community_tracked"] as const;
export const FLEET_TIER_LABEL: Record<SourceTier, string> = {
  company_disclosed: "company disclosed",
  regulatory: "regulator filing",
  press_reported: "press report",
  community_tracked: "community tracked",
};
// Figures of these kinds are ranked against each other. The rest are shown
// below them, labeled, so the order never mixes kinds of evidence.
const RANKED_TIERS: ReadonlySet<string> = new Set(["company_disclosed", "regulatory"]);

export interface FleetFigure {
  value: number;
  asOf: string;
  tier: SourceTier;
  sourceUrl: string;
  // True when asOf is the date the figure describes. False when it is only
  // the date the figure was recorded here, which can be later.
  dated: boolean;
  // Present when the figure is narrower than worldwide.
  scope: string | null;
  note: string | null;
}

export interface FleetRow {
  slug: string;
  name: string;
  // The figure the scoreboard shows, or null: not disclosed.
  headline: FleetFigure | null;
  // True when the headline is older than STALE_AFTER_DAYS.
  stale: boolean;
  // Ranked against the others only with company or regulator evidence.
  ranked: boolean;
  history: FleetFigure[];
}

export interface FleetHistoryRow {
  value: number;
  as_of: string;
  source_tier: string;
  scope: string;
  notes: string | null;
  source_url: string | null;
}

const isLink = (u: string | null | undefined): u is string => /^https?:\/\/\S+$/i.test((u ?? "").trim());
const isTier = (t: string | null | undefined): t is SourceTier => (FLEET_TIERS as readonly string[]).includes(t ?? "");

function scopeOf(scope: string | null | undefined): string | null {
  const s = (scope ?? "").trim();
  return s === "" || s.toLowerCase() === "worldwide" ? null : s;
}

// The fleet figures on file that may be shown: a finite value, a source
// link and a known tier. Newest first; on one date, the more trusted kind
// of evidence first, then the larger value, so the order is fixed.
export function usableHistory(rows: readonly FleetHistoryRow[]): FleetFigure[] {
  return rows
    .filter((r) => Number.isFinite(r.value) && isLink(r.source_url) && isTier(r.source_tier))
    .map((r) => ({
      value: r.value,
      asOf: r.as_of.slice(0, 10),
      tier: r.source_tier as SourceTier,
      sourceUrl: r.source_url!.trim(),
      dated: true,
      scope: scopeOf(r.scope),
      note: (r.notes ?? "").trim() || null,
    }))
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || FLEET_TIERS.indexOf(a.tier) - FLEET_TIERS.indexOf(b.tier) || b.value - a.value);
}

export interface FleetInput {
  operators: readonly ScoreboardOperatorInput[];
  scopeNotes: Record<string, Partial<Record<"fleet_size", string>>>;
  caveats: Record<string, Partial<Record<"fleet_size", string>>>;
  historyBySlug: Record<string, readonly FleetHistoryRow[]>;
  // "slug:measure" keys of scoreboard cells whose date is the figure's own.
  // Any other cell's date is when the figure was recorded.
  asOfCells: readonly string[];
}

function headlineOf(cell: ScoreboardCell | undefined, scope: string | undefined, caveat: string | undefined, dated: boolean): FleetFigure | null {
  if (!cell || cell.value === null || !cell.asOf || !isTier(cell.tier) || !isLink(cell.sourceUrl)) return null;
  return {
    value: cell.value,
    asOf: cell.asOf.slice(0, 10),
    tier: cell.tier,
    sourceUrl: cell.sourceUrl.trim(),
    dated,
    scope: scope ? scope.replace(/^Scope:\s*/i, "") : null,
    note: (caveat ?? "").trim() || null,
  };
}

// Rows in display order: company and regulator figures by size, then press
// and community figures by size, then operators with nothing disclosed.
// Within a group, ties keep name order.
export function buildFleetRows(input: FleetInput, today: string): FleetRow[] {
  const rows: FleetRow[] = input.operators.map((op) => {
    const headline = headlineOf(op.cells.fleet_size, input.scopeNotes[op.slug]?.fleet_size, input.caveats[op.slug]?.fleet_size, input.asOfCells.includes(`${op.slug}:fleet_size`));
    return {
      slug: op.slug,
      name: op.name,
      headline,
      stale: headline !== null && isStale(headline.asOf, today),
      ranked: headline !== null && RANKED_TIERS.has(headline.tier),
      history: usableHistory(input.historyBySlug[op.slug] ?? []),
    };
  });
  const group = (r: FleetRow) => (r.headline === null ? 2 : r.ranked ? 0 : 1);
  return rows.sort((a, b) => group(a) - group(b) || (b.headline?.value ?? 0) - (a.headline?.value ?? 0) || a.name.localeCompare(b.name));
}

export function figureLine(f: FleetFigure): string {
  return `${f.value.toLocaleString("en-US")} ${f.dated ? "as of" : "recorded"} ${f.asOf} (${FLEET_TIER_LABEL[f.tier]})`;
}

// How many operators have a figure of each standing. The page's first
// sentence is worded from these (lib/takeaways.ts).
// Press and community are counted apart: a volunteer's estimate is not a
// news report, and the evidence column beside each figure says which it is
// (Codex review, pull request 140).
export function fleetCounts(rows: readonly FleetRow[]): { ranked: number; pressOnly: number; communityOnly: number; silent: number } {
  const unranked = rows.filter((r) => r.headline !== null && !r.ranked);
  return {
    ranked: rows.filter((r) => r.ranked).length,
    pressOnly: unranked.filter((r) => r.headline?.tier !== "community_tracked").length,
    communityOnly: unranked.filter((r) => r.headline?.tier === "community_tracked").length,
    silent: rows.filter((r) => r.headline === null).length,
  };
}

// One sentence on what the table can and cannot say.
export function fleetSummary(rows: readonly FleetRow[]): string {
  const ranked = rows.filter((r) => r.ranked).length;
  const reported = rows.filter((r) => r.headline !== null && !r.ranked).length;
  const silent = rows.filter((r) => r.headline === null).length;
  const n = (k: number, one: string, many: string) => `${k === 1 ? "One" : k === 0 ? "No" : String(k)} ${k === 1 ? one : many}`;
  const parts = [`${n(ranked, "operator has", "operators have")} a fleet figure from the company or a regulator.`];
  if (reported > 0) parts.push(`${n(reported, "more has", "more have")} one only from the press or a community tracker.`);
  if (silent > 0) parts.push(`${n(silent, "has", "have")} disclosed none.`);
  return parts.join(" ");
}

export const FLEET_STALE_DAYS = STALE_AFTER_DAYS;

export async function getFleetRows(today = new Date().toISOString().slice(0, 10)): Promise<FleetRow[]> {
  const live = await getScoreboardLiveInput();
  const supabase = createSupabasePublicClient();
  const programs = await supabase.from("operator_programs").select("slug, lead_company_id").in("slug", [...RANKED_PROGRAMS]);
  if (programs.error) throw new Error(`fleet: operator_programs read failed: ${programs.error.message}`);
  const companyBySlug = new Map((programs.data ?? []).map((p) => [p.slug, p.lead_company_id]));
  const ids = [...new Set(companyBySlug.values())];
  const historyByCompany = new Map<string, FleetHistoryRow[]>();
  if (ids.length > 0) {
    const res = await supabase
      .from("disclosed_metrics")
      .select("company_id, value, as_of, source_tier, scope, notes, source:sources(url)")
      .in("company_id", ids)
      .eq("metric", "fleet_size")
      .order("as_of", { ascending: false });
    if (res.error) throw new Error(`fleet: disclosed_metrics read failed: ${res.error.message}`);
    for (const r of res.data ?? []) {
      const list = historyByCompany.get(r.company_id) ?? [];
      list.push({
        value: Number(r.value),
        as_of: r.as_of,
        source_tier: r.source_tier,
        scope: r.scope,
        notes: r.notes,
        source_url: (r.source as unknown as { url: string } | null)?.url ?? null,
      });
      historyByCompany.set(r.company_id, list);
    }
  }
  const historyBySlug: Record<string, FleetHistoryRow[]> = {};
  for (const [slug, companyId] of companyBySlug) historyBySlug[slug] = historyByCompany.get(companyId) ?? [];
  return buildFleetRows({ operators: live.ranked, scopeNotes: live.scopeNotes, caveats: live.caveats, historyBySlug, asOfCells: live.asOfCells }, today);
}
