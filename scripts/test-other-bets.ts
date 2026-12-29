// Alphabet's reported Other Bets revenue above the Waymo model (lane 60).
// No database. Run: npx tsx scripts/test-other-bets.ts

import { strict as assert } from "assert";
import { readFileSync, readdirSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OtherBets } from "@/components/waymo/OtherBets";
import { visibleText } from "@/lib/checks/live-site";
import type { PublicEarningsEvent, PublicMention } from "@/lib/earnings-types";
import { otherBetsRevenue, otherBetsTakeaway, quarterOfPeriod, showMillions } from "@/lib/other-bets";
import { PAGE_COPY } from "@/lib/page-copy";
import { voiceProblems } from "@/lib/voice";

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

const mention = (over: Partial<PublicMention> = {}): PublicMention =>
  ({ id: "m", mentionType: "financial", quoteText: "[Quarter Ended September 30, 2025 2026] Other Bets 344 372", speaker: null, confidence: "high", annotation: null, metricSlug: "revenue_usd", metricValue: 372_000_000, metricUnit: "USD", metricPeriod: "Q3 2026", promoted: false, locator: null, subjectName: "Waymo", ...over }) as PublicMention;
const event = (over: Partial<PublicEarningsEvent> = {}, mentions: PublicMention[] = [mention()]): PublicEarningsEvent =>
  ({ id: "e", slug: "alphabet-q3-2026-8-k-2026-10-27", companySlug: "alphabet", fiscalPeriod: "Q3 2026", eventType: "8-K", eventDate: "2026-10-27", filerName: "Alphabet", subjectName: "Waymo", subjects: ["Waymo"], processingStatus: "reviewed", reviewComplete: true, extractionChunks: 1, extractionModel: null, extractionVersion: 5, sourceUrl: "https://www.sec.gov/x", sourceTitle: null, sourcePublisher: null, mentions, presence: "mentions", ...over }) as unknown as PublicEarningsEvent;

test("a quarter's Other Bets revenue is the document's own quarter, read as revenue, from the Other Bets row", () => {
  const r = otherBetsRevenue([event()]);
  assert.deepEqual(r, { quarters: [{ quarter: "Q3 2026", revenueUsd: 372_000_000, slug: "alphabet-q3-2026-8-k-2026-10-27", eventType: "8-K" }], withheld: [] });
  assert.equal(showMillions(372_000_000), "372");
  assert.equal(otherBetsTakeaway(r), "Alphabet reported $372 million of Other Bets revenue for Q3 2026. Other Bets is the segment Waymo sits in, and it holds other businesses too.");
  assert.equal(otherBetsTakeaway({ quarters: [], withheld: [] }), null);
});

