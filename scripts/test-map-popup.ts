// The popup every map shows for a city: operator first, city under it,
// nothing from the database written as markup. No database, no map.
// Run: npx tsx scripts/test-map-popup.ts
// Plan: plans/lane-52-financials-name-and-notes.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { escapeHtml, popupHtml } from "@/lib/map-popup";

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

test("1. the operator is the bold first line, the city is under it, the rest is gray", () => {
  const html = popupHtml("Waymo", "Phoenix", ["Oct 2020", "315 sq mi", "Public"]);
  const bold = html.indexOf('<div style="font-weight:600;font-size:14px;">Waymo</div>');
  const city = html.indexOf("<div>Phoenix</div>");
  assert.ok(bold > 0 && city > bold, "operator, then city");
  assert.equal((html.match(/font-weight:600/g) ?? []).length, 1, "one bold line");
  const gray = [...html.matchAll(/<div style="color:#6B6B6B;">([^<]*)<\/div>/g)].map((m) => m[1]);
  assert.deepEqual(gray, ["Oct 2020", "315 sq mi", "Public"]);
  assert.ok(html.indexOf("Oct 2020") > city);
});

test("2. a line that does not apply is left out", () => {
  const html = popupHtml("Zoox", "Las Vegas", ["Open to the public", "", null, undefined, false, "  "]);
  assert.equal((html.match(/color:#6B6B6B/g) ?? []).length, 1);
  assert.ok(!html.includes("null") && !html.includes("undefined") && !html.includes("false"));
  assert.equal((popupHtml("Zoox", "Las Vegas").match(/color:#6B6B6B/g) ?? []).length, 0);
});

test("3. nothing from the database is written as markup", () => {
  const nasty = `<img src=x onerror="alert(1)">`;
  const html = popupHtml(nasty, nasty, [nasty, `Tom's & "Co" <b>`]);
  assert.ok(!html.includes("<img") && !html.includes("<b>") && !html.includes('onerror="'));
  assert.equal((html.match(/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/g) ?? []).length, 3);
  assert.ok(html.includes("Tom&#39;s &amp; &quot;Co&quot; &lt;b&gt;"));
  assert.equal(escapeHtml("a & b"), "a &amp; b");
  // The only tags in the output are the function's own divs.
  assert.deepEqual([...new Set([...html.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]))], ["div"]);
});

test("4. all three maps use it, each with its operator first, and none writes popup markup by hand", () => {
  const files: Record<string, string> = {
    "components/landscape/OperatorMap.tsx": "popupHtml(p.program, p.name, [",
    "components/deepdive/DeepDiveMap.tsx": "popupHtml(name, p.name, [",
    "components/operations/CoverageMap.tsx": "popupHtml(name, p.name, p.launch_date ? [",
  };
  for (const [file, call] of Object.entries(files)) {
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes('import { popupHtml } from "@/lib/map-popup";'), file);
    assert.ok(src.includes(call), `${file}: ${call}`);
    assert.equal((src.match(/\.setHTML\(/g) ?? []).length, 1, `${file}: one popup`);
    assert.ok(!/setHTML\(\s*`/.test(src) && !src.includes("font-weight:600"), `${file} still writes popup markup itself`);
  }
  // The Waymo map is told its operator's name from the company row; it does not spell it.
  const ops = readFileSync("components/sections/Operations.tsx", "utf8");
  assert.ok(ops.includes('.select("id, display_name")') && ops.includes("<CoverageMapClient name={name} cities={mapCities} />"));
  assert.ok(!/popupHtml\("/.test(readFileSync("components/operations/CoverageMap.tsx", "utf8")), "no operator name written into the map");
});

if (failures > 0) {
  console.error(`\n${failures} map popup test(s) failed`);
  process.exit(1);
}
console.log("\nall map popup tests passed");
