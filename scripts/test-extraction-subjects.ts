// scripts/test-extraction-subjects.ts
// Lane 3 part A, first half (plans/lane-3-earnings-eight-companies.md):
// the passage filter's scope switch, deduplication by subject, and
// promotion under the mention's own subject. No network, no database.
// Run with: npx tsx scripts/test-extraction-subjects.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { ALL_RELEVANCE_PATTERN, GENERIC_TERMS, SUBJECTS, WAYMO_RELEVANCE_PATTERN, extractionScope, relevancePatternFor } from "@/lib/extraction/subjects";
import { RELEVANCE_PATTERN, passagesFromHtml, selectRelevantPassages, type Passage } from "@/lib/extraction/text";
import { dedupeMentionRows, processEvent } from "@/lib/extraction/run";
import { contextForMention, type PromotionContext } from "@/lib/earnings-promote";

let failures = 0;
const pending: Promise<void>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  pending.push(
    Promise.resolve()
      .then(fn)
      .then(
        () => console.log(`ok    ${name}`),
        (err) => { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); },
      ),
  );
}

const p = (id: string, text: string): Passage => ({ id, text, speaker: null }) as Passage;

// --- the switch -------------------------------------------------------------

test("the scope is today's unless EXTRACTION_SCOPE is exactly 'all'", () => {
  assert.equal(extractionScope({}), "waymo");
  assert.equal(extractionScope({ EXTRACTION_SCOPE: "" }), "waymo");
  assert.equal(extractionScope({ EXTRACTION_SCOPE: "ALL" }), "waymo");
  assert.equal(extractionScope({ EXTRACTION_SCOPE: "everything" }), "waymo");
  assert.equal(extractionScope({ EXTRACTION_SCOPE: "all" }), "all");
});

test("the default filter is the one extraction has always used, character for character", () => {
  assert.equal(WAYMO_RELEVANCE_PATTERN.source, RELEVANCE_PATTERN.source);
  assert.equal(WAYMO_RELEVANCE_PATTERN.flags, RELEVANCE_PATTERN.flags);
  assert.equal(relevancePatternFor("waymo"), WAYMO_RELEVANCE_PATTERN);
  assert.equal(relevancePatternFor("all"), ALL_RELEVANCE_PATTERN);
});

// --- the wider filter -------------------------------------------------------

test("the wider filter keeps robotaxi passages that never say Waymo", () => {
  for (const text of [
    "Our Robotaxi service in Austin now covers 240 square miles.",
    "Autonomous ride-hailing trips on the platform grew fivefold.",
    "Cybercab production begins in April.",
    "Apollo Go provided 3.1 million fully driverless rides in the quarter.",
    "We partner with Pony.ai and WeRide in the Middle East.",
    "Zoox began charging for rides in Las Vegas.",
    "Other Bets revenues were $450 million.",
    "May Mobility launched in Atlanta.",
    "The driverless fleet reached 2,768 vehicles.",
  ]) {
    assert.ok(ALL_RELEVANCE_PATTERN.test(text), text);
  }
});

test("the wider filter does not keep a passage only because it names the speaking company", () => {
  for (const text of [
    "Tesla delivered 497,000 vehicles in the quarter.",
    "Uber's delivery gross bookings grew 24 percent.",
    "Baidu Core online marketing revenue declined.",
    "AWS segment sales increased 19 percent.",
    "Full Self-Driving (Supervised) take rates improved.",
    "The automobile insurance line was profitable.",
    "Ponytail and weirder words are not operators.",
  ]) {
    assert.ok(!ALL_RELEVANCE_PATTERN.test(text), text);
  }
});

test("everything today's filter keeps, the wider filter keeps too", () => {
  for (const text of ["Waymo is scaling.", "WAYMO now serves five cities.", "Other Bets operating loss was $1.2 billion."]) {
    assert.ok(WAYMO_RELEVANCE_PATTERN.test(text) && ALL_RELEVANCE_PATTERN.test(text), text);
  }
});

test("every subject has a unique slug that the company seed knows, and at least one term", () => {
  const seed = readFileSync("scripts/seed-operator-programs.ts", "utf8");
  const slugs = SUBJECTS.map((s) => s.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const s of SUBJECTS) {
    assert.ok(seed.includes(`slug: "${s.slug}"`), `${s.slug} is not a company in scripts/seed-operator-programs.ts`);
    assert.ok(s.terms.length > 0 && s.terms.every((t) => t === t.toLowerCase() && t.trim() === t), s.slug);
  }
  assert.ok(GENERIC_TERMS.length > 0);
});

