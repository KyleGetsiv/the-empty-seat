// scripts/propose-refresh.ts
// Lane 6: turns researched candidates into proposals in the review inbox.
// Spec: plans/lane-6-data-refresh.md. The rules are in lib/refresh/propose.ts.
//
//   npx tsx scripts/propose-refresh.ts --file data/refresh/2026-12-candidates.json --dry-run
//   npx tsx scripts/propose-refresh.ts --file data/refresh/2026-12-candidates.json
//
// For each candidate: check robots.txt, fetch the page, find the quote word
// for word, and only then store the page, find or create its source, and
// insert one pending row in proposed_changes. Nothing here publishes: every
// proposal waits for the owner at /admin/review.
//
// --dry-run fetches and verifies and writes nothing; it needs no database
// credentials. Safe to re-run: a figure already proposed or published is
// skipped. Requires SCRAPER_USER_AGENT; without --dry-run also
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { createHash } from "crypto";
import { readFileSync } from "fs";
import { basename, resolve } from "path";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import { STORAGE_BUCKET } from "@/lib/extraction/drop-log";
import { notifySlack } from "@/lib/notify";
import {
  alreadyDecided, againstPublished, agentToken, buildProposal, figureKey, describePage, fetchPageOnce, isRedirect, MAX_REDIRECTS, nextHop, quoteInPage, robotsAllows, runFailed, summarize, type Candidate, type PageResult, type PublishedFigure, type RunTally } from "@/lib/refresh/propose";

try {
  const envFile = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  for (const line of envFile.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
} catch {
  // env vars may already be set in the shell (e.g. GitHub Actions)
}

const REQUEST_DELAY_MS = 2000;
const MODEL = "claude (research pass, read through a web reader; quote re-verified by this script)";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lastRequestAt = new Map<string, number>();

// One request at a time per host, at least two seconds apart. Redirects
// are never followed here: the caller decides, hop by hop, so each
// destination gets its own robots check and its own wait (Codex review,
// pull request 24).
async function politeFetch(url: string, userAgent: string): Promise<Response> {
  const host = new URL(url).host;
  const wait = (lastRequestAt.get(host) ?? 0) + REQUEST_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
  return fetch(url, { headers: { "User-Agent": userAgent, Accept: "text/html,application/xhtml+xml" }, redirect: "manual" });
}

const RETRY_WAIT_MS = 10_000;
const pages = new Map<string, PageResult>();
const robotsCache = new Map<string, string | null>();

// null means "could not be read": treated as not allowed. A 404 means the
// site has no robots.txt, which allows everything.
async function robotsFor(origin: string, userAgent: string): Promise<string | null> {
  if (robotsCache.has(origin)) return robotsCache.get(origin)!;
  let text: string | null;
  try {
    // A robots.txt that redirects is followed only within its own host
    // (http to https, a trailing slash); anywhere else it is unreadable.
    let at = `${origin}/robots.txt`;
    let res = await politeFetch(at, userAgent);
    for (let hop = 0; hop < MAX_REDIRECTS && isRedirect(res.status); hop++) {
      const next = nextHop(at, res.headers.get("location"));
      if (!next || new URL(next).host !== new URL(origin).host) break;
      at = next;
      res = await politeFetch(at, userAgent);
    }
    text = res.status === 404 ? "" : res.ok ? await res.text() : null;
  } catch {
    text = null;
  }
  robotsCache.set(origin, text);
  return text;
}

// Fetches a page, following redirects one hop at a time. Before every
// request, including each redirect destination, the destination's
// robots.txt is checked and its host's two-second wait applies.
async function fetchAllowed(start: string, userAgent: string): Promise<PageResult> {
  let at = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = new URL(at);
    if (url.protocol !== "https:") return { refused: `the page is not served over https (${url.protocol}//${url.host})` };
    const robots = await robotsFor(url.origin, userAgent);
    if (robots === null) return { refused: `robots.txt at ${url.host} could not be read, so the page was not fetched` };
    if (!robotsAllows(robots, url.pathname + url.search, agentToken(userAgent))) {
      return { refused: `robots.txt at ${url.host} does not allow fetching ${hop === 0 ? "this page" : "the page it redirects to"}` };
    }
    const res = await politeFetch(at, userAgent);
    if (isRedirect(res.status)) {
      const next = nextHop(at, res.headers.get("location"));
      if (!next) return { refused: `the page redirects (HTTP ${res.status}) without saying where` };
      at = next;
      continue;
    }
    if (!res.ok) return { refused: `the page answered HTTP ${res.status}`, status: res.status };
    return { html: await res.text() };
  }
  return { refused: `the page redirected more than ${MAX_REDIRECTS} times` };
}

