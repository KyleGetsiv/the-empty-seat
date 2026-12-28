// One color per operator, close to its brand, used the same way everywhere.
// Run: npx tsx scripts/test-operator-colors.ts
// Plan: plans/lane-44-statement-and-colors.md.

import { strict as assert } from "assert";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { deepDiveInk, HUMAN_DRIVER_INK } from "@/lib/deep-dive-map";
import { FALLBACK_COLOR, PROGRAM_COLORS, colorDistance, companyColor, programColor } from "@/lib/operator-colors";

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

// Hue in degrees, saturation and lightness from 0 to 1.
function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

test("1. the owner's asks of 2026-12-28: Waymo blue, Tesla's red kept, Uber black, Avride purple, Zoox Amazon's orange", () => {
  assert.equal(programColor("tesla-robotaxi"), "#8A1E1E", "the red he said he likes, unchanged");
  assert.equal(programColor("uber-nuro-lucid"), "#000000");
  assert.equal(programColor("waymo-one"), "#0078FF", "Waymo's blue");
  const waymo = hsl(programColor("waymo-one"));
  assert.ok(waymo.h > 195 && waymo.h < 225 && waymo.l >= 0.45, "a light blue, not the site's navy");
  const avride = hsl(programColor("avride"));
  assert.ok(avride.h > 260 && avride.h < 295 && avride.s > 0.4, "a purple");
  // His second word the same day: Amazon's orange for Zoox, in place of the vehicle's green-teal.
  assert.equal(programColor("zoox"), "#FF9900");
  // DiDi is orange too. It is set redder, and the two stay well apart.
  assert.ok(hsl(programColor("didi")).h < 20 && colorDistance(programColor("zoox"), programColor("didi")) >= 30);
});

test("2. every color is a full hex value, and an operator with none is gray", () => {
  for (const [slug, hex] of Object.entries(PROGRAM_COLORS)) assert.match(hex, /^#[0-9A-F]{6}$/, slug);
  assert.equal(programColor("a-program-added-later"), FALLBACK_COLOR);
  assert.equal(programColor("motional"), FALLBACK_COLOR, "no color was confirmed for it");
  assert.ok(!Object.values(PROGRAM_COLORS).includes(FALLBACK_COLOR), "gray means no color of its own");
});

test("3. any two operators can be told apart, and each can be told from gray", () => {
  assert.ok(colorDistance("#000000", "#000000") === 0 && colorDistance("#000000", "#FFFFFF") > 99);
  const all = Object.entries({ ...PROGRAM_COLORS, "(no color)": FALLBACK_COLOR });
  let closest = { d: Infinity, pair: "" };
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const d = colorDistance(all[i][1], all[j][1]);
      if (d < closest.d) closest = { d, pair: `${all[i][0]} and ${all[j][0]}` };
    }
  }
  assert.ok(closest.d >= 25, `${closest.pair} are ${closest.d.toFixed(1)} apart; two markers in one city would read as one operator`);
  // A marker has to show on the map's pale ground, filled or as a ring.
  for (const [slug, hex] of all) assert.ok(colorDistance(hex, "#FAFAF7") >= 35, `${slug} is too faint on the map`);
});

test("4. one table, used by the landscape map, its legend, the CPUC chart and the deep dive maps", () => {
  assert.equal(companyColor("waymo"), programColor("waymo-one"));
  assert.equal(companyColor("zoox"), programColor("zoox"));
  assert.equal(companyColor("uber-nuro-lucid"), programColor("uber-nuro-lucid"));
  assert.equal(companyColor("someone-else"), FALLBACK_COLOR);
  for (const slug of ["tesla-robotaxi", "zoox"]) assert.equal(deepDiveInk(slug), programColor(slug));
  // A human-driver city on a deep dive map is gray, so no operator's own color may be that gray.
  assert.equal(HUMAN_DRIVER_INK, FALLBACK_COLOR);
  const uses: Record<string, string> = {
    "components/landscape/OperatorMap.tsx": "color: programColor(first.program_slug)",
    "components/landscape/OperatorMapClient.tsx": "backgroundColor: programColor(slug)",
    "components/landscape/CpucComparisonChart.tsx": "stroke={companyColor(s.key)}",
    "lib/deep-dive-map.ts": "PROGRAM_COLORS[programSlug]",
  };
  for (const [file, want] of Object.entries(uses)) assert.ok(readFileSync(file, "utf8").includes(want), file);
  // No second table: an operator's color is written out in one file only.
  const own = Object.values(PROGRAM_COLORS).filter((hex) => hex !== "#000000");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []));
  for (const file of [...walk("components"), ...walk("lib"), ...walk("app")]) {
    if (file === "lib/operator-colors.ts") continue;
    const text = readFileSync(file, "utf8").toUpperCase();
    for (const hex of own) assert.ok(!text.includes(hex), `${file} writes ${hex} out again`);
  }
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall operator color tests passed");
