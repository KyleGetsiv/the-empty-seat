// lib/extraction/run.ts
//
// Processes pending earnings_events: loads the stored document, keeps the
// passages that can mention Waymo, extracts with the model chunk by chunk,
// verifies quotes, and writes waymo_mentions (review_status 'pending').
// Nothing here is public: the review queue (4.5) gates every quote.
//
// Runs from GitHub Actions hourly (extract-earnings.yml) and from
// scripts/run-extraction.ts locally. Vercel Cron was considered and
// rejected: Hobby crons are daily-only and a 10-K can need a dozen model
// calls, past the function duration limit.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { notifySlack } from "@/lib/notify";
import type { SpeakerTurn } from "@/lib/scrapers/transcripts";
import {
  EXTRACTION_MODEL,
  PRICE_USD_PER_MTOK_IN,
  PRICE_USD_PER_MTOK_OUT,
} from "./schema";
import { extractChunk, makeAnthropicCaller, type ModelCaller, type Usage } from "./extract";
import { STORAGE_BUCKET, writeDropLog, type DroppedQuote } from "./drop-log";
import {
  chunkPassages,
  joinWrappedLines,
  storedPassages,
  passagesFromHtml,
  passagesFromTurns,
  selectRelevantPassages,
  type Passage,
  findQuote,
} from "./text";
import { extractionScope, keptForPurePlay, PURE_PLAY_FILERS, relevancePatternFor } from "./subjects";
import { extractionVersionFor } from "./schema";
import { autoApproveQuotesOn, autoPublishOn, gateMentions, type GateRunResult, type GatedMention } from "./auto-publish";
import { makeOpenAIReader, type SecondReader } from "./second-reader";

type Client = SupabaseClient<Database>;
type EventRow = Database["public"]["Tables"]["earnings_events"]["Row"];

export interface EventResult {
  event_id: string;
  label: string;
  status: "extracted" | "failed" | "skipped";
  passages_total: number;
  passages_relevant: number;
  chunks: number;
  mentions: number;
  dropped: number;
  deduped: number;
  // Verified quotes left out by the figures-and-guidance rule.
  commentary_not_kept: number;
  usage: Usage;
  // False when the run produced a drop log but Storage refused it, so the
  // review queue's "no log yet" state stays honest about why.
  drop_log_written?: boolean;
  // What the second reading and the gate did, when they ran.
  gate?: GateRunResult;
  error?: string;
}

export interface RunResult {
  processed: EventResult[];
  remaining_pending: number;
  // Set when the run could not do its job at all: missing credentials, an
  // unreachable database. Distinct from a per-event 'failed', which means the
  // pipeline worked and one document did not extract. The caller exits
  // non-zero on a fatal and only warns on the latter, so a red run in Actions
  // always means the pipeline itself needs attention.
  fatal?: string;
}

type MentionInsert = Database["public"]["Tables"]["waymo_mentions"]["Insert"];