async function main() {
  const file = arg("--file");
  const dryRun = process.argv.includes("--dry-run");
  if (!file) throw new Error("usage: propose-refresh.ts --file <candidates.json> [--dry-run]");
  const userAgent = process.env.SCRAPER_USER_AGENT;
  if (!userAgent) throw new Error("SCRAPER_USER_AGENT is not set");

  const doc = JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")) as { candidates: Candidate[] };
  const candidates = doc.candidates ?? [];
  const batch = basename(file).replace(/-candidates\.json$/, "");
  const origin = `refresh-${batch}`;
  const today = new Date().toISOString().slice(0, 10);
  const tally: RunTally = { proposed: [], alreadyThere: [], dropped: [] };

  const client = dryRun
    ? null
    : (() => {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
        return createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      })();

  // Program slug -> lead company, read once. A failed read stops the run.
  const companyBySlug = new Map<string, string>();
  // Published figures and waiting proposals, by company, metric and date,
  // with their values: a rerun is skipped, a disagreement is not.
  const published = new Map<string, PublishedFigure>();
  const waiting = new Map<string, number[]>();
  // Figures the owner has already approved or rejected, same keying.
  const decided = new Map<string, number[]>();
  if (client) {
    const programs = await client.from("operator_programs").select("slug, lead_company_id");
    if (programs.error || !programs.data) throw new Error(`operator_programs read failed: ${programs.error?.message ?? "no data"}`);
    for (const p of programs.data) companyBySlug.set(p.slug, p.lead_company_id);
    const [live, pending] = await Promise.all([
      client.from("disclosed_metrics").select("id, company_id, metric, as_of, value, source_tier"),
      client.from("proposed_changes").select("company_id, payload").eq("target_table", "disclosed_metrics").eq("status", "pending"),
    ]);
    if (live.error || !live.data) throw new Error(`disclosed_metrics read failed: ${live.error?.message ?? "no data"}`);
    if (pending.error || !pending.data) throw new Error(`proposed_changes read failed: ${pending.error?.message ?? "no data"}`);
    for (const r of live.data) published.set(figureKey(r.company_id, r.metric, r.as_of), { id: r.id, value: Number(r.value), source_tier: r.source_tier });
    for (const r of pending.data) {
      const p = r.payload as { metric?: string; as_of?: string; value?: number | string } | null;
      if (!p?.metric || !p.as_of) continue;
      const key = figureKey(r.company_id, p.metric, p.as_of);
      waiting.set(key, [...(waiting.get(key) ?? []), Number(p.value)]);
    }
    const settled = await client.from("proposed_changes").select("company_id, payload").eq("target_table", "disclosed_metrics").in("status", ["approved", "rejected"]);
    if (settled.error || !settled.data) throw new Error(`proposed_changes (decided) read failed: ${settled.error?.message ?? "no data"}`);
    for (const r of settled.data) {
      const p = r.payload as { metric?: string; as_of?: string; value?: number | string } | null;
      if (!p?.metric || !p.as_of) continue;
      const key = figureKey(r.company_id, p.metric, p.as_of);
      decided.set(key, [...(decided.get(key) ?? []), Number(p.value)]);
    }
  }

  for (const c of candidates) {
    const what = `${c.program} ${c.measure} ${c.value} (as of ${c.as_of})`;
    const drop = (why: string) => {
      tally.dropped.push({ what, why });
      console.log(`[propose] dropped ${what}: ${why}`);
    };

    const first = buildProposal(c, origin, MODEL, today);
    if (!first.ok) {
      drop(first.problems.join(" "));
      continue;
    }
    const companyId = client ? companyBySlug.get(c.program) : `dry-run:${c.program}`;
    if (!companyId) {
      drop(`no operator program "${c.program}" in the database`);
      continue;
    }
    const key = figureKey(companyId, first.proposal.payload.metric, first.proposal.payload.as_of);
    const live = published.get(key) ?? null;
    const standing = againstPublished(c, live);
    if (standing === "same") {
      tally.alreadyThere.push(what);
      continue;
    }
    if (alreadyDecided(decided.get(key) ?? [], c.value)) {
      tally.alreadyThere.push(`${what} (already decided in the inbox)`);
      continue;
    }
    const waitingValues = waiting.get(key) ?? [];
    if (waitingValues.includes(c.value)) {
      tally.alreadyThere.push(`${what} (already waiting in the inbox)`);
      continue;
    }
    if (waitingValues.length > 0) {
      // A different reading of the same figure is already waiting. A second
      // proposal for the same cell could not both be approved; say so.
      drop(`a different value (${waitingValues.join(", ")}) is already waiting in the inbox for this company, measure and date; settle that one first`);
      continue;
    }
    // A disagreement with a published figure becomes a proposed change to
    // it, flagged, for the owner to decide.
    const draft = standing === "conflict" ? buildProposal(c, origin, MODEL, today, live) : first;
    if (!draft.ok) {
      drop(draft.problems.join(" "));
      continue;
    }
    const label = standing === "conflict" ? `${what} (differs from the published ${live!.value}; proposed as a change)` : what;

    try {
      new URL(c.url);
    } catch {
      drop("the source link is not a URL");
      continue;
    }
    let html: string;
    try {
      // One page can back several candidates: at most two requests per
      // page per run (lib/refresh/propose.ts, fetchPageOnce).
      const page = await fetchPageOnce(
        c.url,
        pages,
        (u) => fetchAllowed(u, userAgent),
        async () => {
          console.log(`[propose] ${new URL(c.url).host} refused or was busy; trying once more in ${RETRY_WAIT_MS / 1000}s`);
          await sleep(RETRY_WAIT_MS);
        },
      );
      if ("refused" in page) {
        drop(page.refused);
        continue;
      }
      html = page.html;
    } catch (err) {
      drop(`the page could not be fetched (${err instanceof Error ? err.message : String(err)})`);
      continue;
    }

    const quote = quoteInPage(html, draft.proposal.quote_text);
    if (quote !== "verified") {
      // Say what was actually read, so a block page or a consent wall is
      // told apart from a quote that is really not there.
      drop(`quote not confirmed: ${quote.notVerified} (${describePage(html)})`);
      continue;
    }

    if (!client) {
      tally.proposed.push(label);
      waiting.set(key, [c.value]);
      continue;
    }

    // Verified. Store the page exactly as fetched, so the approval check
    // reads the same bytes this check did.
    const hash = createHash("sha256").update(html).digest("hex");
    const existing = await client.from("sources").select("id, storage_key").eq("url", c.url).limit(1);
    if (existing.error || !existing.data) {
      drop(`sources read failed: ${existing.error?.message ?? "no data"}`);
      continue;
    }
    let sourceId = existing.data[0]?.id ?? null;
    if (existing.data[0]?.storage_key) {
      // A copy is already on file and approval will check against THAT
      // copy, so the quote has to be in it too.
      const stored = await client.storage.from(STORAGE_BUCKET).download(existing.data[0].storage_key);
      if (stored.error || !stored.data) {
        drop(`the stored copy of the source could not be opened: ${stored.error?.message ?? "no data"}`);
        continue;
      }
      const inStored = quoteInPage(await stored.data.text(), draft.proposal.quote_text);
      if (inStored !== "verified") {
        drop(`the quote is on the live page but not in the stored copy of this source: ${inStored.notVerified}`);
        continue;
      }
    } else {
      const storageKey = `refresh/${batch}/${hash}.html`;
      const up = await client.storage.from(STORAGE_BUCKET).upload(storageKey, html, { contentType: "text/html", upsert: true });
      if (up.error) {
        drop(`the page could not be stored: ${up.error.message}`);
        continue;
      }
      const stamp = { storage_key: storageKey, content_hash: hash, scraped_at: new Date().toISOString() };
      if (sourceId) {
        const upd = await client.from("sources").update(stamp).eq("id", sourceId).select("id");
        if (upd.error || !upd.data?.length) {
          drop(`the source record could not be updated: ${upd.error?.message ?? "no row"}`);
          continue;
        }
      } else {
        const ins = await client
          .from("sources")
          .insert({ url: c.url, publisher: c.publisher, title: `${c.publisher}, ${c.published}`, published_at: c.published, ...stamp })
          .select("id")
          .single();
        if (ins.error || !ins.data) {
          drop(`the source record could not be created: ${ins.error?.message ?? "no row"}`);
          continue;
        }
        sourceId = ins.data.id;
      }
    }

    const written = await client
      .from("proposed_changes")
      .insert({ ...draft.proposal, payload: draft.proposal.payload as unknown as Json, company_id: companyId, source_id: sourceId! })
      .select("id")
      .single();
    if (written.error || !written.data) {
      drop(`the proposal could not be written: ${written.error?.message ?? "no row"}`);
      continue;
    }
    tally.proposed.push(label);
    waiting.set(key, [c.value]);
  }

  const summary = summarize(tally, dryRun);
  console.log(`\n${summary}`);
  const failed = runFailed(tally, candidates.length);
  if (!dryRun || failed) {
    await notifySlack(`Data refresh ${origin}${dryRun ? " (dry run)" : ""}: ${failed ?? "done"}\n${summary}`, failed ? "error" : tally.dropped.length > 0 ? "warn" : "info");
  }
  if (failed) {
    console.error(`::error::[propose] ${failed}`);
    process.exit(1);
  }
}

main().catch(async (err) => {
  const msg = `Data refresh failed: ${err instanceof Error ? err.message : String(err)}`;
  console.error(`::error::[propose] ${msg}`);
  await notifySlack(msg, "error");
  process.exit(1);
});
