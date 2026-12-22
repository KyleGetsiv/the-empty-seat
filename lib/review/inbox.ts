// lib/review/inbox.ts
// Reads and settles what is waiting for the owner. Server-only: service
// role, imported only by the admin page under the auth gate.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part C.
//
// Approving is the one place a model-drafted change becomes public, so the
// order matters: decide (pure, lib/review/apply-plan.ts), claim the
// proposal, write the live row, record what was written. A proposal can be
// applied at most once, and a failed write puts it back in the inbox.

import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { isApplyTable, planApply, validateDisclosedMetric, type ApplyContext, type ProposalForApply } from "@/lib/review/apply-plan";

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

// edits: the fields the owner changed before approving, or null to approve
// the proposal as drafted. today: YYYY-MM-DD.
export async function approveProposal(id: string, edits: Record<string, unknown> | null, today: string): Promise<SettleResult> {
  const read = await supabaseAdmin
    .from("proposed_changes")
    .select("id, status, target_table, operation, target_id, payload, company_id, source_id, created_at")
    .eq("id", id)
    .maybeSingle();
  if (read.error) return { ok: false, problems: [`Could not read the proposal: ${read.error.message}`] };
  if (!read.data) return { ok: false, problems: ["That proposal no longer exists."] };
  const proposal = read.data as ProposalForApply;
  const payload = edits && isRecord(proposal.payload) ? { ...proposal.payload, ...edits } : proposal.payload;

  // Read what the plan needs to judge: a clashing live row for an insert,
  // the target as it is now for an update.
  const ctx: ApplyContext = { today, existing: null, target: null };
  if (isApplyTable(proposal.target_table)) {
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
      const target = await supabaseAdmin.from("disclosed_metrics").select("id, updated_at").eq("id", proposal.target_id).maybeSingle();
      if (target.error) return { ok: false, problems: [`Could not re-read the published figure: ${target.error.message}`] };
      ctx.target = target.data;
    }
  }

  const plan = planApply(proposal, payload, ctx);
  if (plan.kind === "refuse") return { ok: false, problems: plan.problems };

  // Claim it. Only one approval can move a proposal out of pending, so a
  // double click or a second tab cannot apply it twice.
  const now = new Date().toISOString();
  const claim = await supabaseAdmin
    .from("proposed_changes")
    .update({ status: "approved", reviewed_at: now, payload: payload as Json })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (claim.error) return { ok: false, problems: [`Could not settle the proposal: ${claim.error.message}`] };
  if (!claim.data || claim.data.length === 0) return { ok: false, problems: ["This proposal was settled a moment ago, in another tab or by another click."] };

  const release = async (why: string): Promise<SettleResult> => {
    const back = await supabaseAdmin
      .from("proposed_changes")
      .update({ status: "pending", reviewed_at: null, payload: proposal.payload as Json })
      .eq("id", id)
      .select("id");
    const stuck = back.error || !back.data || back.data.length === 0;
    return {
      ok: false,
      problems: [
        why,
        stuck
          ? "The proposal could also not be put back in the inbox: it is marked approved with nothing published. Tell Claude; it needs a manual fix."
          : "Nothing was published. The proposal is back in the inbox.",
      ],
    };
  };

  let appliedId: string;
  if (plan.kind === "insert") {
    const ins = await supabaseAdmin.from("disclosed_metrics").insert(plan.row).select("id").single();
    if (ins.error || !ins.data) return release(`The figure could not be published: ${ins.error?.message ?? "no row returned"}`);
    appliedId = ins.data.id;
  } else {
    // Guarded on updated_at: if the row changed between the re-read and
    // now, this matches nothing and the approval is undone.
    const upd = await supabaseAdmin
      .from("disclosed_metrics")
      .update(plan.patch)
      .eq("id", plan.id)
      .eq("updated_at", ctx.target!.updated_at)
      .select("id");
    if (upd.error) return release(`The figure could not be updated: ${upd.error.message}`);
    if (!upd.data || upd.data.length === 0) return release("The published figure changed while you were approving.");
    appliedId = plan.id;
  }

  const link = await supabaseAdmin.from("proposed_changes").update({ applied_record_id: appliedId }).eq("id", id).select("id");
  if (link.error || !link.data || link.data.length === 0) {
    console.error(`[review] proposal ${id} applied as ${appliedId} but the link was not recorded: ${link.error?.message ?? "no row"}`);
    return { ok: true, note: "Published. The link from the proposal to the published figure could not be recorded." };
  }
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
