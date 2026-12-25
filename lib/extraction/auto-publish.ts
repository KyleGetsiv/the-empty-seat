// lib/extraction/auto-publish.ts
// Lane 3 part C, step 2 (plans/lane-3-earnings-eight-companies.md): after an
// event is read, a second model reads each passage that produced a figure,
// the gate decides, the decision is stored with the mention, and a figure
// that clears the gate is published by the same function the owner's
// approve click uses.
//
// The rule (AGENTS.md, decided 2026-12-21; narrowed by the owner
// 2026-12-23): a company-disclosed figure may publish without a click only
// when two models from different families independently agree and the quote
// verifies. Only rides and trips. Cities and fleet counts always wait for
// the owner, because those are the counts companies stretch.
//
// Widened by the owner on 2026-12-24 (plans/lane-10-auto-review.md), after
// he had approved nearly everything by hand:
//   - every verified quote is approved by rule (AUTO_APPROVE_QUOTES=on),
//     marked with auto_approved_at so the weekly page can list and undo it;
//   - all four scoreboard rows may publish, with the wording guards in
//     agree.ts doing the work the blanket hold used to do.
// A mention whose figure could become a scoreboard number is never approved
// as a bare quote: it publishes through the gate or it waits with reasons.
//
// Everything here fails toward the inbox. A second reading that errors, a
// database read that errors, a promotion that errors: the mention stays
// pending and says why.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { promoteMetric, withdrawPromotion } from "@/lib/earnings-promote";
import { statementTier } from "@/lib/statement-tier";
import { isPromotableMetric } from "@/lib/earnings-mentions";
import { promotionBlock } from "@/lib/review/mention-flags";
import { gateFigure, normalizeText, statedAsOf, type GateReason, type GateResult, type PrimaryFigure } from "./agree";
import { SECOND_READER_MODEL, type SecondFigure, type SecondReader } from "./second-reader";

type Client = SupabaseClient<Database>;

// AUTO_PUBLISH=on lets a "publish" decision act. Anything else, including
// unset or a typo, only records what the gate would have done.
export function autoPublishOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTO_PUBLISH === "on";
}

// AUTO_APPROVE_QUOTES=on approves verified quotes without a click. Anything
// else leaves them pending.
export function autoApproveQuotesOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTO_APPROVE_QUOTES === "on";
}

// Which path a mention takes when quotes are approved by rule.
//   quote: nothing in it can become a scoreboard number (no figure, a
//     quantity the site does not publish from filings, a partner's
//     statement, part of a service, a target). Approved as a quote.
//   figure: its number could be published. The gate decides.
//   hold: a figure with no operator attached. Waits for a person.
export function mentionRoute(
  reading: { metric?: unknown; value?: unknown; coverage?: string | null; achieved?: boolean | null } | null,
  filerSlug: string,
  subjectSlug: string | undefined,
): "quote" | "figure" | "hold" {
  const isFigure = !!reading && typeof reading.metric === "string" && typeof reading.value === "number";
  if (!isFigure) return "quote";
  if (!subjectSlug) return "hold";
  if (!isPromotableMetric(reading!.metric as string)) return "quote";
  if (promotionBlock(reading as never, filerSlug, subjectSlug) !== null) return "quote";
  return "figure";
}

