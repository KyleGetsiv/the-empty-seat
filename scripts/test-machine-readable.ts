// The machine-readable layer: sitemap, robots, llms.txt, Dataset markup.
// No database. Run: npx tsx scripts/test-machine-readable.ts
// Plan: plans/lane-39-machine-readable.md (part 39a).

import { strict as assert } from "assert";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DatasetJsonLd } from "@/components/data/DatasetJsonLd";
import { MACHINE_FILES, START_PAGES, browserSample, checkPage, isMachineFile, machineFileFindings, visibleText } from "@/lib/checks/live-site";
import { LICENSE } from "@/lib/data-export";
import { isSitePublic, siteOrigin } from "@/lib/site";
import { EXCLUDED_ROUTES, STATIC_ROUTES, datasetJsonLd, jsonLdText, llmsText, robotsRules, sitemapEntries } from "@/lib/site-map";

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

const ORIGIN = "https://example.test";
const OPERATORS = [
  { slug: "waymo-one", name: "Waymo One" },
  { slug: "tesla-robotaxi", name: "Tesla Robotaxi" },
];

// Every page.tsx under app/ that takes no parameter, as a path. Route groups
// "(name)" are not part of the address.
function pagePaths(dir: string, segments: string[] = []): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...pagePaths(full, /^\(.*\)$/.test(name) ? segments : [...segments, name]));
    } else if (name === "page.tsx") {
      out.push(`/${segments.join("/")}`);
    }
  }
  return out;
}

