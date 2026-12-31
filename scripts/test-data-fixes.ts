// Owner-directed data fixes: the file's rules and the decision for one row.
// No database. Run: npx tsx scripts/test-data-fixes.ts

import { insertPayload } from "@/lib/earnings-promote";
import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import { completeQuote, decideSnapshot, decideSourceTitle, decideText, describeFix, fileProblems, fixProblems, fixRunFailed, decideMilestone, decideProgramName, decideMentionReview, decideMetricSource, decideWithdrawFigure, rowIsPromotionOf, type WithdrawEarningsFigureOp, decideCityOpenSinceLaunch, hostOf, type MentionForReview, type ReviewMentionOp, type SetMetricSourceOp } from "@/lib/data-fixes";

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

const note = { op: "set_metric_note", program: "weride", metric: "fleet_size", value: 2300, as_of: "2026-10-31", expect_contains: "Replace the Finviz copy", new_note: "A floor: the source says more than 2,300.", why: "The note was written to the reviewer and showed publicly. Owner asked." };

test("every committed fix file is valid", () => {
  const files = readdirSync("data/fixes").filter((f) => f.endsWith(".json"));
  assert.ok(files.length > 0);
  for (const f of files) assert.deepEqual(fileProblems(JSON.parse(readFileSync(`data/fixes/${f}`, "utf8"))), [], f);
});

test("a fix must name its row by facts, say what it expects to find, and say why", () => {
  assert.deepEqual(fixProblems(note), []);
  assert.ok(fixProblems({ ...note, expect_contains: "short" }).length > 0);
  assert.ok(fixProblems({ ...note, why: "typo" }).length > 0);
  assert.ok(fixProblems({ ...note, value: 0 }).length > 0);
  assert.ok(fixProblems({ ...note, as_of: "Oct 31" }).length > 0);
  assert.ok(fixProblems({ ...note, op: "set_value" }).some((m) => m.includes("unknown op")), "there is no operation that changes a value");
  assert.ok(fileProblems({ note: "long enough note here ok", fixes: [note] }).some((m) => m.includes("approved_by_owner_on")));
  assert.ok(fileProblems({ approved_by_owner_on: "2026-12-25", note: "long enough note here ok", fixes: [] }).length > 0);
});

test("new text is for readers: no em dash, nothing addressed to the reviewer", () => {
  assert.ok(fixProblems({ ...note, new_note: "A floor \u2014 the source says more than 2,300." }).some((m) => m.includes("em dash")));
  for (const bad of ["Replace this before publishing the row.", "TODO check the filing for the figure.", "Found in the first dry run of the batch."]) {
    assert.ok(fixProblems({ ...note, new_note: bad }).some((m) => m.includes("reviewer")), bad);
  }
});

test("text is written only to exactly one row that still holds the expected text", () => {
  const next = "New public note for the row.";
  assert.deepEqual(decideText([{ current: "Old. Replace the Finviz copy before publishing." }], "Replace the Finviz copy", next), { action: "write", before: "Old. Replace the Finviz copy before publishing." });
  assert.deepEqual(decideText([{ current: next }], "Replace the Finviz copy", next), { action: "already" });
  assert.equal(decideText([], "x".repeat(12), next).action, "refuse");
  assert.equal(decideText([{ current: "a" }, { current: "b" }], "x".repeat(12), next).action, "refuse");
  assert.equal(decideText([{ current: "The owner rewrote this by hand." }], "Replace the Finviz copy", next).action, "refuse", "an edited row is left alone");
  assert.equal(decideText([{ current: null }], "Replace the Finviz copy", next).action, "refuse");
});

const PONY = [
  "Robotaxi services revenues grew strongly and now account for a larger share",
  "of total revenues. Our Robotaxi fleet reached 2,768 vehicles as of September 30,",
  "2026, and we remain on track to exceed our year-end target.",
  "We plan to expand our Robotaxi fleet to 3,500 vehicles deployed in 20 cities worldwide by year-end,",
  "subject to regulatory approvals in each market.",
];

test("a quote cut at a line break is completed from the stored lines, to the end of its sentence", () => {
  const cut = "of total revenues. Our Robotaxi fleet reached 2,768 vehicles as of September 30,";
  assert.deepEqual(completeQuote(cut, PONY, 6), { ok: true, quote: "of total revenues. Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026, and we remain on track to exceed our year-end target." });
  // A quote that started mid-line and spans two stored lines.
  const two = "now account for a larger share of total revenues. Our Robotaxi fleet reached 2,768 vehicles as of September 30,";
  const done = completeQuote(two, PONY, 6);
  assert.ok(done.ok && done.quote.endsWith("year-end target.") && done.quote.startsWith("now account"));
  assert.deepEqual(completeQuote("We plan to expand our Robotaxi fleet to 3,500 vehicles deployed in 20 cities worldwide by year-end,", PONY, 6), {
    ok: true,
    quote: "We plan to expand our Robotaxi fleet to 3,500 vehicles deployed in 20 cities worldwide by year-end, subject to regulatory approvals in each market.",
  });
});

test("completion stops at a real end of sentence, not at an abbreviation, and adds nothing of its own", () => {
  const lines = ["The Company expanded its commercial robotaxi service to a total of fifteen", "U.S. cities during the quarter. A second sentence follows here."];
  const done = completeQuote("The Company expanded its commercial robotaxi service to a total of fifteen", lines, 6);
  assert.deepEqual(done, { ok: true, quote: "The Company expanded its commercial robotaxi service to a total of fifteen U.S. cities during the quarter." });
  // Every word of the result is in the stored lines, in order.
  assert.ok(done.ok && lines.join(" ").includes(done.quote));
});

test("completion refuses when it cannot be sure", () => {
  const refuse = (q: string, lines: string[], span = 6) => {
    const r = completeQuote(q, lines, span);
    assert.equal(r.ok, false, q);
    return r.ok ? "" : r.reason;
  };
  assert.match(refuse("This sentence about the robotaxi fleet is nowhere in the document,", PONY), /not found/);
  assert.match(refuse("2026, and we remain on track to exceed our year-end target.", PONY), /already ends a sentence/);
  assert.match(refuse("short one,", PONY), /too short/);
  // No sentence end within the lines a quote may span.
  assert.match(refuse(PONY[3], [PONY[3], "subject to approvals and", "further conditions and", "more"], 2), /no end of sentence/);
  // The same cut text in two places with different endings.
  const twice = ["Our fleet grew during the quarter and reached a new high of", "1,000 vehicles.", "Our fleet grew during the quarter and reached a new high of", "2,000 vehicles."];
  assert.match(refuse("Our fleet grew during the quarter and reached a new high of", twice), /more than one place/);
  // Twice inside one stored paragraph, with different endings.
  const oneParagraph = ["Our fleet grew during the quarter and reached a new high of 1,000 vehicles. Our fleet grew during the quarter and reached a new high of 2,000 vehicles."];
  assert.match(refuse("Our fleet grew during the quarter and reached a new high of", oneParagraph), /more than one place/);
  // The same text twice with the same ending is one answer.
  const same = [twice[0], twice[1], "Other text here that is unrelated to it.", twice[0], twice[1]];
  assert.equal(completeQuote(twice[0], same, 6).ok, true);
});

