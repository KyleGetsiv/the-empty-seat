// Lane 10 part 3: when a refresh proposal may be published by rule.
// Plan: plans/lane-10-auto-review.md (acceptance test 8). No database.
// Run: npx tsx scripts/test-refresh-auto-apply.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { autoApplyOn, datesInQuote, decideAutoApply, passageAround, primaryFromCandidate, sourceIsOperatorsOwn } from "@/lib/refresh/auto-apply";
import { undoAutoApplied } from "@/lib/auto-published";
import type { Candidate } from "@/lib/refresh/propose";
import type { SecondFigure } from "@/lib/extraction/second-reader";

let failures = 0;
const queue: Promise<void>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  queue.push(
    (async () => {
      try {
        await fn();
        console.log(`ok    ${name}`);
      } catch (err) {
        failures++;
        console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
      }
    })(),
  );
}

const QUOTE = "As of October 31, 2026, the Company operated a fleet of more than 2,300 Robotaxis in commercial service.";
const cand = (over: Partial<Candidate> = {}): Candidate => ({
  program: "weride",
  measure: "fleet_size",
  value: 2300,
  unit: "vehicles",
  bound: "at_least",
  as_of: "2026-10-31",
  tier: "company_disclosed",
  attribution: "company",
  url: "https://ir.weride.ai/news/q3-2026-results",
  publisher: "WeRide",
  published: "2026-11-20",
  quote: QUOTE,
  ...over,
});
const fig = (over: Partial<SecondFigure> = {}): SecondFigure => ({ subject_company_slug: "weride", metric: "fleet_size", value: 2300, unit: "vehicles", period: null, scope: "operator", coverage: "whole_service", achieved: true, ...over }) as SecondFigure;
const decide = (over: Partial<Parameters<typeof decideAutoApply>[0]> = {}) =>
  decideAutoApply({ candidate: cand(), companySlug: "weride", standing: "new", second: [fig({ period: "as of October 31, 2026" })], published: [], rejectedBefore: false, ...over });

test("the switch is on only when AUTO_APPLY_REFRESH is exactly 'on'", () => {
  assert.equal(autoApplyOn({ AUTO_APPLY_REFRESH: "on" }), true);
  for (const v of [undefined, "", "true", "ON", "1"]) assert.equal(autoApplyOn({ AUTO_APPLY_REFRESH: v }), false, String(v));
});

test("a new company figure the second model reads the same way is applied", () => {
  assert.deepEqual(decide(), { apply: true, reasons: [] });
});

test("a press, community or regulator figure always waits, even with agreement", () => {
  for (const tier of ["press_reported", "community_tracked", "regulatory"]) {
    const d = decide({ candidate: cand({ tier }) });
    assert.equal(d.apply, false, tier);
    assert.ok(d.reasons.includes("tier_requires_review"), tier);
  }
});

test("a figure that disagrees with a published one always waits", () => {
  const d = decide({ standing: "conflict" });
  assert.deepEqual([d.apply, d.reasons.includes("conflicts_with_published")], [false, true]);
});

test("a converted figure always waits: the second model reads the stated unit, not the converted one", () => {
  const d = decide({ candidate: cand({ measure: "driverless_miles", value: 242334690, unit: "miles", stated_value: 390000000, stated_unit: "km", conversion: "390,000,000 km x 0.621371" }) });
  assert.deepEqual([d.apply, d.reasons.includes("converted_figure")], [false, true]);
});

test("no second reading, a failed one, or a different reading: it waits", () => {
  assert.deepEqual(decide({ second: null }), { apply: false, reasons: ["no_second_reading"] });
  assert.equal(decide({ second: null, secondFailed: true }).apply, false);
  assert.equal(decide({ second: [] }).apply, false, "the second model found no such figure");
  assert.equal(decide({ second: [fig({ value: 4100 })] }).apply, false, "a different value");
  assert.equal(decide({ second: [fig({ subject_company_slug: "pony-ai" })] }).apply, false, "another operator");
  assert.equal(decide({ second: [fig({ coverage: "part" })] }).apply, false, "part of the service");
  assert.equal(decide({ second: [fig({ achieved: false })] }).apply, false, "a target");
});

