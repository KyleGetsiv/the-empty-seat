// lib/refresh/auto-apply.ts
// Lane 10, part 3: may a verified refresh proposal be published without the
// owner's click? Spec: plans/lane-10-auto-review.md.
//
// The same rule the earnings figures follow (lib/extraction/agree.ts):
// the company's own figure, a second model that reads the
// same quantity and value out of the passage, a verified quote, and the
// wording guards. On top of that, a refresh proposal is applied by rule only
// when it is a new figure. One that disagrees with a published figure, was
// converted from another unit, or comes from the press always waits.

import { gateFigure, type GateReason, type PrimaryFigure } from "@/lib/extraction/agree";
import type { SecondFigure } from "@/lib/extraction/second-reader";
import { findQuote, passagesFromHtml } from "@/lib/extraction/text";
import { METRIC_FOR_MEASURE } from "@/lib/scoreboard-data";
import type { Measure } from "@/lib/scoreboard";
import type { Candidate } from "@/lib/refresh/propose";

// AUTO_APPLY_REFRESH=on publishes an agreed refresh figure without a click.
// Anything else, including unset, leaves every proposal in the inbox.
export function autoApplyOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTO_APPLY_REFRESH === "on";
}

export type AutoApplyReason =
  | GateReason
  | "tier_requires_review"
  | "conflicts_with_published"
  | "converted_figure"
  | "no_second_reading"
  | "passage_not_found"
  | "quote_states_another_date"
  | "rejected_before"
  | "rejection_history_unavailable"
  | "source_not_the_operators_own"
  | "partial_figure";

// The candidate as the gate reads a figure. A candidate is researched as an
// operator's own total that has already happened; the second model has to
// read the passage the same way or the gate holds it.
export function primaryFromCandidate(c: Candidate, companySlug: string): PrimaryFigure {
  return {
    subject_company_slug: companySlug,
    metric: METRIC_FOR_MEASURE[c.measure as Measure],
    value: c.value,
    unit: c.unit,
    // The candidate's own date, so the gate compares it with the period the
    // second model reads from the passage: a candidate dated December 22
    // whose passage says October 31 is a disagreement and waits (Codex
    // review, pull request 75).
    period: c.as_of,
    scope: "operator",
    coverage: "whole_service",
    achieved: true,
    confidence: "high",
    quote: c.quote,
  };
}

// The text the second model reads: the paragraphs the quote sits in, with
// one paragraph of context either side. null when the quote cannot be
// located in the page's paragraphs (it is then not applied by rule).
export function passageAround(html: string, quote: string): string | null {
  const passages = passagesFromHtml(html);
  const hit = findQuote(quote, "", passages);
  if (!hit) return null;
  const first = hit.text.slice(0, 60);
  const at = passages.findIndex((p) => p.text.includes(first) || hit.text.startsWith(p.text));
  if (at < 0) return hit.text;
  const from = Math.max(0, at - 1);
  const to = Math.min(passages.length, at + 3);
  const around = passages.slice(from, to).map((p) => p.text).join("\n\n");
  return around.includes(hit.text.slice(0, 40)) ? around : `${around}\n\n${hit.text}`;
}

// Whose page is it? A candidate's tier is a researcher's label. Before a
// figure is published by rule as the operator's own, the source itself has
// to be the operator's or its owner's: their own site, or their own filing
// on the SEC's site. A partner's release about the operator (Uber on
// Waymo), a news site, or a third party's copy of a release (Finviz) is
// not, and waits for a person (Codex review, pull request 75).
const OWN_HOSTS: Record<string, readonly string[]> = {
  waymo: ["waymo.com", "abc.xyz"],
  tesla: ["tesla.com"],
  zoox: ["zoox.com", "aboutamazon.com"],
  "baidu-apollo": ["baidu.com"],
  "pony-ai": ["pony.ai"],
  weride: ["weride.ai"],
};
// SEC filer numbers of the operator or its owner.
const OWN_CIK: Record<string, string> = { waymo: "1652044", tesla: "1318605", zoox: "1018724", "baidu-apollo": "1329099", "pony-ai": "1969302", weride: "1867729" };

