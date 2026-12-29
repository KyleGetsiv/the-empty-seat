// lib/cpuc-miles-data.ts
// The reads behind the California mileage split: a carrier's quarterly rows
// from the CPUC series, each with the link to its filing.
// Spec: plans/lane-50-utilization.md (50c).

import { createSupabasePublicClient } from "./supabase/public";
import { milesQuarters, type LeftOutQuarter, type MilesQuarter, type MilesRow } from "./cpuc-miles";

export interface CpucMiles {
  quarters: MilesQuarter[];
  leftOut: LeftOutQuarter[];
}

const COLUMNS = "period_start, period_end, trips_total, vmt_period_1, vmt_period_2, vmt_period_3, vehicle_miles_traveled, passengers_carried, source:sources(url)";

// Waymo's deployment permit: the company's rows with no city and no program,
// the series the Waymo page and the landscape chart already read.
export async function getWaymoCpucMiles(): Promise<CpucMiles> {
  const supabase = createSupabasePublicClient();
  const company = await supabase.from("companies").select("id").eq("slug", "waymo").maybeSingle();
  if (company.error) throw new Error(`cpuc miles: companies read failed: ${company.error.message}`);
  if (!company.data) return { quarters: [], leftOut: [] };
  const rows = await supabase.from("ride_estimates").select(COLUMNS).eq("company_id", company.data.id).is("city_id", null).is("program_id", null).order("period_start", { ascending: true });
  if (rows.error) throw new Error(`cpuc miles: ride_estimates read failed: ${rows.error.message}`);
  return milesQuarters((rows.data ?? []) as unknown as MilesRow[]);
}

// A pilot permit holder's rows, by its program.
export async function getPilotCpucMiles(programSlug: string): Promise<CpucMiles> {
  const supabase = createSupabasePublicClient();
  const program = await supabase.from("operator_programs").select("id").eq("slug", programSlug).maybeSingle();
  if (program.error) throw new Error(`cpuc miles: operator_programs read failed: ${program.error.message}`);
  if (!program.data) return { quarters: [], leftOut: [] };
  const rows = await supabase.from("ride_estimates").select(COLUMNS).eq("program_id", program.data.id).eq("tier", "pilot").order("period_start", { ascending: true });
  if (rows.error) throw new Error(`cpuc miles: ride_estimates read failed: ${rows.error.message}`);
  return milesQuarters((rows.data ?? []) as unknown as MilesRow[]);
}
