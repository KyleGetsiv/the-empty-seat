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
import { fetchAllowed } from "@/lib/refresh/polite-fetch";
import { autoApplyOn, decideAutoApply, passageAround } from "@/lib/refresh/auto-apply";
import { makeOpenAIReader, type SecondFigure } from "@/lib/extraction/second-reader";
import { wasRejected } from "@/lib/extraction/auto-publish";
import {
  alreadyDecided, againstPublished, buildProposal, figureKey, describePage, fetchPageOnce, quoteInPage, runFailed, summarize, type Candidate, type PageResult, type PublishedFigure, type RunTally } from "@/lib/refresh/propose";

try {
  const envFile = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  for (const line of envFile.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
} catch {
  // env vars may already be set in the shell (e.g. GitHub Actions)
}

const MODEL = "claude (research pass, read through a web reader; quote re-verified by this script)";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAIT_MS = 10_000;
const pages = new Map<string, PageResult>();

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
  // Lane 10 part 3: proposals published by rule in this run.
  const applied: string[] = [];
  const autoApply = autoApplyOn() && !dryRun;
  const reader = autoApply && process.env.OPENAI_API_KEY ? makeOpenAIReader(process.env.OPENAI_API_KEY) : null;
  if (autoApply && !reader) console.warn("[propose] AUTO_APPLY_REFRESH is on but OPENAI_API_KEY is not set: every proposal goes to the inbox");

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
  // Company id -> company slug, the name the second model uses for it.
  const slugByCompany = new Map<string, string>();
  // Published figures by company and metric, any date, for the gate.
  const publishedByMetric = new Map<string, { value: number; asOf: string }[]>();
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
    const companies = await client.from("companies").select("id, slug");
    if (companies.error || !companies.data) throw new Error(`companies read failed: ${companies.error?.message ?? "no data"}`);
    for (const co of companies.data) slugByCompany.set(co.id, co.slug);
    const [live, pending] = await Promise.all([
      client.from("disclosed_metrics").select("id, company_id, metric, as_of, value, source_tier"),
      client.from("proposed_changes").select("company_id, payload").eq("target_table", "disclosed_metrics").eq("status", "pending"),
    ]);
    if (live.error || !live.data) throw new Error(`disclosed_metrics read failed: ${live.error?.message ?? "no data"}`);
    if (pending.error || !pending.data) throw new Error(`proposed_changes read failed: ${pending.error?.message ?? "no data"}`);
    for (const r of live.data) {
      published.set(figureKey(r.company_id, r.metric, r.as_of), { id: r.id, value: Number(r.value), source_tier: r.source_tier });
      const k = `${r.company_id}:${r.metric}`;
      publishedByMetric.set(k, [...(publishedByMetric.get(k) ?? []), { value: Number(r.value), asOf: String(r.as_of).slice(0, 10) }]);
    }
    for (const r of pending.data) {
      const p = r.payload as { metric?: string; as_of?: string; value?: number | string } | null;
      if (!p?.metric || !p.as_of) continue;
      const key = figureKey(r.company_id, p.metric, p.as_of);
      waiting.set(key, [...(waiting.get(key) ?? []), Number(p.value)]);
    }
    const settled = await client.from("proposed_changes").select("company_id, payload").eq("target_table", "disclosed_metrics").in("status", ["approved", "rejected", "auto_applied"]);
    if (settled.error || !settled.data) throw new Error(`proposed_changes (decided) read failed: ${settled.error?.message ?? "no data"}`);
    for (const r of settled.data) {
      const p = r.payload as { metric?: string; as_of?: string; value?: number | string } | null;
      if (!p?.metric || !p.as_of) continue;
      const key = figureKey(r.company_id, p.metric, p.as_of);
      decided.set(key, [...(decided.get(key) ?? []), Number(p.value)]);
    }
  }

  // Lane 10 part 3: what the owner has already said no to, in either queue.
  // Read once. If it cannot be read, nothing is published by rule this run.
  let rejectedMentions: { subject_company_id: string | null; extracted_metric: unknown }[] | null = null;
  let rejectedProposals: { company_id: string; metric: string; value: number }[] | null = null;
  if (client && autoApply) {
    // Read to the end, a page at a time in a fixed order: the API caps a
    // single read, and a cut-off history would hide a rejection (Codex
    // review, pull request 75).
    const PAGE = 1000;
    const readAll = async <T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[] | string> => {
      const all: T[] = [];
      for (let from = 0; from < 200 * PAGE; from += PAGE) {
        const { data, error } = await page(from, from + PAGE - 1);
        if (error || !data) return error?.message ?? "no data";
        all.push(...data);
        if (data.length < PAGE) return all;
      }
      return "more rows than this script will page through";
    };
    const rm = await readAll((from, to) =>
      client.from("waymo_mentions").select("id, subject_company_id, extracted_metric").eq("review_status", "rejected").not("extracted_metric", "is", null).order("id", { ascending: true }).range(from, to),
    );
    const rp = await readAll((from, to) =>
      client.from("proposed_changes").select("id, company_id, payload").eq("target_table", "disclosed_metrics").eq("status", "rejected").order("id", { ascending: true }).range(from, to),
    );
    if (typeof rm === "string" || typeof rp === "string") {
      console.warn(`[propose] the rejection history could not be read in full; nothing is published by rule in this run: ${typeof rm === "string" ? rm : rp}`);
    } else {
      rejectedMentions = rm;
      rejectedProposals = rp.flatMap((r) => {
        const p = r.payload as { metric?: string; value?: number | string } | null;
        return p?.metric ? [{ company_id: r.company_id, metric: p.metric, value: Number(p.value) }] : [];
      });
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
    waiting.set(key, [c.value]);

    // Lane 10 part 3. The proposal is written and pending. If a second
    // model reads the same figure out of the passage and every guard
    // passes, publish it through the function the approve button calls.
    // Any failure here leaves the proposal pending in the inbox.
    if (autoApply) {
      const companySlug = slugByCompany.get(companyId);
      let second: SecondFigure[] | null = null;
      let secondFailed = false;
      const passage = passageAround(html, draft.proposal.quote_text);
      if (reader && companySlug && passage) {
        try {
          second = (await reader({ filerName: c.publisher, passage })).figures;
        } catch (err) {
          secondFailed = true;
          console.warn(`[propose] second reading failed for ${what}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      const decision =
        !companySlug || !passage
          ? { apply: false, reasons: ["passage_not_found"] }
          : decideAutoApply({
              candidate: c,
              companySlug,
              standing: standing === "conflict" ? "conflict" : "new",
              second,
              secondFailed,
              published: publishedByMetric.get(`${companyId}:${draft.proposal.payload.metric}`) ?? [],
              rejectedBefore:
                rejectedMentions === null || rejectedProposals === null
                  ? null
                  : wasRejected(rejectedMentions, companyId, draft.proposal.payload.metric, c.value) ||
                    rejectedProposals.some((r) => r.company_id === companyId && r.metric === draft.proposal.payload.metric && r.value === c.value),
            });
      if (decision.apply) {
        // The mark is set while the proposal is still pending, before the
        // figure exists, so there is no moment when a rule-published figure
        // is on the site and missing from the owner's page: that page lists
        // any settled proposal whose gate decision is "publish" (Codex
        // review, pull request 75). If the mark cannot be set, nothing is
        // published.
        const mark = await client.from("proposed_changes").update({ gate_decision: "publish", gate_reasons: [] }).eq("id", written.data.id).eq("status", "pending").select("id");
        if (mark.error || !mark.data?.length) {
          console.warn(`[propose] ${what} cleared the rule but could not be marked; left in the inbox: ${mark.error?.message ?? "no row"}`);
        } else {
          const done = await client.rpc("approve_proposed_metric", { p_id: written.data.id, p_row: draft.proposal.payload as unknown as Json });
          if (done.error || !done.data) {
            console.warn(`[propose] ${what} cleared the rule but could not be published; left in the inbox: ${done.error?.message ?? "no confirmation"}`);
            const back = await client.from("proposed_changes").update({ gate_decision: "inbox", gate_reasons: ["auto_apply_failed"] }).eq("id", written.data.id).eq("status", "pending").select("id");
            if (back.error) console.warn(`[propose] could not reset the mark on ${what}: ${back.error.message}`);
          } else {
            // Cosmetic from here: the status that names it in the inbox history.
            const named = await client.from("proposed_changes").update({ status: "auto_applied" }).eq("id", written.data.id).eq("status", "approved").select("id");
            if (named.error || !named.data?.length) console.warn(`[propose] ${what} is published and listed, but its status still reads approved: ${named.error?.message ?? "no row"}`);
            console.log(`[propose] PUBLISHED by rule: ${what}`);
            applied.push(label);
            const k = `${companyId}:${draft.proposal.payload.metric}`;
            publishedByMetric.set(k, [...(publishedByMetric.get(k) ?? []), { value: c.value, asOf: c.as_of }]);
            waiting.delete(key);
            continue;
          }
        }
      } else {
        const noted = await client.from("proposed_changes").update({ gate_reasons: decision.reasons }).eq("id", written.data.id).eq("status", "pending").select("id");
        if (noted.error) console.warn(`[propose] could not store why ${what} waits: ${noted.error.message}`);
        console.log(`[propose] to the inbox: ${what} (${decision.reasons.join(", ")})`);
      }
    }
    tally.proposed.push(label);
  }

  const summary = [summarize(tally, dryRun), applied.length > 0 ? `Published by rule (${applied.length}): ${applied.join("; ")}. Listed with an undo on /admin/auto-published.` : null].filter(Boolean).join("\n");
  console.log(`\n${summary}`);
  const failed = runFailed({ ...tally, alreadyThere: [...tally.alreadyThere, ...applied] }, candidates.length);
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
