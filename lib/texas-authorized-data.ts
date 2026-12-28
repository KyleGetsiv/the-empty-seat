// lib/texas-authorized-data.ts
// The database read for the Texas comparison on /fleet.
// Spec: plans/lane-36-texas-dmv.md (part 36b).

import { TX_METRIC } from "@/lib/scrapers/txdmv";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { texasMatrix, type TexasCompanyRow, type TexasMatrix } from "@/lib/texas-authorized";

// Every company with a count on file, tracked on the scoreboard or not. The
// read is small: a handful of companies, one row per report.
export async function getTexasMatrix(): Promise<TexasMatrix | null> {
  const supabase = createSupabasePublicClient();
  const res = await supabase
    .from("disclosed_metrics")
    .select("metric, value, as_of, source_tier, scope, company:companies(display_name), source:sources(url)")
    .eq("metric", TX_METRIC)
    .order("as_of", { ascending: false })
    .limit(1000);
  if (res.error) throw new Error(`texas: disclosed_metrics read failed: ${res.error.message}`);
  const rows: TexasCompanyRow[] = (res.data ?? []).map((r) => ({
    metric: r.metric,
    value: Number(r.value),
    as_of: r.as_of,
    source_tier: r.source_tier,
    scope: r.scope,
    source_url: (r.source as unknown as { url: string } | null)?.url ?? null,
    company: (r.company as unknown as { display_name: string } | null)?.display_name ?? "",
  }));
  return texasMatrix(rows);
}
