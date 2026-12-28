// scripts/update-city-status-sources.ts
// Lane 12 (plans/lane-12-city-status-sources.md). Attaches a source, a date
// and a tier to city statuses, from a researched file, and makes the few
// status changes the file marks. Every entry's quote is confirmed on the
// live page before anything is written; the page is stored so the evidence
// can be read again.
//
// Dry run by default: fetches and checks, writes nothing, needs no database
// key. --write applies. Safe to re-run: an entry already in place is skipped.
//
// Run with: npx tsx scripts/update-city-status-sources.ts --file data/cities/2026-12-status.json [--write]

import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve, basename } from "path";
import type { Database } from "@/lib/supabase/types";
import { STORAGE_BUCKET } from "@/lib/extraction/drop-log";
import { notifySlack } from "@/lib/notify";
import { fetchAllowed } from "@/lib/refresh/polite-fetch";
import { describePage, fetchPageOnce, quoteInPage, type PageResult } from "@/lib/refresh/propose";
import { normalizeForMatch } from "@/lib/extraction/text";
import { cityRunFailed, entryProblems, explainList, isHeadingQuote, listItemFollows, listUnderHeading, planCityUpdate, type CityRowOnFile, type CityStatusEntry, type CityTally } from "@/lib/refresh/city-status";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAIT_MS = 10_000;
const pages = new Map<string, PageResult>();
const explained = new Set<string>();

