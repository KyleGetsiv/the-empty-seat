// scripts/test-refresh-candidates.ts
// Shape checks on the lane 6 research files in data/refresh/
// (plans/lane-6-data-refresh.md). These do not verify the figures against
// their sources; the proposer does that by fetching each page. They catch
// a candidate that could not be verified at all: no quote, no URL, a number
// its own quote does not contain, a cell claimed twice or left unexplained.
// Run with: npx tsx scripts/test-refresh-candidates.ts

import { strict as assert } from "assert";
import { readdirSync, readFileSync } from "fs";
import { MEASURES } from "@/lib/scoreboard";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";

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

interface Candidate {
  partial?: string;
  program: string;
  measure: string;
  value: number;
  unit: string;
  bound: string;
  as_of: string;
  tier: string;
  attribution: string;
  url: string;
  publisher: string;
  published: string;
  quote: string;
  quote_is_excerpt: boolean;
  notes: string;
  stated_value?: number;
  stated_unit?: string;
  conversion?: string;
}
interface Gap { program: string; measure: string; what: string; needs: string }

const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

// Every number a quote states, as plain integers: "2,768", "339 million",
// "three million", "six".
export function numbersIn(quote: string): number[] {
  const out: number[] = [];
  const re = /(\d[\d,]*(?:\.\d+)?|\b(?:two|three|four|five|six|seven|eight|nine|ten)\b)(\s+(million|billion))?/gi;
  for (const m of quote.matchAll(re)) {
    const raw = m[1].toLowerCase();
    const base = raw in WORDS ? WORDS[raw] : Number(raw.replace(/,/g, ""));
    const scale = m[3]?.toLowerCase() === "million" ? 1e6 : m[3]?.toLowerCase() === "billion" ? 1e9 : 1;
    out.push(Math.round(base * scale));
  }
  return out;
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const files = readdirSync("data/refresh").filter((f) => f.endsWith("-candidates.json"));

test("numbersIn reads digits, separators, scales and number words", () => {
  assert.deepEqual(numbersIn("reached 2,768 vehicles as of September 30, 2026"), [2768, 30, 2026]);
  assert.deepEqual(numbersIn("339 million fully autonomous miles"), [339000000]);
  assert.deepEqual(numbersIn("more than three million autonomous miles"), [3000000]);
  assert.deepEqual(numbersIn("now operating in six cities"), [6]);
});

test("there is at least one research file", () => assert.ok(files.length > 0));

for (const file of files) {
  const doc = JSON.parse(readFileSync(`data/refresh/${file}`, "utf8")) as { _about?: string; covers?: string; researched_on: string; candidates: Candidate[]; gaps: Gap[] };
  const cells = new Set<string>();

  test(`${file}: every candidate names a ranked program, a scoreboard measure, a source and a quote`, () => {
    for (const c of doc.candidates) {
      const where = `${c.program}/${c.measure}`;
      assert.ok((RANKED_PROGRAMS as readonly string[]).includes(c.program), `${where}: unknown program`);
      assert.ok((MEASURES as readonly string[]).includes(c.measure), `${where}: unknown measure`);
      assert.ok(/^https:\/\/\S+$/.test(c.url), `${where}: source must be an https URL`);
      assert.ok(c.quote.trim().length >= 10, `${where}: quote missing or too short to verify`);
      assert.ok(c.publisher.trim().length > 0, `${where}: publisher missing`);
      assert.ok(Number.isFinite(c.value) && c.value >= 0, `${where}: value`);
      assert.ok(["exact_as_stated", "at_least", "approximate"].includes(c.bound), `${where}: bound`);
      assert.ok(["company_disclosed", "regulatory", "press_reported", "community_tracked"].includes(c.tier), `${where}: tier`);
      assert.ok(["company", "investor", "media", "analyst"].includes(c.attribution), `${where}: attribution`);
    }
  });

  test(`${file}: dates are real, and no figure is dated after it was researched or published`, () => {
    assert.ok(isDate(doc.researched_on));
    for (const c of doc.candidates) {
      const where = `${c.program}/${c.measure}`;
      assert.ok(isDate(c.as_of) && isDate(c.published), `${where}: dates`);
      assert.ok(c.as_of <= c.published, `${where}: as_of ${c.as_of} is after publication ${c.published}`);
      assert.ok(c.published <= doc.researched_on, `${where}: published after the research date`);
    }
  });

  test(`${file}: a company-disclosed tier is only claimed for a figure attributed to the company`, () => {
    for (const c of doc.candidates) {
      if (c.tier === "company_disclosed") assert.equal(c.attribution, "company", `${c.program}/${c.measure}`);
      if (c.attribution === "media") assert.equal(c.tier, "press_reported", `${c.program}/${c.measure}`);
    }
  });

  test(`${file}: each value is a number its own quote states, or a declared conversion of one`, () => {
    for (const c of doc.candidates) {
      const where = `${c.program}/${c.measure}`;
      const stated = numbersIn(c.quote);
      if (c.stated_value !== undefined) {
        assert.ok(stated.includes(c.stated_value), `${where}: stated_value ${c.stated_value} is not in the quote`);
        assert.ok(c.stated_unit && c.conversion, `${where}: a converted value needs stated_unit and conversion`);
        assert.equal(c.stated_unit, "kilometers", `${where}: only km to miles is a known conversion`);
        assert.equal(c.value, Math.round(c.stated_value * 0.621371), `${where}: conversion arithmetic`);
      } else {
        assert.ok(stated.includes(c.value), `${where}: value ${c.value} is not in the quote (${stated.join(", ")})`);
      }
    }
  });

  test(`${file}: a floor or an approximation is declared when the quote hedges`, () => {
    for (const c of doc.candidates) {
      const where = `${c.program}/${c.measure}`;
      if (/\b(more than|over|at least|exceed)/i.test(c.quote) && numbersIn(c.quote.replace(/^.*?\b(more than|over|at least|exceed\w*)/i, "")).includes(c.stated_value ?? c.value)) {
        assert.equal(c.bound, "at_least", `${where}: the quote says "more than" but bound is ${c.bound}`);
      }
      if (/\b(roughly|approximately|about|nearly|around)\s+[\d,]*\d/i.test(c.quote) && new RegExp(`(roughly|approximately|about|nearly|around)\\s+${c.value.toLocaleString("en-US")}`, "i").test(c.quote)) {
        assert.equal(c.bound, "approximate", `${where}: the quote hedges but bound is ${c.bound}`);
      }
    }
  });

  test(`${file}: no cell has two candidates`, () => {
    for (const c of doc.candidates) {
      const key = `${c.program}:${c.measure}`;
      assert.ok(!cells.has(key), `two candidates for ${key}: put the second reading in gaps for the owner to weigh`);
      cells.add(key);
    }
  });

  // A file is a full refresh of the scoreboard unless it says it covers
  // only what it lists. Such a file must say why it exists, and may hold
  // only partial figures (lane 33): a whole figure for a scoreboard cell
  // belongs in a full refresh, where a missing cell has to be explained.
  if (doc.covers !== undefined) {
    test(`${file}: a file that covers only what it lists says why, and holds only partial figures`, () => {
      assert.equal(doc.covers, "listed");
      assert.ok((doc._about ?? "").trim().length >= 80, "_about must say what the file is for and who asked");
      assert.ok(doc.candidates.length > 0);
      for (const c of doc.candidates) assert.ok(typeof c.partial === "string" && c.partial.trim().length >= 3, `${c.program}/${c.measure}: only a partial figure may be filed outside a full refresh`);
    });
    continue;
  }

  test(`${file}: every scoreboard cell has a candidate or an explained gap`, () => {
    const explained = new Set(doc.gaps.map((g) => `${g.program}:${g.measure}`));
    for (const g of doc.gaps) assert.ok(g.what.trim().length > 5 && g.needs.trim().length > 0, `${g.program}/${g.measure}: a gap must say what is missing and what it needs`);
    const missing: string[] = [];
    for (const p of RANKED_PROGRAMS) for (const m of MEASURES) if (!cells.has(`${p}:${m}`) && !explained.has(`${p}:${m}`)) missing.push(`${p}:${m}`);
    assert.deepEqual(missing, []);
  });
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall refresh candidate checks passed");