export function sourceIsOperatorsOwn(url: string, companySlug: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if ((OWN_HOSTS[companySlug] ?? []).some((h) => host === h || host.endsWith(`.${h}`))) return true;
  if (host === "www.sec.gov" || host === "sec.gov") {
    const cik = OWN_CIK[companySlug];
    const m = u.pathname.match(/^\/Archives\/edgar\/data\/0*(\d+)\//);
    return !!cik && !!m && m[1] === cik;
  }
  return false;
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// Every full date the quote itself states, as ISO dates.
export function datesInQuote(quote: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`\\b(${MONTH_NAMES.join("|")})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:19|20)\\d{2})\\b`, "gi");
  for (const m of quote.matchAll(re)) {
    const month = MONTH_NAMES.indexOf(m[1].toLowerCase()) + 1;
    out.push(`${m[3]}-${String(month).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`);
  }
  for (const m of quote.matchAll(/\b((?:19|20)\d{2})-(0[1-9]|1[0-2])-(\d{2})\b/g)) out.push(m[0]);
  return out;
}

export interface AutoApplyInput {
  candidate: Candidate;
  companySlug: string;
  // How the candidate stands against the published figure for the same
  // company, measure and date.
  standing: "new" | "conflict";
  // The second model's figures for the passage; null when it was not asked.
  second: readonly SecondFigure[] | null;
  secondFailed?: boolean;
  // Published figures for the same company and measure, any date.
  published: readonly { value: number; asOf: string }[];
  // Has the owner rejected this operator, quantity and value before, in the
  // earnings queue or the proposal inbox, under any date? null: the history
  // could not be read, which holds the figure.
  rejectedBefore: boolean | null;
}

export function decideAutoApply(input: AutoApplyInput): { apply: boolean; reasons: AutoApplyReason[] } {
  const c = input.candidate;
  const reasons: AutoApplyReason[] = [];
  // Company-disclosed only. A regulator figure reaches the site through a
  // parser that reads the regulator's own file, not through a researched
  // quote, and the publish gate sends any other tier to review.
  if (c.tier !== "company_disclosed") reasons.push("tier_requires_review");
  // One city or one vehicle type is not the measure. It publishes only on
  // the owner's approval, whatever else agrees (plans/lane-33).
  if (c.partial !== undefined) reasons.push("partial_figure");
  if (input.standing !== "new") reasons.push("conflicts_with_published");
  if (c.conversion !== undefined || c.stated_value !== undefined) reasons.push("converted_figure");
  if (!sourceIsOperatorsOwn(c.url, input.companySlug)) reasons.push("source_not_the_operators_own");
  if (input.second === null && !input.secondFailed) reasons.push("no_second_reading");
  // The owner's earlier no stands, whichever queue it was given in.
  if (input.rejectedBefore === null) reasons.push("rejection_history_unavailable");
  else if (input.rejectedBefore) reasons.push("rejected_before");
  // A quote that states a date other than the candidate's: either could be
  // the date the figure holds at, so a person decides.
  const stated = datesInQuote(c.quote);
  if (stated.length > 0 && !stated.includes(c.as_of.slice(0, 10))) reasons.push("quote_states_another_date");
  if (reasons.length > 0) return { apply: false, reasons };

  const primary = primaryFromCandidate(c, input.companySlug);
  const gate = gateFigure({
    primary,
    second: input.second,
    secondFailed: input.secondFailed,
    quoteVerified: true,
    tier: "company_disclosed",
    asOf: c.as_of,
    published: input.published.map((p) => ({ value: p.value, unit: c.unit, asOf: p.asOf })),
  });
  if (gate.decision === "publish") return { apply: true, reasons: [] };
  return { apply: false, reasons: gate.reasons.length > 0 ? gate.reasons : ["already_published" as GateReason] };
}