async function main() {
  const file = arg("--file");
  const write = process.argv.includes("--write");
  if (!file) throw new Error("usage: update-city-status-sources.ts --file data/cities/<name>.json [--write]");
  const userAgent = process.env.SCRAPER_USER_AGENT;
  if (!userAgent) throw new Error("SCRAPER_USER_AGENT is not set");

  const doc = JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")) as { entries: CityStatusEntry[] };
  const entries = doc.entries ?? [];
  const batch = basename(file).replace(/\.json$/, "");
  const today = new Date().toISOString().slice(0, 10);
  const tally: CityTally = { updated: [], already: [], skipped: [] };

  const client = write
    ? (() => {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
        return createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      })()
    : null;

  for (const e of entries) {
    const what = `${e.company} in ${e.city}`;
    const skip = (why: string) => {
      tally.skipped.push(`${what}: ${why}`);
      console.log(`SKIP  ${what}: ${why}`);
    };

    const problems = entryProblems(e, today);
    if (problems.length > 0) {
      skip(problems.join("; "));
      continue;
    }

    // The quote must be on the live page.
    let html: string;
    try {
      const page = await fetchPageOnce(
        e.url,
        pages,
        (u) => fetchAllowed(u, userAgent),
        async () => {
          console.log(`[cities] ${new URL(e.url).host} refused or was busy; trying once more in ${RETRY_WAIT_MS / 1000}s`);
          await sleep(RETRY_WAIT_MS);
        },
      );
      if ("refused" in page) {
        skip(page.refused);
        continue;
      }
      html = page.html;
    } catch (err) {
      skip(`the page could not be fetched (${err instanceof Error ? err.message : String(err)})`);
      continue;
    }
    // A list's own heading ("Up Next") is too short for the shared quote
    // check. It is confirmed by the stricter list check below instead: the
    // heading must be the whole text block directly above the list.
    const heading = e.list_item !== undefined && isHeadingQuote(e.quote, normalizeForMatch);
    if (!heading) {
      const quote = quoteInPage(html, e.quote);
      if (quote !== "verified") {
        skip(`quote not confirmed: ${quote.notVerified} (${describePage(html)})`);
        continue;
      }
    }

    if (e.list_item !== undefined && !(heading ? listUnderHeading(html, e.quote, e.list_item, normalizeForMatch) : listItemFollows(html, e.quote, e.list_item, normalizeForMatch))) {
      if (!explained.has(e.url)) {
        explained.add(e.url);
        console.log(`[cities] list check on ${e.url}: ${explainList(html, e.quote, normalizeForMatch)}`);
      }
      skip(`"${e.list_item}" is not in the list that follows the quote on the page`);
      continue;
    }

    if (!client) {
      tally.updated.push(`${what}: would be given evidence (${e.status}, as of ${e.status_as_of}, ${e.tier})${e.changes_status ? ", and its status may change" : ""}`);
      console.log(`OK    ${what}: quote confirmed on the page; a write run would apply it`);
      continue;
    }

    // The row. Found; created only when the entry asks and is confirmed (lane 17).
    const company = await client.from("companies").select("id").eq("slug", e.company).maybeSingle();
    if (company.error) throw new Error(`companies read failed: ${company.error.message}`);
    if (!company.data) {
      skip(`no company with the slug "${e.company}"`);
      continue;
    }
    const found = await client
      .from("cities")
      .select("id, status, public_access_date, status_source_id, status_as_of, status_source_tier, notes, human_driver")
      .eq("company_id", company.data.id)
      .eq("name", e.city)
      .maybeSingle();
    if (found.error) throw new Error(`cities read failed: ${found.error.message}`);
    const row = found.data as CityRowOnFile | null;

    // Decide before touching sources or storage, so a skipped entry leaves nothing behind.
    const first = planCityUpdate(e, row, null);
    if (first.action === "skip") {
      skip(first.reason);
      continue;
    }

    // The source: found by URL or created, with the page stored as fetched.
    const hash = createHash("sha256").update(html).digest("hex");
    const existing = await client.from("sources").select("id, storage_key").eq("url", e.url).limit(1);
    if (existing.error || !existing.data) {
      skip(`sources read failed: ${existing.error?.message ?? "no data"}`);
      continue;
    }
    let sourceId = existing.data[0]?.id ?? null;
    if (existing.data[0]?.storage_key) {
      // A copy of this source is already on file, and that copy is the
      // evidence a reader will be shown. The quote has to be in it too,
      // not only on today's page (Codex review, pull request 62; the same
      // rule as scripts/propose-refresh.ts).
      const stored = await client.storage.from(STORAGE_BUCKET).download(existing.data[0].storage_key);
      if (stored.error || !stored.data) {
        skip(`the stored copy of the source could not be opened: ${stored.error?.message ?? "no data"}`);
        continue;
      }
      const storedHtml = await stored.data.text();
      const inStored = quoteInPage(storedHtml, e.quote);
      if (inStored !== "verified") {
        skip(`the quote is on the live page but not in the stored copy of this source: ${inStored.notVerified}`);
        continue;
      }
      if (e.list_item !== undefined && !listItemFollows(storedHtml, e.quote, e.list_item, normalizeForMatch)) {
        skip(`"${e.list_item}" is in the list on the live page but not in the stored copy of this source`);
        continue;
      }
    } else {
      const storageKey = `cities/${batch}/${hash}.html`;
      const up = await client.storage.from(STORAGE_BUCKET).upload(storageKey, html, { contentType: "text/html", upsert: true });
      if (up.error) {
        skip(`the page could not be stored: ${up.error.message}`);
        continue;
      }
      const stamp = { storage_key: storageKey, content_hash: hash, scraped_at: new Date().toISOString() };
      if (sourceId) {
        const upd = await client.from("sources").update(stamp).eq("id", sourceId).select("id");
        if (upd.error || !upd.data?.length) {
          skip(`the source record could not be updated: ${upd.error?.message ?? "no row"}`);
          continue;
        }
      } else {
        const ins = await client
          .from("sources")
          .insert({ url: e.url, publisher: e.publisher, title: e.title, published_at: e.published, ...stamp })
          .select("id")
          .single();
        if (ins.error || !ins.data) {
          skip(`the source record could not be created: ${ins.error?.message ?? "no row"}`);
          continue;
        }
        sourceId = ins.data.id;
      }
    }

    const plan = planCityUpdate(e, row, sourceId);
    if (plan.action === "skip") {
      skip(plan.reason);
      continue;
    }
    if (plan.action === "already") {
      tally.already.push(what);
      console.log(`SAME  ${what}: already in place`);
      continue;
    }
    if (plan.action === "create") {
      // The new row takes its metro area and country from a city already on
      // file, so it lands on the page that city is on. No such city, no row.
      // Or, for a metro area nobody is on file for, from the entry's own
      // `place`, which also gives the point the maps draw (lane 43b).
      let where: { metro_area: string | null; country: string; latitude?: number; longitude?: number };
      if (e.create!.place) {
        const p = e.create!.place;
        where = { metro_area: p.metro_area.trim(), country: p.country, latitude: p.latitude, longitude: p.longitude };
      } else {
        const like = await client.from("cities").select("metro_area, country").eq("name", e.create!.metro_like!).limit(1);
        if (like.error || !like.data?.length) {
          skip(`no city named "${e.create!.metro_like}" is on file to take the metro area from: ${like.error?.message ?? "not found"}`);
          continue;
        }
        where = { metro_area: like.data[0].metro_area, country: like.data[0].country };
      }
      // Its program: the one this company leads, when it leads exactly one.
      const led = await client.from("operator_programs").select("id").eq("lead_company_id", company.data.id);
      if (led.error || !led.data) {
        skip(`operator_programs read failed: ${led.error?.message ?? "no data"}`);
        continue;
      }
      const ins = await client
        .from("cities")
        .insert({ ...(plan.fields as { name: string; status: string }), company_id: company.data.id, program_id: led.data.length === 1 ? led.data[0].id : null, ...where })
        .select("id");
      if (ins.error || !ins.data?.length) {
        skip(`the city row could not be created: ${ins.error?.message ?? "no row"}`);
        continue;
      }
      tally.updated.push(`${what}: ${plan.summary}`);
      console.log(`NEW   ${what}: ${plan.summary}`);
      continue;
    }
    const upd = await client.from("cities").update(plan.fields as never).eq("id", row!.id).select("id");
    if (upd.error || !upd.data?.length) {
      skip(`the city row could not be updated: ${upd.error?.message ?? "no row"}`);
      continue;
    }
    tally.updated.push(`${what}: ${plan.summary}`);
    console.log(`DONE  ${what}: ${plan.summary}`);
  }

  const line = `City statuses (${write ? "written" : "dry run"}): ${tally.updated.length} ${write ? "updated" : "would update"}, ${tally.already.length} already in place, ${tally.skipped.length} skipped.`;
  console.log(`\n${line}`);
  for (const s of tally.skipped) console.log(`  skipped: ${s}`);
  const failed = cityRunFailed(tally, entries.length);
  if (write || failed) {
    await notifySlack([line, ...tally.updated, ...tally.skipped.map((s) => `skipped: ${s}`)].join("\n"), failed ? "error" : tally.skipped.length > 0 ? "warn" : "info");
  }
  if (failed) {
    console.error(`FAILED: ${failed}`);
    process.exit(1);
  }
  if (write) console.log("Wrote straight to the database: pages update within the hour, or on an admin save.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
