// scripts/test-refresh-propose.ts
// Offline tests for the data-refresh proposer (plans/lane-6-data-refresh.md).
// No network and no database: the rules in lib/refresh/propose.ts, plus
// checks on what scripts/propose-refresh.ts is allowed to write.
// Run with: npx tsx scripts/test-refresh-propose.ts

import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import {
  alreadyDecided, againstPublished, agentToken, buildProposal, publicNoteProblems, describePage, fetchPageOnce, isRedirect, nextHop, shouldRetry, type PageResult, figureKey, notesFor, quoteInPage, robotsAllows, runFailed, summarize, type Candidate } from "@/lib/refresh/propose";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const script = readFileSync("scripts/propose-refresh.ts", "utf8");
const TODAY = "2026-12-22";
const cand = (over: Partial<Candidate> = {}): Candidate => ({
  program: "pony-ai",
  measure: "fleet_size",
  value: 2768,
  unit: "vehicles",
  bound: "exact_as_stated",
  as_of: "2026-09-30",
  tier: "company_disclosed",
  attribution: "company",
  url: "https://example.com/filing.htm",
  publisher: "Example Co (Form 6-K)",
  published: "2026-11-18",
  quote: "Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026.",
  notes: "",
  ...over,
});

// --- robots.txt -------------------------------------------------------------

const ROBOTS = `
# comment
User-agent: *
Disallow: /private/
Allow: /private/press/
Disallow: /*.pdf$

User-agent: BadBot
Disallow: /

User-agent: TheEmptySeat
User-agent: OtherBot
Disallow: /news/
`;

