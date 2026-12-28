// lib/refresh/polite-fetch.ts
// Fetching a source page the way the etiquette rules require: robots.txt
// checked for every destination, two seconds between requests to one host,
// https only, redirects followed one hop at a time. Moved here unchanged
// from scripts/propose-refresh.ts (lane 12) so the city status script uses
// the same code and not a copy of it.

import { agentToken, isRedirect, MAX_REDIRECTS, nextHop, robotsAllows, type PageResult } from "./propose";

const REQUEST_DELAY_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lastRequestAt = new Map<string, number>();

// One request at a time per host, at least two seconds apart. Redirects
// are never followed here: the caller decides, hop by hop, so each
// destination gets its own robots check and its own wait (Codex review,
// pull request 24).
const ACCEPT_HTML = "text/html,application/xhtml+xml";

async function politeFetch(url: string, userAgent: string, accept = ACCEPT_HTML): Promise<Response> {
  const host = new URL(url).host;
  const wait = (lastRequestAt.get(host) ?? 0) + REQUEST_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
  return fetch(url, { headers: { "User-Agent": userAgent, Accept: accept }, redirect: "manual" });
}

const robotsCache = new Map<string, string | null>();

// null means "could not be read": treated as not allowed. A 404 means the
// site has no robots.txt, which allows everything.
async function robotsFor(origin: string, userAgent: string): Promise<string | null> {
  if (robotsCache.has(origin)) return robotsCache.get(origin)!;
  let text: string | null;
  try {
    // A robots.txt that redirects is followed only within its own host
    // (http to https, a trailing slash); anywhere else it is unreadable.
    let at = `${origin}/robots.txt`;
    let res = await politeFetch(at, userAgent);
    for (let hop = 0; hop < MAX_REDIRECTS && isRedirect(res.status); hop++) {
      const next = nextHop(at, res.headers.get("location"));
      if (!next || new URL(next).host !== new URL(origin).host) break;
      at = next;
      res = await politeFetch(at, userAgent);
    }
    text = res.status === 404 ? "" : res.ok ? await res.text() : null;
  } catch {
    text = null;
  }
  robotsCache.set(origin, text);
  return text;
}

// One allowed request, following redirects one hop at a time. Before every
// request, including each redirect destination, the destination's
// robots.txt is checked and its host's two-second wait applies.
async function fetchResponseAllowed(start: string, userAgent: string, accept: string): Promise<{ res: Response } | { refused: string; status?: number }> {
  let at = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = new URL(at);
    if (url.protocol !== "https:") return { refused: `the page is not served over https (${url.protocol}//${url.host})` };
    const robots = await robotsFor(url.origin, userAgent);
    if (robots === null) return { refused: `robots.txt at ${url.host} could not be read, so the page was not fetched` };
    if (!robotsAllows(robots, url.pathname + url.search, agentToken(userAgent))) {
      return { refused: `robots.txt at ${url.host} does not allow fetching ${hop === 0 ? "this page" : "the page it redirects to"}` };
    }
    const res = await politeFetch(at, userAgent, accept);
    if (isRedirect(res.status)) {
      const next = nextHop(at, res.headers.get("location"));
      if (!next) return { refused: `the page redirects (HTTP ${res.status}) without saying where` };
      at = next;
      continue;
    }
    if (!res.ok) return { refused: `the page answered HTTP ${res.status}`, status: res.status };
    return { res };
  }
  return { refused: `the page redirected more than ${MAX_REDIRECTS} times` };
}

// Fetches a page as text, by the rules above.
export async function fetchAllowed(start: string, userAgent: string): Promise<PageResult> {
  const got = await fetchResponseAllowed(start, userAgent, ACCEPT_HTML);
  if ("refused" in got) return got;
  return { html: await got.res.text() };
}

export type BytesResult = { bytes: Uint8Array; contentType: string | null } | { refused: string; status?: number };

// Fetches a file as bytes (a PDF), by the same rules: robots.txt for every
// destination, the per-host wait, https only. maxBytes guards against a
// link that turns out to be something enormous.
export async function fetchBytesAllowed(start: string, userAgent: string, accept: string, maxBytes = 10_000_000): Promise<BytesResult> {
  const got = await fetchResponseAllowed(start, userAgent, accept);
  if ("refused" in got) return got;
  const declared = Number(got.res.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return { refused: `the file is ${declared} bytes, over the ${maxBytes} byte limit` };
  const bytes = new Uint8Array(await got.res.arrayBuffer());
  if (bytes.length > maxBytes) return { refused: `the file is ${bytes.length} bytes, over the ${maxBytes} byte limit` };
  return { bytes, contentType: got.res.headers.get("content-type") };
}