test("a refused operation fails the run", () => {
  assert.equal(fixRunFailed(0), false);
  assert.equal(fixRunFailed(1), true);
});

test("the script writes only five text fields and a few kinds of new row, approves only through the owner's function, and holds no key in a dry run", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const writes = [...src.matchAll(/\.from\("([a-z_]+)"\)\s*\.(insert|update|upsert|delete)\(\{?\s*([a-z_]*)/g)].map((m) => `${m[1]}.${m[2]}.${m[3]}`);
  // Widened on purpose by lane 25 (owner's decision of 2026-12-26): the
  // route may also insert a new snapshot and the source it cites. Still no
  // delete, no upsert, and no update beyond the three text fields.
  // Widened again on purpose by lane 35 (owner's decision of 2026-12-27):
  // the route may insert a milestone and the source it cites.
  // Widened again on purpose (owner's approval of 2026-12-27, recorded in
  // the project handoff as "real titles for the sources that read
  // Publisher, date; needs a set_source_title op"): the route may correct
  // the title a source is listed under, and nothing else about a source.
  // Widened again on purpose by lane 48 (owner's instruction of 2026-12-28:
  // "just say Waymo, not waymo one, throughout the website"): the route may
  // change the name a program is shown under, and nothing else about a
  // program. Never its slug.
  // Widened again on purpose by lane 54 (owner's instruction of 2026-12-28:
  // "If there are obvious approvals and rejections in the inbox, you can do
  // them"): the route may set the status of a quote still waiting, where the
  // inbox report itself advises it and no figure would publish, and may mark
  // a document reviewed once nothing in it is waiting, as Admin does.
  // Widened again on purpose by lane 62 (owner's yes of 2026-12-29 to
  // correcting Zoox's Las Vegas line): the route may set a public city's open
  // date to the launch date that row already holds, and nothing else about
  // a city. No date is typed.
  // Widened again on purpose by lane 77 (owner's yes of 2026-12-31, on a
  // card: "Claude withdraws them"): the route may remove one figure that was
  // published from an earnings quote, and unlink the quotes it rested on
  // (rejecting them only where the fix says so). This is the route's first
  // delete. decideWithdrawFigure refuses any figure that rests on no
  // approved earnings quote, or that the public log does not show was added
  // on the day the fix names.
  assert.deepEqual(writes.sort(), ["cities.update.public_access_date", "companies.update.status_summary", "competitor_snapshots.insert.program_id", "disclosed_metrics.delete.", "disclosed_metrics.update.notes", "disclosed_metrics.update.source_id", "earnings_events.update.processing_status", "milestones.insert.company_id", "operator_program_roles.insert.program_id", "operator_programs.update.display_name", "sources.insert.url", "sources.insert.url", "sources.update.title", "waymo_mentions.update.disclosed_metric_id", "waymo_mentions.update.disclosed_metric_id", "waymo_mentions.update.disclosed_metric_id", "waymo_mentions.update.quote_text", "waymo_mentions.update.review_status", "waymo_mentions.update.review_status"]);
  // The one delete is of a single row by id, held to the value and date the fix names.
  assert.ok(src.includes('.from("disclosed_metrics").delete().eq("id", d.figureId).eq("value", f.value).eq("as_of", f.as_of)'));
  assert.equal((src.match(/\.delete\(/g) ?? []).length, 1);
  // Widened again on purpose by lane 56 (owner's yes of 2026-12-28, "Yes,
  // repoint"): the route may point a figure at the source row of a filing
  // already on file, and nothing else about the figure. No address is
  // typed: the script inserts no source for this operation.
  assert.ok(src.includes('update({ source_id: d.to }).eq("id", d.id).eq("source_id", d.from)'));
  const repoint = src.slice(src.indexOf('if (f.op === "set_metric_source")'), src.indexOf('if (f.op === "set_metric_note")'));
  assert.ok(repoint.length > 200 && !repoint.includes(".insert(") && repoint.includes("loadPassages(db, key)") && repoint.indexOf("decideMetricSource(") < repoint.indexOf(".update("));
  // A quote's status is written only from the decision, only on a row still
  // waiting, and the advice is the inbox report's own function.
  // An approval made by rule carries the mark the owner's undo page lists by
  // (Codex review, pull request 166). A rejection carries none. Both write
  // only to a row still waiting.
  assert.ok(src.includes('update({ review_status: "approved", auto_approved_at: new Date().toISOString() }).eq("id", d.id).eq("review_status", "pending")'));
  assert.ok(src.includes('update({ review_status: "rejected" }).eq("id", d.id).eq("review_status", "pending")'));
  assert.ok(src.indexOf("recommendMention(pending).advice") > 0 && src.indexOf("recommendMention(pending).advice") < src.indexOf('update({ review_status: "approved"'));
  assert.ok(src.indexOf("approvalPublishesFigure(pending)") > 0);
  // operator_program_roles.insert: lane 37, the owner's yes of 2026-12-27 to a Zoox partner row.
  // A quote is only ever replaced by one worked out from the stored
  // document and verified against it, on a row still approved and unchanged.
  const at = src.indexOf('update({ quote_text: p.quote })');
  assert.ok(src.indexOf("completeQuote(r.quote_text") > 0 && src.indexOf("completeQuote(r.quote_text") < at);
  assert.ok(src.indexOf("if (!findQuote(done.quote") < at);
  assert.ok(src.includes('.eq("id", p.id).eq("quote_text", p.before).eq("review_status", "approved")'));
  assert.equal(src.split("rpc(").length - 1, 1);
  assert.ok(src.includes('db.rpc("approve_proposed_metric"'));
  assert.ok(src.includes('.eq("status", "pending")'));
  // The approval makes the checks the owner's button makes, in this order:
  // quote against the stored source, the pure planner, then the function.
  const verify = src.indexOf("ctx.quote = checkQuote(proposal.quote_text");
  const planned = src.indexOf("const plan = planApply(proposal, proposal.payload, ctx);");
  const rpc = src.indexOf('db.rpc("approve_proposed_metric"');
  assert.ok(verify > 0 && planned > verify && rpc > planned);
  assert.ok(src.includes('if (plan.kind === "refuse") return'));
  assert.ok(src.includes("nothing is approved without it"), "no stored copy, no approval");
  assert.ok(src.includes("p_row: plan.row"), "the planner's row is what is published, not the raw payload");
  assert.ok(src.indexOf("if (!write) {") < src.indexOf("process.env.SUPABASE_SERVICE_ROLE_KEY"));
  const wf = readFileSync(".github/workflows/apply-data-fixes.yml", "utf8");
  const dry = wf.slice(wf.indexOf("- name: Dry run"), wf.indexOf("- name: Write"));
  assert.ok(!dry.includes("SUPABASE"), "the dry run job step is given no database key");
  assert.ok(!/run:[^\n]*\$\{\{/.test(wf) && !wf.includes('"${{'), "inputs are never interpolated into a command");
});

// --- lane 25: a new snapshot, never an edit ----------------------------------

const BLANK = { cities_serving_public: null, cities_operating_total: null, vehicle_count: null, weekly_rides: null, cumulative_rides: null, autonomous_miles_cumulative: null };
const snap = (over: Record<string, unknown> = {}) => ({
  op: "add_snapshot",
  program: "tesla-robotaxi",
  snapshot_date: "2026-11-09",
  supervision: "mixed",
  disclosure_quality: "press_reported",
  figures: { ...BLANK, cities_serving_public: 8 },
  notes: "Eight cities with unsupervised service; fleet size is not stated.",
  source: { url: "https://example.com/a", publisher: "Example", title: "Eight cities", published: "2026-11-12" },
  supersedes: { snapshot_date: "2026-08-15", figures: { vehicle_count: 21 } },
  why: "Owner's decision of 2026-12-26: Tesla's fleet reads not disclosed.",
  ...over,
});
const AUGUST = { ...BLANK, snapshot_date: "2026-08-15", vehicle_count: 21, cities_serving_public: 7 };

test("a snapshot fix names every figure, states at least one, and is dated after the row it supersedes", () => {
  assert.deepEqual(fixProblems(snap()), []);
  const bad = (over: Record<string, unknown>, part: string) => assert.ok(fixProblems(snap(over)).some((m) => m.includes(part)), part);
  bad({ figures: { cities_serving_public: 8 } }, "figures must name exactly");
  bad({ figures: { ...BLANK, cities_serving_public: 8, fleet: 3 } }, "figures must name exactly");
  bad({ figures: BLANK }, "at least one must be stated");
  bad({ figures: { ...BLANK, cities_serving_public: -1 } }, "a number the source states, or null");
  bad({ supervision: "unsupervised" }, "supervision must be one of");
  bad({ disclosure_quality: "rumor" }, "disclosure_quality must be one of");
  bad({ snapshot_date: "2099-01-01" }, "not in the future");
  bad({ snapshot_date: "2026-08-15" }, "dated after the one it supersedes");
  bad({ supersedes: { snapshot_date: "2026-08-15", figures: {} } }, "supersedes.figures must state");
  bad({ source: { url: "http://example.com", publisher: "E", title: "Eight cities", published: "2026-11-12" } }, "https address");
  bad({ notes: "short" }, "notes is required");
});

test("the new row goes in only over the latest row the fix names, and nothing on file is edited", () => {
  const f = snap() as never;
  assert.deepEqual(decideSnapshot(f, [AUGUST]), { action: "insert" });
  // An older row beside it changes nothing.
  assert.deepEqual(decideSnapshot(f, [{ ...AUGUST, snapshot_date: "2026-04-22", vehicle_count: 12 }, AUGUST]), { action: "insert" });
  // The latest row is not the one named, or does not hold the figure named: refused.
  assert.ok(JSON.stringify(decideSnapshot(f, [{ ...AUGUST, snapshot_date: "2026-10-01" }, AUGUST])).includes("2026-10-01, not 2026-08-15"));
  assert.ok(JSON.stringify(decideSnapshot(f, [{ ...AUGUST, vehicle_count: 300 }])).includes("vehicle_count is 300, not 21"));
  assert.equal(decideSnapshot(f, []).action, "refuse");
  // Run twice: the second run finds its own row and does nothing.
  const written = { ...BLANK, snapshot_date: "2026-11-09", cities_serving_public: 8 };
  assert.deepEqual(decideSnapshot(f, [AUGUST, written]), { action: "already" });
  // A row for that date with other figures is never overwritten.
  assert.ok(JSON.stringify(decideSnapshot(f, [AUGUST, { ...written, vehicle_count: 40 }])).includes("never edits a row"));
});

// --- add_milestone (lane 35) ---------------------------------------------------

const stone = (over: Record<string, unknown> = {}) => ({
  op: "add_milestone",
  program: "zoox",
  event_date: "2026-07-30",
  headline: "Federal regulators grant Zoox an exemption that lets it charge fares",
  body: "The National Highway Traffic Safety Administration issued Zoox a temporary exemption that lets it operate up to 2,500 vehicles a year for two years.",
  tags: ["operations", "safety"],
  source: { url: "https://www.cnbc.com/2026/07/30/amazon-zoox-robotaxi-rides-las-vegas.html", publisher: "CNBC", title: "Amazon's Zoox to begin charging for rides in Las Vegas", published: "2026-07-30" },
  why: "The owner asked on 2026-12-27 for sourced milestones, written live.",
  ...over,
});

test("a milestone fix is one dated, sourced event, in words meant for a reader", () => {
  assert.deepEqual(fixProblems(stone()), []);
  const bad = (over: Record<string, unknown>, part: string) => assert.ok(fixProblems(stone(over)).some((m) => m.includes(part)), `${part}: ${JSON.stringify(fixProblems(stone(over)))}`);
  bad({ event_date: "2099-01-01" }, "not in the future");
  bad({ event_date: "July 30" }, "event_date must be");
  bad({ headline: "Too short" }, "headline must be");
  bad({ headline: "x".repeat(141) }, "headline must be");
  bad({ body: "Too short." }, "body must be");
  bad({ body: "x".repeat(701) }, "body must be");
  bad({ tags: [] }, "tags must be");
  bad({ tags: ["operations", "gossip"] }, "tags must be");
  bad({ tags: ["safety", "safety"] }, "tags must be");
  bad({ tags: ["new_city", "technology", "operations", "safety"] }, "tags must be");
  bad({ source: { url: "http://example.com/x", publisher: "Example News", title: "A title", published: "2026-07-30" } }, "https address");
  bad({ source: { url: "https://example.com/x", publisher: "", title: "A title", published: "2026-07-30" } }, "publisher and source.title");
  bad({ source: { url: "https://example.com/x", publisher: "Example News", title: "A title", published: "yesterday" } }, "source.published");
  // A report cannot be cited for something that happened after it, beyond a
  // day of time-zone slack.
  bad({ source: { url: "https://example.com/x", publisher: "Example News", title: "A title", published: "2026-07-28" } }, "dated before the event");
  assert.deepEqual(fixProblems(stone({ source: { url: "https://example.com/x", publisher: "Example News", title: "A title", published: "2026-07-29" } })), []);
  bad({ headline: "Zoox wins an exemption \u2014 and may charge fares" }, "em dash");
  bad({ body: "The exemption allows 2,500 vehicles a year. TODO check the cap before publishing this entry." }, "note to the reviewer");
  bad({ why: "short" }, "why must say");
});

test("a milestone goes in once, and another event on the same day still goes in", () => {
  const f = stone() as never;
  assert.deepEqual(decideMilestone(f, []), { action: "insert" });
  assert.deepEqual(decideMilestone(f, [{ event_date: "2026-07-30", headline: "Federal regulators grant Zoox an exemption that lets it charge fares" }]), { action: "already" });
  assert.deepEqual(decideMilestone(f, [{ event_date: "2026-07-30", headline: "  federal regulators grant  Zoox an exemption that lets it charge fares " }]), { action: "already" });
  assert.deepEqual(decideMilestone(f, [{ event_date: "2026-07-30", headline: "Zoox opens a second depot in Las Vegas" }]), { action: "insert" });
  assert.deepEqual(decideMilestone(f, [{ event_date: "2026-07-31", headline: "Federal regulators grant Zoox an exemption that lets it charge fares" }]), { action: "insert" });
  assert.ok(describeFix(f).includes('milestone 2026-07-30 "Federal regulators'));
});

test("the script's milestone branch inserts for the lead company, published, and never edits a milestone", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "add_milestone") {');
  const branch = src.slice(a, src.indexOf('if (f.op === "set_metric_note") {'));
  assert.ok(a > 0 && branch.includes('.eq("company_id", program.lead_company_id)') && branch.includes("company_id: program.lead_company_id") && branch.includes("is_published: true"));
  assert.ok(branch.indexOf("decideMilestone(f,") > 0 && branch.indexOf("decideMilestone(f,") < branch.indexOf(".insert("), "decided before anything is written");
  assert.ok(!/milestones"\)\s*\.(update|delete|upsert)/.test(src));
});

test("a partner fix names a company on file, a known role and a page on file that states it", () => {
  const partner = (over: Record<string, unknown> = {}) => ({ op: "add_partner", program: "zoox", company: "uber", role: "network", source_url: "https://news3lv.com/news/local/zoox-robotaxis-now-available-through-uber-in-las-vegas", why: "The owner said yes on 2026-12-27 to a Zoox partner row for Uber.", ...over });
  assert.deepEqual(fixProblems(partner()), []);
  const bad = (over: Record<string, unknown>, part: string) => assert.ok(fixProblems(partner(over)).some((m) => m.includes(part)), part);
  bad({ company: "Uber Technologies" }, "partner's slug");
  bad({ role: "investor" }, "role must be one of");
  bad({ source_url: "news3lv.com" }, "source_url must be");
  assert.ok(describeFix(partner() as never).includes("partner uber (network)"));
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "add_partner") {');
  const branch = src.slice(a, src.indexOf('if (f.op === "add_milestone") {'));
  // It creates no company and no source, and refuses without the cited page on file.
  assert.ok(a > 0 && branch.includes("this route does not create companies") && branch.includes("is not a source on file"));
  assert.ok(!branch.includes('from("companies").insert') && !branch.includes('from("sources").insert'));
  assert.ok(branch.indexOf('return "already"') < branch.indexOf(".insert("));
  assert.ok(!/operator_program_roles"\)\s*\.(update|delete|upsert)/.test(src));
  assert.deepEqual(fileProblems(JSON.parse(readFileSync("data/fixes/2026-12-27-zoox-partner.json", "utf8"))), []);
});

test("the milestones file: only milestones, each valid, none twice", () => {
  const file = JSON.parse(readFileSync("data/fixes/2026-12-27-milestones.json", "utf8")) as { fixes: { op: string; program: string; event_date: string; headline: string; source: { url: string } }[] };
  assert.deepEqual(fileProblems(file), []);
  assert.ok(file.fixes.length >= 12 && file.fixes.every((f) => f.op === "add_milestone"));
  assert.deepEqual([...new Set(file.fixes.map((f) => f.program))].sort(), ["tesla-robotaxi", "zoox"]);
  const keys = file.fixes.map((f) => `${f.program}|${f.event_date}|${f.headline.toLowerCase()}`);
  assert.equal(new Set(keys).size, keys.length);
});

test("the script's snapshot branch inserts and never updates or deletes a snapshot", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "add_snapshot") {');
  const branch = src.slice(a, src.indexOf('if (f.op === "set_metric_note") {'));
  assert.ok(a > 0 && branch.includes("decideSnapshot(f,") && branch.includes('.from("competitor_snapshots")\n        .insert('));
  assert.ok(branch.indexOf("decideSnapshot(f,") < branch.indexOf(".insert("), "decided before anything is written");
  assert.ok(!/competitor_snapshots"\)\s*\.(update|delete|upsert)/.test(src));
  assert.ok(describeFix(snap() as never).includes("no longer stated: vehicle_count"));
});

const title = (over: Record<string, unknown> = {}) => ({
  op: "set_source_title",
  url: "https://gcn.com/tesla-launches-unsupervised-robotaxi-service-san/23199/",
  expect_title: "GCN, 2026-11-12",
  new_title: "Tesla launches unsupervised robotaxi service in San Antonio, its 8th city",
  why: "Filed under a placeholder where the page's headline belongs. Read from the page on 2026-12-27.",
  ...over,
});

test("a source title fix names the source by address and old title, and the new title is a headline", () => {
  assert.deepEqual(fixProblems(title()), []);
  // It needs no program; every other fix still does.
  assert.ok(fixProblems({ ...note, program: undefined }).includes("program is required"));
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.ok(fixProblems(title(over)).some((m) => re.test(m)), JSON.stringify(over));
  bad({ url: "http://gcn.com/x" }, /https address/);
  bad({ url: "gcn.com/x" }, /https address/);
  bad({ expect_title: "" }, /whole title now on file/);
  bad({ new_title: "Short" }, /8 to 300 characters/);
  bad({ new_title: " Tesla launches a service " }, /no space at either end/);
  bad({ new_title: "x".repeat(301) }, /8 to 300 characters/);
  bad({ new_title: "GCN, 2026-11-12" }, /same as the title on file/);
  // The placeholder form this fix exists to remove is not a title.
  bad({ new_title: "Government Computer News, 2026-11-12" }, /date in database form/);
  bad({ new_title: "Tesla launches service \u2014 its 8th city" }, /em dash/);
  bad({ new_title: "Tesla launches service\nin San Antonio" }, /line break/);
  bad({ new_title: "TODO find the real headline for this" }, /note to the reviewer/);
  bad({ why: "fix" }, /why must say/);
  assert.ok(describeFix(title() as never).includes('"GCN, 2026-11-12" becomes "Tesla launches'));
});

test("a source title is written only over the title the fix expects, on every row at that address", () => {
  const next = "Tesla launches unsupervised robotaxi service in San Antonio, its 8th city";
  const old = "GCN, 2026-11-12";
  assert.deepEqual(decideSourceTitle([{ id: "a", title: old }], old, next), { action: "write", ids: ["a"] });
  // The same page filed twice: both rows, or the one still to do.
  assert.deepEqual(decideSourceTitle([{ id: "a", title: old }, { id: "b", title: old }], old, next), { action: "write", ids: ["a", "b"] });
  assert.deepEqual(decideSourceTitle([{ id: "a", title: next }, { id: "b", title: old }], old, next), { action: "write", ids: ["b"] });
  // Run twice: nothing to do.
  assert.deepEqual(decideSourceTitle([{ id: "a", title: next }], old, next), { action: "already" });
  // Someone has titled it since, or it is not on file: nothing is written.
  const edited = decideSourceTitle([{ id: "a", title: "Tesla opens in San Antonio" }], old, next);
  assert.ok(edited.action === "refuse" && edited.reason.includes('"Tesla opens in San Antonio"'));
  assert.equal(decideSourceTitle([{ id: "a", title: old }, { id: "b", title: "Other" }], old, next).action, "refuse");
  assert.equal(decideSourceTitle([{ id: "a", title: null }], old, next).action, "refuse");
  assert.deepEqual(decideSourceTitle([], old, next), { action: "refuse", reason: "no source on file has this address" });
  // Close is not the same: an exact match, not a substring.
  assert.equal(decideSourceTitle([{ id: "a", title: "GCN, 2026-11-12 " }], old, next).action, "refuse");
});

test("the script's source branch changes the title and nothing else, and only while it holds the old one", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "set_source_title") {');
  const branch = src.slice(a, src.indexOf("const program = bySlug.get(f.program);"));
  assert.ok(a > 0 && branch.includes("decideSourceTitle(rows.data, f.expect_title, f.new_title)"));
  assert.ok(branch.indexOf("decideSourceTitle(") < branch.indexOf(".update("), "decided before anything is written");
  assert.ok(branch.includes('.update({ title: f.new_title }).in("id", d.ids).eq("title", f.expect_title)'));
  assert.ok(!/\.(insert|delete|upsert)\(/.test(branch));
  // No other route in the script edits or removes a source row.
  assert.equal((src.match(/from\("sources"\)\.update\(/g) ?? []).length, 1);
  assert.ok(!/from\("sources"\)\s*\.(delete|upsert)\(/.test(src));
});

test("the source titles file: only titles, each valid, no source twice, none still a placeholder", () => {
  const file = JSON.parse(readFileSync("data/fixes/2026-12-27-source-titles.json", "utf8")) as { note: string; fixes: { op: string; url: string; expect_title: string; new_title: string }[] };
  assert.deepEqual(fileProblems(file), []);
  assert.equal(file.fixes.length, 10);
  assert.ok(file.fixes.every((f) => f.op === "set_source_title"));
  assert.equal(new Set(file.fixes.map((f) => f.url)).size, file.fixes.length);
  for (const f of file.fixes) {
    // What is being replaced is the placeholder: a name, then a date in database form.
    assert.ok(/, \d{4}-\d{2}-\d{2}$/.test(f.expect_title), f.expect_title);
    assert.ok(!/\d{4}-\d{2}-\d{2}/.test(f.new_title) && !f.new_title.includes("\u2014"), f.new_title);
  }
  // The one that could not be read is named, not guessed at.
  assert.ok(file.note.includes("Drive Tesla Canada") && file.note.includes("could not be opened"));
  assert.ok(!file.fixes.some((f) => f.url.includes("driveteslacanada")));
});

const rename = (over: Record<string, unknown> = {}) => ({
  op: "set_program_name",
  program: "waymo-one",
  expect_name: "Waymo One",
  new_name: "Waymo",
  why: "Owner's instruction of 2026-12-28: say Waymo, not Waymo One, throughout the website.",
  ...over,
});

test("a program name fix names the program by slug and old name, and the new name is a short plain name", () => {
  assert.deepEqual(fixProblems(rename()), []);
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.ok(fixProblems(rename(over)).some((m) => re.test(m)), JSON.stringify(over));
  bad({ program: undefined }, /program is required/);
  bad({ expect_name: "" }, /whole name now on file/);
  bad({ new_name: "W" }, /2 to 40 characters/);
  bad({ new_name: " Waymo" }, /no space at either end/);
  bad({ new_name: "Waymo ".repeat(10).trim() }, /2 to 40 characters/);
  bad({ new_name: "Waymo One" }, /same as the name on file/);
  bad({ new_name: "Waymo\nOne" }, /line break/);
  bad({ new_name: "<b>Waymo</b>" }, /angle bracket/);
  bad({ why: "rename" }, /why must say/);
  assert.equal(describeFix(rename() as never), 'waymo-one: shown as "Waymo" in place of "Waymo One"');
});

test("a program name is written only while the row still holds the name the fix expects", () => {
  assert.deepEqual(decideProgramName("Waymo One", "Waymo One", "Waymo"), { action: "write" });
  // Run twice: the second run finds it done.
  assert.deepEqual(decideProgramName("Waymo", "Waymo One", "Waymo"), { action: "already" });
  // Someone renamed it in Admin since: nothing is overwritten.
  const other = decideProgramName("Waymo Driver", "Waymo One", "Waymo");
  assert.equal(other.action, "refuse");
  assert.ok(other.action === "refuse" && other.reason.includes('named "Waymo Driver"'));
  assert.equal(decideProgramName(null, "Waymo One", "Waymo").action, "refuse");
  // Close is not the same.
  assert.equal(decideProgramName("Waymo One ", "Waymo One", "Waymo").action, "refuse");
});

test("the script's name branch changes the display name and nothing else, and never the slug", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "set_program_name") {');
  const branch = src.slice(a, src.indexOf('if (f.op === "set_program_summary") {'));
  assert.ok(a > 0 && branch.includes("decideProgramName(program.display_name, f.expect_name, f.new_name)"));
  assert.ok(branch.indexOf("decideProgramName(") < branch.indexOf(".update("), "decided before anything is written");
  assert.ok(branch.includes('.update({ display_name: f.new_name }).eq("id", program.id).eq("display_name", f.expect_name)'));
  assert.ok(!/\.(insert|delete|upsert)\(/.test(branch) && !branch.includes("slug"));
  // No other route in the script edits or removes a program row.
  assert.equal((src.match(/from\("operator_programs"\)\.update\(/g) ?? []).length, 1);
  assert.ok(!/from\("operator_programs"\)\s*\.(delete|upsert|insert)\(/.test(src));
});

test("the Waymo name file: one fix, valid, and the seed agrees so a re-seed does not undo it", () => {
  const file = JSON.parse(readFileSync("data/fixes/2026-12-28-waymo-name.json", "utf8")) as { approved_by_owner_on: string; fixes: Record<string, unknown>[] };
  assert.deepEqual(fileProblems(file), []);
  assert.equal(file.approved_by_owner_on, "2026-12-28");
  assert.deepEqual(file.fixes.map((f) => [f.op, f.program, f.expect_name, f.new_name]), [["set_program_name", "waymo-one", "Waymo One", "Waymo"]]);
  const seed = readFileSync("scripts/seed-operator-programs.ts", "utf8");
  assert.ok(seed.includes('slug: "waymo-one",') && seed.includes('display_name: "Waymo",') && !seed.includes('display_name: "Waymo One"'));
  // No page writes the old name out itself: every one reads the program row.
  // (Codex, round 1: the landscape map's Waymo rows carried the name as a literal.)
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  for (const file of [...walk("app"), ...walk("components"), ...walk("lib")]) assert.ok(!readFileSync(file, "utf8").includes("Waymo One"), `${file} writes "Waymo One" out`);
  const landscape = readFileSync("lib/landscape.ts", "utf8");
  assert.ok(landscape.includes('.from("operator_programs").select("display_name").eq("slug", "waymo-one")') && landscape.includes("program_name: programName,"));
  // The address is unchanged: nothing in the app spells the old slug differently.
  assert.ok(readFileSync("lib/operator-colors.ts", "utf8").includes('"waymo-one": "#0078FF"'));
});

// --- lane 56: which filing a figure cites ------------------------------------

const repointFix: SetMetricSourceOp = { op: "set_metric_source", program: "weride", metric: "fleet_size", value: 2300, as_of: "2026-10-31", expect_source_host: "finviz.com", filing: { company: "weride", event_type: "6-K", fiscal_period: "Q3 2026" }, document_says: "more than 2,300 Robotaxis", why: "The figure links to a stock site's copy of the release; the company's own filing is on file. Owner's yes of 2026-12-28." };
const cited = (over: object = {}) => ({ id: "m1", source_id: "old", source_url: "https://finviz.com/news/425691/overseas-revenue", ...over });
const filed = (over: object = {}) => ({ source_id: "new", storage_key: "earnings/weride-q3.json", ...over });

test("a source fix names the figure, the host it cites today, a filing on file and the filing's own words", () => {
  assert.deepEqual(fixProblems(repointFix), []);
  assert.ok(fixProblems({ ...repointFix, expect_source_host: "https://finviz.com/news" }).some((m) => m.includes("expect_source_host")));
  assert.ok(fixProblems({ ...repointFix, filing: { company: "WeRide", event_type: "6-K", fiscal_period: "Q3 2026" } }).some((m) => m.includes("filer's slug")));
  assert.ok(fixProblems({ ...repointFix, filing: { company: "weride" } }).some((m) => m.includes("event_type")));
  assert.ok(fixProblems({ ...repointFix, document_says: "2,300" }).some((m) => m.includes("document_says")));
  assert.ok(fixProblems({ ...repointFix, value: 0 }).some((m) => m.includes("positive number")));
  // There is nowhere in the fix to type a new address.
  assert.ok(!("url" in repointFix) && !("source" in repointFix));
  assert.ok(describeFix(repointFix).includes("cites the weride 6-K of Q3 2026 in place of finviz.com"));
  assert.equal(hostOf("https://www.Finviz.com/news/1"), "finviz.com");
  assert.equal(hostOf("not an address"), null);
});

test("a figure is repointed only to a filing that is on file, has a stored copy and is shown to state it", () => {
  assert.deepEqual(decideMetricSource([cited()], [filed()], "finviz.com", true), { action: "write", id: "m1", from: "old", to: "new" });
  assert.deepEqual(decideMetricSource([cited({ source_url: "https://www.finviz.com/x" })], [filed()], "www.finviz.com", true).action, "write");
  assert.deepEqual(decideMetricSource([cited({ source_id: "new" })], [filed()], "finviz.com", true), { action: "already" });
  const refusals: [ReturnType<typeof decideMetricSource>, string][] = [
    [decideMetricSource([], [filed()], "finviz.com", true), "no figure matches"],
    [decideMetricSource([cited(), cited({ id: "m2" })], [filed()], "finviz.com", true), "exactly one"],
    [decideMetricSource([cited()], [], "finviz.com", true), "no such filing"],
    [decideMetricSource([cited()], [filed(), filed({ source_id: "other" })], "finviz.com", true), "exactly one"],
    [decideMetricSource([cited()], [filed({ source_id: null })], "finviz.com", true), "no source on file"],
    [decideMetricSource([cited({ source_id: null, source_url: null })], [filed()], "finviz.com", true), "cites no source today"],
    // Someone already moved it somewhere else: not overwritten.
    [decideMetricSource([cited({ source_url: "https://ir.weride.ai/news/q3" })], [filed()], "finviz.com", true), "someone has changed it"],
    [decideMetricSource([cited()], [filed({ storage_key: null })], "finviz.com", null), "could not be opened"],
    [decideMetricSource([cited()], [filed()], "finviz.com", null), "could not be opened"],
    // The filing does not say it: the citation stays where it is.
    [decideMetricSource([cited()], [filed()], "finviz.com", false), "does not contain the words"],
  ];
  for (const [d, why] of refusals) assert.ok(d.action === "refuse" && d.reason.includes(why), why);
});

// --- lane 54: a decision on a quote waiting in the inbox ---------------------

const review: ReviewMentionOp = { op: "review_mention", mention: "5e24580f", decision: "approve_quote", quote_starts_with: "Other Bets is a combination", why: "The inbox report advises approving it; the owner said on 2026-12-28 to do the obvious ones." };
const waiting = (over: Partial<MentionForReview> = {}): MentionForReview => ({ id: "5e24580f-1111-2222-3333-444444444444", quote_text: "Other Bets is a combination of multiple operating segments that are not individually material.", review_status: "pending", advice: "approve", publishesFigure: false, linkedFigure: false, ...over });

test("a quote decision names the quote by the report's eight characters and its opening words, and needs no program", () => {
  assert.deepEqual(fixProblems(review), []);
  assert.ok(fixProblems({ ...review, mention: "5e24580" }).some((m) => m.includes("first eight characters")));
  assert.ok(fixProblems({ ...review, mention: "5E24580F" }).some((m) => m.includes("first eight characters")));
  assert.ok(fixProblems({ ...review, decision: "approve" }).some((m) => m.includes("decision must be one of")));
  assert.ok(fixProblems({ ...review, decision: "approve_figure" }).some((m) => m.includes("decision must be one of")));
  assert.ok(fixProblems({ ...review, quote_starts_with: "Other" }).some((m) => m.includes("opening words")));
  assert.ok(fixProblems({ ...review, why: "obvious" }).some((m) => m.includes("why must say")));
  assert.ok(describeFix(review).startsWith("quote 5e24580f: approve the quote"));
  assert.ok(describeFix({ ...review, decision: "reject" }).startsWith("quote 5e24580f: reject"));
});

test("a quote is approved only where the report advises it and no figure would publish", () => {
  assert.deepEqual(decideMentionReview(review, [waiting()]), { action: "write", id: waiting().id, status: "approved" });
  assert.deepEqual(decideMentionReview(review, [waiting({ advice: "approve_quote_only" })]), { action: "write", id: waiting().id, status: "approved" });
  // "Approve" on a figure both models agreed on would publish it: not here.
  const figure = decideMentionReview(review, [waiting({ publishesFigure: true })]);
  assert.ok(figure.action === "refuse" && figure.reason.includes("would publish a figure"));
  for (const advice of ["look", "reject"] as const) {
    const d = decideMentionReview(review, [waiting({ advice })]);
    assert.ok(d.action === "refuse" && d.reason.includes("does not advise approving"));
  }
});

test("a quote is rejected only where the report advises rejecting it", () => {
  const reject: ReviewMentionOp = { ...review, decision: "reject" };
  assert.deepEqual(decideMentionReview(reject, [waiting({ advice: "reject" })]), { action: "write", id: waiting().id, status: "rejected" });
  for (const advice of ["look", "approve", "approve_quote_only"] as const) {
    const d = decideMentionReview(reject, [waiting({ advice })]);
    assert.ok(d.action === "refuse" && d.reason.includes("does not advise rejecting"));
  }
});

test("a quote decision touches nothing that is missing, ambiguous, changed, already decided or tied to a figure", () => {
  const none = decideMentionReview(review, []);
  assert.ok(none.action === "refuse" && none.reason.includes("no quote on file"));
  const two = decideMentionReview(review, [waiting(), waiting({ id: "5e24580f-9999-2222-3333-444444444444" })]);
  assert.ok(two.action === "refuse" && two.reason.includes("exactly one"));
  const edited = decideMentionReview(review, [waiting({ quote_text: "Revenues from Other Bets are generated primarily" })]);
  assert.ok(edited.action === "refuse" && edited.reason.includes("does not open with"));
  assert.deepEqual(decideMentionReview(review, [waiting({ review_status: "approved" })]), { action: "already" });
  assert.deepEqual(decideMentionReview({ ...review, decision: "reject" }, [waiting({ review_status: "rejected", advice: "reject" })]), { action: "already" });
  // The owner decided the other way: never flipped here.
  const flipped = decideMentionReview(review, [waiting({ review_status: "rejected" })]);
  assert.ok(flipped.action === "refuse" && flipped.reason.includes("already rejected"));
  const linked = decideMentionReview({ ...review, decision: "reject" }, [waiting({ advice: "reject", linkedFigure: true })]);
  assert.ok(linked.action === "refuse" && linked.reason.includes("published figure rests"));
});

const openFix = (over: Record<string, unknown> = {}) => ({
  op: "city_open_since_launch",
  program: "zoox",
  city: "Las Vegas",
  expect_open_month: "2026-08",
  source_url: "https://techcrunch.com/2025/09/10/zoox-opens-its-las-vegas-robotaxi-service-to-the-public",
  why: "The page read open to all Aug 2026; the city opened to everyone at launch. Owner's yes of 2026-12-29.",
  ...over,
});

test("a city open date fix names the city, the month it expects and a source, and carries no date of its own", () => {
  assert.deepEqual(fixProblems(openFix()), []);
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.ok(fixProblems(openFix(over)).some((m) => re.test(m)), JSON.stringify(over));
  bad({ program: undefined }, /program is required/);
  bad({ city: "" }, /city must be/);
  bad({ city: " Las Vegas" }, /city must be/);
  bad({ expect_open_month: "2026-08-10" }, /YYYY-MM/);
  bad({ expect_open_month: "2026-13" }, /YYYY-MM/);
  bad({ source_url: "http://example.com/x" }, /https address/);
  bad({ source_url: undefined }, /https address/);
  bad({ why: "wrong" }, /why must say/);
  // Nobody types the date.
  bad({ new_date: "2025-09-10" }, /carries no date of its own/);
  bad({ public_access_date: "2025-09-10" }, /carries no date of its own/);
  bad({ launch_date: "2025-09-01" }, /carries no date of its own/);
  assert.equal(describeFix(openFix() as never), "zoox: Las Vegas open to everyone since its launch (open date in 2026-08 replaced by the launch date on file)");
});

test("a city's open date is set to its own launch date, only on a public city still holding the expected month", () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: "c1", status: "public", launch_date: "2025-09-10", public_access_date: "2026-08-10", ...over }) as { id: string; status: string | null; launch_date: string | null; public_access_date: string | null };
  assert.deepEqual(decideCityOpenSinceLaunch([row()], "2026-08"), { action: "write", id: "c1", before: "2026-08-10", date: "2025-09-10" });
  // Run twice: the second run finds it done.
  assert.deepEqual(decideCityOpenSinceLaunch([row({ public_access_date: "2025-09-10" })], "2026-08"), { action: "already" });
  const refused = (rows: ReturnType<typeof row>[], re: RegExp) => {
    const d = decideCityOpenSinceLaunch(rows, "2026-08");
    assert.ok(d.action === "refuse" && re.test(d.reason), JSON.stringify(d));
  };
  refused([], /no such city/);
  refused([row(), row({ id: "c2" })], /2 city rows match/);
  // A waitlist city has no open date to correct.
  refused([row({ status: "waitlist" })], /not public/);
  refused([row({ status: null })], /not public/);
  refused([row({ launch_date: null })], /no launch date/);
  // Someone changed it in Admin since: nothing is overwritten.
  refused([row({ public_access_date: "2026-07-01" })], /not in 2026-08/);
  refused([row({ public_access_date: null })], /empty, not in 2026-08/);
});

test("the script's city branch writes the open date and nothing else, after the source and the row are checked", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const a = src.indexOf('if (f.op === "city_open_since_launch") {');
  const branch = src.slice(a, src.indexOf('if (f.op === "set_program_summary") {'));
  assert.ok(a > 0 && branch.includes('from("sources").select("id").eq("url", f.source_url)') && branch.includes("the page cited is not a source on file"));
  assert.ok(branch.includes("decideCityOpenSinceLaunch(rows.data, f.expect_open_month)"));
  assert.ok(branch.indexOf("not a source on file") < branch.indexOf("decideCityOpenSinceLaunch(") && branch.indexOf("decideCityOpenSinceLaunch(") < branch.indexOf(".update("), "source, then decision, then write");
  assert.ok(branch.includes('.update({ public_access_date: d.date }).eq("id", d.id).eq("public_access_date", d.before).eq("launch_date", d.date).eq("status", "public")'));
  assert.ok(!/\.(insert|delete|upsert)\(/.test(branch));
  // The only place the fix route writes a city, and it writes one column.
  assert.equal((src.match(/from\("cities"\)\.update\(/g) ?? []).length, 1);
  assert.ok(!/from\("cities"\)\s*\.(delete|upsert|insert)\(/.test(src));
});

test("the Zoox Las Vegas file: one fix, valid, and the seed agrees so a re-seed does not undo it", () => {
  const file = JSON.parse(readFileSync("data/fixes/2026-12-29-zoox-las-vegas.json", "utf8")) as { approved_by_owner_on: string; fixes: Record<string, unknown>[] };
  assert.deepEqual(fileProblems(file), []);
  assert.equal(file.approved_by_owner_on, "2026-12-29");
  assert.deepEqual(file.fixes.map((f) => [f.op, f.program, f.city, f.expect_open_month]), [["city_open_since_launch", "zoox", "Las Vegas", "2026-08"]]);
  const seed = readFileSync("scripts/seed-competitor-snapshots.ts", "utf8");
  const line = seed.split("\n").find((l) => l.includes('program: "zoox"') && l.includes('name: "Las Vegas"')) ?? "";
  assert.ok(line.includes('launch_date: "2025-09-10", public_access_date: "2025-09-10"'), line.slice(0, 200));
});

const withdraw: WithdrawEarningsFigureOp = { op: "withdraw_earnings_figure", program: "apollo-go", metric: "weekly_rides", value: 350000, as_of: "2026-05-18", added_on: "2026-12-31", quote_contains: "weekly rides peaking at over 350,000", quotes: "keep", why: "A peak week was published as a weekly rate; the owner said yes on 2026-12-31." };
const peakQuote = { id: "q1", quote_text: "3.2 million fully driverless operational rides with weekly rides  peaking at over 350,000 in March.", review_status: "approved" };
// A row that approving q1 created that day.
const made = (over: object = {}) => ({ id: "f1", addedOn: "2026-12-31" as string | null, createdOn: "2026-12-31" as string | null, createdByQuoteIds: ["q1"] as string[], ...over });

test("a figure is withdrawn only when it is the one named, was created that day by approving one of its own quotes, and that quote holds the expected words", () => {
  assert.deepEqual(decideWithdrawFigure(withdraw, [made()], [peakQuote], false), { action: "write", figureId: "f1", quoteIds: ["q1"] });
  // Every approved quote on the figure is let go with it; a rejected one is not counted.
  const two = decideWithdrawFigure(withdraw, [made()], [peakQuote, { id: "q2", quote_text: "22 million.", review_status: "approved" }, { id: "q3", quote_text: "x", review_status: "rejected" }], false);
  assert.deepEqual(two, { action: "write", figureId: "f1", quoteIds: ["q1", "q2"] });
});

test("a withdrawal refuses a figure that is missing, older than the log, added another day, entered another way, or resting on other words", () => {
  const reason = (d: ReturnType<typeof decideWithdrawFigure>) => (d.action === "refuse" ? d.reason : d.action);
  // Gone, and the log shows it removed: done before. Gone with no such entry: a mistake in the fix.
  assert.equal(decideWithdrawFigure(withdraw, [], [], true).action, "already");
  assert.match(reason(decideWithdrawFigure(withdraw, [], [], false)), /no figure on file matches/);
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ id: "a" }), made({ id: "b" })], [peakQuote], false)), /exactly one/);
  // A figure from the seed or from before the log began has no "added" entry.
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ addedOn: null })], [peakQuote], false)), /older than the log/);
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ addedOn: "2026-12-29" })], [peakQuote], false)), /added on 2026-12-29, not 2026-12-31/);
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ createdOn: "2026-12-20" })], [peakQuote], false)), /row was created on 2026-12-20/);
  // Entered in Admin, by a regulator's file or by the refresh route: no quote rests on it.
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ createdByQuoteIds: [] })], [], false)), /no approved earnings quote rests on this figure/);
  assert.match(reason(decideWithdrawFigure(withdraw, [made()], [{ ...peakQuote, review_status: "pending" }], false)), /no approved earnings quote/);
  // Codex review, pull request 206: entered another way the same day, then cited by an approved quote.
  // Approval links to a figure already on file, so the link alone proves nothing about who made the row.
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ createdByQuoteIds: [] })], [peakQuote], false)), /entered another way and only cited by a quote later/);
  // The row was made by a quote that is no longer approved; the one still approved only cites it.
  assert.match(reason(decideWithdrawFigure(withdraw, [made({ createdByQuoteIds: ["gone"] })], [peakQuote], false)), /entered another way/);
  assert.match(reason(decideWithdrawFigure(withdraw, [made()], [{ ...peakQuote, quote_text: "Our fleet reached 2,768 vehicles." }], false)), /expected words/);
  const many = ["q1", "b", "c", "d"].map((id) => ({ ...peakQuote, id }));
  assert.match(reason(decideWithdrawFigure(withdraw, [made()], many, false)), /too many/);
});

