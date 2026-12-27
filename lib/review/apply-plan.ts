// lib/review/apply-plan.ts
// Decides what approving a proposed change would do, without doing it.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part C.
//
// Pure: no database, no clock. The server action reads the rows this needs,
// asks for a plan, and executes exactly that plan or shows the refusal.
// Everything that can refuse an approval is here, so it is all tested.

export const SOURCE_TIERS = ["company_disclosed", "regulatory", "press_reported", "community_tracked"] as const;
export const ATTRIBUTIONS = ["company", "investor", "media", "analyst"] as const;

// Tables an approval can write to. proposed_changes accepts five target
// tables (migration 0014); an apply function exists only for these. A
// proposal for any other table is refused, never applied by a generic path.
export const APPLY_TABLES = ["disclosed_metrics"] as const;
export type ApplyTable = (typeof APPLY_TABLES)[number];

export function isApplyTable(table: string): table is ApplyTable {
  return (APPLY_TABLES as readonly string[]).includes(table);
}

export interface ProposalForApply {
  id: string;
  status: string;
  target_table: string;
  operation: string;
  target_id: string | null;
  payload: unknown;
  company_id: string;
  source_id: string;
  created_at: string;
  quote_text: string | null;
  gate_reasons: string[];
}

export interface DisclosedMetricRow {
  metric: string;
  value: number;
  as_of: string;
  scope: string;
  attribution: (typeof ATTRIBUTIONS)[number];
  source_tier: (typeof SOURCE_TIERS)[number];
  stated_by: string | null;
  notes: string | null;
}

