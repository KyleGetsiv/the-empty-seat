// scripts/test-auto-published.ts
// Lane 10 part 4: the weekly page's listing rules and the undo.
// A recording fake database; no network.
// Run with: npx tsx scripts/test-auto-published.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { arrange, undoAutoApproval, windowDays, windowStart, type AutoRow } from "@/lib/auto-published";

let failures = 0;
let queue: Promise<void> = Promise.resolve();
function test(name: string, fn: () => void | Promise<void>) {
  queue = queue.then(() =>
    Promise.resolve()
      .then(fn)
      .then(
        () => console.log(`ok    ${name}`),
        (err) => { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); },
      ),
  );
}

interface Mention { id: string; review_status: string; auto_approved_at: string | null; disclosed_metric_id: string | null; extracted_metric: unknown }

function fakeDb(mention: Mention | null, opts: { otherCitations?: number; heirs?: { id: string; extracted_metric: unknown }[] } = {}) {
  const log = { mentionUpdates: [] as Record<string, unknown>[], metricDeletes: [] as string[], heirUpdates: [] as { id: string; patch: Record<string, unknown> }[] };
  const from = (table: string) => {
    let op = "select";
    let patch: Record<string, unknown> = {};
    let head = false;
    let cols = "";
    const eqs: [string, unknown][] = [];
    const answer = () => {
      if (table === "waymo_mentions") {
        if (op === "update") {
          const id = String(eqs.find(([c]) => c === "id")?.[1]);
          if (id !== (mention?.id ?? "m1")) log.heirUpdates.push({ id, patch });
          else log.mentionUpdates.push(patch);
          return { error: null };
        }
        if (head) return { count: opts.otherCitations ?? 0, error: null };
        if (cols === "id, extracted_metric") return { data: opts.heirs ?? [], error: null };
        return { data: mention, error: null };
      }
      if (table === "disclosed_metrics" && op === "delete") {
        log.metricDeletes.push(String(eqs.find(([c]) => c === "id")?.[1]));
        return { error: null };
      }
      return { data: null, error: null };
    };
    const chain: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === "then") return (resolve: (v: unknown) => void) => resolve(answer());
        if (prop === "select") return (c: string, o?: { head?: boolean }) => { if (o?.head) head = true; cols = c; return chain; };
        if (prop === "update") return (row: Record<string, unknown>) => { op = "update"; patch = row; return chain; };
        if (prop === "delete") return () => { op = "delete"; return chain; };
        if (prop === "eq") return (c: string, v: unknown) => { eqs.push([c, v]); return chain; };
        return () => chain;
      },
    });
    return chain;
  };
  return { client: { from } as never, log };
}

const auto = (over: Partial<Mention> = {}): Mention => ({ id: "m1", review_status: "approved", auto_approved_at: "2026-12-24T10:00:00Z", disclosed_metric_id: null, extracted_metric: null, ...over });
const REJECT = { review_status: "rejected", auto_approved_at: null, disclosed_metric_id: null };

test("the window is 7, 30 or 90 days; anything else is 7", () => {
  assert.equal(windowDays(undefined), 7);
  assert.equal(windowDays("30"), 30);
  assert.equal(windowDays(["90", "7"]), 90);
  assert.equal(windowDays("365"), 7);
  assert.equal(windowDays("abc"), 7);
  assert.equal(windowStart(new Date("2026-12-24T00:00:00Z"), 7), "2026-12-17T00:00:00.000Z");
});

test("the page reads only rows the rule marked, and only ones still approved", () => {
  const src = readFileSync("lib/auto-published.ts", "utf8");
  assert.ok(src.includes('.not("auto_approved_at", "is", null)'));
  assert.ok(src.includes('.eq("review_status", "approved")'));
  assert.ok(src.includes('.gte("auto_approved_at", windowStart(now, days))'));
  assert.ok(src.includes(".range(from, from + page - 1)"), "paged, so nothing is cut off at 1,000 rows");
});

test("figures come first; quotes are grouped by document, newest document first", () => {
  const ev = (id: string, date: string) => ({ id, filer: "F", fiscal_period: "Q3 2026", event_type: "8-K", event_date: date, source_url: null });
  const row = (id: string, e: AutoRow["event"], figure: AutoRow["figure"] = null, at = "2026-12-24T10:00:00Z"): AutoRow => ({ id, auto_approved_at: at, quote_text: id, mention_type: "strategic_commentary", subject: "Zoox", figure, event: e });
  const a = ev("a", "2026-10-01");
  const b = ev("b", "2026-11-01");
  const { figures, quoteGroups } = arrange([
    row("q1", a),
    row("f1", a, { metric: "weekly_rides", value: 1, as_of: "2026-10-01" }, "2026-12-20T00:00:00Z"),
    row("q2", b),
    row("q3", a),
    row("f2", b, { metric: "fleet_size", value: 2, as_of: "2026-11-01" }, "2026-12-23T00:00:00Z"),
  ]);
  assert.deepEqual(figures.map((r) => r.id), ["f2", "f1"]);
  assert.deepEqual(quoteGroups.map((g) => [g.event.id, g.rows.map((r) => r.id)]), [["b", ["q2"]], ["a", ["q1", "q3"]]]);
});

