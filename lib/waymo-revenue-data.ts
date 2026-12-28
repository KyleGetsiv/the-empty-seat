// lib/waymo-revenue-data.ts
// The one read behind the Waymo revenue build: every weekly ride count on
// file for Waymo, whoever stated it. lib/waymo-revenue.ts decides which the
// build may stand on. Spec: plans/lane-43-maps-and-financials.md (43d).

import { createSupabaseServerClient } from "./supabase/server";
import { buildQuarters, buildYears, usableDisclosures, type ExcludedRide, type QuarterBuild, type RideDisclosure, type RideRow, type YearBuild } from "./waymo-revenue";

export interface WaymoRevenueBuild {
  used: RideDisclosure[];
  excluded: ExcludedRide[];
  quarters: QuarterBuild[];
  years: YearBuild[];
  latest: RideDisclosure | null;
}

export async function getWaymoRevenueBuild(): Promise<WaymoRevenueBuild> {
  const supabase = await createSupabaseServerClient();
  const company = await supabase.from("companies").select("id").eq("slug", "waymo").maybeSingle();
  if (company.error) throw new Error(`waymo revenue: companies read failed: ${company.error.message}`);
  if (!company.data) return { used: [], excluded: [], quarters: [], years: [], latest: null };
  // By company, so another operator's ride count can never enter Waymo's build.
  const rows = await supabase
    .from("disclosed_metrics")
    .select("value, as_of, attribution, source_tier, stated_by, notes, source:sources(url, publisher)")
    .eq("company_id", company.data.id)
    .eq("metric", "weekly_rides")
    .order("as_of", { ascending: true });
  if (rows.error) throw new Error(`waymo revenue: disclosed_metrics read failed: ${rows.error.message}`);
  const { used, excluded } = usableDisclosures((rows.data ?? []) as unknown as RideRow[]);
  const quarters = buildQuarters(used);
  return { used, excluded, quarters, years: buildYears(quarters), latest: used[used.length - 1] ?? null };
}
