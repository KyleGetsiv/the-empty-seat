// lib/refresh/propose.ts
// Turns a researched candidate figure into a proposal for the review inbox.
// Spec: plans/lane-6-data-refresh.md. Pure: no network, no database, no
// clock. scripts/propose-refresh.ts does the fetching and writing and asks
// this file every question that decides whether a candidate goes forward.
//
// A candidate is a lead, not a fact. It becomes a proposal only if the page
// at its URL, fetched now, contains its quote word for word, by the same
// text extraction and the same normalizer the review inbox will use when
// the owner approves it. A candidate that fails is dropped and reported,
// never repaired.

import { normalizeForMatch, passagesFromHtml } from "@/lib/extraction/text";
import { checkQuote, validateDisclosedMetric, type DisclosedMetricRow } from "@/lib/review/apply-plan";
import { MEASURES, type Measure } from "@/lib/scoreboard";
import { METRIC_FOR_MEASURE, PARTIAL_METRIC_FOR_MEASURE } from "@/lib/scoreboard-data";

export interface Candidate {
  program: string;
  measure: string;
  value: number;
  unit: string;
  bound: "exact_as_stated" | "at_least" | "approximate" | string;
  as_of: string;
  tier: string;
  attribution: string;
  url: string;
  publisher: string;
  published: string;
  quote: string;
  quote_is_excerpt?: boolean;
  // Becomes the figure's public note: what a reader needs to qualify the
  // number, and nothing else.
  notes?: string;
  // For whoever reviews the candidate. Never stored, never published.
  review_note?: string;
  stated_value?: number;
  stated_unit?: string;
  conversion?: string;
  // Set when the figure covers only part of the measure: one city, one
  // vehicle type ("Cybercabs in Austin"). It is then stored under its own
  // metric name and can never fill or rank the cell
  // (plans/lane-33-partial-figure.md).
  partial?: string;
}

// The metric a partial figure is stored under, by measure.
export const PARTIAL_METRIC = PARTIAL_METRIC_FOR_MEASURE;

// --- robots.txt -------------------------------------------------------------

function ruleMatches(rule: string, path: string): boolean {
  // robots.txt patterns: * is any run of characters, a trailing $ anchors the end.
  const anchored = rule.endsWith("$");
  const body = anchored ? rule.slice(0, -1) : rule;
  const re = new RegExp("^" + body.split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  return re.test(path);
}

// Does robots.txt let this agent fetch this path? The group naming the
// agent applies if there is one, otherwise the * group. Within a group the
// longest matching rule wins and Allow wins a tie (RFC 9309). No matching
// rule means allowed.
export function robotsAllows(robotsTxt: string, path: string, agentToken: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === "allow" || field === "disallow") && current) {
      lastWasAgent = false;
      // An empty Disallow means "nothing is disallowed".
      if (value !== "") current.rules.push({ allow: field === "allow", pattern: value });
    } else {
      lastWasAgent = false;
    }
  }
  const token = agentToken.toLowerCase();
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  const applicable = named.length > 0 ? named : groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; length: number } | null = null;
  for (const g of applicable) {
    for (const r of g.rules) {
      if (!ruleMatches(r.pattern, path)) continue;
      if (!best || r.pattern.length > best.length || (r.pattern.length === best.length && r.allow)) {
        best = { allow: r.allow, length: r.pattern.length };
      }
    }
  }
  return best ? best.allow : true;
}

