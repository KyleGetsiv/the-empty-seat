// lib/scrapers/sec-edgar.ts
// Module 4.2: polls SEC EDGAR for new Alphabet filings and creates
// earnings_events rows in 'pending' status for the extraction pipeline
// (4.4). Uses the data.sec.gov submissions JSON API, never the HTML UI.
//
// Per SEC fair-use policy: declared User-Agent with contact email, at most
// a few requests per second (we use a 2s delay between document fetches),
// and no bulk crawling: only new accession numbers are fetched.
//
// For each new 10-K, 10-Q, or 8-K (8-K only when items include 2.02,
// "Results of Operations", i.e. an earnings release; other 8-Ks are
// governance noise), the primary document and, for 8-Ks, the earnings
// press-release exhibit are downloaded, stored raw in Supabase Storage,
// and an earnings_events row is created with a sources row pointing at
// the SEC filing index. Dedupe key: accession_number (unique in the DB).

import { filerMatches, looksLikeResultsRelease } from "@/lib/extraction/eval";
import { passagesFromHtml } from "@/lib/extraction/text";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { notifySlack } from "@/lib/notify";

const SEC_SUBMISSIONS_BASE = "https://data.sec.gov/submissions";
const SEC_ARCHIVES_BASE = "https://www.sec.gov/Archives/edgar/data";
const STORAGE_BUCKET = "scraped-raw";
const REQUEST_DELAY_MS = 2000;

// Filers tracked, keyed by the company slug whose mentions we extract.
export interface EdgarFiler {
  cik: string; // 10-digit zero-padded
  cikInt: string; // no leading zeros, used in Archives URLs
  filerSlug: string; // companies.slug of the filer
  subjectSlug: string; // companies.slug of the subject of mentions
  label: string;
  // Which forms to ingest. Absent: every tracked form (Alphabet).
  forms?: readonly string[];
  // Never ingest a filing dated before this (YYYY-MM-DD). Without a floor,
  // the first ordinary daily run for a new filer would ingest every results
  // filing in EDGAR's recent list, years of them.
  since?: string;
  // True: a results 8-K whose press-release exhibit cannot be found is an
  // error, not an event built from the cover page. A cover page says
  // nothing, so the event would read as "said nothing about robotaxis".
  requireExhibit?: boolean;
  // For filers whose results form carries no item code (6-K): on an
  // ordinary run, only look at filings from the last this-many days. Every
  // 6-K has to be opened to learn whether it is a results release, and a
  // foreign filer posts several a month; without a window each daily run
  // would reopen the whole year's. A run given an explicit --since (a
  // backfill) ignores the window.
  recentDays?: number;
}

// The speakers of the eight-company earnings tracker that file with the SEC
// as US companies (lane 3 part B). Results releases only, from the start of
// 2026: the last four quarters at launch. `subjectSlug` is the event's
// default subject; under the eight-company reading every mention names its
// own. Baidu, Pony.ai and WeRide file 6-Ks, which the event_type check does
// not allow yet (plan, part B); they are added with that migration.
const US_SPEAKER = { forms: ["8-K"], since: "2026-01-01", requireExhibit: true } as const;

// Foreign private issuers (lane 3 part B, after migration 0019): results on
// Form 6-K, with no item code to say which 6-K is the results release, so
// each candidate's exhibit is read and only a results release is kept. All
// three report on calendar quarters. Their annual 20-F is not ingested yet.
// CIKs confirmed against EDGAR's own names by evaluation runs on
// 2026-12-23 (Baidu 51274115024, Pony AI 51294129835, WeRide 51294777082).
const FOREIGN_SPEAKER = { forms: ["6-K"], since: "2026-01-01", requireExhibit: true, recentDays: 30 } as const;

