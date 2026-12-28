// scripts/check-live-site.ts
// Reads the public pages of the deployed site and reports anything a reader
// should never see (lib/checks/live-site.ts). Reads only, over HTTP, with
// no database key. Run by .github/workflows/check-live-site.yml.
//
//   SITE_URL=https://the-empty-seat.vercel.app npx tsx scripts/check-live-site.ts

import { execFile } from "child_process";
import { CHROME_FLAGS, MACHINE_FILES, START_PAGES, browserFindings, browserPassProblems, browserSample, checkPage, internalLinks, runFailed, summarize, type Finding } from "@/lib/checks/live-site";
import { notifySlack } from "@/lib/notify";

// Raised from 80 on 2026-12-26: the first runs stopped with pages unvisited.
const MAX_PAGES = 250;
// The seven fixed pages, six profiles and at least a few city and filing pages.
const MIN_PAGES = 20;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const base = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/.test(base)) throw new Error("SITE_URL must be the site's https origin, with no path");
  const agent = process.env.SCRAPER_USER_AGENT ?? "TheEmptySeat/1.0 (site self-check)";

  const queue: string[] = [...START_PAGES, ...MACHINE_FILES];
  const seen = new Set<string>(queue);
  const findings: Finding[] = [];
  let visited = 0;
  while (queue.length > 0 && visited < MAX_PAGES) {
    const page = queue.shift()!;
    let status = 0;
    let html = "";
    try {
      const res = await fetch(`${base}${page}`, { headers: { "User-Agent": agent }, redirect: "follow" });
      status = res.status;
      html = await res.text();
    } catch (err) {
      findings.push({ page, kind: "error", check: "page did not load", detail: err instanceof Error ? err.message : String(err) });
      visited++;
      continue;
    }
    visited++;
    const found = checkPage(page, status, html);
    findings.push(...found);
    console.log(`[site-check] ${status} ${page}${found.length ? ` (${found.filter((f) => f.kind === "error").length} problem(s), ${found.filter((f) => f.kind === "warning").length} note(s))` : ""}`);
    if (status === 200) {
      for (const link of internalLinks(html)) {
        if (!seen.has(link)) {
          seen.add(link);
          queue.push(link);
        }
      }
    }
    await sleep(500);
  }
  if (queue.length > 0) console.log(`[site-check] stopped at ${MAX_PAGES} pages; ${queue.length} linked page(s) not visited`);

  // The browser pass: a sample of pages in headless Chrome with WebGL off.
  // On when BROWSER_CHECK=on (the workflow sets it). A browser that cannot
  // be started, or a page it cannot render, is a problem, never a skip.
  if (process.env.BROWSER_CHECK === "on") {
    const sample = browserSample(seen);
    let rendered = 0;
    for (const page of sample) {
      const dom = await renderInChrome(`${base}${page}`, agent);
      const found = browserFindings(page, dom);
      if (dom.trim() !== "") rendered++;
      findings.push(...found);
      console.log(`[site-check] browser ${page}${found.length ? `: ${found[0].check}` : " ok"}`);
      await sleep(500);
    }
    findings.push(...browserPassProblems(sample.length, rendered));
    console.log(`[site-check] browser pass: ${rendered} of ${sample.length} pages rendered`);
  } else {
    console.log("[site-check] browser pass is off (BROWSER_CHECK is not on)");
  }

  const summary = summarize(findings, visited);
  console.log(summary);
  const failed = runFailed(findings, visited, MIN_PAGES);
  if (visited < MIN_PAGES) console.error(`[site-check] only ${visited} pages were reached; at least ${MIN_PAGES} are expected. Treating the run as failed.`);
  if (failed) await notifySlack(summary, "warn");
  if (failed) process.exit(1);
}

// The page as it stands after its scripts have run, or "" when Chrome could
// not produce one. The caller counts an empty answer as a failure.
function renderInChrome(url: string, agent: string): Promise<string> {
  const bin = process.env.CHROME_BIN ?? "google-chrome";
  return new Promise((done) => {
    execFile(bin, [...CHROME_FLAGS, `--user-agent=${agent}`, url], { timeout: 60_000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      if (err) console.error(`[site-check] chrome failed on ${url}: ${err.message.split("\n")[0]}`);
      done(err ? "" : stdout);
    });
  });
}

main().catch(async (err) => {
  const msg = `Live site check could not run: ${err instanceof Error ? err.message : String(err)}`;
  console.error(`[site-check] ${msg}`);
  await notifySlack(msg, "warn");
  process.exit(1);
});