export function dedupeMentionRows(rows: MentionInsert[]): MentionInsert[] {
  const seen = new Set<string>();
  const out: MentionInsert[] = [];
  for (const r of rows) {
    const em = r.extracted_metric as { metric?: string; value?: number; period?: string | null; scope?: string } | null;
    // The subject is part of both keys: two operators reported with the
    // same metric and value on one call are two facts, not a repeat (Codex
    // review, pull request 14). Rows with no subject of their own all
    // share the empty key, which is today's behaviour.
    const subject = r.subject_company_id ?? "";
    const key = em && em.metric && em.value !== undefined
      ? `m|${subject}|${em.metric}|${em.value}|${em.period ?? ""}|${em.scope ?? ""}`
      : `q|${subject}|${r.mention_type}|${String(r.quote_text).replace(/\s+/g, " ").trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

export function estimateCostUsd(u: Usage): number {
  return (u.input_tokens * PRICE_USD_PER_MTOK_IN + u.output_tokens * PRICE_USD_PER_MTOK_OUT) / 1_000_000;
}

// Loads the event's document from Storage as passages. Transcripts are
// stored as turns.json (speaker turns); filings and exhibits as HTML.
export async function loadPassages(client: Client, storageKey: string): Promise<Passage[]> {
  const { data, error } = await client.storage.from(STORAGE_BUCKET).download(storageKey);
  if (error || !data) throw new Error(`storage download failed for ${storageKey}: ${error?.message ?? "no data"}`);
  const text = await data.text();
  if (storageKey.endsWith(".json")) {
    const turns = JSON.parse(text) as SpeakerTurn[];
    return passagesFromTurns(turns);
  }
  return passagesFromHtml(text);
}

export interface GateOptions {
  // The second model. Absent: no second reading, no gate, as before.
  secondReader?: SecondReader | null;
  // True: a "publish" decision publishes. False: it is only recorded.
  autoPublish?: boolean;
  // True: verified quotes are approved by rule (lane 10).
  approveQuotes?: boolean;
}

export async function processEvent(
  client: Client,
  event: EventRow,
  callModel: ModelCaller,
  gateOptions: GateOptions = {}
): Promise<EventResult> {
  const label = `${event.event_type} ${event.fiscal_period}`;
  const base: EventResult = {
    event_id: event.id,
    label,
    status: "failed",
    passages_total: 0,
    passages_relevant: 0,
    chunks: 0,
    mentions: 0,
    dropped: 0,
    deduped: 0,
    commentary_not_kept: 0,
    usage: { input_tokens: 0, output_tokens: 0 },
  };

  // Read once: the filter, the prompt, the schema and the recorded version
  // must all come from the same scope.
  const scope = extractionScope();
  const version = extractionVersionFor(scope);

  try {
    if (!event.storage_key) throw new Error("event has no storage_key");
    // The eight-speaker reading names the filer in the prompt and stores the
    // operator each mention is about, so it needs the companies table. A
    // failed or empty read stops the event: without it every subject would
    // be unresolvable and the event would look like it had nothing to say.
    let companyIdBySlug = new Map<string, string>();
    let filerName: string | undefined;
    let filerSlug = "";
    if (scope === "all") {
      const { data: companies, error: cErr } = await client.from("companies").select("id, slug, display_name");
      if (cErr || !companies || companies.length === 0) {
        throw new Error(`could not read companies: ${cErr?.message ?? "no rows returned"}`);
      }
      companyIdBySlug = new Map(companies.map((c) => [c.slug, c.id]));
      filerName = companies.find((c) => c.id === event.company_id)?.display_name;
      if (!filerName) throw new Error("event's filer has no companies row");
      filerSlug = companies.find((c) => c.id === event.company_id)?.slug ?? "";
    }
    const purePlay = scope === "all" && PURE_PLAY_FILERS.has(filerSlug);
    const passages = await loadPassages(client, event.storage_key);
    base.passages_total = passages.length;
    // Today's filter unless EXTRACTION_SCOPE=all (lib/extraction/subjects.ts).
    // For the eight-company reading, lines broken mid-sentence are joined
    // first, so the model reads and quotes whole sentences (lane 15).
    // Quotes are still verified against the passages as stored. The
    // Alphabet-only reading is left as it was: its approved mentions are
    // the baseline a model change is measured against.
    const relevant = selectRelevantPassages(scope === "all" ? joinWrappedLines(passages) : passages, 1, relevancePatternFor(scope));
    base.passages_relevant = relevant.length;
    const chunks = chunkPassages(relevant);
    base.chunks = chunks.length;

    const context = { fiscal_period: event.fiscal_period, event_type: event.event_type, event_date: event.event_date, filer_name: filerName, pure_play: purePlay };
    const rows: Database["public"]["Tables"]["waymo_mentions"]["Insert"][] = [];
    const dropped: DroppedQuote[] = [];
    for (const chunk of chunks) {
      const r = await extractChunk(chunk, context, callModel, scope);
      base.usage.input_tokens += r.usage.input_tokens;
      base.usage.output_tokens += r.usage.output_tokens;
      dropped.push(...r.dropped);
      base.dropped += r.dropped.length;
      for (const m of r.mentions) {
        let subjectId: string | undefined;
        if (scope === "all") {
          // A subject the schema allows but the database does not know
          // cannot be stored against a company. Dropped and logged, never
          // filed under the event's subject instead.
          subjectId = m.subject_company_slug ? companyIdBySlug.get(m.subject_company_slug) : undefined;
          if (!subjectId) {
            dropped.push({
              reason: "invalid_schema",
              chunk: chunk.index + 1,
              locator: m.verified_locator,
              quote_text: m.quote_text,
              mention_type: m.mention_type,
              detail: `subject_company_slug '${m.subject_company_slug ?? ""}' has no companies row`,
            });
            base.dropped += 1;
            console.warn(`[extract] dropped mention: no companies row for subject '${m.subject_company_slug ?? ""}'`);
            continue;
          }
        }
        // A filer whose whole business is robotaxis: keep figures and
        // guidance only (owner, 2026-12-24). Logged, so the count of what
        // was left out is on the event's page.
        if (purePlay && !keptForPurePlay(m)) {
          dropped.push({
            reason: "commentary_not_kept",
            chunk: chunk.index + 1,
            locator: m.verified_locator,
            quote_text: m.quote_text,
            mention_type: m.mention_type,
            detail: "no figure and not forward guidance",
          });
          base.commentary_not_kept += 1;
          continue;
        }
        rows.push({
          ...(subjectId ? { subject_company_id: subjectId } : {}),
          earnings_event_id: event.id,
          mention_type: m.mention_type,
          quote_text: m.quote_text,
          speaker: m.speaker,
          extracted_metric: m.extracted_metric,
          confidence: m.confidence,
          page_or_timestamp: m.verified_locator,
          review_status: "pending",
        });
      }
    }

    // Filings repeat their segment tables (results section, then the
    // reconciliation), so the same figure arrives twice. Keep the first
    // occurrence of an identical metric/value/period, or of an identical
    // quote when there is no metric.
    const deduped = dedupeMentionRows(rows);
    base.deduped = rows.length - deduped.length;
    rows.length = 0;
    rows.push(...deduped);

    // Re-runs replace only unreviewed output; approved and rejected mentions
    // are human decisions and stay.
    const { error: delErr } = await client
      .from("waymo_mentions")
      .delete()
      .eq("earnings_event_id", event.id)
      .eq("review_status", "pending");
    if (delErr) throw new Error(`clearing pending mentions: ${delErr.message}`);
    let inserted: GatedMention[] = [];
    if (rows.length > 0) {
      const { data: insData, error: insErr } = await client
        .from("waymo_mentions")
        .insert(rows)
        .select("id, subject_company_id, mention_type, quote_text, confidence, page_or_timestamp, extracted_metric");
      if (insErr) throw new Error(`inserting mentions: ${insErr.message}`);
      inserted = (insData ?? []) as GatedMention[];
    }
    // A quote approved by rule is the rule's output, not a person's
    // decision, so a new reading replaces it too. Otherwise the model
    // wording the same sentence slightly differently the second time would
    // leave both versions approved and public. Kept: anything a person
    // approved or rejected, and a rule-approved mention that published a
    // figure (its figure is on the scoreboard and it is the citation).
    //
    // Done only after the new mentions are safely stored, and only when the
    // new reading produced some: a failed insert or an empty reading leaves
    // what is published in place (Codex review, pull request 58). The new
    // rows are pending, so this delete cannot touch them.
    if (scope === "all" && gateOptions.approveQuotes && inserted.length > 0) {
      const { error: ruleErr } = await client
        .from("waymo_mentions")
        .delete()
        .eq("earnings_event_id", event.id)
        .eq("review_status", "approved")
        .not("auto_approved_at", "is", null)
        .is("disclosed_metric_id", null);
      if (ruleErr) throw new Error(`clearing rule-approved quotes: ${ruleErr.message}`);
    }

    base.mentions = rows.length;

    const { error: updErr } = await client
      .from("earnings_events")
      .update({
        processing_status: "extracted",
        extraction_version: version,
        extraction_model: EXTRACTION_MODEL,
        extraction_input_tokens: base.usage.input_tokens,
        extraction_output_tokens: base.usage.output_tokens,
        extraction_chunks: base.chunks,
        mentions_dropped: base.dropped,
        processed_at: new Date().toISOString(),
        error: null,
      })
      .eq("id", event.id);
    if (updErr) throw new Error(`updating event: ${updErr.message}`);

    // The drop log is written last and always, including when nothing was
    // dropped: its presence is what lets the review queue distinguish "this
    // extraction lost nothing" from "this event predates the log".
    base.drop_log_written = await writeDropLog(client, {
      event_id: event.id,
      extraction_version: version,
      extraction_model: EXTRACTION_MODEL,
      run_at: new Date().toISOString(),
      chunks: base.chunks,
      mentions_kept: base.mentions,
      duplicates_removed: base.deduped,
      dropped,
    });
    base.status = "extracted";

    // The second reading and the gate (lane 3 part C). After the event is
    // safely recorded as extracted, and never able to fail it: a gate that
    // breaks leaves every mention pending, which is the state before it ran.
    if (scope === "all" && (gateOptions.secondReader || gateOptions.approveQuotes) && inserted.length > 0 && filerName) {
      try {
        const g = await gateMentions({
          client,
          event,
          filerSlug,
          filerName,
          slugByCompanyId: new Map([...companyIdBySlug.entries()].map(([slug, id]) => [id, slug])),
          mentions: inserted,
          // The text the quote was verified in: one passage, or the run of
          // neighbouring paragraphs a line-broken sentence spans.
          // Joined passages first (the whole sentence the model read, when
          // the quote sits inside one), then the lines as stored, where a
          // quote may run from one joined passage into the next.
          passageText: (locator, quote) =>
            locator ? (findQuote(quote, locator, relevant) ?? findQuote(quote, locator, storedPassages(relevant)))?.text ?? null : null,
          reader: gateOptions.secondReader ?? null,
          publish: gateOptions.autoPublish === true,
          approveQuotes: gateOptions.approveQuotes === true,
        });
        base.gate = g;
      } catch (err) {
        console.warn(`[gate] ${label}: the gate did not run; every mention stays pending: ${err instanceof Error ? err.message : err}`);
      }
    }
  } catch (err) {
    base.error = err instanceof Error ? err.message : String(err);
    await client
      .from("earnings_events")
      .update({ processing_status: "failed", error: base.error, processed_at: new Date().toISOString() })
      .eq("id", event.id);
  }
  return base;
}

export function dedupeById<T extends { id: string }>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

export interface RunOptions {
  limit?: number; // events per run
  eventId?: string; // process exactly this event (any status)
  includeFailed?: boolean; // also retry 'failed' events
  reprocessBelowVersion?: number; // re-run 'extracted' events with older extraction_version
  // Re-run 'extracted' events read at exactly this version. Unlike
  // reprocessBelowVersion it cannot sweep in older readings: re-reading the
  // 2026-12-23 batch (version 2) must not touch Alphabet's version 1 events.
  reprocessVersion?: number;
  // With reprocessVersion: also re-read events at that version that are
  // settled ('reviewed'). An event whose quotes were all approved by rule is
  // settled at once, so without this a fix to quote-finding never reaches
  // it (lane 11: quotes cut at a line break stayed cut). What a person
  // approved or rejected in such an event is kept, as in any re-read.
  reprocessReviewed?: boolean;
  callModel?: ModelCaller;
  client?: Client;
  // Tests inject these; in production they come from the environment.
  secondReader?: SecondReader | null;
  autoPublish?: boolean;
  approveQuotes?: boolean;
}

export async function runExtraction(opts: RunOptions = {}): Promise<RunResult> {
  const limit = opts.limit ?? 3;
  const result: RunResult = { processed: [], remaining_pending: 0 };

  try {
    // Credential checks live inside the try so a missing secret reaches
    // Slack. They used to run in the entry-point script, which exited before
    // any notifier existed: the hourly workflow went red for three days
    // without a single alert.
    const client =
      opts.client ??
      (() => {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
        return createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      })();
    const callModel =
      opts.callModel ??
      (() => {
        if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing ANTHROPIC_API_KEY");
        return makeAnthropicCaller(undefined, extractionScope());
      })();

    // The second reader exists only with its key. Without it nothing is
    // gated and nothing can auto-publish: every mention waits for review.
    const gateOptions: GateOptions = {
      secondReader: opts.secondReader !== undefined ? opts.secondReader : process.env.OPENAI_API_KEY ? makeOpenAIReader(process.env.OPENAI_API_KEY) : null,
      autoPublish: opts.autoPublish !== undefined ? opts.autoPublish : autoPublishOn(),
      approveQuotes: opts.approveQuotes !== undefined ? opts.approveQuotes : autoApproveQuotesOn(),
    };
    const autoPublished: string[] = [];

    let events: EventRow[] = [];
    if (opts.eventId) {
      // A failed read is thrown, so it becomes a fatal: an error must never
      // look like an empty queue (Codex review, pull request 18).
      const { data, error } = await client.from("earnings_events").select("*").eq("id", opts.eventId).maybeSingle();
      if (error) throw new Error(`could not read earnings event ${opts.eventId}: ${error.message}`);
      if (!data) throw new Error(`no earnings event with id ${opts.eventId}`);
      events = [data];
    } else {
      const statuses = ["pending", ...(opts.includeFailed ? ["failed"] : [])];
      const { data, error } = await client
        .from("earnings_events")
        .select("*")
        .in("processing_status", statuses)
        .order("event_date", { ascending: true })
        .limit(limit);
      if (error || !data) throw new Error(`could not read the extraction queue: ${error?.message ?? "no data returned"}`);
      events = data;
      if (events.length < limit && opts.reprocessVersion !== undefined) {
        const { data: same, error: sameError } = await client
          .from("earnings_events")
          .select("*")
          .in("processing_status", opts.reprocessReviewed ? ["extracted", "reviewed"] : ["extracted"])
          .eq("extraction_version", opts.reprocessVersion)
          .order("event_date", { ascending: true })
          .limit(limit - events.length);
        if (sameError || !same) throw new Error(`could not read events to reprocess: ${sameError?.message ?? "no data returned"}`);
        events = events.concat(same);
      }
      if (events.length < limit && opts.reprocessBelowVersion !== undefined) {
        const { data: stale, error: staleError } = await client
          .from("earnings_events")
          .select("*")
          .eq("processing_status", "extracted")
          .lt("extraction_version", opts.reprocessBelowVersion)
          .order("event_date", { ascending: true })
          .limit(limit - events.length);
        if (staleError || !stale) throw new Error(`could not read events to reprocess: ${staleError?.message ?? "no data returned"}`);
        events = events.concat(stale);
      }
    }
    // The two reprocess options can select the same event. Reading it twice
    // would pay for it twice and the second reading would delete the first's
    // pending mentions. One reading per event per run.
    events = dedupeById(events);

    for (const ev of events) {
      const r = await processEvent(client, ev, callModel, gateOptions);
      if (r.gate) {
        console.log(
          `[gate] ${r.label}: ${r.gate.gated} figure(s) checked by the second model, ${r.gate.published.length} published, ` +
            `${r.gate.secondFailed} second reading(s) failed, ${r.gate.quotesApproved} quote(s) approved by rule, ${r.gate.duplicates} copy(ies) of approved quotes removed, ${r.gate.held} left for review, ` +
            `${r.gate.usage.input_tokens} in / ${r.gate.usage.output_tokens} out`
        );
        for (const p of r.gate.published) {
          autoPublished.push(`${p.subject} ${p.metric} ${p.value} (${r.label})`);
          // Also in the job log: Slack was the only place a figure published
          // by rule was named, and a session cannot read Slack.
          console.log(`[gate] PUBLISHED ${p.subject} ${p.metric} ${p.value} (${r.label})`);
        }
      }
      result.processed.push(r);
      const cost = estimateCostUsd(r.usage);
      console.log(
        `[extract] ${r.label}: ${r.status}; ${r.passages_relevant}/${r.passages_total} passages, ${r.chunks} chunks, ` +
          `${r.mentions} mentions (${r.dropped} dropped, ${r.deduped} duplicate, ${r.commentary_not_kept} commentary not kept), ${r.usage.input_tokens} in / ${r.usage.output_tokens} out (~$${cost.toFixed(3)} est.)` +
          (r.error ? ` ERROR ${r.error}` : "")
      );
    }

    const { count, error: countError } = await client
      .from("earnings_events")
      .select("id", { count: "exact", head: true })
      .eq("processing_status", "pending");
    if (countError || count === null) throw new Error(`could not count pending events: ${countError?.message ?? "no count returned"}`);
    result.remaining_pending = count;

    if (result.processed.length > 0) {
      const lines = result.processed.map((r) => {
        const cost = estimateCostUsd(r.usage);
        return r.status === "extracted"
          ? `${r.label}: ${r.mentions} mentions from ${r.chunks} chunk(s), ${r.usage.input_tokens.toLocaleString()} in / ${r.usage.output_tokens.toLocaleString()} out tokens (~$${cost.toFixed(2)} est.)` +
              (r.dropped > 0 ? `, ${r.dropped} quote(s) dropped (see the drop log in the review queue)` : "") +
              (r.gate ? `; ${r.gate.quotesApproved} quote(s) approved by rule, ${r.gate.published.length} figure(s) published, ${r.gate.held} waiting for you` : "")
          : `${r.label}: FAILED (${r.error})`;
      });
      const failed = result.processed.filter((r) => r.status === "failed").length;
      const totalUsage = result.processed.reduce(
        (a, r) => ({ input_tokens: a.input_tokens + r.usage.input_tokens, output_tokens: a.output_tokens + r.usage.output_tokens }),
        { input_tokens: 0, output_tokens: 0 }
      );
      const msg =
        `Extraction (${EXTRACTION_MODEL} v${extractionVersionFor(extractionScope())}): ${result.processed.length} event(s), ` +
        `~$${estimateCostUsd(totalUsage).toFixed(2)} est., ${result.remaining_pending} still pending.\n` +
        lines.join("\n") +
        // Anything that went public without a click is named, every time.
        (autoPublished.length > 0 ? `\nPublished automatically (two models agreed, quote verified):\n${autoPublished.map((p) => `  ${p}`).join("\n")}` : "");
      await notifySlack(msg, failed > 0 ? "warn" : "info");
    } else {
      console.log("[extract] nothing to process");
    }
  } catch (fatal) {
    const msg = `Extraction fatal error: ${fatal instanceof Error ? fatal.message : String(fatal)}`;
    result.fatal = msg;
    // ::error:: surfaces the reason on the run's summary page in Actions, so
    // the cause is readable without opening the step log.
    console.error(`::error::[extract] ${msg}`);
    await notifySlack(msg, "error");
  }
  return result;
}