test("robots: no rule means allowed; an empty file allows everything", () => {
  assert.equal(robotsAllows(ROBOTS, "/blog/post", "SomeAgent"), true);
  assert.equal(robotsAllows("", "/anything", "TheEmptySeat"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow:\n", "/anything", "TheEmptySeat"), true);
});

test("robots: the longest matching rule wins, so a narrower Allow beats a broader Disallow", () => {
  assert.equal(robotsAllows(ROBOTS, "/private/x", "SomeAgent"), false);
  assert.equal(robotsAllows(ROBOTS, "/private/press/release", "SomeAgent"), true);
});

test("robots: wildcards and end anchors are honored", () => {
  assert.equal(robotsAllows(ROBOTS, "/files/report.pdf", "SomeAgent"), false);
  assert.equal(robotsAllows(ROBOTS, "/files/report.pdf.html", "SomeAgent"), true);
});

test("robots: a group naming our agent replaces the * group, including one shared with another agent", () => {
  assert.equal(robotsAllows(ROBOTS, "/news/item", "TheEmptySeat"), false);
  // The * group's /private/ rule no longer applies to us: the named group is the whole of our rules.
  assert.equal(robotsAllows(ROBOTS, "/private/x", "TheEmptySeat"), true);
  assert.equal(robotsAllows(ROBOTS, "/news/item", "SomeAgent"), true);
});

test("robots: Disallow: / blocks everything for that agent only", () => {
  assert.equal(robotsAllows(ROBOTS, "/", "BadBot"), false);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /\n", "/x", "TheEmptySeat"), false);
});

test("agentToken takes the product name from a full user agent string", () => {
  assert.equal(agentToken("TheEmptySeat/1.0 (someone at example dot com)"), "TheEmptySeat");
  assert.equal(agentToken("TheEmptySeat"), "TheEmptySeat");
});

// --- the quote --------------------------------------------------------------

const PAGE = `<html><head><title>t</title><script>var x = "2,768 vehicles";</script></head><body>
<p>Intro paragraph about the quarter.</p>
<p>Our Robotaxi fleet reached <b>2,768</b> vehicles as of September&nbsp;30, 2026, advancing toward our target.</p>
<p>Another paragraph.</p></body></html>`;

test("a quote on the page is verified, across inline tags and entities", () => {
  assert.equal(quoteInPage(PAGE, "Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026"), "verified");
});

test("a quote with one figure changed is not verified", () => {
  assert.notEqual(quoteInPage(PAGE, "Our Robotaxi fleet reached 2,786 vehicles as of September 30, 2026"), "verified");
});

test("a paraphrase is not verified", () => {
  assert.notEqual(quoteInPage(PAGE, "The Robotaxi fleet grew to 2,768 vehicles by the end of September 2026"), "verified");
});

test("a quote that is too short, or a page without it, is not verified", () => {
  assert.notEqual(quoteInPage(PAGE, "2,768"), "verified");
  assert.notEqual(quoteInPage("<html><body><p>Access denied.</p></body></html>", cand().quote), "verified");
  assert.notEqual(quoteInPage("", cand().quote), "verified");
});

// From the first real dry run, 2026-12-22.
test("only a busy or refusing status earns one more try", () => {
  for (const s of [403, 429, 500, 503]) assert.equal(shouldRetry(s), true, String(s));
  for (const s of [200, 301, 404, 410, 451]) assert.equal(shouldRetry(s), false, String(s));
});

// Codex review, pull request 25: behaviour, not source text.
async function runFetches(answers: PageResult[], candidatesSharingThePage: number) {
  const cache = new Map<string, PageResult>();
  let requests = 0;
  let waits = 0;
  const results: PageResult[] = [];
  for (let i = 0; i < candidatesSharingThePage; i++) {
    results.push(
      await fetchPageOnce(
        "https://example.com/p",
        cache,
        async () => answers[Math.min(requests++, answers.length - 1)],
        async () => { waits++; },
      ),
    );
  }
  return { requests, waits, results };
}

const tests2: Promise<void>[] = [];
function testAsync(name: string, fn: () => Promise<void>) {
  tests2.push(
    fn().then(
      () => console.log(`ok    ${name}`),
      (err) => { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); },
    ),
  );
}

testAsync("a page that keeps refusing is requested twice in a run, however many candidates share it", async () => {
  const r = await runFetches([{ refused: "HTTP 403", status: 403 }], 3);
  assert.equal(r.requests, 2);
  assert.equal(r.waits, 1);
  assert.ok(r.results.every((p) => "refused" in p));
});

testAsync("a page that refuses once and then answers is requested twice, and every candidate gets the page", async () => {
  const r = await runFetches([{ refused: "HTTP 403", status: 403 }, { html: "<p>ok</p>" }], 3);
  assert.equal(r.requests, 2);
  assert.equal(r.waits, 1);
  assert.ok(r.results.every((p) => "html" in p));
});

testAsync("a page that answers is requested once for any number of candidates", async () => {
  const r = await runFetches([{ html: "<p>ok</p>" }], 4);
  assert.equal(r.requests, 1);
  assert.equal(r.waits, 0);
});

testAsync("a final refusal (404, robots, no status) is never retried", async () => {
  assert.equal((await runFetches([{ refused: "HTTP 404", status: 404 }], 2)).requests, 1);
  assert.equal((await runFetches([{ refused: "robots.txt does not allow" }], 2)).requests, 1);
});

test("a failed quote check reports what page was actually read", () => {
  const d = describePage(PAGE);
  assert.match(d, /"t"/);
  assert.match(d, /4 paragraphs/); // the title and three body paragraphs
  assert.match(describePage("<html><body></body></html>"), /no title, 0 paragraphs/);
  const miss = quoteInPage(PAGE, "This sentence is not on the page at all.");
  assert.ok(miss !== "verified" && /on the page|in the page|the page/.test(miss.notVerified) && !miss.notVerified.includes("stored"));
});

// --- the proposal -----------------------------------------------------------

test("a good candidate becomes one pending insert for disclosed_metrics, bound for the inbox", () => {
  const d = buildProposal(cand(), "refresh-2026-12", "reader", TODAY);
  assert.ok(d.ok);
  if (!d.ok) return;
  assert.equal(d.proposal.target_table, "disclosed_metrics");
  assert.equal(d.proposal.operation, "insert");
  assert.equal(d.proposal.target_id, null);
  assert.equal(d.proposal.gate_decision, "inbox");
  assert.deepEqual(d.proposal.gate_reasons, ["no_second_reading"]);
  assert.deepEqual(d.proposal.payload, {
    metric: "fleet_size",
    value: 2768,
    as_of: "2026-09-30",
    scope: "worldwide",
    attribution: "company",
    source_tier: "company_disclosed",
    stated_by: "Example Co (Form 6-K)",
    notes: null,
  });
  assert.equal(d.proposal.quote_text, cand().quote);
});

test("no refresh proposal can ever be marked for automatic publishing", () => {
  for (const c of [cand(), cand({ tier: "press_reported", attribution: "media" }), cand({ tier: "regulatory" })]) {
    const d = buildProposal(c, "o", "m", TODAY);
    assert.ok(d.ok && d.proposal.gate_decision === "inbox" && d.proposal.gate_reasons.includes("no_second_reading"));
  }
});

test("a press figure also carries the reason that its source is not the company", () => {
  const d = buildProposal(cand({ tier: "press_reported", attribution: "media" }), "o", "m", TODAY);
  assert.deepEqual(d.ok && d.proposal.gate_reasons, ["no_second_reading", "tier_requires_review"]);
});

test("each scoreboard measure maps to its disclosed_metrics slug", () => {
  const slug = (measure: string) => {
    const d = buildProposal(cand({ measure }), "o", "m", TODAY);
    return d.ok ? d.proposal.payload.metric : null;
  };
  assert.equal(slug("fleet_size"), "fleet_size");
  assert.equal(slug("cities_live"), "cities_count");
  assert.equal(slug("driverless_miles"), "autonomous_miles_cumulative");
  assert.equal(slug("paid_rides"), "weekly_rides");
  assert.equal(slug("revenue"), null);
});

test("a candidate that fails the inbox's own validation is not proposed", () => {
  assert.equal(buildProposal(cand({ as_of: "2027-01-01" }), "o", "m", TODAY).ok, false);
  assert.equal(buildProposal(cand({ value: NaN }), "o", "m", TODAY).ok, false);
  assert.equal(buildProposal(cand({ tier: "company_disclosed", attribution: "media" }), "o", "m", TODAY).ok, false);
  assert.equal(buildProposal(cand({ quote: "short" }), "o", "m", TODAY).ok, false);
  assert.equal(buildProposal(cand({ bound: "guess" }), "o", "m", TODAY).ok, false);
});

test("a floor, an approximation and a conversion are each spelled out in the note the owner reads", () => {
  assert.match(notesFor(cand({ bound: "at_least" })) ?? "", /floor/);
  assert.match(notesFor(cand({ bound: "approximate" })) ?? "", /Approximate/);
  const converted = notesFor(cand({ stated_value: 390000000, stated_unit: "kilometers", conversion: "390,000,000 km x 0.621371 = 242,334,690 miles", notes: "Not limited to driverless running." })) ?? "";
  assert.match(converted, /source states 390,000,000 kilometers/);
  assert.match(converted, /Not limited to driverless running\./);
  assert.equal(notesFor(cand()), null);
  // A remark to the reviewer is never part of the public note, and a
  // candidate whose public note carries one is refused, not published.
  assert.equal(notesFor(cand({ review_note: "Replaces the 339 million proposed earlier in this batch." })), null);
  assert.equal(notesFor(cand({ notes: "Robotaxis only.", review_note: "Replace the Finviz copy before publishing." })), "Robotaxis only.");
  for (const remark of ["Replaces the TechCrunch 15 proposed earlier in this batch.", "The first dry run did not find it.", "Its site refused the fetch from the workflow (HTTP 403).", "The owner said on 2026-12-22 he prefers it.", "If this is approved the scoreboard shows this figure.", "Confirmed by the evaluation (run 51263578184)."]) {
    assert.equal(publicNoteProblems(cand({ notes: `A real caveat. ${remark}` })).length, 1, remark);
    const built = buildProposal(cand({ notes: remark }), "https://example.com", "m", "2026-12-26");
    assert.ok(!built.ok && built.problems[0].includes("review_note"), remark);
  }
  for (const fine of ["The source does not say paid; counting these as paid rides is this site's reading.", "Austin, Houston and Dallas per the article.", "'Commercial service' in 15 U.S. cities."]) {
    assert.deepEqual(publicNoteProblems(cand({ notes: fine })), [], fine);
  }
  // Every candidate on file passes the rule.
  for (const file of readdirSync("data/refresh").filter((f) => f.endsWith(".json"))) {
    for (const c of JSON.parse(readFileSync(`data/refresh/${file}`, "utf8")).candidates ?? []) {
      assert.deepEqual(publicNoteProblems(c), [], `${file}: ${c.program} ${c.measure}`);
    }
  }
});

test("every candidate in every research file builds a valid proposal", () => {
  const files = readdirSync("data/refresh").filter((f) => f.endsWith("-candidates.json"));
  assert.ok(files.length > 0);
  for (const f of files) {
    const doc = JSON.parse(readFileSync(`data/refresh/${f}`, "utf8")) as { researched_on: string; candidates: Candidate[] };
    for (const c of doc.candidates) {
      const d = buildProposal(c, "o", "m", doc.researched_on);
      assert.ok(d.ok, `${f} ${c.program}/${c.measure}: ${d.ok ? "" : d.problems.join(" ")}`);
    }
  }
});

test("the same company, metric and date is the same figure, whatever the time of day", () => {
  assert.equal(figureKey("c", "fleet_size", "2026-09-30"), figureKey("c", "fleet_size", "2026-09-30T00:00:00+00:00"));
  assert.notEqual(figureKey("c", "fleet_size", "2026-09-30"), figureKey("c", "fleet_size", "2026-10-31"));
  assert.notEqual(figureKey("c", "fleet_size", "2026-09-30"), figureKey("d", "fleet_size", "2026-09-30"));
});

// Codex review, pull request 24.
test("a candidate identical to the published figure is a rerun; a different value or tier is a conflict", () => {
  assert.equal(againstPublished(cand(), null), "new");
  assert.equal(againstPublished(cand(), { id: "r", value: 2768, source_tier: "company_disclosed" }), "same");
  assert.equal(againstPublished(cand(), { id: "r", value: 2700, source_tier: "company_disclosed" }), "conflict");
  assert.equal(againstPublished(cand(), { id: "r", value: 2768, source_tier: "press_reported" }), "conflict");
});

test("a conflict becomes a proposed change to the published row, flagged as conflicting", () => {
  const d = buildProposal(cand(), "o", "m", TODAY, { id: "row-9", value: 2700, source_tier: "company_disclosed" });
  assert.ok(d.ok);
  if (!d.ok) return;
  assert.equal(d.proposal.operation, "update");
  assert.equal(d.proposal.target_id, "row-9");
  assert.deepEqual(d.proposal.gate_reasons, ["no_second_reading", "conflicts_with_published"]);
  assert.equal(d.proposal.payload.value, 2768);
});

test("the script never skips a candidate without comparing its value", () => {
  assert.ok(script.includes("againstPublished(c, live)"));
  assert.ok(script.indexOf('standing === "same"') < script.indexOf("tally.alreadyThere.push(what)"));
  assert.ok(script.includes("waitingValues.includes(c.value)"));
});

// --- the run ----------------------------------------------------------------

test("a run that proposed nothing and found nothing on file is a failure", () => {
  assert.match(runFailed({ proposed: [], alreadyThere: [], dropped: [{ what: "a", why: "b" }] }, 1) ?? "", /None of 1/);
  assert.match(runFailed({ proposed: [], alreadyThere: [], dropped: [] }, 0) ?? "", /no candidates/);
});

test("a run that proposed something, or found everything already there, is not a failure", () => {
  assert.equal(runFailed({ proposed: ["a"], alreadyThere: [], dropped: [{ what: "b", why: "c" }] }, 2), null);
  assert.equal(runFailed({ proposed: [], alreadyThere: ["a"], dropped: [] }, 1), null);
});

test("the summary lists every dropped candidate with its reason", () => {
  const s = summarize({ proposed: ["p1"], alreadyThere: ["e1"], dropped: [{ what: "d1", why: "quote not confirmed" }] }, true);
  assert.match(s, /Dry run: would propose 1; 1 already on file; 1 dropped/);
  assert.match(s, /x d1: quote not confirmed/);
});

// --- what the script may write ---------------------------------------------


// Changed 2026-12-24 with lane 10 part 3 (owner's yes). Before: the script
// could not approve anything. Now it may publish one way only: the owner's
// own approve function, inside the auto-apply block, after the decision
// function says so. It still writes no live table itself.
test("the script never writes a live table itself; it publishes only through the approve function, inside the auto-apply block", () => {
  const writes = [...script.matchAll(/\.from\("([a-z_]+)"\)\s*\.(insert|update|upsert|delete)\b/g)].map((m) => `${m[1]}.${m[2]}`);
  assert.deepEqual([...new Set(writes)].sort(), ["proposed_changes.insert", "proposed_changes.update", "sources.insert", "sources.update"]);
  assert.ok(!/from\("(disclosed_metrics|competitor_snapshots|cities|waymo_mentions)"\)\s*\.(insert|update|upsert|delete)/.test(script), "no live table is written directly");

  const block = script.indexOf("if (autoApply) {");
  const decided = script.indexOf("if (decision.apply) {");
  const rpc = script.indexOf('client.rpc("approve_proposed_metric"');
  assert.ok(block > 0 && decided > block && rpc > decided, "the approve call sits behind the switch and the decision");
  assert.equal(script.split("approve_proposed_metric").length - 1, 1, "one approve call, no other path");
  assert.equal(script.split("rpc(").length - 1, 1, "no other database function is called");
  // The only status the script ever sets is the mark on a proposal the
  // approve function has already settled.
  const statuses = [...script.matchAll(/status:\s*"([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(statuses, ["auto_applied"]);
  assert.ok(script.indexOf('status: "auto_applied"') > rpc);
  assert.match(script, /\.eq\("status", "approved"\)/, "the mark applies only to a proposal the function approved");
});

test("the script stores and writes only after the quote is verified on the fetched page", () => {
  const verify = script.indexOf("quoteInPage(html");
  assert.ok(verify > 0);
  for (const marker of [".upload(", '.from("sources")\n          .insert', '.from("proposed_changes")\n      .insert']) {
    const at = script.indexOf(marker);
    assert.ok(at > verify, `${marker} must come after the quote check`);
  }
});

// Codex review, pull request 24.
test("redirects are resolved to absolute URLs, and a missing or odd destination is refused", () => {
  assert.equal(nextHop("https://a.example/x/y", "/z?q=1"), "https://a.example/z?q=1");
  assert.equal(nextHop("https://a.example/x/y", "https://b.example/p"), "https://b.example/p");
  assert.equal(nextHop("https://a.example/x/y", "z"), "https://a.example/x/z");
  assert.equal(nextHop("https://a.example/x", null), null);
  assert.equal(nextHop("https://a.example/x", "  "), null);
  assert.equal(nextHop("https://a.example/x", "javascript:alert(1)"), null);
  assert.equal(isRedirect(302), true);
  assert.equal(isRedirect(200), false);
  assert.equal(isRedirect(304), false);
});

// The fetch code moved from the script to lib/refresh/polite-fetch.ts in
// lane 12, unchanged, so a second script could share it. These checks moved
// with it and also hold the scripts to using it.
const fetcher = readFileSync("lib/refresh/polite-fetch.ts", "utf8");

test("fetch never follows a redirect on its own, and robots is checked at every hop", () => {
  assert.ok(!fetcher.includes('redirect: "follow"'));
  assert.ok(fetcher.includes('redirect: "manual"'));
  // The hop loop is one function, shared by the page fetch and the file
  // fetch (lane 36), so neither can skip a rule the other keeps.
  const start = fetcher.indexOf("async function fetchResponseAllowed");
  const loop = fetcher.slice(start, fetcher.indexOf("export async function fetchAllowed"));
  assert.ok(start > 0 && loop.length > 0);
  // Inside the hop loop the robots check precedes the request.
  assert.ok(loop.indexOf("robotsAllows(") > 0 && loop.indexOf("robotsAllows(") < loop.indexOf("politeFetch(at"));
  assert.ok(loop.includes("MAX_REDIRECTS"));
  // Both public fetchers go through it and make no request of their own.
  for (const name of ["fetchAllowed", "fetchBytesAllowed"]) {
    const from = fetcher.indexOf(`export async function ${name}`);
    const next = fetcher.indexOf("export async function", from + 10);
    const body = fetcher.slice(from, next > 0 ? next : undefined);
    assert.ok(body.includes("fetchResponseAllowed(start, userAgent,"), `${name} does not use the shared hop loop`);
    assert.ok(!/politeFetch\(|[^a-zA-Z]fetch\(/.test(body), `${name} makes a request of its own`);
  }
  // Every request goes through the throttled fetch, and no script fetches on its own.
  assert.equal((fetcher.match(/[^a-zA-Z]fetch\(/g) ?? []).length, 1, "only politeFetch may call fetch");
  assert.equal((script.match(/[^a-zA-Z]fetch\(/g) ?? []).length, 0, "the script fetches only through fetchAllowed");
  assert.ok(script.includes("(u) => fetchAllowed(u, userAgent)"));
});

test("robots.txt is checked before a page is fetched, with a wait between requests", () => {
  assert.ok(fetcher.indexOf("robotsAllows(") > 0 && fetcher.indexOf("robotsAllows(") < fetcher.indexOf("politeFetch(at, userAgent, accept);\n    if (isRedirect"));
  assert.ok(/REQUEST_DELAY_MS = 2000/.test(fetcher));
  assert.ok(fetcher.includes('"User-Agent": userAgent'));
});

test("a dry run builds no database client", () => {
  assert.ok(/const client = dryRun\s*\?\s*null/.test(script));
});

Promise.all(tests2).then(() => {
  test("a figure the owner already approved or rejected is not proposed again; a new value is", () => {
  assert.equal(alreadyDecided([30], 30), true);
  assert.equal(alreadyDecided([4000, 7000], 7000), true);
  assert.equal(alreadyDecided([30], 31), false);
  assert.equal(alreadyDecided([], 30), false);
});

test("the proposer reads decided proposals and checks them before proposing", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = (require("fs") as typeof import("fs")).readFileSync("scripts/propose-refresh.ts", "utf8");
  assert.ok(src.includes('.in("status", ["approved", "rejected", "auto_applied"])'));
  assert.ok(src.includes("proposed_changes (decided) read failed"), "a failed read stops the run");
  assert.ok(src.indexOf("alreadyDecided(decided.get(key)") < src.indexOf("const waitingValues = waiting.get(key)"));
});

if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall refresh proposer tests passed");
});
