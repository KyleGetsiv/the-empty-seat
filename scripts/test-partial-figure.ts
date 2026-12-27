// A partial figure under "Not disclosed". No database.
// Run: npx tsx scripts/test-partial-figure.ts
// Plan: plans/lane-33-partial-figure.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CellBody } from "@/components/scoreboard/Scoreboard";
import { PartialLine } from "@/components/scoreboard/PartialLine";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { visibleText } from "@/lib/checks/live-site";
import { decideAutoApply } from "@/lib/refresh/auto-apply";
import { buildProposal, type Candidate } from "@/lib/refresh/propose";
import type { SecondFigure } from "@/lib/extraction/second-reader";
import { buildScoreboard } from "@/lib/scoreboard";
import { figuresForProgram, partialLines, programsToScoreboardInput, type MetricForScoreboard } from "@/lib/scoreboard-data";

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

const TODAY = "2026-12-27";
const FLOOR = 'A floor: the source says "more than" or similar, so the true figure is higher.';
const cand = (over: Partial<Candidate> = {}): Candidate => ({
  program: "tesla-robotaxi",
  measure: "fleet_size",
  value: 300,
  unit: "vehicles",
  bound: "at_least",
  as_of: "2026-10-10",
  tier: "press_reported",
  attribution: "media",
  url: "https://www.fool.com/investing/2026/10/15/teslas-cybercab-robotaxi-fleet-jumped-eightfold-in/",
  publisher: "The Motley Fool",
  published: "2026-10-15",
  quote: "has grown eightfold in just 30 days, reaching more than 300 vehicles",
  quote_is_excerpt: true,
  notes: "Cybercabs only, in Austin only. Model Y robotaxis and other cities are not counted.",
  partial: "Cybercabs in Austin",
  ...over,
});
const row = (over: Partial<MetricForScoreboard> = {}): MetricForScoreboard => ({
  metric: "fleet_size_partial",
  value: 300,
  as_of: "2026-10-10",
  source_tier: "press_reported",
  scope: "Cybercabs in Austin",
  notes: `${FLOOR} Cybercabs only, in Austin only.`,
  source_url: "https://www.fool.com/investing/2026/10/15/x/",
  ...over,
});

test("1. a partial candidate is proposed under its own metric, with what it covers and a reason", () => {
  const d = buildProposal(cand(), "refresh-2026-12", "researcher", TODAY);
  assert.ok(d.ok, JSON.stringify(d));
  if (!d.ok) return;
  assert.equal(d.proposal.payload.metric, "fleet_size_partial");
  assert.equal(d.proposal.payload.scope, "Cybercabs in Austin");
  assert.equal(d.proposal.gate_decision, "inbox");
  assert.ok(d.proposal.gate_reasons.includes("partial_figure"));
  assert.ok((d.proposal.payload.notes ?? "").startsWith("A floor:"));
  // Without `partial` nothing changes.
  const whole = buildProposal(cand({ partial: undefined }), "refresh-2026-12", "researcher", TODAY);
  assert.ok(whole.ok && whole.proposal.payload.metric === "fleet_size" && whole.proposal.payload.scope === "worldwide" && !whole.proposal.gate_reasons.includes("partial_figure"));
  // Fleet only, and the text must say something.
  for (const bad of [cand({ measure: "paid_rides" }), cand({ measure: "cities_live" }), cand({ partial: "" }), cand({ partial: "  " }), cand({ partial: "x".repeat(61) }), cand({ partial: "Cybercabs \u2014 Austin" })]) {
    assert.equal(buildProposal(bad, "o", "m", TODAY).ok, false, JSON.stringify(bad.partial));
  }
});

