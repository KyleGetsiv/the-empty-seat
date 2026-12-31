// lib/vehicles.ts
// The vehicles section of the deep dives (lane 66c, plans/lane-66-vehicles.md).
// Reads `vehicles` and `vehicle_facts`, which only the vehicles route writes
// (lib/refresh/vehicles.ts), and shapes them for a card.
//
// What a card may say: the words on the vehicle's own row, with its source,
// and each number with its own source. A number that is not on file is left
// off the card: "not disclosed" would be a finding about the company, and a
// missing row here only means nobody has entered it yet.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import { VEHICLE_FACTS, VEHICLE_FACT_ORDER, type VehicleFact } from "@/lib/refresh/vehicles";
import { glossary, type GlossaryKey } from "@/lib/glossary";

export interface VehicleFactRow {
  fact: string;
  value: number;
  bound: string;
  is_estimate: boolean;
  stated_by: string;
  as_of: string;
  source_tier: string;
  source: { url: string; publisher: string | null } | null;
}

export interface VehicleRow {
  id: string;
  slug: string;
  name: string;
  status: string;
  maker: string | null;
  base_vehicle: string | null;
  driver_system: string | null;
  summary: string | null;
  image_path: string | null;
  as_of: string | null;
  source_tier: string | null;
  sort_order: number;
  source: { url: string; publisher: string | null } | null;
  facts: VehicleFactRow[];
}

export interface SourceLink {
  url: string;
  // Everything about the source in one line, for the link's hover text and
  // for a screen reader: "TechCrunch, May 2026, press".
  detail: string;
  // "TechCrunch, May 2026", and "press" where the tier must be said.
  label: string;
  tierWord: string | null;
}

export interface VehicleFactView {
  fact: VehicleFact;
  label: string;
  // The number itself, for arithmetic (the unit economics model reads a cost).
  value: number;
  // The glossary entry that explains the label, where one is needed.
  term: GlossaryKey | null;
  text: string;
  // "estimate by Morgan Stanley", for a third party's estimate.
  estimateBy: string | null;
  source: SourceLink;
}

export interface VehicleView {
  id: string;
  slug: string;
  name: string;
  status: "in_service" | "announced";
  maker: string | null;
  baseVehicle: string | null;
  driverSystem: string | null;
  summary: string | null;
  imagePath: string | null;
  source: SourceLink;
  facts: VehicleFactView[];
}

// A company's own statement carries no tier word. Anything else always does
// (AGENTS.md, Scoreboard: a regulator, press or community figure is labeled).
const TIER_WORD: Record<string, string | null> = { company_disclosed: null, regulatory: "regulator", press_reported: "press", community_tracked: "community" };

