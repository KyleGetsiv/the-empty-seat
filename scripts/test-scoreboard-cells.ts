// The scoreboard's two-line cell. No database.
// Run: npx tsx scripts/test-scoreboard-cells.ts
// Plan: plans/lane-32-scoreboard-cells.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CellBody, figureBound, formatBounded } from "@/components/scoreboard/Scoreboard";
import { figureConverted, shownValue } from "@/lib/figure-bound";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { unsourcedFigures, visibleText, warnings } from "@/lib/checks/live-site";
import type { ScoreboardCell, SourceTier } from "@/lib/scoreboard";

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

const FLOOR = 'A floor: the source says "more than" or similar, so the true figure is higher.';
const APPROX = "Approximate: the source gives a rounded figure.";
const cell = (value: number, tier: SourceTier, sourceUrl: string | null = "https://example.com/release"): ScoreboardCell => ({ value, asOf: "2026-12-22", tier, sourceUrl });
type Extra = { compact?: boolean; caveat?: string | null; note?: string | null; isLeader?: boolean };
const render = (c: ScoreboardCell, extra: Extra = {}) =>
  renderToStaticMarkup(
    createElement(TooltipProvider, null, createElement(CellBody, {
      cell: c,
      isLeader: extra.isLeader ?? false,
      note: extra.note ?? null,
      withheld: false,
      dateLabel: { prefix: "as of", explain: "The date the figure describes." },
      caveat: extra.caveat ?? null,
      compact: extra.compact ?? true,
    })),
  );

