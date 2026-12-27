// Phone layout guards. Reads the source; no browser, no database.
// Run: npx tsx scripts/test-phone-layout.ts
// Plan: plans/lane-30-phone-layout.md.
//
// These cannot prove a page looks right on a phone. They hold the three
// things the 2026-12-26 scrub found, so they do not come back: a table cut
// off at the screen edge with no hint, navigation links off screen, and a
// sentence that asks a phone reader to hover.

import { strict as assert } from "assert";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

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

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

// Everything a visitor can see. The admin is used at a desk.
const PUBLIC_FILES = [...walk("components"), ...walk("app")].filter((f) => !/(^|\/)admin(\/|$)/.test(f));

test("1. every public table sits inside WideTable", () => {
  let tables = 0;
  for (const file of PUBLIC_FILES) {
    // The Markdown renderer wraps its own tables in a scrolling div; its
    // tables come from the owner's text and have no fixed column count.
    if (file.endsWith("components/ui/MarkdownBody.tsx")) continue;
    const src = readFileSync(file, "utf8");
    const opens = [...src.matchAll(/<table\b/g)];
    tables += opens.length;
    for (const m of opens) {
      const before = src.slice(0, m.index);
      const open = before.lastIndexOf("<WideTable");
      const closed = before.lastIndexOf("</WideTable>");
      assert.ok(open > closed, `${file}: a <table> outside <WideTable>`);
    }
  }
  assert.ok(tables >= 5, `expected the five known tables, found ${tables}`);
});

test("2. WideTable shows a hint below a named width and labels its scrolling region", () => {
  const src = readFileSync("components/ui/WideTable.tsx", "utf8");
  assert.ok(src.includes('md: "md:hidden"') && src.includes('lg: "lg:hidden"'), "the hint must be hidden by a class Tailwind can read whole");
  assert.ok(src.includes("{hint}"));
  assert.ok(src.includes('role="region"') && src.includes("aria-label={label}") && src.includes("tabIndex={0}"));
  assert.ok(src.includes("overflow-x-auto"));
  // Every use names all three, so no table gets a region without a hint.
  for (const file of PUBLIC_FILES) {
    const uses = readFileSync(file, "utf8").match(/<WideTable\b[^>]*>/g) ?? [];
    for (const use of uses) for (const prop of ["label=", "hint=", "fitsFrom="]) assert.ok(use.includes(prop), `${file}: <WideTable> without ${prop}`);
  }
});

test("3. the phone navigation shows every link and wraps", () => {
  const src = readFileSync("components/sections/PageShell.tsx", "utf8");
  const nav = src.slice(src.indexOf('aria-label="Mobile navigation"'));
  const block = nav.slice(0, nav.indexOf("</nav>"));
  assert.ok(block.includes("flex-wrap"), "the row must wrap, or links leave the screen");
  assert.ok(!block.includes("overflow-x-auto"), "a scrolling row hid the last links with nothing to say so");
  assert.ok(/\{navLinks\.map\(/.test(block), "every link, from the same list as the desktop navigation");
  assert.ok(!/navLinks\s*\.\s*(slice|filter)/.test(src), "no link is dropped on a phone");
  // Two rows are not pinned to the top of a phone screen.
  const header = src.slice(src.indexOf("<header"), src.indexOf(">", src.indexOf("<header")));
  assert.ok(header.includes("lg:sticky") && !/(^|[\s"])sticky/.test(header.replace("lg:sticky", "")), header);
});

test("4. no sentence asks a phone reader to hover without another way", () => {
  for (const file of PUBLIC_FILES) {
    const src = readFileSync(file, "utf8");
    // Visible text only: drop class names (hover:, group-hover) and comments.
    const text = src.replace(/className=(?:"[^"]*"|\{`[^`]*`\})/g, "").replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of text.matchAll(/\b[Hh]over\s+(?:a|an|any|the|over|each)\b/g)) {
      const lead = text.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
      assert.ok(/tap or $/.test(lead) || /on a computer, $/.test(lead), `${file}: "${text.slice(Math.max(0, m.index - 24), m.index + 40).replace(/\s+/g, " ")}"`);
    }
  }
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall phone-layout tests passed");