// The product token of a user agent string: "TheEmptySeat/1.0 (x@y)" -> "TheEmptySeat".
export function agentToken(userAgent: string): string {
  return userAgent.trim().split(/[\/\s(]/)[0] || "*";
}

// --- redirects --------------------------------------------------------------

export const MAX_REDIRECTS = 5;

export function isRedirect(status: number): boolean {
  return [301, 302, 303, 307, 308].includes(status);
}

// Where a redirect leads, as an absolute URL, or null if the Location
// header is missing or unusable. Only http(s) destinations count.
export function nextHop(current: string, location: string | null): string | null {
  if (!location || location.trim() === "") return null;
  try {
    const next = new URL(location.trim(), current);
    return next.protocol === "https:" || next.protocol === "http:" ? next.toString() : null;
  } catch {
    return null;
  }
}

// A status worth exactly one more try: the site is busy, or refused a
// request it may accept a moment later. Anything else is final.
export function shouldRetry(status: number): boolean {
  return status === 403 || status === 429 || (status >= 500 && status <= 599);
}

export type PageResult = { html: string } | { refused: string; status?: number };

// At most two requests per page per run, however many candidates cite it.
// A page is fetched on first need; a busy or refusing answer earns one
// more try after `wait()`; the final outcome, good or bad, is cached and
// every later candidate gets it without another request. fetchPage and
// wait are passed in so this can be tested without a network.
export async function fetchPageOnce(
  url: string,
  cache: Map<string, PageResult>,
  fetchPage: (url: string) => Promise<PageResult>,
  wait: () => Promise<void>,
): Promise<PageResult> {
  const cached = cache.get(url);
  if (cached) return cached;
  let page = await fetchPage(url);
  if ("refused" in page && page.status !== undefined && shouldRetry(page.status)) {
    await wait();
    page = await fetchPage(url);
  }
  cache.set(url, page);
  return page;
}

// What a fetched page is, in a few words, for the report: its title and
// how much text it holds. A 200 that is really a block page shows here.
export function describePage(html: string): string {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const paragraphs = passagesFromHtml(html);
  const chars = paragraphs.reduce((n, p) => n + p.text.length, 0);
  return `page read: ${title ? `"${title}"` : "no title"}, ${paragraphs.length} paragraphs, ${chars.toLocaleString("en-US")} characters of text`;
}

// --- the quote --------------------------------------------------------------

// Is the candidate's quote in this page? Uses the page-to-text step and the
// normalizer that approval uses (lib/review/inbox.ts reads the stored page
// through loadPassages, which is passagesFromHtml for an .html key), so a
// quote that passes here passes there.
export function quoteInPage(html: string, quote: string): "verified" | { notVerified: string } {
  const result = checkQuote(quote, passagesFromHtml(html).map((p) => p.text), normalizeForMatch);
  if (result === "verified") return result;
  return { notVerified: result.notVerified.replace("the stored source document", "the page") };
}

// --- the proposal -----------------------------------------------------------

export interface ProposalDraft {
  target_table: "disclosed_metrics";
  operation: "insert" | "update";
  // Set for an update: the published row this proposal would change.
  target_id: string | null;
  payload: DisclosedMetricRow;
  quote_text: string;
  origin: string;
  gate_decision: "inbox";
  gate_reasons: string[];
  model: string;
}

// A candidate's `notes` becomes the figure's public note, shown beside it
// and in its hover text. Remarks about the review itself belong in
// `review_note`. Until 2026-12-26 there was one field for both, and
// "proposed earlier in this batch" reached the landscape page.
export const REVIEWER_LANGUAGE =
  /proposed earlier|\bthis batch\b|\bReplaces? the\b|\breplaces the earlier\b|\bdry run\b|\bworkflow\b|\bthe owner\b|\bcandidate\b|\bCodex\b|pull request|HTTP \d{3}|\(run \d+\)|on the scoreboard now|is approved|word for word/i;

export function publicNoteProblems(c: Candidate): string[] {
  const hit = (c.notes ?? "").match(REVIEWER_LANGUAGE);
  return hit ? [`The public note speaks to the reviewer ("${hit[0]}"). Move that remark to review_note.`] : [];
}

// What a reader sees beside the figure: whether it is a floor or an
// approximation, any unit conversion, then the public note.
export function notesFor(c: Candidate): string | null {
  const parts: string[] = [];
  if (c.bound === "at_least") parts.push(`A floor: the source says "more than" or similar, so the true figure is higher.`);
  if (c.bound === "approximate") parts.push("Approximate: the source gives a rounded figure.");
  if (c.stated_value !== undefined && c.conversion) parts.push(`Converted: the source states ${c.stated_value.toLocaleString("en-US")} ${c.stated_unit}. ${c.conversion}.`);
  if (c.notes && c.notes.trim() !== "") parts.push(c.notes.trim());
  return parts.length > 0 ? parts.join(" ") : null;
}

export type Draft = { ok: true; proposal: ProposalDraft } | { ok: false; problems: string[] };

// A published figure for the same company, measure and date.
export interface PublishedFigure {
  id: string;
  value: number;
  source_tier: string;
}

// Is the candidate the figure already published, or a different reading of
// it? Same value and same tier is a rerun. Anything else is a disagreement
// with a published figure, which must go to review, never be skipped
// (AGENTS.md: a value that conflicts with a published one waits in the
// inbox. Codex review, pull request 24).
export function againstPublished(c: Pick<Candidate, "value" | "tier">, published: PublishedFigure | null): "new" | "same" | "conflict" {
  if (!published) return "new";
  return Number(published.value) === c.value && published.source_tier === c.tier ? "same" : "conflict";
}

// origin: a label for this batch, e.g. "refresh-2026-12". model: who read
// the source. today: YYYY-MM-DD. published: the live figure for the same
// company, measure and date, if there is one and it differs; the proposal
// is then a change to that row, flagged as conflicting.
export function buildProposal(c: Candidate, origin: string, model: string, today: string, published: PublishedFigure | null = null): Draft {
  if (!(MEASURES as readonly string[]).includes(c.measure)) return { ok: false, problems: [`Unknown measure "${c.measure}".`] };
  if (!c.quote || c.quote.trim().length < 10) return { ok: false, problems: ["No quote, or one too short to verify."] };
  const noteProblems = publicNoteProblems(c);
  if (noteProblems.length > 0) return { ok: false, problems: noteProblems };
  if (!["exact_as_stated", "at_least", "approximate"].includes(c.bound)) return { ok: false, problems: [`Unknown bound "${c.bound}".`] };
  let partial: string | null = null;
  if (c.partial !== undefined) {
    partial = typeof c.partial === "string" ? c.partial.trim() : "";
    if (!PARTIAL_METRIC[c.measure as Measure]) return { ok: false, problems: [`A partial figure is not supported for "${c.measure}".`] };
    if (partial.length < 3 || partial.length > 60 || partial.includes("\u2014")) return { ok: false, problems: ["partial must say in 3 to 60 characters what the figure covers, with no em dash."] };
  }
  const checked = validateDisclosedMetric(
    {
      metric: partial ? PARTIAL_METRIC[c.measure as Measure]! : METRIC_FOR_MEASURE[c.measure as Measure],
      value: c.value,
      as_of: c.as_of,
      attribution: c.attribution,
      source_tier: c.tier,
      scope: partial ?? "worldwide",
      stated_by: c.publisher,
      notes: notesFor(c),
    },
    today,
  );
  if (!checked.ok) return { ok: false, problems: checked.problems };
  // One reader, no second model: every refresh proposal goes to the inbox.
  const reasons = ["no_second_reading"];
  if (c.tier !== "company_disclosed") reasons.push("tier_requires_review");
  if (published) reasons.push("conflicts_with_published");
  if (partial) reasons.push("partial_figure");
  return {
    ok: true,
    proposal: {
      target_table: "disclosed_metrics",
      operation: published ? "update" : "insert",
      target_id: published ? published.id : null,
      payload: checked.row,
      quote_text: c.quote.trim(),
      origin,
      gate_decision: "inbox",
      gate_reasons: reasons,
      model,
    },
  };
}

// Two candidates, or a candidate and an existing row, are the same figure
// when company, metric and as-of date agree: disclosed_metrics allows one.
export function figureKey(companyId: string, metric: string, asOf: string): string {
  return `${companyId}|${metric}|${asOf.slice(0, 10)}`;
}

// --- the outcome of a run ---------------------------------------------------

export interface RunTally {
  proposed: string[];
  // Identical to a figure already published or already waiting.
  alreadyThere: string[];
  dropped: { what: string; why: string }[];
}

// Has the owner already decided this exact figure? A proposal that was
// approved or rejected with the same value is a decision; a later run must
// not put it back in the inbox. An approved figure the owner then deleted
// reads the same way: decided, not missing. A different value for the same
// company, measure and date is a new reading and is proposed.
export function alreadyDecided(decidedValues: readonly number[], value: number): boolean {
  return decidedValues.includes(value);
}

// A run that proposes nothing and finds nothing already there did no work.
// That must be a failure, not a quiet success (AGENTS.md: a job that can
// succeed while fetching nothing).
export function runFailed(t: RunTally, candidateCount: number): string | null {
  if (candidateCount === 0) return "The candidates file holds no candidates.";
  if (t.proposed.length === 0 && t.alreadyThere.length === 0) return `None of ${candidateCount} candidates could be proposed.`;
  return null;
}

export function summarize(t: RunTally, dryRun: boolean): string {
  const lines = [
    `${dryRun ? "Dry run: would propose" : "Proposed"} ${t.proposed.length}; ${t.alreadyThere.length} already on file; ${t.dropped.length} dropped.`,
    ...t.proposed.map((p) => `  + ${p}`),
    ...t.alreadyThere.map((p) => `  = ${p}`),
    ...t.dropped.map((d) => `  x ${d.what}: ${d.why}`),
  ];
  return lines.join("\n");
}
