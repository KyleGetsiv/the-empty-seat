// The live-site check's rules. No network. Run: npx tsx scripts/test-live-site-check.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { cutMidSentence, maybeCutAtComma, CHROME_FLAGS, START_PAGES, browserFindings, browserPassProblems, browserSample, cutAtAbbreviation, quoteFindings, checkPage, internalLinks, runFailed, summarize, textFindings, unsourcedFigures, visibleText, warnings } from "@/lib/checks/live-site";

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

const filler = "<p>" + "Robotaxi operators compared on four measures with sources. ".repeat(6) + "</p>";
const page = (body: string) => `<html><head><style>.a{color:red}</style><script>var x = undefined; // TODO</script></head><body>${filler}${body}</body></html>`;
const kinds = (fs: { check: string }[]) => fs.map((f) => f.check);

test("visible text leaves out scripts, styles and tags", () => {
  const t = visibleText(page("<p>Fleet&nbsp;size &amp; cities</p>"));
  assert.ok(t.includes("Fleet size & cities"));
  assert.ok(!t.includes("undefined") && !t.includes("color:red"));
});

test("a clean page has no findings, and code in a script tag is not a finding", () => {
  assert.deepEqual(checkPage("/cities", 200, page("<p>Fifteen cities are open to public riders.</p>")), []);
});

test("each thing seen on the live site on 2026-12-24 is caught", () => {
  const cases: [string, string][] = [
    ["<p>Replace the Finviz copy with WeRide's SEC 6-K or IR URL before publishing.</p>", "note to the reviewer shown to readers"],
    ["<p>the first dry run did not find it word for word</p>", "note to the reviewer shown to readers"],
    ["<p>proposed earlier in this batch</p>", "note to the reviewer shown to readers"],
    ["<p>Promoted from the 6-K for Q2 2026.</p>", "note to the reviewer shown to readers"],
    ["<p>Fleet: undefined vehicles</p>", "broken value"],
    ["<p>as of Invalid Date</p>", "broken value"],
    ["<p>NaN miles</p>", "broken value"],
    ["<p>TODO: user to replace with final copy</p>", "placeholder left in"],
    ["<p>Application error: a server-side exception has occurred</p>", "error page"],
  ];
  for (const [body, check] of cases) assert.ok(kinds(textFindings("/x", page(body))).includes(check), body);
  assert.ok(kinds(textFindings("/x", "<html><body>short</body></html>")).includes("empty page"));
});

test("the other two things seen live are caught: a caveat cut at an abbreviation, and table cells or half a sentence shown as a quote", () => {
  // Waymo's cities caveat as it rendered on 2026-12-24.
  const cut = page("<button>&#x27;Commercial service&#x27; in 15 U.S.</button>");
  assert.deepEqual(kinds(cutAtAbbreviation("/", cut)), ["sentence cut at an abbreviation"]);
  assert.ok(kinds(checkPage("/", 200, cut)).includes("sentence cut at an abbreviation"));
  assert.deepEqual(cutAtAbbreviation("/", page("<button>'Commercial service' in 15 U.S. cities; the same post says fifteen.</button><p>Headquartered in the U.S.</p>")), []);

  const cells = page("<blockquote>&ldquo;667,356 99,539 370,597 321,499 47,953 170,982&rdquo;</blockquote>");
  assert.deepEqual(kinds(quoteFindings("/earnings", cells)), ["table cells shown as a quote"]);
  const heading = page("<blockquote>\u201cOther Bets 450 411\u201d</blockquote>");
  assert.deepEqual(kinds(quoteFindings("/earnings", heading)), ["table cells shown as a quote"]);
  const half = page("<blockquote>&ldquo;In September 2026, Baidu&#x27;s autonomous ride-hailing service, Apollo Go, was selected as a&rdquo;</blockquote>");
  assert.deepEqual(kinds(quoteFindings("/earnings", half)), ["quote cut short"]);
  assert.ok(kinds(checkPage("/earnings/x", 200, half)).includes("quote cut short"));
  const whole = page("<blockquote>&ldquo;As of October 2026, Apollo Go&#x27;s global footprint has reached 30 cities.&rdquo;</blockquote>");
  assert.deepEqual(quoteFindings("/earnings", whole), []);
});

