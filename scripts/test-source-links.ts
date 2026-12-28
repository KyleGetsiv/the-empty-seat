// Source dates on the scoreboard, and where a link that leaves the site opens.
// No database.
// Run: npx tsx scripts/test-source-links.ts
// Plan: plans/lane-43-maps-and-financials.md.

import { strict as assert } from "assert";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { TexasAuthorizedLine } from "@/components/regulators/TexasAuthorized";
import { PartialLine } from "@/components/scoreboard/PartialLine";
import { CellBody, formatDate, formatMonthYear } from "@/components/scoreboard/Scoreboard";
import { MarkdownBody } from "@/components/ui/MarkdownBody";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { visibleText } from "@/lib/checks/live-site";
import { OUTSIDE_LINK, isOutsideLink } from "@/lib/links";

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

const flat = (html: string) => visibleText(html).replace(/\s+/g, " ").trim();

test("1. the short date is month and year, and the long date is unchanged", () => {
  assert.equal(formatMonthYear("2026-12-22"), "Dec 2026");
  assert.equal(formatMonthYear("2026-08-15"), "Aug 2026");
  // The first and last day of a month stay in that month: no time zone drift.
  assert.equal(formatMonthYear("2026-01-01"), "Jan 2026");
  assert.equal(formatMonthYear("2026-12-31"), "Dec 2026");
  assert.equal(formatMonthYear("2026-09"), "Sep 2026");
  assert.equal(formatMonthYear("not a date"), "not a date");
  assert.equal(formatDate("2026-12-22"), "Dec 22, 2026");
});

const cell = (over: Record<string, unknown> = {}) => ({ value: 7000, asOf: "2026-12-22", tier: "company_disclosed", sourceUrl: "https://example.com/release", ...over });
const renderCell = (c: unknown, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(TooltipProvider, null, createElement(CellBody, { cell: c, isLeader: false, stale: false, note: null, withheld: false, dateLabel: { prefix: "as of", explain: null }, compact: true, ...extra } as never)));

test("2. a scoreboard cell shows month and year as the source link, and keeps the full date one tap away", () => {
  const out = renderCell(cell());
  assert.equal(flat(out), "7,000 Dec 2026");
  assert.match(out, /<a href="https:\/\/example\.com\/release"[^>]*>Dec 2026<\/a>/);
  // The day is not lost: the tooltip on the number still gives it.
  const tip = readFileSync("components/scoreboard/Scoreboard.tsx", "utf8");
  assert.ok(tip.includes("{dateLabel.prefix.charAt(0).toUpperCase() + dateLabel.prefix.slice(1)} {date}."));
  // With no source there is no link, and the short date still shows.
  assert.equal(flat(renderCell(cell({ sourceUrl: null }))), "7,000 Dec 2026");
  // The operator profile's longer cell keeps the full date.
  const long = renderCell(cell(), { compact: false });
  assert.ok(flat(long).includes("as of Dec 22, 2026"));
});

test("3. the lines under a fleet cell use the same short date", () => {
  const partial = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(PartialLine, { line: { value: 300, covers: "Cybercabs in Austin", asOf: "2026-10-10", tier: "press_reported", sourceUrl: "https://example.com/a", notes: null } } as never)));
  assert.match(partial, />Oct 2026<\/a>/);
  assert.ok(!flat(partial).includes("Oct 10, 2026"), "the day is in the tooltip, not on the line");
  assert.ok(readFileSync("components/scoreboard/PartialLine.tsx", "utf8").includes("<span>As of {formatDate(line.asOf)}.</span>"));
  const texas = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(TexasAuthorizedLine, { point: { value: 2295, asOf: "2026-12-14", sourceUrl: "https://www.txdmv.gov/x.pdf", change: null } } as never)));
  assert.ok(readFileSync("components/regulators/TexasAuthorized.tsx", "utf8").includes("<span>Report data as of {shortDate(point.asOf)}.</span>"));
  assert.match(texas, />Dec 2026<\/a>/);
  assert.ok(flat(texas).includes("2,295 authorized in Texas"));
});

test("4. which links leave the site", () => {
  for (const out of ["https://waymo.com/blog", "http://example.com", "HTTPS://EXAMPLE.COM", " https://example.com "]) assert.equal(isOutsideLink(out), true, out);
  for (const stay of ["/methodology", "#method", "mailto:a@b.c", "", null, undefined, "data.csv", "//example.com"]) assert.equal(isOutsideLink(stay), false, String(stay));
  assert.deepEqual(OUTSIDE_LINK, { target: "_blank", rel: "noopener noreferrer" });
});