test("a converted figure is shown to three digits, a floor rounded down, and the stored value is never changed (lane 56)", () => {
  const KM = "A floor: the source says \"more than\" or similar, so the true figure is higher. Converted: the source states 390,000,000 kilometers. 390,000,000 km x 0.621371 = 242,334,690 miles.";
  assert.equal(figureConverted(KM), true);
  assert.equal(figureConverted("Converted: the source states 100 kilometers."), true);
  // The word inside a sentence is not the route's mark.
  assert.equal(figureConverted("The company converted its fleet to a new model."), false);
  assert.equal(figureConverted(null), false);
  assert.equal(shownValue(242_334_690, KM), 242_000_000);
  assert.equal(formatBounded(242_334_690, KM), "242,000,000+");
  // A floor never rounds up past the true figure; an approximation rounds to nearest.
  assert.equal(shownValue(242_990_000, KM), 242_000_000);
  assert.equal(formatBounded(1_242_750, "Approximate: about two thousand kilometers. Converted: the source states 2,000,000 kilometers."), "~1,240,000");
  assert.equal(shownValue(186_550, "Converted: the source states 300,225 kilometers."), 187_000);
  // Three digits or fewer are already no more precise than that.
  assert.equal(shownValue(621, "Converted: the source states 1,000 kilometers."), 621);
  // A figure that was not converted keeps every digit, floor or not.
  assert.equal(formatBounded(2_768, null), "2,768");
  assert.equal(formatBounded(925_000, "A floor: the source says more than."), "925,000+");
  // The profile page's larger figure goes through the same rule.
  const cell = readFileSync("components/scoreboard/Scoreboard.tsx", "utf8");
  assert.equal((cell.match(/formatValue\(shownValue\(/g) ?? []).length, 2);
  assert.ok(!/formatValue\((cell\.)?value\)/.test(cell));
  // The data files and rankings never import the display rule.
  for (const f of ["lib/data-export.ts", "lib/scoreboard.ts"]) assert.ok(!readFileSync(f, "utf8").includes("shownValue"), f);
});

test("1. a company figure is a number and a date that links to the source, and nothing else", () => {
  const out = render(cell(7000, "company_disclosed"), { caveat: "From the company's results release for the third quarter of 2026." });
  const text = visibleText(out).replace(/\s+/g, " ").trim();
  assert.equal(text, "7,000 Dec 2026");
  assert.match(out, /<a href="https:\/\/example\.com\/release"[^>]*>Dec 2026<\/a>/);
  for (const gone of ["Company", "as of", ">source<", "results release"]) assert.ok(!out.includes(gone), gone);
});

test("2. a figure that is not the company's own says whose it is", () => {
  const words: [SourceTier, string][] = [["press_reported", "press"], ["community_tracked", "community"], ["regulatory", "regulator"]];
  for (const [tier, word] of words) assert.equal(visibleText(render(cell(8, tier))).replace(/\s+/g, " ").trim(), `8 Dec 2026 · ${word}`);
});

test("3. a floor is written 7,000+ and a rounding ~2,000,000, read from the reviewed note", () => {
  assert.equal(figureBound(FLOOR), "floor");
  assert.equal(figureBound(APPROX), "approximate");
  assert.equal(figureBound(`${APPROX} 'Roughly 4,000', with no source named in the article.`), "approximate");
  assert.equal(figureBound(`Robotaxis only. ${FLOOR}`), "floor");
  assert.equal(figureBound("From the company's results release."), null);
  // The words must open a sentence: a note that only mentions a floor is not one.
  assert.equal(figureBound("The company called this a floor: it expects more."), null);
  assert.equal(figureBound(null), null);
  assert.equal(formatBounded(7000, FLOOR), "7,000+");
  assert.equal(formatBounded(2000000, APPROX), "~2,000,000");
  assert.equal(formatBounded(2768, null), "2,768");
  // One mark, never both.
  assert.equal(formatBounded(300, `${FLOOR} ${APPROX}`), "300+");
  assert.ok(visibleText(render(cell(7000, "company_disclosed"), { caveat: FLOOR })).includes("7,000+"));
  assert.ok(visibleText(render(cell(2000000, "company_disclosed"), { caveat: APPROX })).includes("~2,000,000"));
});

// The owner had the "old" word and the "May be out of date" line removed (the owner, 2026-12-30, lane 71a):
// every figure already shows its date.
test("4. no figure is marked old, whatever its date", () => {
  const old: ScoreboardCell = { ...cell(28, "company_disclosed"), asOf: "2026-01-05" };
  const out = render(old);
  assert.equal(visibleText(out).replace(/\s+/g, " ").trim(), "28 Jan 2026");
  const full = render(old, { compact: false });
  for (const gone of ["· old", "May be out of date", "No disclosure since"]) assert.ok(!out.includes(gone) && !full.includes(gone), gone);
  assert.equal(warnings("/", `<main>${out}</main>`).filter((w) => w.check === "stale figures").length, 0);
  const src = readFileSync("components/scoreboard/Scoreboard.tsx", "utf8") + readFileSync("components/fleet/FleetView.tsx", "utf8") + readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  for (const gone of ["May be out of date", "No disclosure since", "days old and marked"]) assert.ok(!src.includes(gone), gone);
  // Nor does the summary written for language models say figures are marked (found on the live llms.txt, lane 71e).
  assert.ok(!readFileSync("lib/site-map.ts", "utf8").includes("is marked old"));
});

test("5. without compact the cell is the full one the profile shows", () => {
  const out = render(cell(7000, "press_reported"), { compact: false, caveat: FLOOR, note: "Scope: US" });
  const text = visibleText(out);
  for (const kept of ["7,000", "Press", "as of Dec 22, 2026", "source", "A floor:", "Scope: US"]) assert.ok(text.includes(kept), kept);
  assert.ok(!text.includes("7,000+"));
});

test("6. the leader is still bold, and a figure with no source link is still caught", () => {
  assert.ok(render(cell(7000, "company_disclosed"), { isLeader: true }).includes("font-bold"));
  assert.ok(!render(cell(7000, "company_disclosed")).includes("font-bold"));
  const unsourced = render(cell(7000, "company_disclosed", null), { caveat: FLOOR });
  assert.ok(!unsourced.includes("<a "));
  assert.equal(unsourcedFigures("/", `<table><tr><th>Fleet</th><td>${unsourced}</td></tr></table>`, "cell").length, 1);
});

test("7. the site check sees a marked figure as a figure", () => {
  const row = (inner: string) => `<table><tr><th>Fleet</th><td>${inner}</td></tr></table>`;
  for (const figure of ["7,000+", "~2,000,000", "2,768"]) {
    assert.equal(unsourcedFigures("/", row(`<span>${figure}</span> <span>Dec 22, 2026</span>`), "cell").length, 1, figure);
    assert.equal(unsourcedFigures("/", row(`<span>${figure}</span> <a href="https://example.com/x">Dec 22, 2026</a>`), "cell").length, 0, figure);
  }
  assert.equal(unsourcedFigures("/", row("Not disclosed"), "cell").length, 0);
});

test("8. the page: compact cells, the short footer, and a sentence on reading a cell", () => {
  const page = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.ok(/<Scoreboard[\s\S]*?\bcompact\b[\s\S]*?\/>/.test(page));
  assert.ok(page.includes('Not ranked yet: {input.emerging.map((e) => e.name).join(", ")}.'));
  assert.ok(!page.includes("because too little is disclosed"));
  // One sentence on reading a cell, now in the page wording file (plans/voice.md).
  assert.ok(page.includes("PAGE_COPY.home.sources"));
  assert.ok(readFileSync("lib/page-copy.ts", "utf8").includes("A figure is the company's own unless marked."));
  // The profile keeps the full cell.
  assert.ok(!readFileSync("components/operators/DisclosedFigures.tsx", "utf8").includes("compact"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall scoreboard-cells tests passed");
