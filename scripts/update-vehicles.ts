// scripts/update-vehicles.ts
// Lane 66b (plans/lane-66-vehicles.md). Enters vehicles and the numbered
// facts about them from a researched file. Every quote is confirmed on its
// live page before anything is written, and the page is stored so the
// evidence can be read again. The rules are in lib/refresh/vehicles.ts.
//
// Dry run by default: fetches and checks, writes nothing, needs no database
// key. --write applies. Safe to re-run: a row already in place is left.
//
// Run with: npx tsx scripts/update-vehicles.ts --file data/vehicles/<name>.json [--write]

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve, basename } from "path";
import type { Database } from "@/lib/supabase/types";
import { STORAGE_BUCKET } from "@/lib/extraction/drop-log";
import { passagesFromHtml } from "@/lib/extraction/text";
import { notifySlack } from "@/lib/notify";
import { fetchAllowed } from "@/lib/refresh/polite-fetch";
import { describePage, fetchPageOnce, quoteInPage, type PageResult } from "@/lib/refresh/propose";
import { factFields, factSource, pageNamesVehicle, vehicleFields, vehicleNames, vehicleProblems, vehicleRunFailed, type SourceRef, type VehicleEntry, type VehicleTally } from "@/lib/refresh/vehicles";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAIT_MS = 10_000;
const pages = new Map<string, PageResult>();
type Db = SupabaseClient<Database>;

// The page at a source's address, or the reason it cannot be used.
async function pageOf(url: string, userAgent: string): Promise<{ html: string } | { why: string }> {
  try {
    const page = await fetchPageOnce(
      url,
      pages,
      (u) => fetchAllowed(u, userAgent),
      async () => {
        console.log(`[vehicles] ${new URL(url).host} refused or was busy; trying once more in ${RETRY_WAIT_MS / 1000}s`);
        await sleep(RETRY_WAIT_MS);
      },
    );
    return "refused" in page ? { why: page.refused } : { html: page.html };
  } catch (err) {
    return { why: `the page could not be fetched (${err instanceof Error ? err.message : String(err)})` };
  }
}

// The source row for a page: found by address or created, with the page
// stored as fetched. When a copy is already on file, that copy is what a
// reader will be shown, so every quote must be in it too.
async function ensureSource(db: Db, ref: SourceRef, html: string, quotes: string[], batch: string): Promise<{ id: string } | { why: string }> {
  const existing = await db.from("sources").select("id, storage_key").eq("url", ref.url).limit(1);
  if (existing.error || !existing.data) return { why: `sources read failed: ${existing.error?.message ?? "no data"}` };
  const found = existing.data[0];
  if (found?.storage_key) {
    const stored = await db.storage.from(STORAGE_BUCKET).download(found.storage_key);
    if (stored.error || !stored.data) return { why: `the stored copy of the source could not be opened: ${stored.error?.message ?? "no data"}` };
    const storedHtml = await stored.data.text();
    for (const q of quotes) {
      const ok = quoteInPage(storedHtml, q);
      if (ok !== "verified") return { why: `a quote is on the live page but not in the stored copy of this source: ${ok.notVerified}` };
    }
    return { id: found.id };
  }
  const hash = createHash("sha256").update(html).digest("hex");
  const storageKey = `vehicles/${batch}/${hash}.html`;
  const up = await db.storage.from(STORAGE_BUCKET).upload(storageKey, html, { contentType: "text/html", upsert: true });
  if (up.error) return { why: `the page could not be stored: ${up.error.message}` };
  const stamp = { storage_key: storageKey, content_hash: hash, scraped_at: new Date().toISOString() };
  if (found) {
    const upd = await db.from("sources").update(stamp).eq("id", found.id).select("id");
    if (upd.error || !upd.data?.length) return { why: `the source record could not be updated: ${upd.error?.message ?? "no row"}` };
    return { id: found.id };
  }
  const ins = await db.from("sources").insert({ url: ref.url, publisher: ref.publisher, title: ref.title, published_at: ref.published, ...stamp }).select("id").single();
  if (ins.error || !ins.data) return { why: `the source record could not be created: ${ins.error?.message ?? "no row"}` };
  return { id: ins.data.id };
}

const same = (row: Record<string, unknown>, want: Record<string, unknown>) => Object.entries(want).every(([k, v]) => (typeof v === "number" ? Number(row[k]) === v : (row[k] ?? null) === (v ?? null)));