test("5. in owner-written text, an outside link opens a new tab and a link within the site does not", () => {
  const html = renderToStaticMarkup(createElement(MarkdownBody, { content: "See [Robotaxi Tracker](https://robotaxitracker.com) and the [scoreboard](/)." }));
  assert.match(html, /<a href="https:\/\/robotaxitracker\.com" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /<a href="\/" class=/);
  assert.equal((html.match(/target="_blank"/g) ?? []).length, 1);
});

// Every <a> on the public pages, read from the source.
interface Anchor { file: string; line: number; href: string; target: string | null; rel: string | null }
function anchors(): Anchor[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (!/admin/.test(path)) walk(path);
      } else if (name.endsWith(".tsx")) files.push(path);
    }
  };
  walk("app/(public)");
  walk("components");
  const out: Anchor[] = [];
  for (const file of files) {
    const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "a") {
        const attr = (n: string) => node.attributes.properties.filter(ts.isJsxAttribute).find((a) => a.name.getText() === n)?.initializer?.getText() ?? null;
        out.push({ file, line: src.getLineAndCharacterOfPosition(node.getStart()).line + 1, href: attr("href") ?? "", target: attr("target"), rel: attr("rel") });
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }
  return out;
}

// A link is known to stay on the site when its address is written out and
// starts with "/", "#" or "mailto:", or is one of the few named values below
// that only ever hold a path on this site. Anything else is treated as
// leaving, so a new source link cannot be added without the new-tab pair.
const STAYS = [/^"(\/|#|mailto:)/, /^\{`(\/|#)/, /^\{FEED_PATH\}$/, /^\{link\.href\}$/];
const STAYS_BY_FILE: Record<string, RegExp> = {
  // These take an address from their caller; each caller is checked below.
  "components/ui/Button.tsx": /^\{href\}$/,
  "components/ui/LinkedSentence.tsx": /^\{href\}$/,
  // Branches on isOutsideLink itself (test 5).
  "components/ui/MarkdownBody.tsx": /^\{href\}$/,
  // Operator and measure pages of this site.
  "components/changelog/ChangelogBody.tsx": /^\{entry\.(whoHref|whatHref)\}$/,
};
const stays = (a: Anchor) => STAYS.some((re) => re.test(a.href)) || (STAYS_BY_FILE[a.file]?.test(a.href) ?? false);

test("6. every link that leaves a public page opens in a new tab", () => {
  const all = anchors();
  assert.ok(all.length >= 50, `found ${all.length} links`);
  const leaving = all.filter((a) => !stays(a));
  assert.ok(leaving.length >= 25, `found ${leaving.length} outside links`);
  const bad = leaving.filter((a) => a.target !== '"_blank"' || !(a.rel ?? "").includes("noopener"));
  assert.deepEqual(bad.map((a) => `${a.file}:${a.line} ${a.href}`), []);
  // And none that stays is sent to a new tab.
  const wrong = all.filter((a) => stays(a) && a.target !== null && a.file !== "components/ui/MarkdownBody.tsx");
  assert.deepEqual(wrong.map((a) => `${a.file}:${a.line} ${a.href}`), []);
  // The scoreboard's own three kinds of source link are among them.
  for (const file of ["components/scoreboard/Scoreboard.tsx", "components/scoreboard/PartialLine.tsx", "components/regulators/TexasAuthorized.tsx", "components/scoreboard/TestingLine.tsx"]) {
    assert.ok(leaving.some((a) => a.file === file), `${file} has an outside link`);
  }
});

test("7. the shared link components are only handed addresses on this site", () => {
  // LinkedSentence and Button put their address in a plain <a>. If a caller
  // ever passes an outside address, this fails and the component must branch.
  const callers: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".tsx")) callers.push(path);
    }
  };
  walk("app/(public)");
  walk("components");
  for (const file of callers) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/<(LinkedSentence|Button)\b[^>]*\bhref=("[^"]*"|\{[^}]*\})/g)) {
      assert.ok(/^"(\/|#|mailto:)/.test(m[2]) || /^\{`\//.test(m[2]), `${file}: <${m[1]} href=${m[2]}> may leave the site`);
    }
  }
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall source link tests passed");