test("1. robots lets any agent read; the sitemap is named only with the switch on, and the noindex marks hold until then", () => {
  // Re-pointed by lane 78 (the owner, 2026-12-31: "make sure the website is viewable by other LLMs and
  // agents", and on a card "Any agent, no search listing"). Before it this test held robots.txt closed to
  // every crawler while the switch was off, which is what made assistants refuse the link.
  const before = robotsRules(false, ORIGIN);
  assert.deepEqual(before, { rules: { userAgent: "*", allow: "/", disallow: "/admin" } });
  assert.equal(robotsRules(false, ORIGIN).sitemap, undefined);
  const open = robotsRules(true, ORIGIN);
  assert.deepEqual(open.rules, before.rules);
  assert.equal(open.sitemap, `${ORIGIN}/sitemap.xml`);
  // What keeps the pages out of search results before launch is unchanged and still on the switch.
  const proxy = readFileSync("proxy.ts", "utf8");
  assert.ok(proxy.includes('if (!sitePublic && isPublicPath) {') && proxy.includes('"noindex, nofollow, noarchive"'));
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.ok(/sitePublic\s*\?\s*\{\}\s*:\s*\{\s*robots:\s*\{\s*index: false,/.test(layout), "the meta robots tag");
});

test("1b. only the exact string true opens the site, and one helper is the switch everywhere", () => {
  assert.equal(isSitePublic("true"), true);
  for (const v of [undefined, "", "false", "TRUE", "1", "yes", " true"]) assert.equal(isSitePublic(v), false, String(v));
  // The header, the meta tag and robots.txt all ask the same function.
  for (const file of ["proxy.ts", "app/layout.tsx", "app/robots.ts"]) {
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes("isSitePublic()"), `${file} does not use the shared switch`);
    assert.ok(!/process\.env\.SITE_PUBLIC/.test(src), `${file} reads SITE_PUBLIC on its own`);
  }
  // Read by name, so a bundler cannot lose it.
  assert.ok(/process\.env\.SITE_PUBLIC\b/.test(readFileSync("lib/site.ts", "utf8")));
});

test("1c. the origin prefers the custom domain, then production, then the preview", () => {
  assert.equal(siteOrigin({ NEXT_PUBLIC_SITE_URL: "https://theemptyseat.test/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" }), "https://theemptyseat.test");
  assert.equal(siteOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app", VERCEL_URL: "y.vercel.app" }), "https://x.vercel.app");
  assert.equal(siteOrigin({ VERCEL_URL: "y.vercel.app" }), "https://y.vercel.app");
  assert.equal(siteOrigin({}), "http://localhost:3000");
});

test("2. every public page that takes no parameter is in the sitemap list or excluded with a reason", () => {
  const listed = new Set(STATIC_ROUTES.map((r) => r.path));
  const all = pagePaths("app").filter((p) => !p.includes("[") && !/^\/(admin|auth|api)(\/|$)/.test(p));
  assert.ok(all.length >= 12, `only ${all.length} pages found; the file walk is broken`);
  for (const p of all) {
    assert.ok(listed.has(p) || p in EXCLUDED_ROUTES, `${p} is a public page that is neither in STATIC_ROUTES nor in EXCLUDED_ROUTES`);
    assert.ok(!(listed.has(p) && p in EXCLUDED_ROUTES), `${p} is both listed and excluded`);
  }
  // And the reverse: nothing is listed that does not exist.
  for (const r of STATIC_ROUTES) assert.ok(all.includes(r.path), `${r.path} is listed but has no page`);
  for (const p of Object.keys(EXCLUDED_ROUTES)) assert.ok(all.includes(p), `${p} is excluded but has no page`);
  for (const r of STATIC_ROUTES) assert.ok(!/^\/(admin|auth|api|preview)/.test(r.path));
  // The files the sitemap and llms.txt name are real routes.
  for (const f of ["app/(public)/data/scoreboard.csv/route.ts", "app/(public)/data/scoreboard.json/route.ts", "app/llms.txt/route.ts", "app/sitemap.ts", "app/robots.ts"]) assert.ok(existsSync(f), f);
});

test("3. the sitemap turns slugs into absolute addresses, once each", () => {
  const entries = sitemapEntries(`${ORIGIN}/`, { operators: ["waymo-one", "zoox"], cities: ["austin-metro"], earnings: ["alphabet-q3-2026-earnings-call"] });
  const urls = entries.map((e) => e.url);
  assert.ok(urls.includes(`${ORIGIN}/`));
  assert.ok(urls.includes(`${ORIGIN}/operators/zoox`));
  assert.ok(urls.includes(`${ORIGIN}/cities/austin-metro`));
  assert.ok(urls.includes(`${ORIGIN}/earnings/alphabet-q3-2026-earnings-call`));
  assert.ok(urls.includes(`${ORIGIN}/data/scoreboard.json`));
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(urls.length, STATIC_ROUTES.length + 2 + 4);
  for (const u of urls) assert.ok(u.startsWith(`${ORIGIN}/`) && !u.includes("//", 9), u);
  for (const p of Object.keys(EXCLUDED_ROUTES)) assert.ok(!urls.includes(`${ORIGIN}${p}`), p);
});

test("4. llms.txt names the data files, the methodology, the license and each operator, with no em dash", () => {
  const text = llmsText(ORIGIN, OPERATORS);
  assert.ok(text.startsWith("# The Empty Seat\n"));
  assert.ok(text.includes(`${ORIGIN}/data/scoreboard.json`));
  assert.ok(text.includes(`${ORIGIN}/changelog/feed.xml`), "the feed is named for a model that wants what changed");
  assert.ok(text.includes(`${ORIGIN}/data/scoreboard.csv`));
  assert.ok(text.includes(`${ORIGIN}/methodology`));
  assert.ok(text.includes(LICENSE.url));
  assert.ok(text.includes(`[Tesla Robotaxi](${ORIGIN}/operators/tesla-robotaxi)`));
  assert.ok(text.includes("It never means zero."));
  for (const r of STATIC_ROUTES) assert.ok(text.includes(`](${ORIGIN}${r.path === "/" ? "/" : r.path})`), r.path);
  assert.ok(!text.includes("\u2014"));
  assert.ok(!/\bTODO\b|undefined/.test(text));
});

test("6. the Dataset markup is valid JSON, carries the license, and cannot close its own script tag", () => {
  const range = { oldest: "2026-08-01", newest: "2026-12-22" };
  const html = renderToStaticMarkup(createElement(DatasetJsonLd, { origin: ORIGIN, range }));
  const body = html.match(/^<script type="application\/ld\+json">([\s\S]*)<\/script>$/)?.[1];
  assert.ok(body, "not a single ld+json script tag");
  const data = JSON.parse(body!);
  assert.equal(data["@type"], "Dataset");
  assert.equal(data.license, LICENSE.url);
  assert.equal(data.url, `${ORIGIN}/data`);
  assert.equal(data.temporalCoverage, "2026-08-01/2026-12-22");
  assert.equal(data.dateModified, "2026-12-22");
  assert.deepEqual(data.distribution.map((d: { contentUrl: string }) => d.contentUrl), [`${ORIGIN}/data/scoreboard.csv`, `${ORIGIN}/data/scoreboard.json`]);
  // Nothing in the markup is shown as text, so its ISO dates are not "raw dates" on the page.
  assert.equal(visibleText(html), "");
  assert.ok(!("temporalCoverage" in datasetJsonLd(ORIGIN, null)));
  assert.ok(!jsonLdText({ name: "</script><script>alert(1)</script>" }).includes("</script>"));
});

test("7. the site check visits the machine files by name and never sends them to the browser pass", () => {
  assert.deepEqual([...MACHINE_FILES], ["/robots.txt", "/sitemap.xml", "/llms.txt", "/changelog/feed.xml"]);
  for (const f of MACHINE_FILES) assert.ok(isMachineFile(f));
  assert.ok(!isMachineFile("/"));
  assert.ok(readFileSync("scripts/check-live-site.ts", "utf8").includes("[...START_PAGES, ...MACHINE_FILES]"));
  const sample = browserSample([...START_PAGES, ...MACHINE_FILES, "/data/scoreboard.csv"]);
  for (const f of [...MACHINE_FILES, "/data/scoreboard.csv"]) assert.ok(!sample.includes(f), f);
});

test("8. the site check passes the real files and fails broken ones", () => {
  const kinds = (page: string, body: string) => machineFileFindings(page, body).filter((f) => f.kind === "error").map((f) => f.check);
  const notes = (page: string, body: string) => machineFileFindings(page, body).filter((f) => f.kind === "warning").map((f) => f.check);
  const robots = (r: ReturnType<typeof robotsRules>) =>
    `User-Agent: ${r.rules.userAgent}\n${r.rules.allow ? `Allow: ${r.rules.allow}\n` : ""}${r.rules.disallow ? `Disallow: ${r.rules.disallow}\n` : ""}${r.sitemap ? `\nSitemap: ${r.sitemap}\n` : ""}`;
  // Before launch is fine and says so in a note (the same note as before lane 78, so the launch
  // checklist's "the note must be gone" still holds); at launch it is fine and silent.
  assert.deepEqual(kinds("/robots.txt", robots(robotsRules(false, ORIGIN))), []);
  assert.deepEqual(notes("/robots.txt", robots(robotsRules(false, ORIGIN))), ["site is closed to search engines"]);
  assert.deepEqual(machineFileFindings("/robots.txt", robots(robotsRules(true, ORIGIN))), []);
  // Re-pointed by lane 78: "allows crawling and names no sitemap" was a problem and is now the state
  // before launch. Closed to every crawler is still read, with a note of its own.
  assert.deepEqual(kinds("/robots.txt", "User-Agent: *\nAllow: /\n"), []);
  assert.deepEqual(notes("/robots.txt", "User-Agent: *\nDisallow: /\n"), ["site is closed to every crawler"]);
  // Half thrown is still a problem.
  assert.deepEqual(kinds("/robots.txt", `User-Agent: *\nDisallow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`), ["robots.txt is neither open nor closed"]);
  assert.deepEqual(kinds("/robots.txt", "hello"), ["robots.txt has no rules"]);

  const xml = (urls: string[]) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
  const many = Array.from({ length: 25 }, (_, i) => `${ORIGIN}/earnings/doc-${i}`);
  assert.deepEqual(kinds("/sitemap.xml", xml(many)), []);
  assert.deepEqual(kinds("/sitemap.xml", xml(many.slice(0, 5))), ["sitemap is empty or short"]);
  assert.deepEqual(kinds("/sitemap.xml", xml([...many, "http://localhost:3000/fleet"])), ["sitemap lists an address it should not"]);
  assert.deepEqual(kinds("/sitemap.xml", xml([...many, `${ORIGIN}/admin/review`])), ["sitemap lists an address it should not"]);

  assert.deepEqual(machineFileFindings("/llms.txt", llmsText(ORIGIN, OPERATORS)), []);
  assert.deepEqual(kinds("/llms.txt", "# Something else"), ["llms.txt is missing its title, the data file or the methodology"]);
  assert.deepEqual(kinds("/llms.txt", "<!DOCTYPE html><html><body>This page could not be found</body></html>"), ["file is an error page"]);
  assert.deepEqual(checkPage("/llms.txt", 404, "").map((f) => f.check), ["page did not load"]);
  assert.deepEqual(checkPage("/llms.txt", 200, llmsText(ORIGIN, OPERATORS)), []);
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall machine-readable tests passed");