test("the wording guards of the earnings gate apply here too", () => {
  // A fleet that does not say robotaxis in service; a footprint of cities.
  const fleet = cand({ quote: "The Company has more than 2,300 autonomous vehicles of all kinds across its product lines." });
  assert.equal(decide({ candidate: fleet }).apply, false);
  const cities = cand({ measure: "cities_live", value: 30, unit: "cities", quote: "Our footprint has reached 30 cities around the world as of the end of the quarter." });
  assert.equal(decide({ candidate: cities, second: [fig({ metric: "cities_count", value: 30, unit: "cities" })] }).apply, false);
});

test("the candidate's date must agree with the passage: with the quote's own date, and with the period the second model reads", () => {
  // The quote says October 31; the candidate is dated December 22.
  const wrongDate = decide({ candidate: cand({ as_of: "2026-12-22" }) });
  assert.equal(wrongDate.apply, false);
  assert.ok(wrongDate.reasons.includes("quote_states_another_date"));
  // No date in the quote, but the second model reads another period.
  const noDate = cand({ quote: "The Company operated a fleet of more than 2,300 Robotaxis in commercial service.", as_of: "2026-12-22" });
  const other = decide({ candidate: noDate, second: [fig({ period: "as of October 31, 2026" })] });
  assert.deepEqual([other.apply, other.reasons.includes("as_of_mismatch")], [false, true]);
  assert.equal(decide({ candidate: noDate, second: [fig({ period: "December 2026" })] }).apply, true);
  assert.equal(decide({ candidate: noDate, second: [fig({ period: null })] }).apply, true, "a second reading with no period is not a disagreement");
  assert.deepEqual(datesInQuote("As of October 31, 2026 and since April 1st 2025; filed 2026-11-20."), ["2026-10-31", "2025-04-01", "2026-11-20"]);
});

