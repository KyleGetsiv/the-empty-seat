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
import { FIGURE_FIELDS, type ChangeLookups, type ChangeRow } from "@/lib/changelog";

// The page shows the newest entries; older ones stay in the table.
export const CHANGELOG_LIMIT = 400;

const COLUMNS = "id, changed_at, table_name, record_id, company_id, program_id, earnings_event_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind";

export interface ChangelogData {
  rows: ChangeRow[];
  lookups: ChangeLookups;
}

type Client = ReturnType<typeof createSupabasePublicClient>;

async function readLookups(supabase: Client, rows: readonly ChangeRow[], withEvents: boolean): Promise<ChangeLookups> {
  const [companies, programs] = await Promise.all([
    supabase.from("companies").select("id, slug, display_name"),
    supabase.from("operator_programs").select("id, slug, display_name, lead_company_id"),
  ]);
  if (companies.error) throw new Error(`changelog: companies read failed: ${companies.error.message}`);
  if (programs.error) throw new Error(`changelog: operator_programs read failed: ${programs.error.message}`);
  const ranked = new Set<string>(RANKED_PROGRAMS);

  const sourceIds = [...new Set(rows.map((r) => r.source_id).filter((id): id is string => !!id))];
  const sources = new Map<string, { url: string }>();
  // In batches: an id list in a query string has a length limit.
  for (let i = 0; i < sourceIds.length; i += 100) {
    const res = await supabase.from("sources").select("id, url").in("id", sourceIds.slice(i, i + 100));
    if (res.error) throw new Error(`changelog: sources read failed: ${res.error.message}`);
    for (const s of res.data ?? []) sources.set(s.id, { url: s.url });
  }

  const events = new Map<string, { slug: string; label: string }>();
  if (withEvents && rows.some((r) => r.earnings_event_id)) {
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
    companies: new Map((companies.data ?? []).map((c) => [c.id, { name: c.display_name }])),
    programs: programMap,
    programByCompany,
    rankedSlugs: ranked,
    sources,
    events,
  };
}

// The newest CHANGELOG_LIMIT entries of every kind, for /changelog.
export async function getChangelog(): Promise<ChangelogData> {
  const supabase = createSupabasePublicClient();
  const changes = await supabase.from("public_changes").select(COLUMNS).order("changed_at", { ascending: false }).order("id", { ascending: false }).limit(CHANGELOG_LIMIT);
  if (changes.error) throw new Error(`changelog: public_changes read failed: ${changes.error.message}`);
  const rows = (changes.data ?? []) as ChangeRow[];
  return { rows, lookups: await readLookups(supabase, rows, true) };
}

export const PAGE_SIZE = 1000;

// Every page of a query, in order, until a short page. fetchPage is given
// the first and last row index it should return. Split out so the paging is
// tested without a database.
export async function readAllPages<T>(fetchPage: (from: number, to: number) => Promise<T[]>, pageSize = PAGE_SIZE, maxPages = 50): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const batch = await fetchPage(page * pageSize, (page + 1) * pageSize - 1);
    all.push(...batch);
    if (batch.length < pageSize) return all;
  }
  throw new Error(`changelog: more than ${maxPages * pageSize} figure changes in the window; refusing to mark the scoreboard from a partial read`);
}

// Every figure change since a moment, for the scoreboard's "changed" mark.
// Its own read, not a slice of the page's: the page's newest 400 entries
// are mostly cities and quotes after an earnings backfill, and a figure
// changed 29 days ago would lose its mark as soon as 400 newer entries of
// any kind arrived. This reads only figure rows, and all of them.
export async function getFigureChangesSince(since: Date): Promise<ChangelogData> {
  const supabase = createSupabasePublicClient();
  const rows = await readAllPages<ChangeRow>(async (from, to) => {
    const res = await supabase
      .from("public_changes")
      .select(COLUMNS)
      .in("table_name", ["disclosed_metrics", "competitor_snapshots"])
      .in("field", [...FIGURE_FIELDS])
      .neq("kind", "removed")
      .gte("changed_at", since.toISOString())
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (res.error) throw new Error(`changelog: figure changes read failed: ${res.error.message}`);
    return (res.data ?? []) as ChangeRow[];
  });
  return { rows, lookups: await readLookups(supabase, rows, false) };
}
