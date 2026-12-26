// Owner-directed data fixes: the file's rules and the decision for one row.
// No database. Run: npx tsx scripts/test-data-fixes.ts

import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import { decideText, fileProblems, fixProblems, fixRunFailed } from "@/lib/data-fixes";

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

test("a refused operation fails the run", () => {
  assert.equal(fixRunFailed(0), false);
  assert.equal(fixRunFailed(1), true);
});

test("the script writes only two text fields, approves only through the owner's function, and holds no key in a dry run", () => {
  const src = readFileSync("scripts/apply-data-fixes.ts", "utf8");
  const writes = [...src.matchAll(/\.from\("([a-z_]+)"\)\s*\.(insert|update|upsert|delete)\(\{?\s*([a-z_]*)/g)].map((m) => `${m[1]}.${m[2]}.${m[3]}`);
  assert.deepEqual(writes.sort(), ["companies.update.status_summary", "disclosed_metrics.update.notes"]);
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

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall data-fixes tests passed");