test("undoing a quote rejects it and clears the mark; no figure is touched", async () => {
  const { client, log } = fakeDb(auto());
  assert.equal(await undoAutoApproval(client, "m1"), "undone");
  assert.deepEqual(log.mentionUpdates, [REJECT]);
  assert.deepEqual(log.metricDeletes, []);
});

test("undoing a figure the rule created withdraws it when nothing else cites it", async () => {
  const { client, log } = fakeDb(auto({ disclosed_metric_id: "dm1", extracted_metric: { gate: { applied: true, created_figure: true } } }));
  assert.equal(await undoAutoApproval(client, "m1"), "undone");
  assert.deepEqual(log.metricDeletes, ["dm1"]);
  assert.deepEqual(log.mentionUpdates.at(-1), REJECT);
});

test("a figure another approved mention still cites survives the undo", async () => {
  const { client, log } = fakeDb(auto({ disclosed_metric_id: "dm1", extracted_metric: { gate: { applied: true, created_figure: true } } }), { otherCitations: 1 });
  assert.equal(await undoAutoApproval(client, "m1"), "undone");
  assert.deepEqual(log.metricDeletes, []);
  assert.deepEqual(log.mentionUpdates.at(-1), REJECT);
});

test("when the creator is undone first, a later rule-approved citation inherits the figure, so undoing it removes the figure", async () => {
  // Step 1: undo the creator while a reaffirmation still cites the figure.
  const heir = { id: "m2", extracted_metric: { metric: "weekly_rides", value: 1, gate: { applied: true, created_figure: false } } };
  const first = fakeDb(auto({ disclosed_metric_id: "dm1", extracted_metric: { gate: { applied: true, created_figure: true } } }), { otherCitations: 1, heirs: [heir] });
  assert.equal(await undoAutoApproval(first.client, "m1"), "undone");
  assert.deepEqual(first.log.metricDeletes, [], "still cited, so still published");
  assert.equal(first.log.heirUpdates.length, 1);
  assert.equal(first.log.heirUpdates[0].id, "m2");
  const carried = first.log.heirUpdates[0].patch.extracted_metric as { metric: string; gate: { applied: boolean; created_figure: boolean } };
  assert.deepEqual(carried, { metric: "weekly_rides", value: 1, gate: { applied: true, created_figure: true } } as never);
  // Step 2: undo the reaffirmation, as it now stands. The figure goes.
  const second = fakeDb({ id: "m2", review_status: "approved", auto_approved_at: "2026-12-24T11:00:00Z", disclosed_metric_id: "dm1", extracted_metric: carried });
  assert.equal(await undoAutoApproval(second.client, "m2"), "undone");
  assert.deepEqual(second.log.metricDeletes, ["dm1"]);
});

test("a figure that was already on file when the rule linked to it is never deleted by undo", async () => {
  for (const gate of [{ applied: true, created_figure: false }, { applied: true }, undefined]) {
    const { client, log } = fakeDb(auto({ disclosed_metric_id: "dm1", extracted_metric: gate ? { gate } : null }));
    assert.equal(await undoAutoApproval(client, "m1"), "undone");
    assert.deepEqual(log.metricDeletes, []);
    assert.deepEqual(log.mentionUpdates, [REJECT], "unlinked and rejected, the figure left alone");
  }
});

test("undo changes nothing the rule did not approve", async () => {
  for (const m of [null, auto({ auto_approved_at: null }), auto({ review_status: "rejected" }), auto({ review_status: "pending" })]) {
    const { client, log } = fakeDb(m);
    assert.equal(await undoAutoApproval(client, "m1"), "not_auto_approved");
    assert.deepEqual(log.mentionUpdates, []);
    assert.deepEqual(log.metricDeletes, []);
  }
});

test("the page is behind the admin gate, linked from the admin menu, and never cached", () => {
  const page = readFileSync("app/admin/(protected)/auto-published/page.tsx", "utf8");
  assert.ok(page.includes('export const dynamic = "force-dynamic";'));
  assert.ok(!page.includes("\u2014"), "no em dash in the page's copy");
  assert.ok(readFileSync("app/admin/(protected)/layout.tsx", "utf8").includes('{ label: "Auto-published", href: "/admin/auto-published" }'));
});

queue.then(() => {
  if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall auto-published tests passed");
});
