// lib/data-fixes.ts
// Owner-directed corrections to text on live rows, and owner-directed
// approval of a pending proposal, described in a reviewed file under
// data/fixes/. Pure: validation and the decision for one row. The script
// (scripts/apply-data-fixes.ts) does the reading and writing.
//
// Every operation names the row by its facts and says what it expects to
// find there. If the row is missing, is not the only match, or no longer
// holds the expected text, nothing is written for that operation and the
// run fails. A fix can change a note, a summary, the title a source is
// listed under or the name a program is shown under. Since lane 56 it can
// point a figure at a filing already on file that is shown to state it. It
// cannot change a figure's value, date or tier. Since lane 62 it can set one
// date on a city row, and only to a date already on that row.

export type FixOp =
  | WithdrawEarningsFigureOp
  | { op: "set_metric_note"; program: string; metric: string; value: number; as_of: string; expect_contains: string; new_note: string; why: string }
  | { op: "set_program_summary"; program: string; expect_contains: string; new_summary: string; why: string }
  | { op: "approve_proposal"; program: string; metric: string; value: number; as_of: string; why: string }
  | { op: "complete_mention_quote"; program: string; quote_ends_with: string; why: string }
  | AddSnapshotOp
  | AddMilestoneOp
  | AddPartnerOp
  | SetSourceTitleOp
  | SetProgramNameOp
  | ReviewMentionOp
  | SetMetricSourceOp
  | CityOpenSinceLaunchOp;

// The day a city opened to everyone (lane 62; the owner's yes of
// 2026-12-29). `public_access_date` is the day a waitlist dropped, and it
// equals `launch_date` where a city opened with none (schema.md). One row
// held the day fares began instead, so its page read "launched Sep 2025,
// open to all Aug 2026" beside a milestone saying anyone could ride from
// the first day.
//
// Nobody types a date. The fix sets the open date to the launch date the
// row already holds, and to nothing else. It writes only while the city is
// public, has a launch date, and still holds an open date in the month the
// fix expects. The page it cites must already be a source on this site. The
// status, the launch date, the status source and the note are never touched.
export interface CityOpenSinceLaunchOp {
  op: "city_open_since_launch";
  program: string;
  // The city's name exactly as it is on file.
  city: string;
  // The month the wrong open date falls in, YYYY-MM.
  expect_open_month: string;
  // A page already on file as a source that reports the city open to the
  // public from its launch.
  source_url: string;
  why: string;
}

export type CityOpenDecision = { action: "write"; id: string; before: string; date: string } | { action: "already" } | { action: "refuse"; reason: string };

export function decideCityOpenSinceLaunch(
  rows: readonly { id: string; status: string | null; launch_date: string | null; public_access_date: string | null }[],
  expectMonth: string,
): CityOpenDecision {
  if (rows.length === 0) return { action: "refuse", reason: "no such city is on file for this program's company" };
  if (rows.length > 1) return { action: "refuse", reason: `${rows.length} city rows match; a fix must name exactly one` };
  const row = rows[0];
  if (row.status !== "public") return { action: "refuse", reason: `the city's status is ${row.status ?? "not set"}, not public; an open date belongs only to a public city` };
  if (!row.launch_date) return { action: "refuse", reason: "the city has no launch date on file, so there is no date to set" };
  if (row.public_access_date === row.launch_date) return { action: "already" };
  if (!row.public_access_date || row.public_access_date.slice(0, 7) !== expectMonth) return { action: "refuse", reason: `the open date on file is ${row.public_access_date ?? "empty"}, not in ${expectMonth}; someone has edited it since this fix was written` };
  return { action: "write", id: row.id, before: row.public_access_date, date: row.launch_date };
}

// Which document a figure cites (lane 56). Until 2026-12-28 no fix could
// change that. The owner's yes of that day: two scoreboard figures linked to
// a stock site's copy of a company release while the company's own filing
// was on file, and a reader who clicks a date should land on the filing.
//
// Nobody types the new address. The fix names a filing already on file
// (filer, type, fiscal period), and the figure is pointed at that filing's
// own source row. Three things must hold or nothing is written: the figure
// still cites a page on the host the fix expects; exactly one such filing is
// on file with a stored copy; and the words the fix gives are found in that
// stored copy, so the filing is shown to state the figure. The value, the
// date, the tier and the note are never touched.
export interface SetMetricSourceOp {
  op: "set_metric_source";
  program: string;
  metric: string;
  value: number;
  as_of: string;
  expect_source_host: string;
  filing: { company: string; event_type: string; fiscal_period: string };
  document_says: string;
  why: string;
}

