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

test("5. the page widens on a desktop only, and a page of text keeps a reading width on the same left edge", () => {
  // The owner, 2026-12-30: on a desktop the site felt forced into the centre.
  const c = readFileSync("components/ui/Container.tsx", "utf8");
  assert.ok(c.includes('export const CONTAINER_WIDTH = "max-w-5xl xl:max-w-7xl 2xl:max-w-[90rem]"'), "the phone and tablet width is unchanged; wider from xl");
  assert.ok(c.includes('{narrow ? <div className="max-w-3xl">{children}</div> : children}'));
  // No public page narrows the container itself any more: that centred a
  // column of text away from the edge every other page starts on.
  const pages = ["app/(public)/methodology/page.tsx", "app/(public)/methodology/sources/page.tsx", "app/(public)/earnings/page.tsx", "app/(public)/earnings/[slug]/page.tsx", "app/(public)/milestones/[id]/page.tsx", "app/(public)/landscape/page.tsx"];
  for (const page of pages) {
    const src = readFileSync(page, "utf8");
    assert.ok(!/<Container[^>]*max-w-/.test(src), page);
    assert.ok(src.includes("<Container narrow"), page);
  }
});

test("6. a wide table's scrolling region holds the hidden text inside it, so the page itself never scrolls sideways", () => {
  // A "sr-only" span is positioned absolutely. Inside a table wider than its region it
  // sat past the region's right edge, unclipped, and the whole page gained a sideways
  // scroll bar (found on /waymo/financials at 1,440 pixels wide, 2026-12-30).
  const wide = readFileSync("components/ui/WideTable.tsx", "utf8");
  assert.ok(wide.includes("<div className={`relative overflow-x-auto"), "the region is the containing block for what is positioned inside it");
  // The case that showed it is still there to be held.
  assert.ok(readFileSync("components/waymo/RevenueBuild.tsx", "utf8").includes('<span className="sr-only">'));
});

test("7. the mark beside the site's name: two drawings at 26 pixels, one on a phone, and the link is still named for the site", () => {
  // The owner, 2026-12-30: the Zoox robotaxi and the Cybercab beside "The Empty Seat" on every page; on a phone, the Zoox alone.
  const shell = readFileSync("components/sections/PageShell.tsx", "utf8");
  assert.ok(shell.includes('{ src: "/brand/mark-zoox.png", width: 177, height: 104 }') && shell.includes('{ src: "/brand/mark-cybercab.png", width: 212, height: 104 }'));
  assert.ok(shell.indexOf("/brand/mark-zoox.png") < shell.indexOf("/brand/mark-cybercab.png"), "the Zoox is first, so it is the one a phone keeps");
  assert.ok(shell.includes('className={`h-[26px] w-auto ${i > 0 ? "hidden sm:block" : ""}`}'));
  // Decoration: no alternative text, hidden from a screen reader, so the link reads "The Empty Seat" and nothing else.
  assert.ok(shell.includes('alt=""') && shell.includes('aria-hidden="true"'));
  for (const file of ["public/brand/mark-zoox.png", "public/brand/mark-cybercab.png"]) {
    const bytes = readFileSync(file);
    assert.ok(bytes.length > 2000 && bytes.length < 40000, `${file} is ${bytes.length} bytes`);
    // A PNG's size is in its header: the files are the size the page says they are.
    assert.equal(bytes.readUInt32BE(20), 104, `${file} height`);
  }
  assert.equal(readFileSync("public/brand/mark-zoox.png").readUInt32BE(16), 177);
  assert.equal(readFileSync("public/brand/mark-cybercab.png").readUInt32BE(16), 212);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall phone-layout tests passed");