test("2. a partial figure is never published by rule, whatever agrees", () => {
  const second: SecondFigure[] = [{ subject_company_slug: "tesla", metric: "fleet_size", value: 300, unit: "vehicles", period: "as of October 10, 2026", scope: "operator", coverage: "whole_service", achieved: true } as SecondFigure];
  const own = cand({ tier: "company_disclosed", attribution: "company", url: "https://ir.tesla.com/press-release/x", publisher: "Tesla", quote: "As of October 10, 2026, our Cybercab fleet in Austin exceeded 300 vehicles." });
  const base = { companySlug: "tesla", standing: "new" as const, second, published: [], rejectedBefore: false };
  const partial = decideAutoApply({ ...base, candidate: own });
  assert.equal(partial.apply, false);
  assert.ok(partial.reasons.includes("partial_figure"));
  // The same candidate without `partial` is held for nothing on that account.
  assert.ok(!decideAutoApply({ ...base, candidate: { ...own, partial: undefined } }).reasons.includes("partial_figure"));
});

test("3. a partial row never fills, ranks or withholds the cell", () => {
  const f = figuresForProgram(null, [row()]);
  assert.equal(f.cells.fleet_size.value, null);
  assert.deepEqual(f.withheld, []);
  assert.deepEqual(f.datedAsOf, []);
  const input = programsToScoreboardInput([{ slug: "tesla-robotaxi", display_name: "Tesla Robotaxi", snapshot: null, metrics: [row()] }]);
  const board = buildScoreboard(input.ranked);
  const tesla = board.columns.find((c) => c.slug === "tesla-robotaxi")!;
  assert.equal(tesla.disclosedCount, 0);
  assert.equal(tesla.rowsLed, 0);
  assert.deepEqual(board.rows.find((r) => r.measure === "fleet_size")!.leaders, []);
  assert.deepEqual(input.partials["tesla-robotaxi"], { fleet_size: { value: 300, covers: "Cybercabs in Austin", asOf: "2026-10-10", tier: "press_reported", sourceUrl: "https://www.fool.com/investing/2026/10/15/x/", notes: `${FLOOR} Cybercabs only, in Austin only.` } });
});

test("4. which partial row is shown", () => {
  const empty = figuresForProgram(null, []).cells;
  // Newest sourced row wins.
  assert.equal(partialLines(empty, [row(), row({ value: 700, as_of: "2026-11-30" })]).fleet_size?.value, 700);
  // No source link, an unknown tier, or no statement of what it covers: not shown.
  assert.deepEqual(partialLines(empty, [row({ source_url: null })]), {});
  assert.deepEqual(partialLines(empty, [row({ source_url: "see filing" })]), {});
  assert.deepEqual(partialLines(empty, [row({ source_tier: "rumor" })]), {});
  assert.deepEqual(partialLines(empty, [row({ scope: "worldwide" })]), {});
  assert.deepEqual(partialLines(empty, [row({ scope: " " })]), {});
  // A whole-fleet row is not a partial.
  assert.deepEqual(partialLines(empty, [row({ metric: "fleet_size" })]), {});
  // The cell has a real figure: no line.
  const withFleet = figuresForProgram(null, [row({ metric: "fleet_size", scope: "worldwide", value: 2768 }), row()]);
  assert.equal(withFleet.cells.fleet_size.value, 2768);
  assert.deepEqual(partialLines(withFleet.cells, [row()]), {});
});

test("5. rendered under an empty cell: the part, its date as the source link, its tier, and never bold", () => {
  const line = partialLines(figuresForProgram(null, []).cells, [row()]).fleet_size!;
  const out = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(CellBody, {
        cell: { value: null, asOf: null, tier: null, sourceUrl: null },
        isLeader: false,
        stale: false,
        note: null,
        withheld: false,
        dateLabel: { prefix: "as of" },
        compact: true,
        below: createElement(PartialLine, { line }),
      }),
    ),
  );
  assert.equal(visibleText(out).replace(/\s+/g, " ").trim(), "Not disclosed 300+ Cybercabs in Austin Oct 10, 2026 · press");
  assert.match(out, /<a href="https:\/\/www\.fool\.com\/investing\/2026\/10\/15\/x\/"[^>]*>Oct 10, 2026<\/a>/);
  assert.ok(!out.includes("font-bold") && !out.includes("text-lg"));
  // The page shows it only where the cell is empty.
  const page = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.ok(page.includes("(hasFigure: boolean) => (hasFigure ? null : <PartialLine line={line} />)"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall partial-figure tests passed");
