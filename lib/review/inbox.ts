// lib/review/inbox.ts
// Reads and settles what is waiting for the owner. Server-only: service
// role, imported only by the admin page under the auth gate.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part C.
//
// Approving is the one place a model-drafted change becomes public. The
// decision is pure (lib/review/apply-plan.ts); the write is one database
// function call, so the figure and the proposal change together or not at all.

import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { loadPassages } from "@/lib/extraction/run";
import { normalizeForMatch } from "@/lib/extraction/text";
import { checkQuote, dbRefusalText, isApplyTable, planApply, validateDisclosedMetric, type ApplyContext, type ProposalForApply } from "@/lib/review/apply-plan";

export interface InboxProposal extends ProposalForApply {
  company: string;
  source: { url: string; title: string | null; publisher: string | null } | null;
  quote_text: string | null;
  origin: string;
  gate_reasons: string[];
  model: string | null;
  second_model: string | null;
  canApply: boolean;
}

export interface InboxEvent {
  id: string;
  label: string;
  eventDate: string;
  pendingMentions: number;
}

export interface Inbox {
  proposals: InboxProposal[];
  events: InboxEvent[];
  // True when more pending mentions exist than one read returns, so the
  // per-event counts are a floor.
  mentionsCapped: boolean;
}

const MENTION_READ_CAP = 1000;

const PROPOSAL_COLUMNS =
  "id, status, target_table, operation, target_id, payload, company_id, source_id, created_at, quote_text, origin, gate_reasons, model, second_model, company:companies(display_name), source:sources(url, title, publisher)";

export async function getInbox(): Promise<Inbox> {
  const [proposals, mentions] = await Promise.all([
    supabaseAdmin.from("proposed_changes").select(PROPOSAL_COLUMNS).eq("status", "pending").order("created_at", { ascending: true }),
    supabaseAdmin.from("waymo_mentions").select("earnings_event_id").eq("review_status", "pending").limit(MENTION_READ_CAP),
  ]);
  if (proposals.error || !proposals.data) throw new Error(`review inbox: proposed_changes read failed: ${proposals.error?.message ?? "no data"}`);
  if (mentions.error || !mentions.data) throw new Error(`review inbox: waymo_mentions read failed: ${mentions.error?.message ?? "no data"}`);

  const perEvent = new Map<string, number>();
  for (const m of mentions.data) perEvent.set(m.earnings_event_id, (perEvent.get(m.earnings_event_id) ?? 0) + 1);

  let events: InboxEvent[] = [];
  if (perEvent.size > 0) {
    const res = await supabaseAdmin
      .from("earnings_events")
      .select("id, fiscal_period, event_type, event_date, filer:companies!earnings_events_company_id_fkey(display_name)")
      .in("id", [...perEvent.keys()])
      .order("event_date", { ascending: false });
    if (res.error || !res.data) throw new Error(`review inbox: earnings_events read failed: ${res.error?.message ?? "no data"}`);
    events = res.data.map((e) => ({
      id: e.id,
      label: `${(e.filer as unknown as { display_name: string } | null)?.display_name ?? "Unknown filer"} ${e.fiscal_period}, ${e.event_type}`,
      eventDate: e.event_date,
      pendingMentions: perEvent.get(e.id) ?? 0,
    }));
  }

  return {
    proposals: proposals.data.map((p) => ({
      id: p.id,
      status: p.status,
      target_table: p.target_table,
      operation: p.operation,
      target_id: p.target_id,
      payload: p.payload,
      company_id: p.company_id,
      source_id: p.source_id,
      created_at: p.created_at,
      quote_text: p.quote_text,
      origin: p.origin,
      gate_reasons: p.gate_reasons ?? [],
      model: p.model,
      second_model: p.second_model,
      company: (p.company as unknown as { display_name: string } | null)?.display_name ?? "Unknown company",
      source: (p.source as unknown as InboxProposal["source"]) ?? null,
      canApply: isApplyTable(p.target_table),
    })),
    events,
    mentionsCapped: mentions.data.length >= MENTION_READ_CAP,
  };
}