test("a row is an approval's own only when its date, source, stated-by line, scope, attribution and opening note are what that approval writes", () => {
  const ctx = { subjectId: "co", eventDate: "2026-05-18", eventType: "6-K", fiscalPeriod: "Q1 2026", sourceId: "src-1" };
  const w = insertPayload(ctx, "weekly_rides", 350000);
  const written = { as_of: w.as_of, source_id: w.source_id ?? null, stated_by: w.stated_by ?? null, scope: w.scope ?? "", attribution: w.attribution ?? "", notes: w.notes ?? null };
  assert.equal(written.notes, "From the company's 6-K for Q1 2026.");
  assert.equal(rowIsPromotionOf(written, written), true);
  // A later document's "Reaffirmed" line after the opening note changes nothing.
  assert.equal(rowIsPromotionOf({ ...written, notes: `${written.notes} Reaffirmed in the 6-K for Q2 2026 (2026-08-18).` }, written), true);
  // A figure entered by hand or by another route, cited by the quote afterwards: its own source, wording or date.
  assert.equal(rowIsPromotionOf({ ...written, source_id: "src-2" }, written), false);
  assert.equal(rowIsPromotionOf({ ...written, stated_by: "Company blog" }, written), false);
  assert.equal(rowIsPromotionOf({ ...written, notes: "A floor: the release says more than. Reaffirmed in the 6-K for Q1 2026 (2026-05-18)." }, written), false);
  assert.equal(rowIsPromotionOf({ ...written, notes: null }, written), false);
  assert.equal(rowIsPromotionOf({ ...written, as_of: "2026-03-31" }, written), false);
  assert.equal(rowIsPromotionOf({ ...written, attribution: "press" }, written), false);
  // A document with no source on file proves nothing.
  assert.equal(rowIsPromotionOf({ ...written, source_id: null }, { ...written, source_id: null }), false);
});