test("nothing else on file is mistaken for it", () => {
  const none = (ev: PublicEarningsEvent) => assert.deepEqual(otherBetsRevenue([ev]).quarters, []);
  // Another filer's table, even with the same row label.
  none(event({ companySlug: "amazon" }));
  // The operating loss row carries the same label under another section.
  none(event({}, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026 | Operating income (loss):] Other Bets (1,426) (2,047)", metricSlug: "operating_loss_usd", metricValue: 2_047_000_000 })]));
  none(event({}, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026 | Operating income (loss):] Other Bets (1,426) (2,047)", metricValue: 2_047_000_000 })]));
  // The loss row with its section label lost, read as revenue: the brackets give it away.
  none(event({}, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026] Other Bets (1,426) (2,047)", metricValue: 2_047_000_000 })]));
  // Another row of the same table.
  none(event({}, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026] Google Cloud 344 372" })]));
  // The prior year's column, or a nine-month total: not this document's quarter.
  none(event({}, [mention({ metricPeriod: "Q3 2025", metricValue: 344_000_000 })]));
  none(event({}, [mention({ metricPeriod: "nine months ended September 30, 2026" })]));
  // Last year's cell under this quarter's label: the column is checked, not just the row.
  none(event({}, [mention({ metricValue: 344_000_000 })]));
  // A heading that does not name one year per cell, and no year-earlier quarter on file to place it by.
  none(event({}, [mention({ quoteText: "[Quarter Ended September 30] Other Bets 344 372" })]));
  none(event({}, [mention({ quoteText: "[Three Months Ended September 30, 2025 2026 | Nine Months Ended September 30] Other Bets 344 372 1,100 1,204" })]));
  none(event({}, [mention({ quoteText: "[2026 2026] Other Bets 344 372" })]));
  // A figure that is not one of the row's cells, or not whole millions.
  none(event({}, [mention({ metricValue: 373_000_000 })]));
  none(event({}, [mention({ metricValue: 372_500_000 })]));
  // A sentence, not a table row.
  none(event({}, [mention({ quoteText: "Other Bets revenues were $372 million in the quarter." })]));
  // A document with no quarter of its own (an annual report).
  none(event({ fiscalPeriod: "FY 2026" }));
  // A revenue section is fine.
  assert.equal(otherBetsRevenue([event({}, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026 | Revenues:] Other Bets 344 372" })])]).quarters.length, 1);
});

test("a heading with no year is placed by the year-earlier quarter's own filing, or not used", () => {
  const prior = event({ slug: "alphabet-q2-2025-8-k-2025-07-23", fiscalPeriod: "Q2 2025", eventDate: "2025-07-23" }, [mention({ quoteText: "[Quarter Ended June 30, 2024 2025] Other Bets 365 373", metricValue: 373_000_000, metricPeriod: "Q2 2025" })]);
  const tenQ = (over: Partial<PublicMention> = {}) => event({ slug: "alphabet-q2-2026-10-q", fiscalPeriod: "Q2 2026", eventType: "10-Q", eventDate: "2026-07-23" }, [mention({ quoteText: "[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793", metricValue: 382_000_000, metricPeriod: "Three Months Ended June 30, 2026", ...over })]);
  const quarters = (evs: PublicEarningsEvent[]) => otherBetsRevenue(evs).quarters.map((q) => `${q.quarter} ${showMillions(q.revenueUsd)} ${q.slug}`);
  // The cell before 382 is 373, which is what Q2 2025's own release reported.
  assert.deepEqual(quarters([tenQ(), prior]), ["Q2 2025 373 alphabet-q2-2025-8-k-2025-07-23", "Q2 2026 382 alphabet-q2-2026-10-q"]);
  // Alone, the row cannot be placed.
  assert.deepEqual(quarters([tenQ()]), []);
  // The year-earlier quarter on file says something else: not used.
  const other = event({ slug: "alphabet-q2-2025-8-k-2025-07-23", fiscalPeriod: "Q2 2025" }, [mention({ quoteText: "[Quarter Ended June 30, 2024 2025] Other Bets 365 370", metricValue: 370_000_000, metricPeriod: "Q2 2025" })]);
  assert.deepEqual(quarters([tenQ(), other]), ["Q2 2025 370 alphabet-q2-2025-8-k-2025-07-23"]);
  // The six-month total, the year-earlier cell itself, or a first cell with nothing before it: not used.
  assert.deepEqual(quarters([tenQ({ metricValue: 793_000_000 }), prior]).length, 1);
  assert.deepEqual(quarters([tenQ({ metricValue: 373_000_000 }), prior]).length, 1);
  // A figure printed twice in the row cannot be placed.
  assert.deepEqual(quarters([tenQ({ quoteText: "[Three Months Ended Six Months Ended] Other Bets 373 382 382 793" }), prior]).length, 1);
  // The loss row under the same label, its brackets intact.
  assert.deepEqual(quarters([tenQ({ quoteText: "[Three Months Ended Six Months Ended] Other Bets (373) (382) (823) (793)" }), prior]).length, 1);
  // A row placed this way never places the next year's row.
  const next = event({ slug: "alphabet-q2-2027-10-q", fiscalPeriod: "Q2 2027", eventType: "10-Q" }, [mention({ quoteText: "[Three Months Ended Six Months Ended] Other Bets 382 401 793 830", metricValue: 401_000_000, metricPeriod: "Three Months Ended June 30, 2027" })]);
  assert.deepEqual(quarters([next, tenQ(), prior]).length, 2);
  // A year-earlier quarter in dispute anchors nothing: its release says 373, its own 10-Q says 375.
  const first = event({ slug: "alphabet-q2-2024-8-k", fiscalPeriod: "Q2 2024" }, [mention({ quoteText: "[Quarter Ended June 30, 2023 2024] Other Bets 285 365", metricValue: 365_000_000, metricPeriod: "Q2 2024" })]);
  const dispute = (cells: string) => event({ slug: "alphabet-q2-2025-10-q", fiscalPeriod: "Q2 2025", eventType: "10-Q" }, [mention({ quoteText: `[Three Months Ended Six Months Ended] Other Bets ${cells}`, metricValue: 375_000_000, metricPeriod: "Three Months Ended June 30, 2025" })]);
  const disputed = otherBetsRevenue([tenQ(), prior, first, dispute("365 375 860 825")]);
  assert.deepEqual(disputed.quarters.map((q) => q.quarter), ["Q2 2024"]);
  assert.deepEqual(disputed.withheld.map((w) => w.quarter), ["Q2 2025"]);
  // The same when the disputing row cannot itself be placed.
  assert.deepEqual(otherBetsRevenue([tenQ(), prior, dispute("360 375 860 825")]).quarters.map((q) => q.quarter), ["Q2 2025"]);
  // It still has to agree with the release for its own quarter.
  const release = event({ slug: "alphabet-q2-2026-8-k", fiscalPeriod: "Q2 2026" }, [mention({ quoteText: "[Quarter Ended June 30, 2025 2026] Other Bets 373 390", metricValue: 390_000_000, metricPeriod: "Q2 2026" })]);
  assert.deepEqual(otherBetsRevenue([tenQ(), prior, release]).withheld, [{ quarter: "Q2 2026", why: "two filings on file give different figures" }]);
});

test("periods: a quarter label or three months ended a quarter's last day, nothing longer", () => {
  assert.equal(quarterOfPeriod("Q3 2026"), "Q3 2026");
  assert.equal(quarterOfPeriod("three months ended September 30, 2026"), "Q3 2026");
  assert.equal(quarterOfPeriod("Quarter Ended June 30 2025"), "Q2 2025");
  for (const p of ["nine months ended September 30, 2026", "six months ended June 30, 2026", "FY 2026", "2026", "", null, "three months ended September 30, 2026 vs three months ended September 30, 2025"]) assert.equal(quarterOfPeriod(p), null, String(p));
});

test("two filings for one quarter: the release is cited when they agree, the quarter is withheld when they do not", () => {
  const tenQ = event({ slug: "alphabet-q3-2026-10-q", eventType: "10-Q" }, [mention({ quoteText: "[Three Months Ended September 30, 2025 2026 | Revenues:] Other Bets 344 372", metricPeriod: "three months ended September 30, 2026" })]);
  assert.deepEqual(otherBetsRevenue([tenQ, event()]).quarters.map((q) => q.slug), ["alphabet-q3-2026-8-k-2026-10-27"]);
  const differs = event({ slug: "alphabet-q3-2026-10-q", eventType: "10-Q" }, [mention({ quoteText: "[Quarter Ended September 30, 2025 2026] Other Bets 344 373", metricValue: 373_000_000 })]);
  assert.deepEqual(otherBetsRevenue([differs, event()]), { quarters: [], withheld: [{ quarter: "Q3 2026", why: "two filings on file give different figures" }] });
  // Quarters come out oldest first whatever order the documents arrive in.
  const q2 = event({ slug: "alphabet-q2-2026-8-k", fiscalPeriod: "Q2 2026" }, [mention({ quoteText: "[Quarter Ended June 30, 2025 2026] Other Bets 373 382", metricValue: 382_000_000, metricPeriod: "Q2 2026" })]);
  const q4 = event({ slug: "alphabet-q4-2025-8-k", fiscalPeriod: "Q4 2025" }, [mention({ quoteText: "[Quarter Ended December 31, 2024 2025] Other Bets 400 370", metricValue: 370_000_000, metricPeriod: "Q4 2025" })]);
  assert.deepEqual(otherBetsRevenue([event(), q4, q2]).quarters.map((q) => q.quarter), ["Q4 2025", "Q2 2026", "Q3 2026"]);
});

test("the section: each figure links to its filing's page, nothing is bold, and with nothing on file it is absent", () => {
  const html = renderToStaticMarkup(createElement(OtherBets, { result: otherBetsRevenue([event()]) }));
  const text = visibleText(html);
  assert.ok(text.includes(PAGE_COPY.otherBets.heading) && text.includes("Q3 2026") && text.includes(PAGE_COPY.otherBets.lineTag));
  assert.ok(html.includes('<a href="/earnings/alphabet-q3-2026-8-k-2026-10-27"') && />372<\/a>/.test(html));
  assert.ok(!/font-bold|font-semibold|font-medium/.test(readFileSync("components/waymo/OtherBets.tsx", "utf8")));
  assert.equal(renderToStaticMarkup(createElement(OtherBets, { result: { quarters: [], withheld: [] } })), "");
  // The only quarter on file was withheld: it is still named, with no table and no first sentence.
  const only = renderToStaticMarkup(createElement(OtherBets, { result: { quarters: [], withheld: [{ quarter: "Q3 2026", why: "two filings on file give different figures" }] } }));
  assert.ok(visibleText(only).includes("Not shown: Q3 2026: two filings on file give different figures.") && visibleText(only).includes(PAGE_COPY.otherBets.heading));
  assert.ok(!only.includes("<table") && !visibleText(only).includes("Alphabet reported $"));
  assert.ok(readFileSync("app/(public)/waymo/financials/page.tsx", "utf8").includes("(otherBets.quarters.length > 0 || otherBets.withheld.length > 0) &&"));
  const withheld = visibleText(renderToStaticMarkup(createElement(OtherBets, { result: { quarters: otherBetsRevenue([event()]).quarters, withheld: [{ quarter: "Q2 2026", why: "two filings on file give different figures" }] } })));
  assert.ok(withheld.includes("Not shown: Q2 2026: two filings on file give different figures."));
});

test("the wording follows the voice guide, and the model never reads the reported line", () => {
  for (const [k, v] of Object.entries(PAGE_COPY.otherBets)) assert.deepEqual(voiceProblems(v, k === "heading" ? "heading" : "line"), [], k);
  assert.deepEqual(voiceProblems(otherBetsTakeaway(otherBetsRevenue([event()]))!, "takeaway"), []);
  // A reported figure is never an input to a model, and a model file never imports it.
  for (const f of readdirSync("lib").filter((n) => /^waymo-(revenue|utilization)/.test(n))) assert.ok(!readFileSync(`lib/${f}`, "utf8").includes("other-bets"), f);
  assert.ok(!readFileSync("components/waymo/RevenueBuild.tsx", "utf8").includes("other-bets"));
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(page.indexOf("<OtherBets result={otherBets} />") > 0 && page.indexOf("<OtherBets result={otherBets} />") < page.indexOf('<h2 id="revenue-build"'));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall other bets tests passed");