export type SettleResult = { ok: true; note?: string } | { ok: false; problems: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// Reads the stored copy of the proposal's source and checks the quote
// against it. A source with no stored document cannot verify anything.
async function verifyAgainstStoredSource(sourceId: string, quote: string | null): Promise<ApplyContext["quote"]> {
  const src = await supabaseAdmin.from("sources").select("storage_key").eq("id", sourceId).maybeSingle();
  if (src.error) return { notVerified: `the source record could not be read (${src.error.message}).` };
  if (!src.data?.storage_key) return checkQuote(quote, null, normalizeForMatch);
  try {
    const passages = await loadPassages(supabaseAdmin, src.data.storage_key);
    return checkQuote(quote, passages.map((p) => p.text), normalizeForMatch);
  } catch (err) {
    return { notVerified: `the stored source document could not be opened (${err instanceof Error ? err.message : String(err)}).` };
  }
}

// edits: the fields the owner changed before approving, or null to approve
// the proposal as drafted. today: YYYY-MM-DD.
//
// Order: read, verify the quote against the stored source, decide (pure,
// planApply), then one database call that publishes the figure and settles
// the proposal together (approve_proposed_metric, migration 0016). There is
// no state in which a proposal is approved and nothing is published.
export async function approveProposal(id: string, edits: Record<string, unknown> | null, today: string): Promise<SettleResult> {
  const read = await supabaseAdmin
    .from("proposed_changes")
    .select("id, status, target_table, operation, target_id, payload, company_id, source_id, created_at, quote_text, gate_reasons")
    .eq("id", id)
    .maybeSingle();
  if (read.error) return { ok: false, problems: [`Could not read the proposal: ${read.error.message}`] };
  if (!read.data) return { ok: false, problems: ["That proposal no longer exists."] };
  const proposal: ProposalForApply = { ...read.data, gate_reasons: read.data.gate_reasons ?? [] };
  const payload = edits && isRecord(proposal.payload) ? { ...proposal.payload, ...edits } : proposal.payload;

  const ctx: ApplyContext = { today, existing: null, target: null, quote: { notVerified: "it was not checked." } };
  if (isApplyTable(proposal.target_table)) {
    ctx.quote = await verifyAgainstStoredSource(proposal.source_id, proposal.quote_text);
    const pre = validateDisclosedMetric(payload, today);
    if (proposal.operation === "insert" && pre.ok) {
      const clash = await supabaseAdmin
        .from("disclosed_metrics")
        .select("id")
        .eq("company_id", proposal.company_id)
        .eq("metric", pre.row.metric)
        .eq("as_of", pre.row.as_of)
        .limit(1);
      if (clash.error || !clash.data) return { ok: false, problems: [`Could not check for an existing figure: ${clash.error?.message ?? "no data"}`] };
      ctx.existing = clash.data[0] ?? null;
    }
    if (proposal.operation === "update" && proposal.target_id) {
      const target = await supabaseAdmin.from("disclosed_metrics").select("id, updated_at, company_id").eq("id", proposal.target_id).maybeSingle();
      if (target.error) return { ok: false, problems: [`Could not re-read the published figure: ${target.error.message}`] };
      ctx.target = target.data;
    }
  }

  const plan = planApply(proposal, payload, ctx);
  if (plan.kind === "refuse") return { ok: false, problems: plan.problems };

  const applied = await supabaseAdmin.rpc("approve_proposed_metric", {
    p_id: id,
    p_row: plan.row as unknown as Json,
    ...(plan.kind === "update" ? { p_expected_updated_at: plan.expectedUpdatedAt } : {}),
  });
  if (applied.error) return { ok: false, problems: [dbRefusalText(applied.error), "Nothing was published. The proposal is still in the inbox."] };
  if (!applied.data) return { ok: false, problems: ["The database did not confirm the approval. Check the inbox before trying again."] };
  return { ok: true };
}

export async function rejectProposal(id: string): Promise<SettleResult> {
  const res = await supabaseAdmin
    .from("proposed_changes")
    .update({ status: "rejected", reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (res.error) return { ok: false, problems: [`Could not reject the proposal: ${res.error.message}`] };
  if (!res.data || res.data.length === 0) return { ok: false, problems: ["This proposal was already settled."] };
  return { ok: true };
}