export type Validated<T> = { ok: true; row: T } | { ok: false; problems: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function textOrNull(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

// The checks a disclosed figure must pass before it can be public. Stricter
// than the hand-entry form, which trusts the owner's typing; a proposal was
// drafted by a model.
export function validateDisclosedMetric(payload: unknown, today: string): Validated<DisclosedMetricRow> {
  const problems: string[] = [];
  if (!isRecord(payload)) return { ok: false, problems: ["The proposal has no readable content."] };

  const metric = typeof payload.metric === "string" ? payload.metric.trim() : "";
  if (!/^[a-z][a-z0-9_]*$/.test(metric)) problems.push("The measure name is missing or malformed.");

  // Number("") is 0 and Number(null) is 0, so a blank must be caught first.
  const rawValue = payload.value;
  const value = typeof rawValue === "number" ? rawValue : typeof rawValue === "string" && rawValue.trim() !== "" ? Number(rawValue) : NaN;
  if (!Number.isFinite(value)) problems.push("The figure is missing or is not a number.");
  else if (value < 0) problems.push("The figure is negative.");

  const asOf = typeof payload.as_of === "string" ? payload.as_of.trim() : "";
  if (!isRealDate(asOf)) problems.push("The as-of date is missing or is not a real date.");
  else if (asOf > today) problems.push("The as-of date is in the future.");

  const attribution = payload.attribution;
  if (typeof attribution !== "string" || !(ATTRIBUTIONS as readonly string[]).includes(attribution)) {
    problems.push("Who stated the figure (company, investor, media or analyst) is missing.");
  }
  // The tier is required, not left to the database default rule: a
  // proposal must say how far its figure can be trusted.
  const tier = payload.source_tier;
  if (typeof tier !== "string" || !(SOURCE_TIERS as readonly string[]).includes(tier)) {
    problems.push("The source tier is missing.");
  } else if (tier === "company_disclosed" && attribution !== "company") {
    problems.push("The tier says company-disclosed but the figure is not attributed to the company.");
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    row: {
      metric,
      value,
      as_of: asOf,
      scope: textOrNull(payload.scope) ?? "worldwide",
      attribution: attribution as DisclosedMetricRow["attribution"],
      source_tier: tier as DisclosedMetricRow["source_tier"],
      stated_by: textOrNull(payload.stated_by),
      notes: textOrNull(payload.notes),
    },
  };
}

export interface ApplyContext {
  // The day of the approval, YYYY-MM-DD.
  today: string;
  // insert: a live row that already holds this company, measure and date.
  existing: { id: string } | null;
  // update: the live row the proposal targets, re-read just now.
  target: { id: string; updated_at: string; company_id: string } | null;
  // Whether the proposal's quote was found, word for word, in the stored
  // source document, checked at the moment of approval. Anything other
  // than "verified" is the reason it was not.
  quote: "verified" | { notVerified: string };
}

export type ApplyPlan =
  | { kind: "insert"; table: ApplyTable; row: DisclosedMetricRow }
  | { kind: "update"; table: ApplyTable; id: string; expectedUpdatedAt: string; row: DisclosedMetricRow }
  | { kind: "refuse"; problems: string[] };

const refuse = (...problems: string[]): ApplyPlan => ({ kind: "refuse", problems });

// payload is what the owner is approving: the stored payload, or his edit.
// The plan carries no company or source: the database function that applies
// it (approve_proposed_metric, 0016) takes both from the proposal row, so an
// edit cannot move a figure to another company or detach it from its source.
export function planApply(proposal: ProposalForApply, payload: unknown, ctx: ApplyContext): ApplyPlan {
  if (proposal.status !== "pending") return refuse(`This proposal was already settled (${proposal.status}).`);
  if (!isApplyTable(proposal.target_table)) {
    return refuse(`Approving changes to "${proposal.target_table}" is not supported here yet. Nothing was changed.`);
  }
  if (!proposal.source_id) return refuse("The proposal has no source. A figure without a source cannot be published.");

  // No owner click publishes a figure whose quote is not in its source
  // (AGENTS.md: model output reaches a live table only past verifyQuote).
  // The owner's approval is a judgment on the figure, not a waiver of that.
  if (!proposal.quote_text || proposal.quote_text.trim() === "") {
    return refuse("The proposal has no quote from its source, so the figure cannot be checked. Reject it.");
  }
  if (proposal.gate_reasons.includes("quote_unverified")) {
    return refuse("The quote was not found in the source when this was drafted. Reject it; a fresh proposal with a verified quote is needed.");
  }
  if (ctx.quote !== "verified") {
    return refuse(`The quote could not be confirmed against the stored source: ${ctx.quote.notVerified} Nothing was published.`);
  }

  const checked = validateDisclosedMetric(payload, ctx.today);
  if (!checked.ok) return refuse(...checked.problems);

  if (proposal.operation === "insert") {
    if (ctx.existing) {
      return refuse("A published figure already exists for this company, measure and date. Edit that one, or reject this proposal.");
    }
    return { kind: "insert", table: proposal.target_table, row: checked.row };
  }
  if (proposal.operation === "update") {
    if (!proposal.target_id || !ctx.target || ctx.target.id !== proposal.target_id) {
      return refuse("The figure this proposal would change no longer exists.");
    }
    if (ctx.target.company_id !== proposal.company_id) {
      return refuse("This proposal would change a figure that belongs to a different company. Reject it.");
    }
    // The proposal was drafted against the row as it was. If the row has
    // changed since, the draft may be correcting something already corrected.
    if (Date.parse(ctx.target.updated_at) > Date.parse(proposal.created_at)) {
      return refuse("The published figure was changed after this proposal was drafted. Reject it; a fresh proposal is needed.");
    }
    return { kind: "update", table: proposal.target_table, id: proposal.target_id, expectedUpdatedAt: ctx.target.updated_at, row: checked.row };
  }
  return refuse(`Unknown operation "${proposal.operation}".`);
}

// The gate's reasons (lib/publish-gate.ts), in words the owner would use.
const REASON_TEXT: Record<string, string> = {
  quote_unverified: "The quote could not be found word for word in the source.",
  tier_requires_review: "The source is not the company itself, so it is not published without you.",
  no_second_reading: "Only one model read this; there was no second reading to compare.",
  partial_figure: "Covers only part of the measure (see Scope). It is shown as a small line under \"Not disclosed\", never as the figure, and never ranked.",
  metric_mismatch: "The two models disagree about which measure this is.",
  value_mismatch: "The two models read different numbers.",
  unit_mismatch: "The two models read different units.",
  as_of_mismatch: "The two models read different dates.",
  conflicts_with_published: "It conflicts with a figure already published for the same date.",
  cumulative_decreased: "It is lower than an earlier figure for a total that should only grow.",
  already_published: "The same figure is already published.",
};

// An unknown code is shown as itself, never dropped: a reason the page
// cannot translate is still a reason.
export function reasonText(code: string): string {
  return REASON_TEXT[code] ?? `Flagged: ${code}`;
}

// The database function's refusals (approve_proposed_metric), in plain
// words. These are races and backstops: planApply refuses the same things
// first, from what it read a moment earlier.
const DB_REFUSAL_TEXT: Record<string, string> = {
  proposal_not_found: "That proposal no longer exists.",
  proposal_not_pending: "This proposal was settled a moment ago, in another tab or by another click.",
  unsupported_table: "Approving changes to that table is not supported here yet.",
  unsupported_operation: "The proposal asks for an operation that is not supported.",
  target_changed: "The published figure changed while you were approving, or no longer belongs to this company.",
  quote_missing: "The proposal has no quote from its source.",
  quote_unverified: "The quote was not found in the source when this was drafted.",
};

// error: what the database returned. 23505 is a unique violation: a figure
// for that company, measure and date was published in the meantime.
export function dbRefusalText(error: { code?: string | null; message: string }): string {
  if (error.code === "23505") return "A figure for this company, measure and date was published in the meantime.";
  return DB_REFUSAL_TEXT[error.message] ?? `The database refused the approval: ${error.message}`;
}

// Is the quote in the source? `passages` is the stored document's text,
// `normalize` the same normalizer extraction uses, both passed in so this
// stays pure. A quote shorter than 10 characters proves nothing.
export function checkQuote(quote: string | null, passages: readonly string[] | null, normalize: (s: string) => string): ApplyContext["quote"] {
  if (!quote || quote.trim() === "") return { notVerified: "there is no quote." };
  if (passages === null) return { notVerified: "the source document is not on file." };
  const q = normalize(quote);
  if (q.length < 10) return { notVerified: "the quote is too short to prove anything." };
  return passages.some((p) => normalize(p).includes(q)) ? "verified" : { notVerified: "the quote does not appear word for word in the stored source document." };
}
