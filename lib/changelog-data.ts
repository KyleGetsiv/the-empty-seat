// lib/changelog-data.ts
// The database side of the change log: the rows, and the names and links
// they point at. Spec: plans/lane-40-changelog.md.
//
// public_changes has no foreign keys (schema.md), so nothing here is a
// join: each lookup is its own read, and an id that matches nothing is
// simply absent from its map.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import { eventTypeLabel } from "@/lib/earnings-mentions";
import { getEarningsEventIndex } from "@/lib/earnings-public";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";
import type { ChangeLookups, ChangeRow } from "@/lib/changelog";

// The page shows the newest entries; older ones stay in the table.
export const CHANGELOG_LIMIT = 400;

const COLUMNS = "id, changed_at, table_name, record_id, company_id, program_id, earnings_event_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind";

export interface ChangelogData {
  rows: ChangeRow[];
  lookups: ChangeLookups;
}

// since: only rows changed at or after this instant (the scoreboard needs
// 30 days; the page takes the newest CHANGELOG_LIMIT whatever their age).
export async function getChangelog(opts: { since?: Date; withEvents?: boolean } = {}): Promise<ChangelogData> {
  const supabase = createSupabasePublicClient();
  let query = supabase.from("public_changes").select(COLUMNS).order("changed_at", { ascending: false }).order("id", { ascending: false }).limit(CHANGELOG_LIMIT);
  if (opts.since) query = query.gte("changed_at", opts.since.toISOString());

  const [changes, companies, programs] = await Promise.all([
    query,
    supabase.from("companies").select("id, slug, display_name"),
    supabase.from("operator_programs").select("id, slug, display_name, lead_company_id"),
  ]);
  if (changes.error) throw new Error(`changelog: public_changes read failed: ${changes.error.message}`);
  if (companies.error) throw new Error(`changelog: companies read failed: ${companies.error.message}`);
  if (programs.error) throw new Error(`changelog: operator_programs read failed: ${programs.error.message}`);

  const rows = (changes.data ?? []) as ChangeRow[];
  const ranked = new Set<string>(RANKED_PROGRAMS);

  const sourceIds = [...new Set(rows.map((r) => r.source_id).filter((id): id is string => !!id))];
  const sources = new Map<string, { url: string }>();
  if (sourceIds.length > 0) {
    const res = await supabase.from("sources").select("id, url").in("id", sourceIds);
    if (res.error) throw new Error(`changelog: sources read failed: ${res.error.message}`);
    for (const s of res.data ?? []) sources.set(s.id, { url: s.url });
  }

  const events = new Map<string, { slug: string; label: string }>();
  if (opts.withEvents !== false && rows.some((r) => r.earnings_event_id)) {
    const nameBySlug = new Map((companies.data ?? []).map((c) => [c.slug, c.display_name]));
    for (const e of await getEarningsEventIndex()) {
      events.set(e.id, { slug: e.slug, label: `${nameBySlug.get(e.companySlug) ?? "A filing"} ${e.fiscalPeriod}: ${eventTypeLabel(e.eventType)}` });
    }
  }

  const programMap = new Map<string, { name: string; slug: string }>();
  const programByCompany = new Map<string, { name: string; slug: string }>();
  for (const p of programs.data ?? []) {
    programMap.set(p.id, { name: p.display_name, slug: p.slug });
    // A company can lead more than one program; the ranked one is the one
    // its disclosed metrics show under on the scoreboard.
    if (ranked.has(p.slug)) programByCompany.set(p.lead_company_id, { name: p.display_name, slug: p.slug });
  }

  return {
    rows,
    lookups: {
      companies: new Map((companies.data ?? []).map((c) => [c.id, { name: c.display_name }])),
      programs: programMap,
      programByCompany,
      rankedSlugs: ranked,
      sources,
      events,
    },
  };
}