export const hostOf = (url: string | null | undefined): string | null => {
  try {
    return new URL(url ?? "").hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};

export type MetricSourceDecision = { action: "write"; id: string; from: string; to: string } | { action: "already" } | { action: "refuse"; reason: string };

// rows: the figures that match the fix. filings: the filings that match.
// stated: whether the fix's words were found in the filing's stored copy
// (null when it could not be opened).
export function decideMetricSource(
  rows: readonly { id: string; source_id: string | null; source_url: string | null }[],
  filings: readonly { source_id: string | null; storage_key: string | null }[],
  expectHost: string,
  stated: boolean | null,
): MetricSourceDecision {
  if (rows.length === 0) return { action: "refuse", reason: "no figure matches" };
  if (rows.length > 1) return { action: "refuse", reason: `${rows.length} figures match; a fix must name exactly one` };
  if (filings.length === 0) return { action: "refuse", reason: "no such filing is on file" };
  if (filings.length > 1) return { action: "refuse", reason: `${filings.length} filings match; a fix must name exactly one` };
  const row = rows[0];
  const filing = filings[0];
  if (!filing.source_id) return { action: "refuse", reason: "the filing has no source on file to point at" };
  if (row.source_id === filing.source_id) return { action: "already" };
  if (!row.source_id) return { action: "refuse", reason: "the figure cites no source today; this route only repoints an existing citation" };
  if (hostOf(row.source_url) !== expectHost.replace(/^www\./, "").toLowerCase()) return { action: "refuse", reason: `the figure cites ${hostOf(row.source_url) ?? "an unreadable address"}, not ${expectHost}; someone has changed it since this fix was written` };
  if (!filing.storage_key || stated === null) return { action: "refuse", reason: "the filing's stored copy could not be opened; nothing is repointed without it" };
  if (!stated) return { action: "refuse", reason: "the filing's stored copy does not contain the words given, so it is not shown to state this figure" };
  return { action: "write", id: row.id, from: row.source_id, to: filing.source_id };
}

// A decision on one quote waiting in the review inbox (lane 54). On
// 2026-12-28 the owner said: "If there are obvious approvals and rejections
// in the inbox, you can do them." Obvious is not this file's opinion. It is
// the inbox report's own advice (lib/review/triage.ts), worked out again
// from the row at the moment of the write:
//
//   approve_quote  only where the report says approve or approve the quote
//                  only, and only where approving publishes no figure. A
//                  quote whose approval would put a number on the scoreboard
//                  is never approved here; that stays in Admin.
//   reject         only where the report says reject: a table fragment or
//                  heading, a quote that did not verify, a figure the owner
//                  rejected before.
//
// Anything the report marks "needs your eye" is refused. The fix names the
// quote by the first eight characters of its id, as the report prints them,
// and by its opening words, so a row that was edited or re-read since is
// not touched.
export interface ReviewMentionOp {
  op: "review_mention";
  mention: string;
  decision: "approve_quote" | "reject";
  quote_starts_with: string;
  why: string;
}

export const MENTION_DECISIONS = ["approve_quote", "reject"] as const;

export interface MentionForReview {
  id: string;
  quote_text: string;
  review_status: string;
  // The inbox report's advice for this row, computed by the caller with
  // recommendMention, and whether approving it would publish a figure.
  advice: "approve" | "approve_quote_only" | "reject" | "look";
  publishesFigure: boolean;
  // A figure on the scoreboard already rests on this quote.
  linkedFigure: boolean;
}

export type MentionReviewDecision = { action: "write"; id: string; status: "approved" | "rejected" } | { action: "already" } | { action: "refuse"; reason: string };

// rows: every mention whose id begins with the fix's eight characters.
export function decideMentionReview(f: ReviewMentionOp, rows: readonly MentionForReview[]): MentionReviewDecision {
  const want = f.decision === "reject" ? "rejected" : "approved";
  if (rows.length === 0) return { action: "refuse", reason: "no quote on file has an id that begins with these characters" };
  if (rows.length > 1) return { action: "refuse", reason: `${rows.length} quotes have ids that begin with these characters; a fix must name exactly one` };
  const row = rows[0];
  if (!row.quote_text.trim().startsWith(f.quote_starts_with.trim())) return { action: "refuse", reason: "the quote does not open with the expected words; it was edited or read again since this fix was written" };
  if (row.review_status === want) return { action: "already" };
  if (row.review_status !== "pending") return { action: "refuse", reason: `the quote is already ${row.review_status}; this route decides only quotes still waiting` };
  if (row.linkedFigure) return { action: "refuse", reason: "a published figure rests on this quote; that is decided in Admin, not here" };
  if (f.decision === "reject") {
    if (row.advice !== "reject") return { action: "refuse", reason: "the inbox report does not advise rejecting this quote; it is left for the owner" };
    return { action: "write", id: row.id, status: "rejected" };
  }
  if (row.advice !== "approve" && row.advice !== "approve_quote_only") return { action: "refuse", reason: "the inbox report does not advise approving this quote; it is left for the owner" };
  if (row.publishesFigure) return { action: "refuse", reason: "approving this quote would publish a figure; that is decided in Admin, not here" };
  return { action: "write", id: row.id, status: "approved" };
}

// Takes down a figure that was published from an earnings quote, when the
// quote does not state what the figure claims (a peak week shown as a weekly
// rate, kilometers entered as miles, "nearly" shown as exact). Lane 77, the
// owner's yes of 2026-12-31, after approving the review inbox in Admin put
// fourteen figures on the site in one sitting.
//
// It names the figure exactly (program, measure, value, date), the UTC day
// the public log says it was added, and words from a quote it rests on. It
// refuses a figure unless the row is what approving one of its own quotes
// writes (rowIsPromotionOf), so nothing entered by hand, by a regulator's
// file or by the refresh route can be removed here, even after a quote has
// been linked to it. The quotes stay published unless the fix says to reject
// them (a table cell or a sentence cut short). The public log records the
// removal on its own.
export const WITHDRAW_QUOTES = ["keep", "reject"] as const;
export const MAX_QUOTES_ON_FIGURE = 3;

export interface WithdrawEarningsFigureOp {
  op: "withdraw_earnings_figure";
  program: string;
  metric: string;
  value: number;
  as_of: string;
  added_on: string;
  quote_contains: string;
  quotes: (typeof WITHDRAW_QUOTES)[number];
  why: string;
}

export interface FigureFromQuote {
  id: string;
  // The UTC day of this row's "added" entry in the public log, or null when
  // the log holds none (the row is older than the log, or was never logged).
  addedOn: string | null;
  // The UTC day the row itself was created.
  createdOn: string | null;
  // The linked quotes whose own document, approved in Admin, writes exactly
  // this row (rowIsPromotionOf). A quote can also be linked to a figure that
  // someone else entered first: approval links to a figure already on file
  // and adds a "Reaffirmed" line. Such a row matches no quote here.
  createdByQuoteIds: readonly string[];
}

// What approving a quote writes when it creates a figure (insertPayload in
// lib/earnings-promote.ts): the document's date, its source, "8-K, Q3 2026"
// as who stated it, the scope and attribution of a promoted figure, and a
// note that opens with the first-disclosure line. A row entered by hand, by
// a regulator's reader or by the refresh route carries its own source and
// wording, and keeps them when a quote is later linked to it.
export interface PromotionSignature {
  as_of: string;
  source_id: string | null;
  stated_by: string | null;
  scope: string;
  attribution: string;
  notes: string | null;
}

export function rowIsPromotionOf(row: PromotionSignature, written: PromotionSignature): boolean {
  if (!written.notes || !written.stated_by || !written.source_id) return false;
  return (
    row.as_of === written.as_of &&
    row.source_id === written.source_id &&
    row.stated_by === written.stated_by &&
    row.scope === written.scope &&
    row.attribution === written.attribution &&
    (row.notes ?? "").startsWith(written.notes)
  );
}

export interface QuoteOnFigure {
  id: string;
  quote_text: string;
  review_status: string;
}

export type WithdrawDecision = { action: "write"; figureId: string; quoteIds: string[] } | { action: "already" } | { action: "refuse"; reason: string };

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

// figures: the rows that match the fix's program, measure, value and date.
// quotes: every earnings quote linked to that row. removalLogged: the public
// log already shows this figure removed.
export function decideWithdrawFigure(f: WithdrawEarningsFigureOp, figures: readonly FigureFromQuote[], quotes: readonly QuoteOnFigure[], removalLogged: boolean): WithdrawDecision {
  if (figures.length === 0) {
    if (removalLogged) return { action: "already" };
    return { action: "refuse", reason: "no figure on file matches this program, measure, value and date, and the public log shows none removed" };
  }
  if (figures.length > 1) return { action: "refuse", reason: `${figures.length} figures match; a fix must name exactly one` };
  const figure = figures[0];
  if (figure.addedOn !== f.added_on) {
    return { action: "refuse", reason: figure.addedOn ? `the public log says this figure was added on ${figure.addedOn}, not ${f.added_on}` : "the public log has no record of this figure being added; it is older than the log and is not withdrawn here" };
  }
  if (figure.createdOn !== f.added_on) return { action: "refuse", reason: `the figure's own row was created on ${figure.createdOn ?? "an unknown day"}, not ${f.added_on}` };
  const approved = quotes.filter((q) => q.review_status === "approved");
  if (approved.length === 0) return { action: "refuse", reason: "no approved earnings quote rests on this figure; this route withdraws only a figure published from a quote" };
  // A link is not proof of origin (Codex review, pull request 206).
  if (!approved.some((q) => figure.createdByQuoteIds.includes(q.id))) {
    return { action: "refuse", reason: "the figure's source, date and wording are not what approving any of its quotes writes; it was entered another way and only cited by a quote later, so it is not withdrawn here" };
  }
  if (approved.length > MAX_QUOTES_ON_FIGURE) return { action: "refuse", reason: `${approved.length} approved quotes rest on this figure; too many to change in one fix` };
  if (!approved.some((q) => squash(q.quote_text).includes(squash(f.quote_contains)))) return { action: "refuse", reason: "no quote this figure rests on contains the expected words; it was edited or read again since this fix was written" };
  return { action: "write", figureId: figure.id, quoteIds: approved.map((q) => q.id) };
}

// The name a program is shown under, everywhere on the site: the scoreboard,
// the maps, the tables, the data files, the changelog. This replaces the
// display name and nothing else. The program's address (its slug) does not
// change, so no link breaks. It names the program by its slug and by the
// exact name it expects to find.
export interface SetProgramNameOp {
  op: "set_program_name";
  program: string;
  expect_name: string;
  new_name: string;
  why: string;
}

// The title a source is listed under (on /methodology/sources, in the data
// files and in citations). Some sources were filed by a script with a
// placeholder, "Publisher, 2026-11-12", where the page's own headline
// belongs. This replaces the title and nothing else: not the address, the
// publisher, the date, or anything that cites the source. It names the
// source by its address and by the exact title it expects to find.
export interface SetSourceTitleOp {
  op: "set_source_title";
  url: string;
  expect_title: string;
  new_title: string;
  why: string;
}

// A partner company on a program (lane 37): the ride-hailing network a
// program's cars can be hailed on, and the like. Insert only. The table has
// no source column, so the fix must name the page that states the
// partnership, and that page must already be a source on this site.
export const PARTNER_ROLES = ["av_developer", "vehicle_platform", "fleet_operator", "network"] as const;

export interface AddPartnerOp {
  op: "add_partner";
  program: string;
  // The partner company's slug in the companies table.
  company: string;
  role: (typeof PARTNER_ROLES)[number];
  // A page already on file as a source that states the partnership.
  source_url: string;
  why: string;
}

// A dated, sourced event in an operator's history (lane 35). Insert only:
// a milestone is added, never edited or removed by this route. The owner
// edits and deletes in the admin.
export const MILESTONE_TAG_VALUES = ["new_city", "technology", "operations", "partnership", "international", "safety", "financial", "scale_metrics"] as const;

export interface AddMilestoneOp {
  op: "add_milestone";
  program: string;
  event_date: string;
  headline: string;
  body: string;
  tags: string[];
  source: { url: string; publisher: string; title: string; published: string };
  why: string;
}

// A new dated reading for a program (lane 25). competitor_snapshots is a
// history: a refresh adds a row and never edits an earlier one. A figure
// left null in the new row reads "not disclosed" wherever the latest
// snapshot is shown, which is how a stale figure is retired without
// deleting it.
export const SNAPSHOT_FIGURES = ["cities_serving_public", "cities_operating_total", "vehicle_count", "weekly_rides", "cumulative_rides", "autonomous_miles_cumulative"] as const;
export type SnapshotFigure = (typeof SNAPSHOT_FIGURES)[number];
export const SNAPSHOT_SUPERVISION = ["driverless", "safety_operator", "mixed", "human_is_legal_driver"] as const;
export const SNAPSHOT_QUALITY = ["regulatory", "company_disclosed", "earnings_disclosed", "press_reported", "estimated"] as const;

export interface AddSnapshotOp {
  op: "add_snapshot";
  program: string;
  snapshot_date: string;
  supervision: string;
  disclosure_quality: string;
  // Every figure is named: a number the source states, or null.
  figures: Record<SnapshotFigure, number | null>;
  notes: string;
  source: { url: string; publisher: string; title: string; published: string };
  // The latest row on file, as the author of the fix believes it to be. The
  // operation refuses if the database disagrees.
  supersedes: { snapshot_date: string; figures: Partial<Record<SnapshotFigure, number | null>> };
  why: string;
}

export interface FixFile {
  approved_by_owner_on: string;
  note: string;
  fixes: FixOp[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, min: number): v is string => typeof v === "string" && v.trim().length >= min;

export function fixProblems(f: unknown): string[] {
  const p: string[] = [];
  const o = (f ?? {}) as Record<string, unknown>;
  const need = (ok: boolean, msg: string) => {
    if (!ok) p.push(msg);
  };
  // A source and a waiting quote belong to no program; every other fix names one.
  if (o.op !== "set_source_title" && o.op !== "review_mention") need(text(o.program, 2), "program is required");
  need(text(o.why, 20), "why must say, in a sentence, what is wrong and who decided");
  if (o.op === "set_metric_note" || o.op === "approve_proposal" || o.op === "set_metric_source" || o.op === "withdraw_earnings_figure") {
    need(text(o.metric, 2), "metric is required");
    need(typeof o.value === "number" && Number.isFinite(o.value) && o.value > 0, "value must be a positive number");
    need(typeof o.as_of === "string" && ISO.test(o.as_of), "as_of must be YYYY-MM-DD");
  }
  if (o.op === "set_metric_source") {
    need(typeof o.expect_source_host === "string" && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(o.expect_source_host), "expect_source_host must be the host the figure cites today, such as example.com");
    const filing = (o.filing ?? {}) as Record<string, unknown>;
    need(typeof filing.company === "string" && /^[a-z][a-z0-9-]*$/.test(filing.company), "filing.company must be the filer's slug");
    need(text(filing.event_type, 2) && text(filing.fiscal_period, 4), "filing.event_type and filing.fiscal_period are required, as the earnings page shows them");
    need(text(o.document_says, 12), "document_says must give at least 12 characters of the filing's own words that state the figure");
  } else if (o.op === "withdraw_earnings_figure") {
    need(typeof o.added_on === "string" && ISO.test(o.added_on), "added_on must be the UTC day the changelog says the figure was added, YYYY-MM-DD");
    need(text(o.quote_contains, 12), "quote_contains must give at least 12 characters of a quote the figure rests on");
    need((WITHDRAW_QUOTES as readonly unknown[]).includes(o.quotes), `quotes must be one of ${WITHDRAW_QUOTES.join(", ")}`);
  } else if (o.op === "review_mention") {
    need(typeof o.mention === "string" && /^[0-9a-f]{8}$/.test(o.mention), "mention must be the first eight characters of the quote's id, as the inbox report prints them");
    need((MENTION_DECISIONS as readonly unknown[]).includes(o.decision), `decision must be one of ${MENTION_DECISIONS.join(", ")}`);
    need(text(o.quote_starts_with, 8), "quote_starts_with must give at least 8 characters of the quote's opening words");
  } else if (o.op === "set_metric_note") {
    need(text(o.expect_contains, 12), "expect_contains must quote at least 12 characters of the note being replaced");
    need(text(o.new_note, 20), "new_note is required");
  } else if (o.op === "set_program_summary") {
    need(text(o.expect_contains, 12), "expect_contains must quote at least 12 characters of the summary being replaced");
    need(text(o.new_summary, 20), "new_summary is required");
  } else if (o.op === "add_snapshot") {
    const today = new Date().toISOString().slice(0, 10);
    need(typeof o.snapshot_date === "string" && ISO.test(o.snapshot_date) && o.snapshot_date <= today, "snapshot_date must be YYYY-MM-DD and not in the future");
    need((SNAPSHOT_SUPERVISION as readonly unknown[]).includes(o.supervision), `supervision must be one of ${SNAPSHOT_SUPERVISION.join(", ")}`);
    need((SNAPSHOT_QUALITY as readonly unknown[]).includes(o.disclosure_quality), `disclosure_quality must be one of ${SNAPSHOT_QUALITY.join(", ")}`);
    const figs = (o.figures ?? {}) as Record<string, unknown>;
    const keys = Object.keys(figs);
    need(SNAPSHOT_FIGURES.every((k) => k in figs) && keys.every((k) => (SNAPSHOT_FIGURES as readonly string[]).includes(k)), `figures must name exactly: ${SNAPSHOT_FIGURES.join(", ")}`);
    need(keys.every((k) => figs[k] === null || (typeof figs[k] === "number" && Number.isFinite(figs[k]) && (figs[k] as number) >= 0)), "each figure is a number the source states, or null");
    need(keys.some((k) => figs[k] !== null), "a snapshot with no figure at all says nothing; at least one must be stated");
    need(text(o.notes, 20), "notes is required: say what was left out and why");
    const src = (o.source ?? {}) as Record<string, unknown>;
    need(typeof src.url === "string" && /^https:\/\/\S+$/.test(src.url), "source.url must be an https address");
    need(text(src.publisher, 2) && text(src.title, 5), "source.publisher and source.title are required");
    need(typeof src.published === "string" && ISO.test(src.published), "source.published must be YYYY-MM-DD");
    const sup = (o.supersedes ?? {}) as Record<string, unknown>;
    need(typeof sup.snapshot_date === "string" && ISO.test(sup.snapshot_date), "supersedes.snapshot_date must be the date of the latest row on file");
    need(typeof sup.snapshot_date === "string" && typeof o.snapshot_date === "string" && sup.snapshot_date < o.snapshot_date, "the new snapshot must be dated after the one it supersedes");
    const supFigs = (sup.figures ?? {}) as Record<string, unknown>;
    need(Object.keys(supFigs).length > 0 && Object.keys(supFigs).every((k) => (SNAPSHOT_FIGURES as readonly string[]).includes(k)), "supersedes.figures must state at least one figure of the latest row, to prove which row is meant");
  } else if (o.op === "add_partner") {
    need(typeof o.company === "string" && /^[a-z][a-z0-9-]*$/.test(o.company), "company must be the partner's slug");
    need((PARTNER_ROLES as readonly unknown[]).includes(o.role), `role must be one of ${PARTNER_ROLES.join(", ")}`);
    need(typeof o.source_url === "string" && /^https:\/\/\S+$/.test(o.source_url), "source_url must be the https address of a page on file that states the partnership");
  } else if (o.op === "add_milestone") {
    const today = new Date().toISOString().slice(0, 10);
    need(typeof o.event_date === "string" && ISO.test(o.event_date) && o.event_date <= today, "event_date must be YYYY-MM-DD and not in the future");
    need(typeof o.headline === "string" && o.headline.trim().length >= 12 && o.headline.trim().length <= 140, "headline must be 12 to 140 characters");
    need(typeof o.body === "string" && o.body.trim().length >= 40 && o.body.trim().length <= 700, "body must be 40 to 700 characters");
    const tags = Array.isArray(o.tags) ? (o.tags as unknown[]) : [];
    need(tags.length >= 1 && tags.length <= 3 && tags.every((t) => (MILESTONE_TAG_VALUES as readonly unknown[]).includes(t)) && new Set(tags).size === tags.length, `tags must be one to three of ${MILESTONE_TAG_VALUES.join(", ")}`);
    const src = (o.source ?? {}) as Record<string, unknown>;
    need(typeof src.url === "string" && /^https:\/\/\S+$/.test(src.url), "source.url must be an https address");
    need(text(src.publisher, 2) && text(src.title, 5), "source.publisher and source.title are required");
    need(typeof src.published === "string" && ISO.test(src.published), "source.published must be YYYY-MM-DD");
    // A report cannot predate what it reports by more than a day (time zones).
    need(typeof src.published !== "string" || typeof o.event_date !== "string" || src.published >= shiftDay(o.event_date, -1), "the source is dated before the event it is cited for");
  } else if (o.op === "set_source_title") {
    need(typeof o.url === "string" && /^https:\/\/\S+$/.test(o.url), "url must be the source's https address, exactly as it is on file");
    need(text(o.expect_title, 5), "expect_title must be the whole title now on file");
    const next = typeof o.new_title === "string" ? o.new_title : "";
    need(next.trim() === next && next.length >= 8 && next.length <= 300, "new_title must be 8 to 300 characters with no space at either end");
    need(next !== o.expect_title, "new_title is the same as the title on file");
    // The thing this fix exists to remove.
    need(!/\b\d{4}-\d{2}-\d{2}\b/.test(next), "new_title holds a date in database form; a title is the page's own headline");
    need(!/[\u0000-\u001f]/.test(next), "new_title holds a line break or control character");
  } else if (o.op === "city_open_since_launch") {
    need(typeof o.city === "string" && o.city.trim() === o.city && o.city.length >= 2 && o.city.length <= 60, "city must be the city's name as it is on file");
    need(typeof o.expect_open_month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(o.expect_open_month), "expect_open_month must be YYYY-MM, the month of the open date now on file");
    need(typeof o.source_url === "string" && /^https:\/\/\S+$/.test(o.source_url), "source_url must be the https address of a page already on file as a source");
    // The fix takes its date from the row. A date typed into the file would be ignored, so it is refused.
    need(!("new_date" in o) && !("public_access_date" in o) && !("launch_date" in o), "this fix carries no date of its own; the open date is set to the launch date on file");
  } else if (o.op === "set_program_name") {
    need(text(o.expect_name, 2), "expect_name must be the whole name now on file");
    const next = typeof o.new_name === "string" ? o.new_name : "";
    need(next.trim() === next && next.length >= 2 && next.length <= 40, "new_name must be 2 to 40 characters with no space at either end");
    need(next !== o.expect_name, "new_name is the same as the name on file");
    need(!/[\u0000-\u001f<>]/.test(next), "new_name holds a line break, a control character or an angle bracket");
  } else if (o.op === "complete_mention_quote") {
    need(text(o.quote_ends_with, 40), "quote_ends_with must be the last 40 or more characters of the quote as it is stored");
    need(typeof o.quote_ends_with !== "string" || !/[%_\\]/.test(o.quote_ends_with), "quote_ends_with cannot contain %, _ or a backslash");
  } else if (o.op !== "approve_proposal") {
    p.push(`unknown op ${JSON.stringify(o.op)}`);
  }
  for (const k of ["new_note", "new_summary", "headline", "body", "new_title"]) {
    const v = o[k];
    if (typeof v === "string") {
      need(!v.includes("\u2014"), `${k} has an em dash`);
      need(!/\b(TODO|before publishing|dry run|this batch|proposed earlier)\b/i.test(v), `${k} reads as a note to the reviewer, not to a reader`);
    }
  }
  return p;
}

function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function fileProblems(file: unknown): string[] {
  const o = (file ?? {}) as Record<string, unknown>;
  const p: string[] = [];
  if (typeof o.approved_by_owner_on !== "string" || !ISO.test(o.approved_by_owner_on)) p.push("approved_by_owner_on must be the date of the owner's yes, YYYY-MM-DD");
  if (!text(o.note, 20)) p.push("note is required");
  if (!Array.isArray(o.fixes) || o.fixes.length === 0) return [...p, "fixes must be a non-empty list"];
  o.fixes.forEach((f, i) => fixProblems(f).forEach((m) => p.push(`fix ${i + 1}: ${m}`)));
  return p;
}

export type TextDecision = { action: "write"; before: string } | { action: "already" } | { action: "refuse"; reason: string };

// What to do with one text field, given the rows that matched.
export function decideText(rows: readonly { current: string | null }[], expectContains: string, next: string): TextDecision {
  if (rows.length === 0) return { action: "refuse", reason: "no row matches" };
  if (rows.length > 1) return { action: "refuse", reason: `${rows.length} rows match; a fix must name exactly one` };
  const current = rows[0].current ?? "";
  if (current === next) return { action: "already" };
  if (!current.includes(expectContains)) return { action: "refuse", reason: "the row no longer holds the expected text; someone has edited it since this fix was written" };
  return { action: "write", before: current };
}

// What to do with a source's title, given every source row at that address.
// The same page can be on file more than once (two scripts each filed it),
// so every row is considered: each must hold the expected title or already
// hold the new one. Anything else means someone has titled it since, and
// nothing is written.
export type TitleDecision = { action: "write"; ids: string[] } | { action: "already" } | { action: "refuse"; reason: string };

export function decideSourceTitle(rows: readonly { id: string; title: string | null }[], expectTitle: string, next: string): TitleDecision {
  if (rows.length === 0) return { action: "refuse", reason: "no source on file has this address" };
  const other = rows.find((r) => r.title !== expectTitle && r.title !== next);
  if (other) return { action: "refuse", reason: `the source is titled "${other.title ?? ""}", not the title this fix expects; someone has edited it since` };
  const ids = rows.filter((r) => r.title === expectTitle).map((r) => r.id);
  return ids.length === 0 ? { action: "already" } : { action: "write", ids };
}

// A program's display name: write only while the row still holds the name the
// fix expects. Already there is not an error; any other name is a refusal.
export type NameDecision = { action: "write" } | { action: "already" } | { action: "refuse"; reason: string };
export function decideProgramName(current: string | null | undefined, expectName: string, next: string): NameDecision {
  if (current === next) return { action: "already" };
  if (current !== expectName) return { action: "refuse", reason: `the program is named "${current ?? ""}", not the name this fix expects; someone has edited it since` };
  return { action: "write" };
}

// --- completing a quote that was cut at a line break ------------------------
//
// Before lane 15 the model read line-wrapped filings one line at a time, and
// some approved quotes stop mid-sentence ("...vehicles as of September 30,").
// A re-read never touches a quote a person approved or a figure rests on.
// This finishes such a quote from the stored document itself: the same
// start, continued to the end of its sentence, in the document's own words.
// Nobody types the new text, so it cannot drift from the source, and it is
// verified against the stored lines like any other quote.

const collapse = (t: string) => t.replace(/\s+/g, " ").trim();
const SENTENCE_END = /[.!?\u3002]["'\u201d\u2019)\]]*(?=\s|$)/g;
const MAX_ADDED = 600;
const ABBREVIATION = /(?:\b(?:[A-Za-z]\.)+[A-Za-z]|\b(?:Inc|Corp|Co|Ltd|St|No|vs|approx|est|Mr|Ms|Dr))$/;

export type Completion = { ok: true; quote: string } | { ok: false; reason: string };

// lines: the document's stored passages, in order, as plain text.
export function completeQuote(current: string, lines: readonly string[], maxSpan: number): Completion {
  const want = collapse(current);
  if (want.length < 30) return { ok: false, reason: "the stored quote is too short to locate safely" };
  const hits: string[] = [];
  let problem: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const firstLine = collapse(lines[i]).length;
    const window = collapse(lines.slice(i, Math.min(lines.length, i + maxSpan)).join(" "));
    // Every place the quote starts within this line, not only the first:
    // the same words can open two sentences of one paragraph.
    for (let start = window.indexOf(want); start >= 0 && start < firstLine; start = window.indexOf(want, start + 1)) {
      const tail = window.slice(start + want.length);
      // Already ends a sentence? Then there is nothing to complete.
      if (/[.!?\u3002]["'\u201d\u2019)\]]*$/.test(want) && (tail === "" || /^\s/.test(tail))) return { ok: false, reason: "the quote already ends a sentence" };
      SENTENCE_END.lastIndex = 0;
      let end = SENTENCE_END.exec(tail);
      // A full stop that closes an abbreviation ("U.S.", "Inc.") is not the end.
      while (end && end[0].startsWith(".") && ABBREVIATION.test(tail.slice(0, end.index))) end = SENTENCE_END.exec(tail);
      if (!end) {
        problem = "no end of sentence within the lines a quote may span";
        continue;
      }
      const added = tail.slice(0, end.index + end[0].length);
      if (added.length > MAX_ADDED) {
        problem = "the rest of the sentence is too long to add safely";
        continue;
      }
      hits.push(want + added);
    }
  }
  // One place could not be completed: refuse outright, since that place may
  // be the one the quote came from.
  if (problem) return { ok: false, reason: problem };
  const distinct = [...new Set(hits)];
  if (distinct.length === 0) return { ok: false, reason: "the stored quote was not found in the stored document" };
  if (distinct.length > 1) return { ok: false, reason: "the stored quote appears in more than one place with different endings" };
  return { ok: true, quote: distinct[0] };
}

export function describeFix(f: FixOp): string {
  if (f.op === "set_metric_source") return `${f.program}: ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of} cites the ${f.filing.company} ${f.filing.event_type} of ${f.filing.fiscal_period} in place of ${f.expect_source_host}`;
  if (f.op === "withdraw_earnings_figure") return `${f.program}: withdraw ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of} (${f.quotes === "reject" ? "its quotes are rejected" : "its quotes stay"})`;
  if (f.op === "review_mention") return `quote ${f.mention}: ${f.decision === "reject" ? "reject" : "approve the quote"} ("${f.quote_starts_with.slice(0, 50)}")`;
  if (f.op === "set_source_title") return `source ${f.url}: title "${f.expect_title}" becomes "${f.new_title}"`;
  if (f.op === "set_program_name") return `${f.program}: shown as "${f.new_name}" in place of "${f.expect_name}"`;
  if (f.op === "set_program_summary") return `${f.program}: summary`;
  if (f.op === "add_snapshot") {
    const stated = SNAPSHOT_FIGURES.filter((k) => f.figures[k] !== null).map((k) => `${k} ${f.figures[k]}`);
    const blank = SNAPSHOT_FIGURES.filter((k) => f.figures[k] === null && k in f.supersedes.figures && f.supersedes.figures[k] !== null);
    return `${f.program}: new snapshot ${f.snapshot_date} (${stated.join(", ")}${blank.length ? `; no longer stated: ${blank.join(", ")}` : ""})`;
  }
  if (f.op === "add_partner") return `${f.program}: partner ${f.company} (${f.role})`;
  if (f.op === "city_open_since_launch") return `${f.program}: ${f.city} open to everyone since its launch (open date in ${f.expect_open_month} replaced by the launch date on file)`;
  if (f.op === "add_milestone") return `${f.program}: milestone ${f.event_date} "${f.headline}"`;
  if (f.op === "complete_mention_quote") return `${f.program}: complete the quote ending "${f.quote_ends_with.slice(-40)}"`;
  return `${f.program}: ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of}${f.op === "approve_proposal" ? " (approve proposal)" : " (note)"}`;
}

// A run fails if any operation was refused: a fix that did not apply is a
// fact the owner was told would change and did not.
export function fixRunFailed(refused: number): boolean {
  return refused > 0;
}

// --- add_snapshot: decide, purely --------------------------------------------

export interface SnapshotOnFile extends Record<SnapshotFigure, number | null> {
  snapshot_date: string;
}

export type SnapshotDecision = { action: "insert" } | { action: "already" } | { action: "refuse"; reason: string };

// Never an update and never a delete. The new row goes in only when the
// latest row on file is the one the fix names, with the figures it names.
export function decideSnapshot(f: AddSnapshotOp, onFile: readonly SnapshotOnFile[]): SnapshotDecision {
  const same = onFile.find((r) => r.snapshot_date === f.snapshot_date);
  if (same) {
    const identical = SNAPSHOT_FIGURES.every((k) => same[k] === f.figures[k]);
    return identical ? { action: "already" } : { action: "refuse", reason: `a snapshot dated ${f.snapshot_date} is on file with different figures; this route never edits a row` };
  }
  const latest = [...onFile].sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date))[0];
  if (!latest) return { action: "refuse", reason: "no snapshot is on file for this program, so there is nothing to supersede" };
  if (latest.snapshot_date !== f.supersedes.snapshot_date) return { action: "refuse", reason: `the latest snapshot on file is dated ${latest.snapshot_date}, not ${f.supersedes.snapshot_date}` };
  for (const k of Object.keys(f.supersedes.figures) as SnapshotFigure[]) {
    if (latest[k] !== f.supersedes.figures[k]) return { action: "refuse", reason: `the latest snapshot's ${k} is ${latest[k]}, not ${f.supersedes.figures[k]}` };
  }
  return { action: "insert" };
}

// --- add_milestone: decide, purely -------------------------------------------

export interface MilestoneOnFile {
  event_date: string;
  headline: string;
}

const sameHeadline = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

// Never an update and never a delete. A milestone with this date and this
// headline already on file for the company means the fix has run; a
// different headline on the same date is a different event and goes in.
export function decideMilestone(f: AddMilestoneOp, onFile: readonly MilestoneOnFile[]): { action: "insert" } | { action: "already" } {
  return onFile.some((m) => m.event_date === f.event_date && sameHeadline(m.headline, f.headline)) ? { action: "already" } : { action: "insert" };
}