// --- passage ids are untouched ---------------------------------------------

const DOC = `<html><body>
<p>Opening remarks about the quarter.</p>
<p>Our Robotaxi service in Austin now covers 240 square miles.</p>
<p>It grew fivefold from a year ago.</p>
<p>Energy storage deployments were a record.</p>
<p>Waymo is mentioned exactly once, here.</p>
<p>Closing remarks.</p>
</body></html>`;

test("selection changes which passages are kept, never their ids or text", () => {
  const all = passagesFromHtml(DOC);
  const before = JSON.stringify(all);
  const narrow = selectRelevantPassages(all);
  const wide = selectRelevantPassages(all, 1, ALL_RELEVANCE_PATTERN);
  assert.equal(JSON.stringify(all), before, "the passage list is not modified");
  assert.deepEqual(selectRelevantPassages(all, 1, WAYMO_RELEVANCE_PATTERN), narrow, "the explicit default equals the implicit one");
  for (const kept of [...narrow, ...wide]) assert.ok(all.includes(kept), "a kept passage is one of the originals, same object");
  assert.ok(wide.length > narrow.length);
  assert.ok(narrow.every((x) => wide.includes(x)), "the wider selection contains the narrow one");
});

test("the neighbour rule still applies under the wider filter", () => {
  const passages = [p("p1", "Unrelated."), p("p2", "Unrelated too."), p("p3", "Robotaxi rides doubled."), p("p4", "It grew fast."), p("p5", "Unrelated.")];
  assert.deepEqual(selectRelevantPassages(passages, 1, ALL_RELEVANCE_PATTERN).map((x) => x.id), ["p2", "p3", "p4"]);
  assert.deepEqual(selectRelevantPassages(passages).map((x) => x.id), []);
});

// --- deduplication ----------------------------------------------------------

const metricRow = (subject: string | null, value = 2000) =>
  ({ earnings_event_id: "e", mention_type: "fleet_size", quote_text: `fleet ${value}`, subject_company_id: subject, extracted_metric: { metric: "fleet_size", value, period: "Q3 2026", scope: "waymo" } }) as never;
const quoteRow = (subject: string | null, quote = "We expanded to two more cities.") =>
  ({ earnings_event_id: "e", mention_type: "strategic_commentary", quote_text: quote, subject_company_id: subject, extracted_metric: null }) as never;

test("two operators with the same metric, value and period on one call are both kept", () => {
  assert.equal(dedupeMentionRows([metricRow("waymo-id"), metricRow("tesla-id")]).length, 2);
});

test("the same figure for the same operator, repeated, is still collapsed", () => {
  assert.equal(dedupeMentionRows([metricRow("waymo-id"), metricRow("waymo-id")]).length, 1);
  assert.equal(dedupeMentionRows([metricRow(null), metricRow(null)]).length, 1, "rows with no subject behave as before");
  assert.equal(dedupeMentionRows([metricRow(null), metricRow(null, 2001)]).length, 2);
});

test("the same sentence about two operators is two mentions; about one, it is one", () => {
  assert.equal(dedupeMentionRows([quoteRow("waymo-id"), quoteRow("tesla-id")]).length, 2);
  assert.equal(dedupeMentionRows([quoteRow("waymo-id"), quoteRow("waymo-id", "We  expanded to two more CITIES.")]).length, 1);
});

// --- promotion --------------------------------------------------------------

const ctx: PromotionContext = { subjectId: "waymo-id", eventDate: "2026-11-04", eventType: "earnings_call", fiscalPeriod: "Q3 2026", sourceId: "s" };

test("a figure is promoted under its mention's own subject", () => {
  assert.equal(contextForMention(ctx, "tesla-id")?.subjectId, "tesla-id");
  assert.deepEqual({ ...contextForMention(ctx, "tesla-id"), subjectId: "x" }, { ...ctx, subjectId: "x" }, "nothing else about the context changes");
});

test("a mention with no subject of its own is promoted under the event's", () => {
  assert.equal(contextForMention(ctx, null)?.subjectId, "waymo-id");
  assert.equal(contextForMention(ctx, undefined)?.subjectId, "waymo-id");
  assert.equal(contextForMention(ctx, "")?.subjectId, "waymo-id");
});