export const EDGAR_FILERS: EdgarFiler[] = [
  { cik: "0001652044", cikInt: "1652044", filerSlug: "alphabet", subjectSlug: "waymo", label: "Alphabet" },
  { cik: "0001318605", cikInt: "1318605", filerSlug: "tesla", subjectSlug: "tesla", label: "Tesla", ...US_SPEAKER },
  { cik: "0001018724", cikInt: "1018724", filerSlug: "amazon", subjectSlug: "zoox", label: "Amazon", ...US_SPEAKER },
  { cik: "0001543151", cikInt: "1543151", filerSlug: "uber", subjectSlug: "uber", label: "Uber", ...US_SPEAKER },
  { cik: "0001759509", cikInt: "1759509", filerSlug: "lyft", subjectSlug: "lyft", label: "Lyft", ...US_SPEAKER },
  { cik: "0001329099", cikInt: "1329099", filerSlug: "baidu", subjectSlug: "baidu-apollo", label: "Baidu", ...FOREIGN_SPEAKER },
  { cik: "0001969302", cikInt: "1969302", filerSlug: "pony-ai", subjectSlug: "pony-ai", label: "Pony AI", ...FOREIGN_SPEAKER },
  { cik: "0001867729", cikInt: "1867729", filerSlug: "weride", subjectSlug: "weride", label: "WeRide", ...FOREIGN_SPEAKER },
];

// The earliest filing date a run looks at for one filer. The filer's own
// floor always holds. A run's explicit --since (a backfill) is honored as
// given; an ordinary run of a filer with a window looks back only that far.
export function effectiveSince(filer: Pick<EdgarFiler, "since" | "recentDays">, runSince: string | undefined, today: string): string | undefined {
  if (runSince) return laterDate(runSince, filer.since);
  if (!filer.recentDays) return filer.since;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - filer.recentDays);
  return laterDate(d.toISOString().slice(0, 10), filer.since);
}

// The later of two optional YYYY-MM-DD dates.
export function laterDate(a?: string, b?: string): string | undefined {
  if (!a) return b || undefined;
  if (!b) return a;
  return a > b ? a : b;
}

export const TRACKED_FORMS = new Set(["10-K", "10-Q", "8-K", "6-K"]);

// ---------------------------------------------------------------------------
// Submissions JSON parsing (pure)
// ---------------------------------------------------------------------------

export interface SubmissionsRecent {
  accessionNumber: string[];
  filingDate: string[];
  reportDate: string[];
  form: string[];
  items: string[];
  primaryDocument: string[];
  primaryDocDescription: string[];
  size: number[];
}

export interface FilingRef {
  accession: string; // with dashes, e.g. 0001652044-26-000066
  accessionNoDash: string;
  form: string;
  filingDate: string;
  reportDate: string;
  items: string[];
  primaryDocument: string;
}

