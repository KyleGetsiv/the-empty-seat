// scripts/run-scraper-txdmv.ts
// Entry point for the Texas DMV authorized-vehicle reports.
// Run with: npx tsx scripts/run-scraper-txdmv.ts
// DRY_RUN=1 reads and prints, and writes nothing (no heartbeat row either).
// Requires: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Plan: plans/lane-36-texas-dmv.md.

import { createHash } from "crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { recordRun, type RunOutcome } from "@/lib/job-runs";
import { fetchAllowed, fetchBytesAllowed } from "@/lib/refresh/polite-fetch";
import { pdfTextItems } from "@/lib/scrapers/pdf-text";
import { TXDMV_PROGRAM_URL, TXDMV_PUBLISHER, TX_METRIC, archiveKey, isFinished } from "@/lib/scrapers/txdmv";
import { runTxdmvScrape, type TxDb, type TxRunResult } from "@/lib/scrapers/txdmv-run";

const dryRun = process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true";
const userAgent = process.env.SCRAPER_USER_AGENT ?? "TheEmptySeat/1.0";
// The same private bucket as every other reader's raw files.
const STORAGE_BUCKET = "scraped-raw";

function db(): TxDb {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return {
    async companyIds(slugs) {
      const { data, error } = await client.from("companies").select("id, slug").in("slug", [...slugs]);
      if (error) throw new Error(`companies read failed: ${error.message}`);
      return new Map((data ?? []).map((c) => [c.slug, c.id]));
    },
    // Finished means: this reader archived the file (its storage key is
    // under txdmv/) and stamped the row after the last figure was written.
    // A source row someone made by hand for the same address is not that.
    async finishedReportUrls(urls) {
      const { data, error } = await client.from("sources").select("url, storage_key, scraped_at").in("url", [...urls]);
      if (error) throw new Error(`sources read failed: ${error.message}`);
      return new Set((data ?? []).filter((s) => isFinished(s)).map((s) => s.url));
    },
    async archiveReport(reportUrl, bytes) {
      const contentHash = createHash("sha256").update(bytes).digest("hex");
      const storageKey = archiveKey(reportUrl, contentHash);
      const made = await client.storage.createBucket(STORAGE_BUCKET, { public: false });
      if (made.error && !/already exists/i.test(made.error.message)) throw new Error(`storage bucket: ${made.error.message}`);
      const put = await client.storage.from(STORAGE_BUCKET).upload(storageKey, bytes.slice().buffer as ArrayBuffer, { contentType: "application/pdf", upsert: true });
      if (put.error) throw new Error(`storage upload failed: ${put.error.message}`);
      return { storageKey, contentHash };
    },
    async ensureSource(sourceUrl, title, asOf, archive) {
      const found = await client.from("sources").select("id, storage_key, content_hash").eq("url", sourceUrl).maybeSingle();
      if (found.error) throw new Error(`sources read failed: ${found.error.message}`);
      if (!found.data) {
        // No scraped_at yet: that stamp is what marks the report finished.
        const made = await client
          .from("sources")
          .insert({ url: sourceUrl, title, publisher: TXDMV_PUBLISHER, published_at: `${asOf}T00:00:00Z`, storage_key: archive.storageKey, content_hash: archive.contentHash })
          .select("id")
          .single();
        if (made.error || !made.data) throw new Error(`could not create the source row: ${made.error?.message}`);
        return made.data.id;
      }
      if (found.data.storage_key !== archive.storageKey || found.data.content_hash !== archive.contentHash) {
        // First archive for a row that had none, or the state replaced the
        // file. The row points at the copy the figures now come from, and
        // is unfinished again until they are written.
        const linked = await client.from("sources").update({ storage_key: archive.storageKey, content_hash: archive.contentHash, scraped_at: null }).eq("id", found.data.id).select("id");
        if (linked.error) throw new Error(`could not link the archive: ${linked.error.message}`);
        if (!linked.data || linked.data.length === 0) throw new Error("linking the archive matched no source row");
      }
      return found.data.id;
    },
    async markFinished(sourceId) {
      const done = await client.from("sources").update({ scraped_at: new Date().toISOString() }).eq("id", sourceId).select("id");
      if (done.error) throw new Error(`sources update failed: ${done.error.message}`);
      if (!done.data || done.data.length === 0) throw new Error("marking the report finished matched no source row");
    },
    async upsertMetric(row) {
      const found = await client.from("disclosed_metrics").select("id, value, source_id, source_tier").eq("company_id", row.company_id).eq("metric", TX_METRIC).eq("as_of", row.as_of).maybeSingle();
      if (found.error) throw new Error(`disclosed_metrics read failed: ${found.error.message}`);
      if (!found.data) {
        const made = await client.from("disclosed_metrics").insert(row);
        if (made.error) throw new Error(`disclosed_metrics insert failed: ${made.error.message}`);
        return "inserted";
      }
      if (Number(found.data.value) === row.value && found.data.source_id === row.source_id && found.data.source_tier === row.source_tier) return "unchanged";
      // A restated count for the same date. The tier is set in the same
      // statement, explicitly, so it stays regulatory (schema.md).
      const changed = await client.from("disclosed_metrics").update({ value: row.value, source_id: row.source_id, source_tier: row.source_tier, stated_by: row.stated_by, notes: row.notes, scope: row.scope }).eq("id", found.data.id).select("id");
      if (changed.error) throw new Error(`disclosed_metrics update failed: ${changed.error.message}`);
      if (!changed.data || changed.data.length === 0) throw new Error("disclosed_metrics update matched no row");
      return "updated";
    },
  };
}

function outcome(r: TxRunResult): RunOutcome {
  return {
    rowsFetched: r.rowsRead,
    rowsChanged: r.rowsChanged,
    detail: `${r.reportsRead} of ${r.reportsListed} listed report(s) read, ${r.rowsChanged} figure(s) written.`,
    failed: r.errors.length > 0 ? `${r.errors.length} problem(s): ${r.errors.join(" | ")}` : undefined,
  };
}

async function run(): Promise<TxRunResult> {
  return runTxdmvScrape({
    fetchProgramPage: () => fetchAllowed(TXDMV_PROGRAM_URL, userAgent),
    fetchReport: async (url) => {
      const got = await fetchBytesAllowed(url, userAgent, "application/pdf");
      if ("refused" in got) return got;
      // A PDF starts with "%PDF". An error page served with status 200 does not.
      if (new TextDecoder().decode(got.bytes.slice(0, 5)) !== "%PDF-") return { refused: `the file is not a PDF (content type ${got.contentType ?? "not given"})` };
      return { bytes: got.bytes };
    },
    readPdf: pdfTextItems,
    db: db(),
    dryRun,
    log: (line) => console.log(line),
  });
}

async function main() {
  let result: TxRunResult;
  if (dryRun) {
    console.log("[txdmv] DRY RUN: reading only, nothing is written");
    result = await run();
    console.log(`[txdmv] dry run: ${result.reportsRead} of ${result.reportsListed} report(s) read, ${result.rowsRead} company rows, ${result.rowsPlanned} figure(s) would be written`);
  } else {
    result = await recordRun("scrape-txdmv", async () => {
      const value = await run();
      return { ...outcome(value), value };
    });
    console.log(`[txdmv] ${result.reportsRead} of ${result.reportsListed} report(s) read, ${result.rowsChanged} figure(s) written`);
  }
  for (const e of result.errors) console.error(`[txdmv] PROBLEM: ${e}`);
  process.exit(result.errors.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`[txdmv] failed: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
