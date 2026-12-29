// lib/waymo-utilization-data.ts
// The one read behind Waymo's rides per vehicle: every fleet size on file
// for Waymo, whoever stated it. lib/waymo-utilization.ts decides which the
// model may stand on. The ride counts come from the revenue build's own
// read, so the two models cannot stand on different counts.
// Spec: plans/lane-50-utilization.md (50b).

import { createSupabaseServerClient } from "./supabase/server";
import type { RideDisclosure, RideRow } from "./waymo-revenue";
import { usableFleet, utilization, type ExcludedFleet, type UnpairedFleet, type UtilizationPoint } from "./waymo-utilization";

export interface WaymoUtilization {
  points: UtilizationPoint[];
  unpaired: UnpairedFleet[];
  excluded: ExcludedFleet[];
}

export async function getWaymoUtilization(rides: readonly RideDisclosure[]): Promise<WaymoUtilization> {
  const supabase = await createSupabaseServerClient();
  const company = await supabase.from("companies").select("id").eq("slug", "waymo").maybeSingle();
  if (company.error) throw new Error(`waymo utilization: companies read failed: ${company.error.message}`);
  if (!company.data) return { points: [], unpaired: [], excluded: [] };
  // By company, so another operator's fleet can never enter Waymo's figure.
  const rows = await supabase
    .from("disclosed_metrics")
    .select("value, as_of, attribution, source_tier, stated_by, notes, source:sources(url, publisher)")
    .eq("company_id", company.data.id)
    .eq("metric", "fleet_size")
    .order("as_of", { ascending: true });
  if (rows.error) throw new Error(`waymo utilization: disclosed_metrics read failed: ${rows.error.message}`);
  const { used, excluded } = usableFleet((rows.data ?? []) as unknown as RideRow[]);
  return { ...utilization(used, rides), excluded };
}