// Does a quote read as prose? A row of table cells ("667,356 99,539
// 370,597") or a bare heading with numbers ("Other Bets 450 411") passes
// the verbatim check, since it is in the document, but it is not a
// statement and must not be approved by rule. At least five words of
// letters, and letters outnumber digits. (Seen live, 2026-12-24.)
export function readsAsProse(quote: string): boolean {
  const words = quote.match(/[\p{L}][\p{L}'’-]{1,}/gu) ?? [];
  const letters = (quote.match(/\p{L}/gu) ?? []).length;
  const digits = (quote.match(/\d/g) ?? []).length;
  return words.length >= 5 && letters > digits;
}

// Whose statement it is lives in lib/statement-tier.ts, shared with the
// review queue.
export { statementTier };

// Has the owner rejected this figure before? Same quantity and value, for
// the same operator. A rejected mention with no subject of its own (read
// before subjects existed) counts for any operator: the cautious reading.
export function wasRejected(
  rejected: readonly { subject_company_id: string | null; extracted_metric: unknown }[],
  subjectCompanyId: string,
  metric: string,
  value: number,
): boolean {
  return rejected.some((r) => {
    const em = r.extracted_metric as { metric?: unknown; value?: unknown } | null;
    if (!em || em.metric !== metric || Number(em.value) !== value) return false;
    return r.subject_company_id === null || r.subject_company_id === subjectCompanyId;
  });
}

// What is stored with the mention, inside extracted_metric.gate, so the
// review queue can show why a figure is waiting.
export interface GateRecord {
  decision: GateResult["decision"];
  reasons: GateReason[];
  second_model: string;
  // The second model's figure that was compared, if it gave one.
  second: SecondFigure | null;
  checked_at: string;
  // True only when this decision published the figure.
  applied: boolean;
  // True when publishing created the figure's row; false when the figure
  // was already on file and the mention was linked to it. Undo deletes a
  // figure only in the first case.
  created_figure?: boolean;
}

export interface GatedMention {
  id: string;
  subject_company_id: string | null;
  mention_type: string;
  quote_text: string;
  confidence: string;
  page_or_timestamp: string | null;
  extracted_metric: unknown;
}

// What makes a pending mention a copy of an approved one: the same words,
// about the same operator, reading the same figure. One sentence can state
// figures for two operators; those are two mentions, not copies.
export function copyKey(m: { quote_text: string; subject_company_id: string | null; extracted_metric: unknown }): string {
  const em = m.extracted_metric as { metric?: unknown; value?: unknown } | null;
  return [normalizeText(m.quote_text), m.subject_company_id ?? "", typeof em?.metric === "string" ? em.metric : "", typeof em?.value === "number" ? em.value : ""].join("|");
}

export interface GateRunResult {
  gated: number;
  published: { mentionId: string; subject: string; metric: string; value: number }[];
  secondFailed: number;
  usage: { input_tokens: number; output_tokens: number };
  // Quotes approved by rule, and mentions left for the owner.
  quotesApproved: number;
  held: number;
  // Pending copies of quotes already approved in this document, removed.
  duplicates: number;
  // True when nothing from the document was left for the owner and the
  // event was marked reviewed, so the public page stops saying other
  // mentions are still in the queue.
  settled: boolean;
}

interface EventForGate {
  id: string;
  event_date: string;
  event_type: string;
  fiscal_period: string;
  source_id: string | null;
}

export async function gateMentions(input: {
  client: Client;
  event: EventForGate;
  filerSlug: string;
  filerName: string;
  slugByCompanyId: Map<string, string>;
  mentions: readonly GatedMention[];
  // The text of the passage a mention's quote came from.
  passageText: (locator: string | null, quote: string) => string | null;
  // Null when no second model is configured: figures then wait, quotes can
  // still be approved.
  reader: SecondReader | null;
  publish: boolean;
  // Approve verified quotes by rule (lane 10).
  approveQuotes?: boolean;
  now?: string;
}): Promise<GateRunResult> {
  const { client, event } = input;
  const result: GateRunResult = { gated: 0, published: [], secondFailed: 0, usage: { input_tokens: 0, output_tokens: 0 }, quotesApproved: 0, held: 0, duplicates: 0, settled: false };
  const now = input.now ?? new Date().toISOString();

  // Quotes the owner has already rejected in this document. Reading a
  // document again makes fresh pending copies of its mentions; a copy of a
  // quote he turned down must not approve itself. If the list cannot be
  // read, no quote is approved in this run.
  //
  // Quotes already approved in this document, for the same reason turned
  // around: reading it again keeps the approved rows and adds pending
  // copies. Approving a copy would show the quote twice on the public page,
  // and undoing the copy would leave the first one up (Codex review, pull
  // request 55). A pending copy of an approved quote is removed instead.
  let rejectedQuotes: Set<string> | null = null;
  const approvedQuotes = new Set<string>();
  if (input.approveQuotes) {
    const { data: decidedRows, error: decidedErr } = await client
      .from("waymo_mentions")
      .select("quote_text, review_status, subject_company_id, extracted_metric")
      .eq("earnings_event_id", event.id)
      .in("review_status", ["approved", "rejected"]);
    if (decidedErr) console.warn(`[gate] could not read decided quotes for event ${event.id}; no quote is approved in this run: ${decidedErr.message}`);
    else {
      rejectedQuotes = new Set();
      for (const r of decidedRows ?? []) {
        if (r.review_status === "approved") approvedQuotes.add(copyKey(r));
        else rejectedQuotes.add(normalizeText(r.quote_text));
      }
    }
  }

  for (const m of input.mentions) {
    const em = m.extracted_metric as (Record<string, unknown> & { metric?: string; value?: number; unit?: string | null; period?: string | null; scope?: string; coverage?: string | null; achieved?: boolean | null }) | null;
    const subjectSlug = m.subject_company_id ? input.slugByCompanyId.get(m.subject_company_id) : undefined;

    if (input.approveQuotes) {
      if (rejectedQuotes !== null && approvedQuotes.has(copyKey(m))) {
        const { error: dupError } = await client.from("waymo_mentions").delete().eq("id", m.id).eq("review_status", "pending");
        if (dupError) {
          console.warn(`[gate] could not remove the pending copy ${m.id} of an approved quote; left pending: ${dupError.message}`);
          result.held++;
        } else {
          result.duplicates++;
        }
        continue;
      }
      const route = mentionRoute(em, input.filerSlug, subjectSlug);
      if (route === "hold") {
        result.held++;
        continue;
      }
      if (route === "quote") {
        // A table fragment waits for a person; it is never approved by rule.
        if (!readsAsProse(m.quote_text)) {
          console.log(`[gate] HELD not prose: ${JSON.stringify(m.quote_text.slice(0, 80))}`);
          result.held++;
          continue;
        }
        if (rejectedQuotes === null || rejectedQuotes.has(normalizeText(m.quote_text))) {
          result.held++;
          continue;
        }
        // Only a mention that is still pending: never over a decision a
        // person made between the insert and now.
        const { data: upd, error: updError } = await client
          .from("waymo_mentions")
          .update({ review_status: "approved", auto_approved_at: now })
          .eq("id", m.id)
          .eq("review_status", "pending")
          .select("id");
        if (updError || !upd || upd.length === 0) {
          if (updError) console.warn(`[gate] could not approve quote ${m.id}; left pending: ${updError.message}`);
          result.held++;
        } else {
          result.quotesApproved++;
        }
        continue;
      }
    }

    if (!em || typeof em.metric !== "string" || typeof em.value !== "number") continue;
    if (!m.subject_company_id || !subjectSlug) continue;

    const primary: PrimaryFigure = {
      subject_company_slug: subjectSlug,
      metric: em.metric,
      value: em.value,
      unit: em.unit ?? null,
      period: em.period ?? null,
      scope: em.scope ?? "",
      coverage: em.coverage ?? null,
      achieved: em.achieved ?? null,
      mention_type: m.mention_type,
      confidence: m.confidence as PrimaryFigure["confidence"],
      quote: m.quote_text,
    };

    // The second reading. An error is recorded, never swallowed.
    let second: SecondFigure[] | null = null;
    let secondFailed = false;
    const passage = input.passageText(m.page_or_timestamp, m.quote_text);
    if (passage === null || input.reader === null) {
      secondFailed = true;
    } else {
      try {
        const r = await input.reader({ filerName: input.filerName, passage });
        second = r.figures;
        result.usage.input_tokens += r.usage.input_tokens;
        result.usage.output_tokens += r.usage.output_tokens;
      } catch (err) {
        secondFailed = true;
        console.warn(`[gate] second reading failed for mention ${m.id}: ${err instanceof Error ? err.message : err}`);
      }
    }
    if (secondFailed) result.secondFailed++;

    // The date the quote itself gives for the figure, else the document's.
    const asOf = statedAsOf(m.quote_text, event.event_date) ?? event.event_date;

    // What is already published for this operator and quantity. If that
    // cannot be read, the figure cannot be checked against it: inbox.
    const { data: rows, error: readError } = await client
      .from("disclosed_metrics")
      .select("value, as_of")
      .eq("company_id", m.subject_company_id)
      .eq("metric", em.metric);
    const gate = gateFigure({
      primary,
      second,
      secondFailed,
      quoteVerified: true, // extraction stores only quotes that verified
      tier: statementTier(input.filerSlug, subjectSlug),
      asOf,
      // disclosed_metrics has no unit column; the unit is taken as the
      // figure's own, so the comparison is on value and date.
      published: (rows ?? []).map((r) => ({ value: Number(r.value), unit: primary.unit ?? "", asOf: String(r.as_of).slice(0, 10) })),
    });
    // No published number without a source record (AGENTS.md). An event can
    // lack one; its figures then wait for a person.
    const blockers: GateReason[] = [];
    if (readError) blockers.push("published_check_failed");
    if (!event.source_id) blockers.push("no_source");
    // Has the owner rejected this figure, in this event or any other?
    // Reading a document again produces fresh pending copies of its
    // mentions; a copy of a figure the owner turned down must not publish
    // itself (Codex review, pull request 44). Asked for this figure alone,
    // filtered in the database by quantity and value, so the answer does
    // not depend on how long the rejection history has grown.
    const { data: rejectedRows, error: rejectedError } = await client
      .from("waymo_mentions")
      .select("subject_company_id, extracted_metric")
      .eq("review_status", "rejected")
      .eq("extracted_metric->>metric", em.metric)
      .eq("extracted_metric->>value", String(em.value));
    if (rejectedError) blockers.push("rejections_check_failed");
    else if (wasRejected((rejectedRows ?? []) as never, m.subject_company_id, em.metric, em.value)) blockers.push("previously_rejected");
    const reasons: GateReason[] = [...gate.reasons, ...blockers];
    let decision: GateResult["decision"] = blockers.length > 0 ? "inbox" : gate.decision;

    const matched = second?.find((f) => f.subject_company_slug === subjectSlug && f.metric === em.metric) ?? null;
    const record: GateRecord = { decision, reasons, second_model: SECOND_READER_MODEL, second: matched, checked_at: now, applied: false };
    result.gated++;

    if (decision === "publish" && input.publish) {
      try {
        const promoted = await promoteMetric(
          client,
          { subjectId: m.subject_company_id, eventDate: asOf, eventType: event.event_type, fiscalPeriod: event.fiscal_period, sourceId: event.source_id },
          em.metric,
          em.value,
        );
        if (promoted.id) {
          const { error: updError } = await client
            .from("waymo_mentions")
            .update({
              review_status: "approved",
              disclosed_metric_id: promoted.id,
              extracted_metric: { ...em, gate: { ...record, applied: true, created_figure: !promoted.linked } } as never,
              // Marked only when quotes are approved by rule, so this code
              // does not depend on the column where that is switched off.
              ...(input.approveQuotes ? { auto_approved_at: now } : {}),
            })
            .eq("id", m.id);
          if (updError) {
            // The mention could not be marked as the figure's citation. If
            // this run created the figure, take it back, so nothing new is
            // public without an approved mention behind it. If the figure
            // was already published and this run only linked to it, leave
            // it alone: withdrawing would delete a figure someone else
            // entered and verified (Codex review, pull request 44).
            if (!promoted.linked) await withdrawPromotion(client, m.id, promoted.id);
            throw new Error(`marking the mention approved failed: ${updError.message}`);
          }
          result.published.push({ mentionId: m.id, subject: subjectSlug, metric: em.metric, value: em.value });
          continue;
        }
        decision = "inbox";
        record.decision = "inbox";
        record.reasons = [...record.reasons, "publish_failed"];
      } catch (err) {
        console.warn(`[gate] publishing mention ${m.id} failed; left pending: ${err instanceof Error ? err.message : err}`);
        record.decision = "inbox";
        record.reasons = [...record.reasons, "publish_failed"];
      }
    }

    const { error: recError } = await client
      .from("waymo_mentions")
      .update({ extracted_metric: { ...em, gate: record } as never })
      .eq("id", m.id);
    result.held++;
    if (recError) console.warn(`[gate] could not store the gate decision for mention ${m.id}: ${recError.message}`);
  }

  // With quotes approved by rule a document can finish with nothing left
  // for the owner. The review page marks an event reviewed when its last
  // pending mention is decided; do the same here, on the database's own
  // count, not this run's arithmetic.
  if (input.approveQuotes && result.held === 0 && result.quotesApproved + result.published.length + result.duplicates > 0) {
    const { count, error: countError } = await client
      .from("waymo_mentions")
      .select("id", { count: "exact", head: true })
      .eq("earnings_event_id", event.id)
      .eq("review_status", "pending");
    if (!countError && count === 0) {
      const { error: settleError } = await client.from("earnings_events").update({ processing_status: "reviewed" }).eq("id", event.id);
      if (settleError) console.warn(`[gate] could not mark event ${event.id} reviewed: ${settleError.message}`);
      else result.settled = true;
    }
  }
  return result;
}