// Selects filings worth ingesting from the submissions "recent" block.
export function selectFilings(recent: SubmissionsRecent, opts: { since?: string; forms?: readonly string[] } = {}): FilingRef[] {
  const out: FilingRef[] = [];
  for (let i = 0; i < recent.form.length; i++) {
    const form = recent.form[i];
    if (!TRACKED_FORMS.has(form)) continue;
    // A 6-K is taken only for a filer that asks for it by name: with no
    // form list (Alphabet) the tracked set is the US forms, as before.
    if (form === "6-K" && !opts.forms?.includes("6-K")) continue;
    if (opts.forms && !opts.forms.includes(form)) continue;
    const filingDate = recent.filingDate[i];
    if (opts.since && filingDate < opts.since) continue;
    const items = (recent.items[i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    // 8-K: earnings releases only (Item 2.02).
    if (form === "8-K" && !items.includes("2.02")) continue;
    out.push({
      accession: recent.accessionNumber[i],
      accessionNoDash: recent.accessionNumber[i].replace(/-/g, ""),
      form,
      filingDate,
      reportDate: recent.reportDate[i],
      items,
      primaryDocument: recent.primaryDocument[i],
    });
  }
  return out;
}

// Maps a filing to the earnings_events row shape.
export function eventTypeFor(form: string): "10-K" | "10-Q" | "8-K" | "6-K" {
  if (form === "10-K" || form === "10-Q" || form === "8-K" || form === "6-K") return form;
  throw new Error(`untracked form ${form}`);
}

// Fiscal period label. Alphabet's fiscal year is the calendar year.
// 10-Q/10-K: reportDate is the period end. 8-K earnings releases:
// reportDate is the RELEASE date (e.g. July 22 for the Q2 release), so the
// period is the most recently completed calendar quarter before it.
export function fiscalPeriodFor(form: string, reportDate: string): string {
  const d = new Date(reportDate + "T00:00:00Z");
  let y = d.getUTCFullYear();
  let q = Math.floor(d.getUTCMonth() / 3) + 1;
  if (form === "10-K") return `FY ${y}`;
  // A results 6-K is dated like a results 8-K: by its release (or by the
  // month it is filed for), after the quarter it reports. Left unshifted, a
  // Q3 release filed in November would be labeled Q4.
  if (form === "8-K" || form === "6-K") {
    q -= 1;
    if (q === 0) {
      q = 4;
      y -= 1;
    }
    // Q4 results are reported as the full year in the 10-K, but the
    // release itself is labeled Q4 for consistency with the call.
  }
  return `Q${q} ${y}`;
}

export function filingIndexUrl(cikInt: string, accessionNoDash: string): string {
  return `${SEC_ARCHIVES_BASE}/${cikInt}/${accessionNoDash}/`;
}

export function filingDocUrl(cikInt: string, accessionNoDash: string, doc: string): string {
  return `${SEC_ARCHIVES_BASE}/${cikInt}/${accessionNoDash}/${doc}`;
}

// From an EDGAR filing index.json listing, pick the earnings press-release
// exhibit (EX-99.1). Alphabet names it like "googexhibit991q22026.htm";
// other filers use "ex99-1.htm" or "ex991.htm". Match by "99" plus "1"
// adjacency in the filename, .htm/.html only; failing that, by a name that
// says press release or earnings release.
export function pickPressReleaseExhibit(itemNames: string[]): string | null {
  const htm = itemNames.filter((n) => /\.html?$/i.test(n));
  const strong = htm.find((n) => /(ex|exhibit)[-_]?99[-_.]?1\b/i.test(n));
  if (strong) return strong;
  const loose = htm.find((n) => /99[-_.]?1/i.test(n) && /ex/i.test(n));
  if (loose) return loose;
  // Some filers name the exhibit for what it is, with no exhibit number, and
  // EDGAR truncates long names: Uber's is "uberq326earningspressrelea.htm"
  // (found by the evaluation run of 2026-12-23). Last resort, so a filer
  // matched by the rules above is picked exactly as before.
  const named = htm.find((n) => /press[-_]?rele|earnings[-_]?rele/i.test(n));
  return named ?? null;
}

// ---------------------------------------------------------------------------
// Scrape run
// ---------------------------------------------------------------------------

export interface EdgarScrapeResult {
  checked: number;
  created: number;
  skipped_existing: number;
  // 6-Ks opened and found not to be results releases.
  skipped_not_results: number;
  errors: number;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// How long to wait before the next request so that requests to the SEC are
// at least `minGapMs` apart. Pure, so the rule is tested.
export function waitBeforeRequest(lastRequestAt: number | null, now: number, minGapMs = REQUEST_DELAY_MS): number {
  if (lastRequestAt === null) return 0;
  return Math.max(0, lastRequestAt + minGapMs - now);
}

// Every request to the SEC goes through here, so the two-second spacing
// holds on every path, including a daily run where every filing is already
// known and one filer's index is fetched straight after another's (Codex
// review, pull request 42).
let lastSecRequestAt: number | null = null;
async function secFetch(url: string, userAgent: string): Promise<Response> {
  const wait = waitBeforeRequest(lastSecRequestAt, Date.now());
  if (wait > 0) await sleep(wait);
  lastSecRequestAt = Date.now();
  return fetch(url, {
    headers: {
      "User-Agent": userAgent,
      "Accept-Encoding": "gzip, deflate",
    },
  });
}

async function findOrCreateSource(
  client: SupabaseClient,
  url: string,
  title: string,
  publishedAt: string,
  storageKey: string
): Promise<string> {
  const { data: existing } = await client.from("sources").select("id").eq("url", url).maybeSingle();
  if (existing) return existing.id as string;
  const { data: created, error } = await client
    .from("sources")
    .insert({
      url,
      publisher: "SEC EDGAR",
      title,
      published_at: publishedAt + "T00:00:00Z",
      scraped_at: new Date().toISOString(),
      storage_key: storageKey,
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(`source insert failed: ${error?.message}`);
  return created.id as string;
}

export async function runEdgarScrape(opts: { since?: string } = {}): Promise<EdgarScrapeResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const userAgent = process.env.SCRAPER_USER_AGENT;
  if (!userAgent || !/\(.+@.+\)/.test(userAgent)) {
    throw new Error("SCRAPER_USER_AGENT must be set with a contact email; SEC requires it");
  }

  const client = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const result: EdgarScrapeResult = { checked: 0, created: 0, skipped_existing: 0, skipped_not_results: 0, errors: 0 };

  try {
    const { data: companies } = await client.from("companies").select("id, slug");
    const idBySlug = new Map((companies ?? []).map((c) => [c.slug, c.id]));

    const { data: existingEvents } = await client
      .from("earnings_events")
      .select("accession_number")
      .not("accession_number", "is", null);
    const known = new Set((existingEvents ?? []).map((e) => e.accession_number as string));

    for (const filer of EDGAR_FILERS) {
      const filerId = idBySlug.get(filer.filerSlug);
      const subjectId = idBySlug.get(filer.subjectSlug);
      if (!filerId || !subjectId) {
        console.warn(`[edgar] company rows missing for ${filer.label} (${filer.filerSlug}/${filer.subjectSlug}); skipping`);
        continue;
      }

      const subRes = await secFetch(`${SEC_SUBMISSIONS_BASE}/CIK${filer.cik}.json`, userAgent);
      if (!subRes.ok) throw new Error(`submissions HTTP ${subRes.status} for ${filer.label}`);
      const submissions = (await subRes.json()) as { name?: string; filings: { recent: SubmissionsRecent } };
      // A wrong CIK would load another company's filings under this one's
      // name. EDGAR's own name for the CIK has to match.
      if (!filerMatches(submissions.name ?? "", filer.label)) {
        throw new Error(`CIK ${filer.cik} is "${submissions.name ?? ""}" on EDGAR, which does not match ${filer.label}`);
      }
      const filings = selectFilings(submissions.filings.recent, { since: effectiveSince(filer, opts.since, new Date().toISOString().slice(0, 10)), forms: filer.forms });
      result.checked += filings.length;

      for (const f of filings) {
        if (known.has(f.accession)) {
          result.skipped_existing++;
          continue;
        }
        try {
          await sleep(REQUEST_DELAY_MS);
          const storagePrefix = `edgar/${filer.cikInt}/${f.accessionNoDash}`;

          // A 6-K has no item code: it is a results release only if its
          // press-release exhibit says so. Anything else is skipped, without
          // an event and without an error. A 6-K's cover page is never the
          // document.
          let resultsExhibit: { name: string; bytes: Uint8Array } | null = null;
          if (f.form === "6-K") {
            const idxRes = await secFetch(`${filingIndexUrl(filer.cikInt, f.accessionNoDash)}index.json`, userAgent);
            if (!idxRes.ok) throw new Error(`filing index HTTP ${idxRes.status}`);
            const idx = (await idxRes.json()) as { directory: { item: { name: string }[] } };
            const exhibit = pickPressReleaseExhibit(idx.directory.item.map((i) => i.name));
            if (!exhibit) {
              result.skipped_not_results++;
              continue;
            }
            const eRes = await secFetch(filingDocUrl(filer.cikInt, f.accessionNoDash, exhibit), userAgent);
            if (!eRes.ok) throw new Error(`exhibit HTTP ${eRes.status}`);
            const bytes = new Uint8Array(await eRes.arrayBuffer());
            const text = passagesFromHtml(new TextDecoder().decode(bytes)).map((p) => p.text).join(" ");
            if (!looksLikeResultsRelease(text)) {
              result.skipped_not_results++;
              continue;
            }
            resultsExhibit = { name: exhibit, bytes };
          }

          // Primary document
          const primaryUrl = filingDocUrl(filer.cikInt, f.accessionNoDash, f.primaryDocument);
          const pRes = await secFetch(primaryUrl, userAgent);
          if (!pRes.ok) throw new Error(`primary doc HTTP ${pRes.status}`);
          const primaryHtml = new Uint8Array(await pRes.arrayBuffer());
          await client.storage
            .from(STORAGE_BUCKET)
            .upload(`${storagePrefix}/${f.primaryDocument}`, primaryHtml.slice().buffer as ArrayBuffer, {
              contentType: "text/html",
              upsert: true,
            });
          let mainDocKey = `${storagePrefix}/${f.primaryDocument}`;

          // 8-K: the press-release exhibit is the document that matters.
          if (f.form === "8-K") {
            await sleep(REQUEST_DELAY_MS);
            const idxRes = await secFetch(`${filingIndexUrl(filer.cikInt, f.accessionNoDash)}index.json`, userAgent);
            if (idxRes.ok) {
              const idx = (await idxRes.json()) as { directory: { item: { name: string }[] } };
              const exhibit = pickPressReleaseExhibit(idx.directory.item.map((i) => i.name));
              if (exhibit) {
                await sleep(REQUEST_DELAY_MS);
                const eRes = await secFetch(filingDocUrl(filer.cikInt, f.accessionNoDash, exhibit), userAgent);
                if (eRes.ok) {
                  const exHtml = new Uint8Array(await eRes.arrayBuffer());
                  await client.storage
                    .from(STORAGE_BUCKET)
                    .upload(`${storagePrefix}/${exhibit}`, exHtml.slice().buffer as ArrayBuffer, {
                      contentType: "text/html",
                      upsert: true,
                    });
                  mainDocKey = `${storagePrefix}/${exhibit}`;
                }
              }
            }
            if (filer.requireExhibit && mainDocKey === `${storagePrefix}/${f.primaryDocument}`) {
              throw new Error(`no press-release exhibit could be stored for ${filer.label} 8-K ${f.accession}`);
            }
          }

          if (resultsExhibit) {
            // The upload reports failure in its result, it does not throw.
            // An event whose document was never stored would be skipped as
            // "already known" on every later run and never read; failing
            // here leaves no event, so the next run tries again.
            const { error: upErr } = await client.storage
              .from(STORAGE_BUCKET)
              .upload(`${storagePrefix}/${resultsExhibit.name}`, resultsExhibit.bytes.slice().buffer as ArrayBuffer, {
                contentType: "text/html",
                upsert: true,
              });
            if (upErr) throw new Error(`storing the results exhibit failed: ${upErr.message}`);
            mainDocKey = `${storagePrefix}/${resultsExhibit.name}`;
          }

          const eventType = eventTypeFor(f.form);
          // A 6-K's report date can be empty; its filing date dates it.
          const fiscalPeriod = fiscalPeriodFor(f.form, f.reportDate || f.filingDate);
          const sourceId = await findOrCreateSource(
            client,
            filingIndexUrl(filer.cikInt, f.accessionNoDash),
            `${filer.label} ${f.form}, ${fiscalPeriod} (filed ${f.filingDate})`,
            f.filingDate,
            mainDocKey
          );

          const { error } = await client.from("earnings_events").insert({
            company_id: filerId,
            subject_company_id: subjectId,
            fiscal_period: fiscalPeriod,
            event_type: eventType,
            event_date: f.filingDate,
            source_id: sourceId,
            storage_key: mainDocKey,
            accession_number: f.accession,
            processing_status: "pending",
          });
          if (error) throw new Error(error.message);
          known.add(f.accession);
          result.created++;
          console.log(`[edgar] created ${filer.label} ${f.form} ${fiscalPeriod} (${f.accession})`);
        } catch (err) {
          console.error(`[edgar] ${f.accession}:`, err);
          result.errors++;
        }
      }
    }

    const msg =
      `EDGAR scrape: ${result.checked} tracked filings checked, ${result.created} new events created, ` +
      `${result.skipped_existing} already known, ${result.skipped_not_results} 6-K(s) that are not results releases, ${result.errors} errors.`;
    console.log(`[edgar] ${msg}`);
    await notifySlack(msg, result.errors > 0 ? "warn" : "info");
  } catch (fatal) {
    const msg = `EDGAR scraper fatal error: ${fatal instanceof Error ? fatal.message : String(fatal)}`;
    console.error(`[edgar] ${msg}`);
    await notifySlack(msg, "error");
    result.errors++;
  }
  return result;
}