test("a page that does not load is one error", () => {
  assert.deepEqual(kinds(checkPage("/fleet", 500, "")), ["page did not load"]);
  assert.deepEqual(kinds(checkPage("/gone", 404, page(""))), ["page did not load"]);
});

test("scoreboard: every figure cell needs its own source link", () => {
  const sourced = '<td><span>7,000</span> <a href="https://waymo.com/blog/x">source</a></td>';
  const bare = "<td><span>2,768</span> Company</td>";
  const none = "<td>Not disclosed</td>";
  const html = page(`<table><tr><th>Fleet size</th>${sourced}${bare}${none}</tr></table>`);
  const found = unsourcedFigures("/", html, "cell");
  assert.equal(found.length, 1);
  assert.ok(found[0].detail.startsWith("2,768"));
  assert.equal(unsourcedFigures("/", page(`<table><tr>${sourced}${none}</tr></table>`), "cell").length, 0);
  assert.equal(checkPage("/", 200, html).filter((f) => f.check === "figure without a source link").length, 1);
});

test("fleet page: a figure is sourced by a link anywhere in its row, and a relative link is not a source", () => {
  const good = '<tr><th>Waymo One</th><td>7,000</td><td>as of Dec 22, 2026</td><td><a href="https://waymo.com/blog/x">source</a></td></tr>';
  const bad = '<tr><th>Pony.ai</th><td>2,768</td><td>as of Sep 30, 2026</td><td><a href="/operators/pony-ai">profile</a></td></tr>';
  const found = unsourcedFigures("/fleet", page(`<table>${good}${bad}</table>`), "row");
  assert.deepEqual(found.map((f) => f.detail), ["2,768"]);
});

test("stale marks, raw dates and em dashes are notes, not failures", () => {
  const w = warnings("/", page("<p>May be out of date</p><p>May be out of date</p><p>as of 2026-12-22</p><p>We are scaling \u2014 fast</p>"));
  assert.deepEqual(w.map((f) => f.kind), ["warning", "warning", "warning"]);
  assert.ok(w[0].detail.startsWith("2 "));
  assert.equal(runFailed(w, 30, 20), false);
});

test("links to other pages of the site are followed; admin, assets and outside links are not", () => {
  const html = '<a href="/fleet">a</a><a href="/cities/phoenix/">b</a><a href="/fleet#top">c</a><a href="/admin/review">d</a><a href="/_next/x.js">e</a><a href="https://waymo.com/">f</a><a href="/">g</a><a href="/earnings?x=1">h</a>';
  assert.deepEqual(internalLinks(html), ["/fleet", "/cities/phoenix", "/", "/earnings"]);
});

test("a run that reached too few pages fails even with no findings", () => {
  assert.equal(runFailed([], 3, 20), true);
  assert.equal(runFailed([], 20, 20), false);
  assert.equal(runFailed([{ page: "/", kind: "error", check: "x", detail: "y" }], 40, 20), true);
  assert.ok(summarize([{ page: "/", kind: "error", check: "broken value", detail: "NaN miles" }], 40).includes("PROBLEM /: broken value: NaN miles"));
});