test("a withdrawal fix must name the figure, the day it was added, a quote's words and what becomes of the quotes", () => {
  assert.deepEqual(fixProblems(withdraw), []);
  assert.ok(fixProblems({ ...withdraw, added_on: "yesterday" }).some((m) => m.includes("added_on")));
  assert.ok(fixProblems({ ...withdraw, quote_contains: "350,000" }).some((m) => m.includes("quote_contains")));
  assert.ok(fixProblems({ ...withdraw, quotes: "delete" }).some((m) => m.includes("quotes must be")));
  assert.ok(fixProblems({ ...withdraw, value: 0 }).some((m) => m.includes("value")));
  assert.ok(fixProblems({ ...withdraw, why: "wrong" }).some((m) => m.includes("why")));
  assert.equal(describeFix(withdraw), "apollo-go: withdraw weekly_rides 350,000 as of 2026-05-18 (its quotes stay)");
});

test("the script's withdrawal branch unlinks only the quotes it read, removes one row, and touches a quote's status only on a reject", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const start = src.indexOf('if (f.op === "withdraw_earnings_figure")');
  const branch = src.slice(start, src.indexOf('if (f.op === "set_metric_note")', start));
  assert.ok(start > 0 && branch.length > 500);
  assert.ok(branch.includes("decideWithdrawFigure(f, figures, linked.data"));
  // Who made the row is worked out from the approve path's own payload, never from the link alone.
  assert.ok(branch.includes("insertPayload({ subjectId: row.company_id, eventDate: e.event_date, eventType: e.event_type, fiscalPeriod: e.fiscal_period, sourceId: e.source_id }, f.metric, f.value)"));
  assert.ok(branch.includes("rowIsPromotionOf(row, ") && branch.includes("createdByQuoteIds: createdBy(r)"));
  // The decision comes before any write.
  assert.ok(branch.indexOf("decideWithdrawFigure(") < branch.indexOf(".update("));
  assert.ok(branch.indexOf(".update(") < branch.indexOf(".delete("), "the link goes before the row");
  assert.equal((branch.match(/review_status: "rejected"/g) ?? []).length, 1);
  assert.ok(branch.includes('f.quotes === "reject"'));
  for (const guard of ['.in("id", d.quoteIds).eq("disclosed_metric_id", d.figureId)', '.eq("kind", "added")', '.eq("kind", "removed")']) assert.ok(branch.includes(guard), guard);
});