export function monthYear(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function sourceLink(source: { url: string; publisher: string | null } | null, asOf: string | null, tier: string | null): SourceLink | null {
  if (!source?.url || !asOf || !tier || !(tier in TIER_WORD)) return null;
  const label = `${source.publisher ? `${source.publisher}, ` : ""}${monthYear(asOf)}`;
  return { url: source.url, label, tierWord: TIER_WORD[tier], detail: TIER_WORD[tier] ? `${label}, ${TIER_WORD[tier]}` : label };
}

// Labels a general reader may not know get a glossary entry (AGENTS.md,
// Tooltips everywhere; Codex review, pull request 180). Seats, cameras and
// cost explain themselves.
export const FACT_TERM: Partial<Record<VehicleFact, GlossaryKey>> = { lidars: "lidar", radars: "radar", battery_kwh: "battery_capacity" };
const termFor = (fact: VehicleFact): GlossaryKey | null => {
  const key = FACT_TERM[fact];
  return key && glossary[key] ? key : null;
};

// What a card shows, in order (the owner, 2026-12-29: the driving system,
// top speed and battery are "not relevant" there). The other numbers stay
// on file and in the views; the card leaves them off.
export const CARD_FACTS: readonly VehicleFact[] = ["seats", "cameras", "lidars", "radars", "cost_usd", "list_price_usd"];

// The numbers a card prints for one vehicle. Where the maker's own list
// price is on file, the card shows it and not a third party's estimate of
// cost (the owner, 2026-12-30, on the Cybercab: "change the cost to that").
// The estimate stays on file.
export function cardFacts(facts: readonly VehicleFactView[]): VehicleFactView[] {
  const listed = facts.some((f) => f.fact === "list_price_usd");
  return CARD_FACTS.flatMap((key) => facts.filter((f) => f.fact === key && !(listed && key === "cost_usd" && f.estimateBy)));
}

// A card's label for a number. A third party's cost is "Estimated cost".
export function cardLabel(f: VehicleFactView): string {
  return f.fact === "cost_usd" ? (f.estimateBy ? "Estimated cost" : "Cost") : f.label;
}

// The hover text of a number's source link: who estimated it, then the source.
export function sourceDetail(f: VehicleFactView): string {
  return f.estimateBy ? `${f.estimateBy.replace(/^estimate by /, "")} estimate, ${f.source.detail}` : f.source.detail;
}

// "~" for approximate: the owner, 2026-12-29 ("Just use ~ instead of about").
const BOUND_WORD: Record<string, string> = { exact: "", at_most: "up to ", at_least: "at least ", approximate: "~" };

// The number as a card prints it: "13", "up to 75 mph", "133 kWh", "~$125,000".
export function factText(fact: VehicleFact, value: number, bound: string): string {
  const n = value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const unit = VEHICLE_FACTS[fact].unit;
  const body = unit === "USD" ? `$${n}` : unit ? `${n} ${unit}` : n;
  return `${BOUND_WORD[bound] ?? ""}${body}`;
}

// Rows to cards. A vehicle or a number without a source, a date and a tier
// is dropped, as is a fact this site does not know how to print. Vehicles
// keep the order set on their rows; numbers the order of VEHICLE_FACTS.
export function buildVehicleViews(rows: readonly VehicleRow[]): VehicleView[] {
  const views: VehicleView[] = [];
  for (const r of [...rows].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))) {
    const source = sourceLink(r.source, r.as_of, r.source_tier);
    if (!source || (r.status !== "in_service" && r.status !== "announced")) continue;
    const facts: VehicleFactView[] = [];
    for (const key of VEHICLE_FACT_ORDER) {
      const f = r.facts.find((x) => x.fact === key);
      if (!f || !(f.bound in BOUND_WORD) || !Number.isFinite(Number(f.value))) continue;
      const fs = sourceLink(f.source, f.as_of, f.source_tier);
      if (!fs) continue;
      facts.push({ fact: key, label: VEHICLE_FACTS[key].label, term: termFor(key), value: Number(f.value), text: factText(key, Number(f.value), f.bound), estimateBy: f.is_estimate ? `estimate by ${f.stated_by}` : null, source: fs });
    }
    views.push({ id: r.id, slug: r.slug, name: r.name, status: r.status, maker: r.maker, baseVehicle: r.base_vehicle, driverSystem: r.driver_system, summary: r.summary, imagePath: r.image_path, source, facts });
  }
  return views;
}

// The section's first sentence, counted from the cards: "2 in service, 1 announced."
// The drawing beside a deep dive's title: the owner's pick for each company
// (2026-12-30). A company with no pick, or whose pick has no drawing on
// file, gets none.
export const HEADER_VEHICLE: Readonly<Record<string, string>> = { waymo: "jaguar-i-pace", tesla: "cybercab", zoox: "zoox-robotaxi" };

export function headerVehicle(companySlug: string, views: readonly VehicleView[]): VehicleView | null {
  const slug = HEADER_VEHICLE[companySlug];
  return views.find((v) => v.slug === slug && v.imagePath !== null) ?? null;
}

export function vehiclesLine(views: readonly VehicleView[]): string {
  const inService = views.filter((v) => v.status === "in_service").length;
  const announced = views.length - inService;
  const parts = [inService > 0 ? `${inService} in service` : null, announced > 0 ? `${announced} announced` : null].filter(Boolean);
  return parts.length > 0 ? `${parts.join(", ")}.` : "";
}

const SELECT =
  "id, slug, name, status, maker, base_vehicle, driver_system, summary, image_path, as_of, source_tier, sort_order, source:sources(url, publisher), facts:vehicle_facts(fact, value, bound, is_estimate, stated_by, as_of, source_tier, source:sources(url, publisher))";

// A company's published vehicles. The table's own policy shows the public
// only a published vehicle with a source, a date and a tier.
export async function getVehiclesForCompany(companyId: string | undefined): Promise<VehicleView[]> {
  if (!companyId) return [];
  const supabase = createSupabasePublicClient();
  const res = await supabase.from("vehicles").select(SELECT).eq("company_id", companyId).eq("is_published", true);
  if (res.error) throw new Error(`vehicles read failed: ${res.error.message}`);
  return buildVehicleViews((res.data ?? []) as unknown as VehicleRow[]);
}

export async function getVehiclesForCompanySlug(slug: string): Promise<VehicleView[]> {
  const supabase = createSupabasePublicClient();
  const company = await supabase.from("companies").select("id").eq("slug", slug).maybeSingle();
  if (company.error) throw new Error(`vehicles: company read failed: ${company.error.message}`);
  return getVehiclesForCompany(company.data?.id);
}