test("no context stays no context, and the shared context is never mutated", () => {
  assert.equal(contextForMention(null, "tesla-id"), null);
  contextForMention(ctx, "tesla-id");
  assert.equal(ctx.subjectId, "waymo-id");
});

test("both approval paths in the review page promote under the mention's subject", () => {
  const page = readFileSync("app/admin/(protected)/earnings/[id]/page.tsx", "utf8");
  assert.equal((page.match(/promoteMetric\(supabaseAdmin, contextForMention\(promotionContext, /g) ?? []).length, 2);
  assert.ok(!page.includes("promoteMetric(supabaseAdmin, promotionContext,"), "no approval path may use the event's subject directly");
  // Re-pointed by lane 77b (2026-12-31): both reads also take the quote's text, which the
  // review rules need to decide whether its number is held. What this test protects is
  // unchanged: each path reads the mention's own subject.
  assert.ok(page.includes('.select("disclosed_metric_id, extracted_metric, subject_company_id, quote_text")'));
  assert.ok(page.includes('.select("id, mention_type, extracted_metric, subject_company_id, quote_text")'));
});

// --- end to end through processEvent, with a fake model and a fake database -

function fakeClient(html: string) {
  // The eight-speaker scope reads the companies table (second half of part
  // A), so the fake answers that one read with the event's filer.
  const chainFor = (answer: unknown) => {
    const chain: unknown = new Proxy(function () {}, {
      get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => void) => resolve(answer) : chain),
      apply: () => chain,
    });
    return chain;
  };
  const empty = chainFor({ data: null, error: null });
  const companies = chainFor({ data: [{ id: "c-tesla", slug: "tesla", display_name: "Tesla" }], error: null });
  return {
    from: (table: string) => (table === "companies" ? companies : empty),
    storage: {
      from: () => ({
        download: async () => ({ data: { text: async () => html }, error: null }),
        upload: async () => ({ error: null }),
      }),
    },
  } as never;
}

const EVENT = { id: "e1", company_id: "c-tesla", event_type: "earnings_call", fiscal_period: "Q3 2026", event_date: "2026-10-21", storage_key: "x/doc.html" } as never;
const NO_WAYMO = DOC.replace("<p>Waymo is mentioned exactly once, here.</p>", "<p>Margins improved.</p>");

async function runWithScope(scope: string | undefined, html: string) {
  const prompts: string[] = [];
  const old = process.env.EXTRACTION_SCOPE;
  if (scope === undefined) delete process.env.EXTRACTION_SCOPE;
  else process.env.EXTRACTION_SCOPE = scope;
  try {
    const result = await processEvent(fakeClient(html), EVENT, async (_system, user) => {
      prompts.push(user);
      return { toolInput: { mentions: [] }, usage: { input_tokens: 1, output_tokens: 1 } };
    });
    return { result, prompts };
  } finally {
    if (old === undefined) delete process.env.EXTRACTION_SCOPE;
    else process.env.EXTRACTION_SCOPE = old;
  }
}

// One at a time: these change process.env.
test("processEvent: scope and what reaches the model", async () => {
  // A document that never says Waymo or Other Bets.
  const narrow = await runWithScope(undefined, NO_WAYMO);
  assert.equal(narrow.result.status, "extracted");
  assert.equal(narrow.result.passages_relevant, 0, "today's scope finds nothing in it");
  assert.equal(narrow.prompts.length, 0, "and the model is never called");

  const wide = await runWithScope("all", NO_WAYMO);
  assert.equal(wide.result.status, "extracted");
  assert.ok(wide.result.passages_relevant >= 2);
  assert.equal(wide.prompts.length, 1);
  assert.ok(wide.prompts[0].includes("Our Robotaxi service in Austin now covers 240 square miles."), "the robotaxi passage reaches the model");
  assert.ok(wide.prompts[0].includes("It grew fivefold from a year ago."), "with its neighbour");
  assert.ok(!wide.prompts[0].includes("Energy storage deployments"), "and without unrelated passages");

  // With today's scope, a Waymo document is read exactly as before.
  const today = await runWithScope(undefined, DOC);
  assert.equal(today.prompts.length, 1);
  assert.ok(today.prompts[0].includes("Waymo is mentioned exactly once, here."));
  assert.ok(!today.prompts[0].includes("Our Robotaxi service in Austin"), "the robotaxi passage is not sent under today's scope");
});

Promise.all(pending).then(() => {
  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall extraction subject tests passed");
});
