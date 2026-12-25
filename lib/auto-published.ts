// lib/auto-published.ts
// Lane 10 part 4 (plans/lane-10-auto-review.md): what was approved or
// published by rule, for the owner's weekly look, and the undo.
//
// A row is listed only if waymo_mentions.auto_approved_at is set: that mark
// is written by the rule and by nothing else, so the page cannot list
// something the owner approved himself.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { withdrawPromotion } from "@/lib/earnings-promote";

type Client = SupabaseClient<Database>;

export const WINDOWS = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOWS)[number];

// The window from the page's ?days= parameter. Anything else is 7.
export function windowDays(param: string | string[] | undefined): WindowDays {
  const n = Number(Array.isArray(param) ? param[0] : param);
  return (WINDOWS as readonly number[]).includes(n) ? (n as WindowDays) : 7;
}

export function windowStart(now: Date, days: WindowDays): string {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

export interface AutoRow {
  id: string;
  auto_approved_at: string;
  quote_text: string;
  mention_type: string;
  subject: string | null;
  // The figure this mention published, if it published one.
  figure: { metric: string; value: number; as_of: string } | null;
  event: { id: string; filer: string | null; fiscal_period: string; event_type: string; event_date: string; source_url: string | null };
}

export interface AutoGroup {
  event: AutoRow["event"];
  rows: AutoRow[];
}

// Figures first (they reach the scoreboard), then quotes grouped by the
// document they came from, newest document first.
export function arrange(rows: readonly AutoRow[]): { figures: AutoRow[]; quoteGroups: AutoGroup[] } {
  const figures = rows.filter((r) => r.figure !== null).sort((a, b) => b.auto_approved_at.localeCompare(a.auto_approved_at));
  const byEvent = new Map<string, AutoGroup>();
  for (const r of rows) {
    if (r.figure !== null) continue;
    const g = byEvent.get(r.event.id) ?? { event: r.event, rows: [] };
    g.rows.push(r);
    byEvent.set(r.event.id, g);
  }
  const quoteGroups = [...byEvent.values()].sort((a, b) => b.event.event_date.localeCompare(a.event.event_date) || a.event.id.localeCompare(b.event.id));
  return { figures, quoteGroups };
}

export async function getAutoPublished(db: Client, now: Date, days: WindowDays): Promise<AutoRow[]> {
  const rows: AutoRow[] = [];
  const page = 1000;
  // Paged: one foreign filing can produce dozens of rows, and a silent
  // 1,000-row cap would hide the oldest of them.
  for (let from = 0; ; from += page) {
    const { data, error } = await db
      .from("waymo_mentions")
      .select(
        "id, auto_approved_at, quote_text, mention_type, subject:companies!waymo_mentions_subject_company_id_fkey(display_name), figure:disclosed_metrics(metric, value, as_of), event:earnings_events!inner(id, fiscal_period, event_type, event_date, filer:companies!earnings_events_company_id_fkey(display_name), source:sources(url))",
      )
      .not("auto_approved_at", "is", null)
      .eq("review_status", "approved")
      .gte("auto_approved_at", windowStart(now, days))
      .order("auto_approved_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + page - 1);
    if (error) throw new Error(`auto-published: waymo_mentions read failed: ${error.message}`);
    for (const r of (data ?? []) as unknown as RawRow[]) {
      rows.push({
        id: r.id,
        auto_approved_at: r.auto_approved_at,
        quote_text: r.quote_text,
        mention_type: r.mention_type,
        subject: r.subject?.display_name ?? null,
        figure: r.figure ? { metric: r.figure.metric, value: Number(r.figure.value), as_of: String(r.figure.as_of).slice(0, 10) } : null,
        event: {
          id: r.event.id,
          filer: r.event.filer?.display_name ?? null,
          fiscal_period: r.event.fiscal_period,
          event_type: r.event.event_type,
          event_date: r.event.event_date,
          source_url: r.event.source?.url ?? null,
        },
      });
    }
    if (!data || data.length < page) break;
  }
  return rows;
}

interface RawRow {
  id: string;
  auto_approved_at: string;
  quote_text: string;
  mention_type: string;
  subject: { display_name: string } | null;
  figure: { metric: string; value: number | string; as_of: string } | null;
  event: { id: string; fiscal_period: string; event_type: string; event_date: string; filer: { display_name: string } | null; source: { url: string } | null };
}

export type UndoResult = "undone" | "not_auto_approved";

// Undo one approval made by rule. The mention becomes rejected, which also
// stops a later re-read of the document from approving its copy. The mark is
// cleared, so the row leaves the page.
//
// The figure: deleted only if the rule created it (gate.created_figure) and
// no other approved mention cites it (withdrawPromotion's own check). A
// figure that was already on file when the rule linked to it was entered or
// approved by someone else; it is unlinked from this mention and left alone.
// When the creator is undone first and a later rule-approved mention still
// cites the figure, that mention inherits created_figure, so undoing the
// last citation removes the figure.
export async function undoAutoApproval(db: Client, mentionId: string): Promise<UndoResult> {
  const { data: m, error } = await db
    .from("waymo_mentions")
    .select("id, review_status, auto_approved_at, disclosed_metric_id, extracted_metric")
    .eq("id", mentionId)
    .maybeSingle();
  if (error) throw new Error(`undo: could not read the mention: ${error.message}`);
  // Only what the rule approved can be undone here. Anything the owner
  // approved, or already undone, is not this page's to change.
  if (!m || !m.auto_approved_at || m.review_status !== "approved") return "not_auto_approved";

  if (m.disclosed_metric_id) {
    const gate = (m.extracted_metric as { gate?: { created_figure?: boolean } } | null)?.gate;
    if (gate?.created_figure === true) {
      await withdrawPromotion(db, mentionId, m.disclosed_metric_id);
      // The figure survives if another approved mention cites it. Where
      // that citation was also made by rule, it inherits the fact that the
      // rule created this figure. Otherwise undoing it later would leave a
      // figure on the scoreboard that no approved mention supports and
      // that this page no longer lists (Codex review, pull request 55).
      const { data: heirs, error: heirsError } = await db
        .from("waymo_mentions")
        .select("id, extracted_metric")
        .eq("disclosed_metric_id", m.disclosed_metric_id)
        .eq("review_status", "approved")
        .not("auto_approved_at", "is", null)
        .neq("id", mentionId);
      if (heirsError) throw new Error(`undo: could not read the figure's other citations: ${heirsError.message}`);
      for (const h of heirs ?? []) {
        const em = (h.extracted_metric ?? {}) as Record<string, unknown> & { gate?: Record<string, unknown> };
        const { error: heirError } = await db
          .from("waymo_mentions")
          .update({ extracted_metric: { ...em, gate: { ...(em.gate ?? {}), created_figure: true } } as never })
          .eq("id", h.id);
        if (heirError) throw new Error(`undo: could not carry the figure's origin to its other citation: ${heirError.message}`);
      }
    }
  }
  const { error: updError } = await db
    .from("waymo_mentions")
    .update({ review_status: "rejected", auto_approved_at: null, disclosed_metric_id: null })
    .eq("id", mentionId);
  if (updError) throw new Error(`undo: could not reject the mention: ${updError.message}`);
  return "undone";
}


// --- Refresh proposals published by rule (lane 10, part 3) ------------------

const RULE_PUBLISHED_STATUSES = ["auto_applied", "approved"] as const;

export interface AutoAppliedRow {
  id: string;
  applied_at: string;
  company: string | null;
  metric: string;
  value: number;
  as_of: string;
  quote_text: string;
  source_url: string | null;
}

export async function getAutoApplied(db: Client, now: Date, days: WindowDays): Promise<AutoAppliedRow[]> {
  const { data, error } = await db
    .from("proposed_changes")
    .select("id, reviewed_at, payload, quote_text, company:companies(display_name), source:sources(url)")
    // Published by rule: the gate decision is set to "publish" only by the
    // proposer, before it publishes. The status is "auto_applied", or
    // "approved" if the run stopped before renaming it; both are listed.
    .eq("gate_decision", "publish")
    .in("status", [...RULE_PUBLISHED_STATUSES])
    .eq("target_table", "disclosed_metrics")
    .gte("reviewed_at", windowStart(now, days))
    .order("reviewed_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`auto-published: proposed_changes read failed: ${error.message}`);
  return (data ?? []).map((r) => {
    const p = (r.payload ?? {}) as { metric?: string; value?: number | string; as_of?: string };
    return {
      id: r.id,
      applied_at: r.reviewed_at ?? "",
      company: (r.company as unknown as { display_name: string } | null)?.display_name ?? null,
      metric: p.metric ?? "",
      value: Number(p.value),
      as_of: String(p.as_of ?? "").slice(0, 10),
      quote_text: r.quote_text ?? "",
      source_url: (r.source as unknown as { url: string } | null)?.url ?? null,
    };
  });
}

export type UndoAppliedResult = "undone" | "not_auto_applied" | "figure_in_use";

// Undo one refresh figure published by rule. Only a proposal still marked
// auto_applied, and only one that created its figure (an insert). The
// figure is removed and the proposal becomes rejected, so a rerun of the
// same candidates file does not publish it again. If an approved earnings
// mention cites the figure, nothing is removed: the figure then stands on
// that evidence too.
export async function undoAutoApplied(db: Client, proposalId: string): Promise<UndoAppliedResult> {
  const { data: p, error } = await db
    .from("proposed_changes")
    .select("id, status, gate_decision, operation, applied_record_id")
    .eq("id", proposalId)
    .maybeSingle();
  if (error) throw new Error(`auto-published: proposal read failed: ${error.message}`);
  const byRule = !!p && p.gate_decision === "publish" && (RULE_PUBLISHED_STATUSES as readonly string[]).includes(p.status);
  if (!p || !byRule || p.operation !== "insert" || !p.applied_record_id) return "not_auto_applied";

  const cited = await db.from("waymo_mentions").select("id").eq("disclosed_metric_id", p.applied_record_id).eq("review_status", "approved").limit(1);
  if (cited.error) throw new Error(`auto-published: citation check failed: ${cited.error.message}`);
  if ((cited.data ?? []).length > 0) return "figure_in_use";

  // The figure goes first, then the proposal. If the run stops between the
  // two, or the second step fails, the proposal is still listed and Undo
  // can be pressed again: removing a figure that is already gone does
  // nothing, and the proposal is then settled. The other order could leave
  // a figure on the site with no way to undo it from this page (Codex
  // review, pull request 75).
  const gone = await db.from("disclosed_metrics").delete().eq("id", p.applied_record_id);
  if (gone.error) throw new Error(`auto-published: the figure could not be removed (${gone.error.message}); nothing was changed, try Undo again.`);
  const settled = await db.from("proposed_changes").update({ status: "rejected", reviewed_at: new Date().toISOString() }).eq("id", proposalId).eq("status", p.status).eq("gate_decision", "publish").select("id");
  if (settled.error) throw new Error(`auto-published: the figure was removed but the proposal could not be settled (${settled.error.message}); press Undo again.`);
  return "undone";
}
