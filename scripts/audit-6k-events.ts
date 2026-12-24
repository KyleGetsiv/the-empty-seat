// scripts/audit-6k-events.ts
// Lists every 6-K earnings event with the opening of its stored document
// and whether that opening reads as a results release. By default it is
// read-only: it selects rows and downloads documents.
//
// Why: the first 6-K backfill (2026-12-24) created 26 events for three
// filers over four quarters, about twice what one release a quarter would
// give. This shows which they are before any rule is changed or any row
// removed.
//
// With --remove it also removes the 6-K events whose document is not a
// results release, and only those: an event is removed only if its document
// was read, fails the rule, and has no mention of any kind on it. Mentions
// are never deleted here. Without --remove (the default) nothing is
// written.
//
// Run from the "Audit 6-K events" workflow.

import { createClient } from "@supabase/supabase-js";
import { documentOpening, looksLikeResultsRelease } from "@/lib/extraction/eval";
import { STORAGE_BUCKET } from "@/lib/extraction/drop-log";
import { passagesFromHtml } from "@/lib/extraction/text";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data, error } = await client
    .from("earnings_events")
    .select("id, fiscal_period, event_date, storage_key, processing_status, filer:companies!earnings_events_company_id_fkey(display_name)")
    .eq("event_type", "6-K")
    .order("event_date", { ascending: true });
  if (error || !data) throw new Error(`could not read 6-K events: ${error?.message ?? "no data"}`);
  if (data.length === 0) throw new Error("no 6-K events found; nothing to audit");

  const remove = process.argv.includes("--remove");
  let removed = 0;
  let wouldRemove = 0;
  let kept = 0;
  for (const e of data) {
    const filer = (e.filer as unknown as { display_name: string } | null)?.display_name ?? "?";
    let opening = "(document could not be read)";
    let verdict = "unknown";
    if (e.storage_key) {
      const { data: blob, error: dlErr } = await client.storage.from(STORAGE_BUCKET).download(e.storage_key);
      if (!dlErr && blob) {
        const text = passagesFromHtml(await blob.text()).map((p) => p.text).join(" ").replace(/\s+/g, " ");
        // After the exchange's standard disclaimer, where the title is.
        opening = documentOpening(text, 1500);
        verdict = looksLikeResultsRelease(text) ? "results" : "not results";
      }
    }
    const { count } = await client.from("waymo_mentions").select("id", { count: "exact", head: true }).eq("earnings_event_id", e.id);
    console.log(`[audit] ${filer} | ${e.fiscal_period} | ${e.event_date} | ${e.processing_status} | ${count ?? "?"} mention(s) | ${verdict}`);
    console.log(`[audit]   ${opening.slice(0, 260)}`);

    // Only a document that was read and is positively not a results release
    // is a candidate. "unknown" (unreadable) is never removed.
    if (verdict !== "not results") { kept++; continue; }
    // Only an event with no mention at all is removed. With no mention on
    // it there is nothing anyone could be approving while this runs, so the
    // delete cannot race a review (Codex review, pull request 52). An event
    // that extraction has already read is left and reported; it needs a
    // person.
    if (count === null) throw new Error(`could not count mentions for ${e.id}`);
    if (count > 0) {
      console.log(`[audit]   KEEP: it has ${count} mention(s); remove it by hand after looking at them`);
      kept++;
      continue;
    }
    if (!remove) {
      wouldRemove++;
      console.log("[audit]   WOULD REMOVE");
      continue;
    }
    // Asked again at the moment of deleting, in case extraction read the
    // document since the listing above.
    const { count: now, error: nowErr } = await client.from("waymo_mentions").select("id", { count: "exact", head: true }).eq("earnings_event_id", e.id);
    if (nowErr || now === null) throw new Error(`could not recount mentions for ${e.id}: ${nowErr?.message ?? "no count"}`);
    if (now > 0) {
      console.log(`[audit]   KEEP: ${now} mention(s) appeared while this ran`);
      kept++;
      continue;
    }
    const delEvent = await client.from("earnings_events").delete().eq("id", e.id).eq("event_type", "6-K");
    if (delEvent.error) throw new Error(`removing event ${e.id} failed: ${delEvent.error.message}`);
    removed++;
    console.log("[audit]   REMOVED");
  }
  console.log(
    remove
      ? `[audit] ${data.length} 6-K event(s) listed; ${removed} removed, ${kept} kept`
      : `[audit] ${data.length} 6-K event(s) listed; ${wouldRemove} would be removed, ${kept} kept; nothing was written`
  );
}

main().catch((err) => {
  console.error(`[audit] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