async function main() {
  const file = arg("--file");
  const write = process.argv.includes("--write");
  if (!file) throw new Error("usage: update-vehicles.ts --file data/vehicles/<name>.json [--write]");
  const userAgent = process.env.SCRAPER_USER_AGENT;
  if (!userAgent) throw new Error("SCRAPER_USER_AGENT is not set");

  const doc = JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")) as { entries: VehicleEntry[] };
  const entries = doc.entries ?? [];
  const batch = basename(file).replace(/\.json$/, "");
  const today = new Date().toISOString().slice(0, 10);
  const tally: VehicleTally = { written: [], already: [], skipped: [] };
  const skip = (what: string, why: string) => {
    tally.skipped.push(`${what}: ${why}`);
    console.log(`SKIP  ${what}: ${why}`);
  };

  const db: Db | null = write
    ? (() => {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
        return createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      })()
    : null;

  for (const e of entries) {
    const what = `${e.company} ${e.slug}`;
    const problems = vehicleProblems(e, today);
    if (problems.length > 0) {
      skip(what, problems.join("; "));
      continue;
    }

    // Every page this entry cites, each with the quotes it must hold. All
    // of them are confirmed before the first row is written, so a vehicle
    // is never left on file with half its facts.
    const byUrl = new Map<string, { ref: SourceRef; quotes: string[] }>();
    const cite = (ref: SourceRef, quote: string) => {
      const at = byUrl.get(ref.url) ?? { ref, quotes: [] };
      at.quotes.push(quote);
      byUrl.set(ref.url, at);
    };
    cite(e, e.quote);
    for (const f of e.facts ?? []) cite(factSource(f, e), f.quote);

    const html = new Map<string, string>();
    let stopped = false;
    for (const [url, { quotes }] of byUrl) {
      const page = await pageOf(url, userAgent);
      if ("why" in page) {
        skip(what, `${url}: ${page.why}`);
        stopped = true;
        break;
      }
      const missing = quotes.map((q) => ({ q, r: quoteInPage(page.html, q) })).find((x) => x.r !== "verified");
      if (missing) {
        skip(what, `quote not confirmed on ${url}: "${missing.q.slice(0, 60)}": ${(missing.r as { notVerified: string }).notVerified} (${describePage(page.html)})`);
        stopped = true;
        break;
      }
      // Every cited page must name the vehicle, a fact's own page too.
      const pageText = passagesFromHtml(page.html).map((p) => p.text).join(" ");
      if (!pageNamesVehicle(pageText, vehicleNames(e))) {
        skip(what, `${url} does not name the vehicle (${vehicleNames(e).join(", ")})`);
        stopped = true;
        break;
      }
      html.set(url, page.html);
    }
    if (stopped) continue;

    const factCount = (e.facts ?? []).length;
    if (!db) {
      tally.written.push(`${what}: would be entered with ${factCount} fact(s)`);
      console.log(`OK    ${what}: ${byUrl.size} page(s) read, every quote confirmed; a write run would enter it with ${factCount} fact(s)`);
      continue;
    }

    const company = await db.from("companies").select("id").eq("slug", e.company).maybeSingle();
    const program = await db.from("operator_programs").select("id, lead_company_id").eq("slug", e.program).maybeSingle();
    if (company.error || !company.data) {
      skip(what, `no company with the slug "${e.company}"`);
      continue;
    }
    if (program.error || !program.data || program.data.lead_company_id !== company.data.id) {
      skip(what, `no program "${e.program}" led by ${e.company}`);
      continue;
    }

    const sourceIds = new Map<string, string>();
    for (const [url, { ref, quotes }] of byUrl) {
      const s = await ensureSource(db, ref, html.get(url) as string, quotes, batch);
      if ("why" in s) {
        skip(what, s.why);
        stopped = true;
        break;
      }
      sourceIds.set(url, s.id);
    }
    if (stopped) continue;

    // The vehicle: found by company and slug, else created.
    const fields = { ...vehicleFields(e), source_id: sourceIds.get(e.url) as string };
    const on = await db.from("vehicles").select("*").eq("company_id", company.data.id).eq("slug", e.slug).maybeSingle();
    if (on.error) {
      skip(what, `vehicles read failed: ${on.error.message}`);
      continue;
    }
    let vehicleId = on.data?.id as string | undefined;
    let changed = 0;
    if (!on.data) {
      const ins = await db.from("vehicles").insert({ ...fields, company_id: company.data.id, program_id: program.data.id, slug: e.slug }).select("id").single();
      if (ins.error || !ins.data) {
        skip(what, `the vehicle row could not be created: ${ins.error?.message ?? "no row"}`);
        continue;
      }
      vehicleId = ins.data.id;
      changed++;
    } else if (!same(on.data, fields)) {
      const upd = await db.from("vehicles").update(fields).eq("id", on.data.id).select("id");
      if (upd.error || !upd.data?.length) {
        skip(what, `the vehicle row could not be updated: ${upd.error?.message ?? "no row"}`);
        continue;
      }
      changed++;
    }

    // Its facts: one row per fact, found by vehicle and fact name.
    for (const f of e.facts ?? []) {
      const want = { ...factFields(f), source_id: sourceIds.get(factSource(f, e).url) as string };
      const row = await db.from("vehicle_facts").select("*").eq("vehicle_id", vehicleId as string).eq("fact", f.fact).maybeSingle();
      if (row.error) {
        skip(`${what} ${f.fact}`, `vehicle_facts read failed: ${row.error.message}`);
        continue;
      }
      if (row.data && same(row.data, want)) continue;
      const w = row.data
        ? await db.from("vehicle_facts").update(want).eq("id", row.data.id).select("id")
        : await db.from("vehicle_facts").insert({ ...want, vehicle_id: vehicleId as string }).select("id");
      if (w.error || !w.data?.length) {
        skip(`${what} ${f.fact}`, `the fact could not be written: ${w.error?.message ?? "no row"}`);
        continue;
      }
      changed++;
    }

    if (changed === 0) {
      tally.already.push(what);
      console.log(`SAME  ${what}: already in place`);
    } else {
      tally.written.push(`${what}: ${changed} row(s) written`);
      console.log(`DONE  ${what}: ${changed} row(s) written (${factCount} fact(s) in the file)`);
    }
  }

  const line = `Vehicles (${write ? "written" : "dry run"}): ${tally.written.length} ${write ? "entered or changed" : "would be entered"}, ${tally.already.length} already in place, ${tally.skipped.length} skipped.`;
  console.log(`\n${line}`);
  for (const s of tally.skipped) console.log(`  skipped: ${s}`);
  const failed = vehicleRunFailed(tally, entries.length);
  if (write || failed) {
    await notifySlack([line, ...tally.written, ...tally.skipped.map((s) => `skipped: ${s}`)].join("\n"), failed ? "error" : "info");
  }
  if (failed) {
    console.error(`FAILED: ${failed}`);
    process.exit(1);
  }
  if (write) console.log("Wrote straight to the database: pages update within the hour.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