test("a figure the owner rejected before, in either queue, waits; so does any figure when that history cannot be read", () => {
  assert.deepEqual(decide({ rejectedBefore: true }), { apply: false, reasons: ["rejected_before"] });
  assert.deepEqual(decide({ rejectedBefore: null }), { apply: false, reasons: ["rejection_history_unavailable"] });
  const src = readFileSync("scripts/propose-refresh.ts", "utf8");
  assert.match(src, /wasRejected\(rejectedMentions, companyId/);
  assert.match(src, /rejectedMentions === null \|\| rejectedProposals === null\s*\? null/);
  assert.ok(src.indexOf("rejectedBefore:") < src.indexOf('client.rpc("approve_proposed_metric"'));
});

test("the source must be the operator's own page or filing, whatever tier the candidate claims", () => {
  for (const url of [
    "https://finviz.com/news/425691/weride-q3", // a third party's copy of the release
    "https://investor.uber.com/news/uber-and-weride", // a partner's release
    "https://techcrunch.com/2026/11/20/weride", // press mislabeled as company
    "https://weride.ai.example.com/release", // a look-alike host
    "http://ir.weride.ai/release", // not https
    "https://www.sec.gov/Archives/edgar/data/1969302/000110465926129308/x.htm", // Pony AI's filing, not WeRide's
    "not a url",
  ]) {
    const d = decide({ candidate: cand({ url }) });
    assert.equal(d.apply, false, url);
    assert.ok(d.reasons.includes("source_not_the_operators_own"), url);
  }
  assert.equal(decide({ candidate: cand({ url: "https://www.sec.gov/Archives/edgar/data/1867729/000110465926059704/ex99-1.htm" }) }).apply, true);
  assert.equal(decide({ candidate: cand({ url: "https://www.sec.gov/Archives/edgar/data/0001867729/000110465926059704/ex99-1.htm" }) }).apply, true, "a zero-padded filer number");
  // An owner's page counts for the operator it owns; a stranger's does not.
  assert.equal(sourceIsOperatorsOwn("https://abc.xyz/investor/news/2026/q3", "waymo"), true);
  assert.equal(sourceIsOperatorsOwn("https://waymo.com/blog/2026/12/2026-year-in-review/", "waymo"), true);
  assert.equal(sourceIsOperatorsOwn("https://waymo.com/blog/x", "zoox"), false);
  assert.equal(sourceIsOperatorsOwn("https://example.com/x", "an-operator-not-in-the-table"), false);
});

test("the candidate is read as the operator's own achieved total", () => {
  const p = primaryFromCandidate(cand(), "weride");
  assert.deepEqual([p.subject_company_slug, p.metric, p.value, p.scope, p.coverage, p.achieved, p.confidence], ["weride", "fleet_size", 2300, "operator", "whole_service", true, "high"]);
});

test("the passage is the quote's paragraph with its neighbors; null when the quote is not in the page", () => {
  const html = `<html><body><p>First paragraph about revenue, long enough to stand alone as a paragraph.</p><p>${QUOTE}</p><p>Third paragraph about margins, long enough to stand alone as well.</p><p>Fourth.</p></body></html>`;
  const passage = passageAround(html, QUOTE);
  assert.ok(passage && passage.includes(QUOTE) && passage.includes("First paragraph") && passage.includes("Third paragraph"));
  assert.equal(passageAround(html, "A sentence that is nowhere in this page at all, not even close."), null);
});

// A tiny stand-in for the database: enough for undoAutoApplied.
function fakeDb(state: { proposal: Record<string, unknown> | null; cited: boolean; metrics: Set<string> }) {
  const calls: string[] = [];
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {};
      let op = "select";
      let patch: Record<string, unknown> = {};
      const filters: Record<string, unknown> = {};
      const api = {
        select: () => api,
        update: (p: Record<string, unknown>) => ((op = "update"), (patch = p), api),
        delete: () => ((op = "delete"), api),
        eq: (k: string, v: unknown) => ((filters[k] = v), api),
        in: () => api,
        limit: () => api,
        maybeSingle: async () => ({ data: table === "proposed_changes" ? state.proposal : null, error: null }),
        then: (resolve: (v: unknown) => void) => {
          calls.push(`${table}.${op}`);
          if (table === "waymo_mentions") return resolve({ data: state.cited ? [{ id: "m" }] : [], error: null });
          if (table === "proposed_changes" && op === "update") {
            if (state.proposal && state.proposal.status === filters.status && state.proposal.gate_decision === filters.gate_decision) {
              Object.assign(state.proposal, patch);
              return resolve({ data: [{ id: state.proposal.id }], error: null });
            }
            return resolve({ data: [], error: null });
          }
          if (table === "disclosed_metrics" && op === "delete") {
            state.metrics.delete(String(filters.id));
            return resolve({ data: null, error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      void q;
      return api;
    },
  };
  return { db: db as never, calls };
}

test("undo removes the figure the rule created and rejects the proposal, once", async () => {
  const state = { proposal: { id: "p1", status: "auto_applied", gate_decision: "publish", operation: "insert", applied_record_id: "d1" } as Record<string, unknown>, cited: false, metrics: new Set(["d1", "d2"]) };
  const { db } = fakeDb(state);
  assert.equal(await undoAutoApplied(db, "p1"), "undone");
  assert.equal(state.proposal.status, "rejected");
  assert.deepEqual([...state.metrics], ["d2"]);
  assert.equal(await undoAutoApplied(db, "p1"), "not_auto_applied", "a second click does nothing");
});

test("undo leaves a figure an approved statement also supports, and anything the rule did not publish", async () => {
  const cited = { proposal: { id: "p1", status: "auto_applied", gate_decision: "publish", operation: "insert", applied_record_id: "d1" } as Record<string, unknown>, cited: true, metrics: new Set(["d1"]) };
  assert.equal(await undoAutoApplied(fakeDb(cited).db, "p1"), "figure_in_use");
  assert.deepEqual([cited.proposal.status, [...cited.metrics]], ["auto_applied", ["d1"]]);
  for (const proposal of [
    null,
    { id: "p", status: "approved", gate_decision: "inbox", operation: "insert", applied_record_id: "d1" }, // the owner approved it by hand
    { id: "p", status: "pending", gate_decision: "publish", operation: "insert", applied_record_id: "d1" }, // marked, never published
    { id: "p", status: "rejected", gate_decision: "publish", operation: "insert", applied_record_id: "d1" }, // already undone
    { id: "p", status: "auto_applied", gate_decision: "publish", operation: "update", applied_record_id: "d1" },
  ]) {
    const s = { proposal: proposal as Record<string, unknown> | null, cited: false, metrics: new Set(["d1"]) };
    assert.equal(await undoAutoApplied(fakeDb(s).db, "p"), "not_auto_applied");
    assert.deepEqual([...s.metrics], ["d1"]);
  }
});

test("undo removes the figure before it settles the proposal, so a failure in between can be retried", async () => {
  const state = { proposal: { id: "p1", status: "auto_applied", gate_decision: "publish", operation: "insert", applied_record_id: "d1" } as Record<string, unknown>, cited: false, metrics: new Set(["d1"]) };
  const { db, calls } = fakeDb(state);
  await undoAutoApplied(db, "p1");
  assert.ok(calls.indexOf("disclosed_metrics.delete") >= 0 && calls.indexOf("disclosed_metrics.delete") < calls.indexOf("proposed_changes.update"));
  // The figure is already gone and the proposal was left unsettled: a second
  // press finishes the job.
  const half = { proposal: { id: "p1", status: "auto_applied", gate_decision: "publish", operation: "insert", applied_record_id: "d1" } as Record<string, unknown>, cited: false, metrics: new Set<string>() };
  assert.equal(await undoAutoApplied(fakeDb(half).db, "p1"), "undone");
  assert.equal(half.proposal.status, "rejected");
});

test("a figure published by rule is listed and can be undone even if the run stopped before renaming its status", async () => {
  const state = { proposal: { id: "p1", status: "approved", gate_decision: "publish", operation: "insert", applied_record_id: "d1" } as Record<string, unknown>, cited: false, metrics: new Set(["d1"]) };
  assert.equal(await undoAutoApplied(fakeDb(state).db, "p1"), "undone");
  assert.deepEqual([state.proposal.status, state.metrics.size], ["rejected", 0]);
  const lib = readFileSync("lib/auto-published.ts", "utf8");
  assert.match(lib, /\.eq\("gate_decision", "publish"\)\s*\.in\("status", \[\.\.\.RULE_PUBLISHED_STATUSES\]\)/);
  // The mark is set on the pending row before the approve call, and the
  // rejection history is paged to its end.
  const src = readFileSync("scripts/propose-refresh.ts", "utf8");
  assert.ok(src.indexOf('update({ gate_decision: "publish", gate_reasons: [] }).eq("id", written.data.id).eq("status", "pending")') < src.indexOf('client.rpc("approve_proposed_metric"'));
  assert.ok(src.indexOf('update({ gate_decision: "publish"') > 0);
  assert.match(src, /if \(data\.length < PAGE\) return all;/);
  assert.equal(src.split(".range(from, to)").length - 1, 2);
});

test("the proposer applies only through the owner's approve function, never in a dry run, and counts rule-published figures as decided", () => {
  const src = readFileSync("scripts/propose-refresh.ts", "utf8");
  assert.match(src, /const autoApply = autoApplyOn\(\) && !dryRun;/);
  assert.match(src, /client\.rpc\("approve_proposed_metric"/);
  assert.doesNotMatch(src, /from\("disclosed_metrics"\)\s*\.(insert|upsert|update)/);
  assert.match(src, /\["approved", "rejected", "auto_applied"\]/);
});

Promise.all(queue).then(() => {
  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall refresh auto-apply tests passed");
});
