// A map that cannot start must not take the page down with it.
// No database. Run: npx tsx scripts/test-map-unavailable.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { MAP_UNAVAILABLE_TEXT, startMap } from "@/lib/map-unavailable";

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

const box = () => {
  const attrs: Record<string, string> = {};
  return { textContent: "", style: {} as Record<string, string>, setAttribute: (k: string, v: string) => void (attrs[k] = v), attrs };
};

test("a map that starts is returned and the box is left alone", () => {
  const b = box();
  const map = { ok: true };
  assert.equal(startMap(b as unknown as HTMLElement, () => map), map);
  assert.equal(b.textContent, "");
});

test("a map that throws is caught: null comes back and the box says why it is empty", () => {
  const b = box();
  const warn = console.warn;
  console.warn = () => {};
  try {
    const got = startMap(b as unknown as HTMLElement, () => {
      throw new Error("Failed to initialize WebGL");
    });
    assert.equal(got, null);
  } finally {
    console.warn = warn;
  }
  assert.equal(b.textContent, MAP_UNAVAILABLE_TEXT);
  assert.equal(b.attrs.role, "note");
  assert.ok(!MAP_UNAVAILABLE_TEXT.includes("\u2014"));
});

test("every map on the site starts through startMap and stops there when it fails", () => {
  for (const file of ["components/operations/CoverageMap.tsx", "components/landscape/OperatorMap.tsx"]) {
    const src = readFileSync(file, "utf8");
    assert.equal(src.split("new mapboxgl.Map(").length - 1, 1, file);
    const at = src.indexOf("new mapboxgl.Map(");
    const start = src.indexOf("startMap(");
    assert.ok(start > 0 && start < at && at - start < 120, `${file}: the map is made inside startMap`);
    assert.ok(src.includes("if (!started) return;"), `${file}: nothing else runs without a map`);
  }
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall map fallback tests passed");