test("the job reads over HTTP only and is given no database key", () => {
  const wf = readFileSync(".github/workflows/check-live-site.yml", "utf8");
  assert.ok(!wf.includes("SUPABASE") && !wf.includes("API_KEY"));
  // No schedule of its own (it cannot record runs for the health check);
  // it rides on the daily EDGAR workflow, passing only two secrets.
  assert.ok(!/^\s+schedule:/m.test(wf) && wf.includes("workflow_call:") && wf.includes("workflow_dispatch:"));
  const edgar = readFileSync(".github/workflows/scrape-edgar.yml", "utf8");
  const job = edgar.slice(edgar.indexOf("  site-check:"));
  assert.ok(job.includes("uses: ./.github/workflows/check-live-site.yml"));
  assert.ok(!job.includes("SUPABASE") && !job.includes("secrets: inherit"));
  const src = readFileSync("scripts/check-live-site.ts", "utf8");
  assert.ok(!src.includes("supabase"));
  assert.ok(src.includes("runFailed(findings, visited, MIN_PAGES)"));
});

test("a quote that stops mid-sentence on a verb or a pronoun is caught; headings, bullets and whole sentences are not", () => {
  // The three shown on /earnings on 2026-12-26.
  for (const cut of [
    "Our Robotaxi fleet has exceeded 1,700 units 4 and we expanded into core urban areas of Guangzhou. Globally, we initiated",
    "fleet scaling \u2014 Our Robotaxi fleet expanded to 1,975 vehicles 1 , as we",
    "The Company continues to expand its fleet. The Company\u2019s",
    "We remain on track and they",
  ]) {
    assert.equal(cutMidSentence(cut), true, cut);
    assert.equal(quoteFindings("/earnings", `<blockquote>\u201c${cut}\u201d</blockquote>`)[0]?.check, "quote cut short", cut);
  }
  // A comma near the end with only lower-case words after it is a note, not a failure.
  const maybe = "Apollo Go accelerated its global footprint across multiple markets, launched ride-hailing services in Abu Dhabi with AutoGo, secured";
  assert.deepEqual([cutMidSentence(maybe), maybeCutAtComma(maybe)], [false, true]);
  const noted = quoteFindings("/earnings", `<blockquote>\u201c${maybe}\u201d</blockquote>`);
  assert.deepEqual([noted.length, noted[0].kind, noted[0].check], [1, "warning", "quote may be cut short"]);
  assert.equal(runFailed(noted, 118, 20), false);
  assert.equal(maybeCutAtComma("A fleet that includes buses, vans and sweepers"), true, "a note is all a list ending earns");
  for (const fine of ["Expanded our Robotaxi service to St. Louis", "Robotaxi Revenue Up 165% vs. Prior Year", "Now serving riders in the U.S. Southwest", "Approved by Waymo Inc. Board", "Launched Cybercab into the Robotaxi fleet in Austin, Texas", "Expanded service in Miami, Orlando and Tampa", "We remain on track, as planned."]) {
    assert.deepEqual([cutMidSentence(fine), maybeCutAtComma(fine)], [false, false], fine);
    assert.deepEqual(quoteFindings("/earnings", `<blockquote>${fine}</blockquote>`), [], fine);
  }
  for (const whole of [
    "Launched Cybercab into the Robotaxi fleet in Austin",
    "Launched Robotaxi in three cities in Florida in July",
    "We began deployment of Cybercab into our Robotaxi fleet in Austin.",
    "Waymo now operates in 15 major U.S. cities",
    "Record High Quarterly Robotaxi Revenue of Over RMB100 Million;",
    "Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026",
    "What comes next for the fleet?",
    "Total Revenues Up 75.2% YoY to US$44.6 million with Robotaxi Services Revenues Growing by 165.4% YoY",
    "\u201cWe remain on track,\u201d said the CEO of Baidu.\u201d",
  ]) {
    assert.equal(cutMidSentence(whole), false, whole);
    assert.deepEqual(quoteFindings("/earnings", `<blockquote>\u201c${whole}\u201d</blockquote>`), [], whole);
  }
});

// --- lane 27: the browser pass ------------------------------------------------

const BODY = `<main><h1>Waymo</h1><p>${"Waymo discloses its worldwide weekly ride count episodically. ".repeat(8)}</p></main>`;