test("the Dec 31 withdrawal file: ten figures, valid, and none of the four the owner kept", () => {
  const file = JSON.parse(readFileSync("data/fixes/2026-12-31-withdraw-inbox-figures.json", "utf8")) as { approved_by_owner_on: string; fixes: WithdrawEarningsFigureOp[] };
  assert.deepEqual(fileProblems(file), []);
  assert.equal(file.approved_by_owner_on, "2026-12-31");
  assert.equal(file.fixes.length, 10);
  assert.ok(file.fixes.every((f) => f.op === "withdraw_earnings_figure" && f.added_on === "2026-12-31"));
  const named = file.fixes.map((f) => `${f.program} ${f.metric} ${f.value} ${f.as_of} ${f.quotes}`);
  assert.equal(new Set(named).size, 10);
  // Kept on the owner's word or because they are plain: Tesla's 7, WeRide's 1,800, Pony.ai's 1,400, Waymo's 300 million.
  assert.ok(file.fixes.every((f) => f.program === "apollo-go" || f.program === "zoox"));
  // Only the two rows that rest on a table cell and a cut sentence lose their quotes.
  assert.deepEqual(file.fixes.filter((f) => f.quotes === "reject").map((f) => f.value), [22000000, 20000000]);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall data-fixes tests passed");