test("a page that crashes after it loads is a problem, in each form the error screen takes", () => {
  assert.deepEqual(browserFindings("/waymo", `<html><body>${BODY}</body></html>`), []);
  // What /waymo looked like on 2026-12-26 in a browser with WebGL off.
  for (const screen of [
    "<html><body><h1>This page couldn\u2019t load</h1><p>Reload to try again, or go back.</p></body></html>",
    "<html><body><h1>This page couldn't load</h1></body></html>",
    "<html><body><h1>This page couldn&#x27;t load</h1></body></html>",
    "<html><body><h2>Application error: a client-side exception has occurred</h2></body></html>",
  ]) {
    const f = browserFindings("/waymo", screen);
    assert.deepEqual([f.length, f[0]?.kind, f[0]?.check], [1, "error", "page crashes in a browser"], screen);
  }
  // The error screen wins even if the old content is still in the DOM beside it.
  assert.equal(browserFindings("/waymo", `<html><body>${BODY}<p>Reload to try again, or go back.</p></body></html>`)[0].check, "page crashes in a browser");
});

test("a page with nothing in it, or that Chrome could not render, is a problem and never a pass", () => {
  assert.equal(browserFindings("/fleet", "")[0].check, "browser could not render the page");
  assert.equal(browserFindings("/fleet", "   \n")[0].check, "browser could not render the page");
  assert.equal(browserFindings("/fleet", "<html><body><main></main></body></html>")[0].check, "page is empty in a browser");
  assert.equal(browserFindings("/fleet", "<html><body><header>The Empty Seat Scoreboard Waymo</header></body></html>")[0].check, "page is empty in a browser", "no main at all");
  // The map's own fallback sentence is content, not a crash.
  assert.deepEqual(browserFindings("/waymo", `<html><body>${BODY.replace("</main>", "<p>The map cannot be drawn in this browser, which has WebGL turned off or does not support it.</p></main>")}</body></html>`), []);
});

test("the sample has every fixed page and one of each other kind, and a pass with pages missing fails", () => {
  const seen = ["/", "/fleet", "/cities", "/earnings", "/methodology", "/landscape", "/waymo", "/operators/waymo-one", "/operators/zoox", "/cities/austin-metro", "/earnings/tesla-q3-2026-8-k-2026-10-21", "/methodology/sources"];
  const sample = browserSample(seen);
  for (const p of [...START_PAGES, "/operators/waymo-one", "/cities/austin-metro", "/earnings/tesla-q3-2026-8-k-2026-10-21"]) assert.ok(sample.includes(p), p);
  assert.ok(!sample.includes("/operators/zoox"), "one profile is enough");
  assert.equal(new Set(sample).size, sample.length);
  // Nothing found by the crawl beyond the fixed pages: the fixed pages alone.
  assert.deepEqual(browserSample([]), [...START_PAGES]);
  assert.deepEqual(browserPassProblems(10, 10), []);
  assert.equal(browserPassProblems(10, 9)[0].kind, "error");
  assert.equal(browserPassProblems(0, 0)[0].check, "browser pass did not run");
  assert.equal(runFailed(browserPassProblems(10, 0), 118, 20), true, "Chrome missing from the runner fails the run");
});

test("the script runs the browser pass with WebGL off, and the workflow turns it on", () => {
  assert.ok(CHROME_FLAGS.includes("--disable-gpu") && CHROME_FLAGS.includes("--disable-software-rasterizer") && CHROME_FLAGS.includes("--dump-dom"));
  const script = readFileSync("scripts/check-live-site.ts", "utf8");
  assert.ok(script.includes('if (process.env.BROWSER_CHECK === "on") {') && script.includes("findings.push(...browserPassProblems(sample.length, rendered));"));
  assert.ok(script.indexOf("browserPassProblems(sample.length, rendered)") < script.indexOf("const summary = summarize(findings, visited);"), "counted before the verdict");
  assert.ok(readFileSync(".github/workflows/check-live-site.yml", "utf8").includes("BROWSER_CHECK: 'on'"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall live-site-check tests passed");
