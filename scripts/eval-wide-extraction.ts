// scripts/eval-wide-extraction.ts
// Reads one real results filing with the eight-speaker extraction and prints
// what it found. Writes nothing anywhere: no database client is created, and
// the document is not stored. For tuning the prompt and the passage filter
// before EXTRACTION_SCOPE=all is ever set (lane 3).
//
// Usage: npx tsx scripts/eval-wide-extraction.ts --cik 1318605 --name Tesla [--form 8-K] [--max-chunks 4] [--second]
// --second also has the second model read each passage that produced a
// figure, and prints what the publish gate would decide. Still writes nothing.
// Run from the "Evaluate wide extraction" workflow.

import { gateFigure } from "@/lib/extraction/agree";
import { extractChunk, makeAnthropicCaller } from "@/lib/extraction/extract";
import { SECOND_READER_MODEL, makeOpenAIReader } from "@/lib/extraction/second-reader";
import { EVAL_FORMS, filerMatches, looksLikeResultsRelease, padCik, resultsFilings, type EvalForm } from "@/lib/extraction/eval";
import { EXTRACTION_MODEL, PRICE_USD_PER_MTOK_IN, PRICE_USD_PER_MTOK_OUT } from "@/lib/extraction/schema";
import { ALL_RELEVANCE_PATTERN } from "@/lib/extraction/subjects";
import { chunkPassages, findQuote, joinWrappedLines, passagesFromHtml, selectRelevantPassages, storedPassages } from "@/lib/extraction/text";
import { filingDocUrl, filingIndexUrl, pickPressReleaseExhibit, type SubmissionsRecent } from "@/lib/scrapers/sec-edgar";

const DELAY_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userAgent = process.env.SCRAPER_USER_AGENT;
  if (!userAgent) throw new Error("Missing SCRAPER_USER_AGENT");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing ANTHROPIC_API_KEY");
  const withSecond = process.argv.includes("--second");
  if (withSecond && !process.env.OPENAI_API_KEY) throw new Error("Missing OPENAI_API_KEY (needed for --second)");
  const secondReader = withSecond ? makeOpenAIReader(process.env.OPENAI_API_KEY as string) : null;
  const cik = padCik(arg("cik") ?? "");
  const name = (arg("name") ?? "").trim();
  const form = (arg("form") ?? "8-K") as EvalForm;
  const maxChunks = Math.min(Math.max(Number(arg("max-chunks") ?? 4) || 4, 1), 8);
  if (!cik) throw new Error("--cik must be 1 to 10 digits");
  if (!name) throw new Error("--name is required");
  if (!(EVAL_FORMS as readonly string[]).includes(form)) throw new Error(`--form must be one of ${EVAL_FORMS.join(", ")}`);
  const cikInt = String(Number(cik));
  const get = async (url: string) => {
    await sleep(DELAY_MS);
    const res = await fetch(url, { headers: { "User-Agent": userAgent, "Accept-Encoding": "gzip, deflate" } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res;
  };

  const sub = (await (await get(`https://data.sec.gov/submissions/CIK${cik}.json`)).json()) as { name: string; filings: { recent: SubmissionsRecent } };
  if (!filerMatches(sub.name, name)) throw new Error(`CIK ${cik} is "${sub.name}" on EDGAR, which does not match "${name}"`);
  const candidates = resultsFilings(sub.filings.recent, form);
  if (candidates.length === 0) throw new Error(`no ${form} results filing found for ${sub.name}`);

  // Newest first, stopping at the first exhibit that is a results release.
  let picked: { url: string; filingDate: string; html: string } | null = null;
  for (const f of candidates) {
    const idx = (await (await get(`${filingIndexUrl(cikInt, f.accessionNoDash)}index.json`)).json()) as { directory: { item: { name: string }[] } };
    const exhibit = pickPressReleaseExhibit(idx.directory.item.map((i) => i.name));
    if (!exhibit) {
      // Name what the filing does hold: a filer whose exhibit is named in a
      // way the picker does not know is a picker gap, and this line is how
      // it gets found (Uber, 2026-12-23).
      const names = idx.directory.item.map((i) => i.name).filter((n) => /\.html?$/i.test(n));
      console.log(`[eval] ${f.form} filed ${f.filingDate}: no press-release exhibit among [${names.join(", ")}], trying the next`);
      continue;
    }
    const url = filingDocUrl(cikInt, f.accessionNoDash, exhibit);
    const doc = await (await get(url)).text();
    // An 8-K under item 2.02 is a results release. A 6-K has to say so.
    if (form === "6-K" && !looksLikeResultsRelease(passagesFromHtml(doc).map((p) => p.text).join(" "))) {
      console.log(`[eval] 6-K filed ${f.filingDate}: exhibit is not a results release, trying the next`);
      continue;
    }
    picked = { url, filingDate: f.filingDate, html: doc };
    break;
  }
  if (!picked) throw new Error(`none of the ${candidates.length} most recent ${form} filings has a results press release`);

  const passages = passagesFromHtml(picked.html);
  if (passages.length === 0) throw new Error(`document parsed to zero passages: ${picked.url}`);
  const relevant = selectRelevantPassages(joinWrappedLines(passages), 1, ALL_RELEVANCE_PATTERN);
  const chunks = chunkPassages(relevant);
  console.log(`[eval] ${sub.name} ${form} filed ${picked.filingDate}`);
  console.log(`[eval] ${picked.url}`);
  console.log(`[eval] passages: ${passages.length} total, ${relevant.length} kept by the filter, ${chunks.length} chunk(s), reading ${Math.min(chunks.length, maxChunks)}`);
  for (const p of relevant.filter((p) => ALL_RELEVANCE_PATTERN.test(p.text)).slice(0, 12)) {
    console.log(`[eval] kept [${p.id}] ${p.text.replace(/\s+/g, " ").slice(0, 160)}`);
  }

  const call = makeAnthropicCaller(undefined, "all");
  const context = { fiscal_period: "evaluation", event_type: form, event_date: picked.filingDate, filer_name: name };
  let tokensIn = 0;
  let tokensOut = 0;
  let kept = 0;
  let droppedCount = 0;
  let secondIn = 0;
  let secondOut = 0;
  let secondErrors = 0;
  for (const chunk of chunks.slice(0, maxChunks)) {
    const r = await extractChunk(chunk, context, call, "all");
    tokensIn += r.usage.input_tokens;
    tokensOut += r.usage.output_tokens;
    for (const m of r.mentions) {
      kept++;
      const metric = m.extracted_metric ? ` | ${m.extracted_metric.metric}=${m.extracted_metric.value} (${m.extracted_metric.scope}, unit ${m.extracted_metric.unit ?? "none"}, currency ${(m.extracted_metric as { currency?: string | null }).currency ?? "none"}, ${m.extracted_metric.period ?? "no period"})` : "";
      console.log(`[eval] MENTION ${m.subject_company_slug} | ${m.mention_type} | ${m.confidence}${metric}`);
      console.log(`[eval]   "${m.quote_text.replace(/\s+/g, " ").slice(0, 300)}"`);
      if (secondReader && m.extracted_metric && m.subject_company_slug) {
        // The second model reads the whole passage the quote came from, and
        // is told nothing about the first reading.
        // The text the quote was verified in, which for a line-broken
        // filing is a run of neighbouring paragraphs.
        const passage = findQuote(m.quote_text, m.verified_locator, storedPassages(chunk.passages))!;
        let second = null;
        let secondFailed = false;
        try {
          const r2 = await secondReader({ filerName: name, passage: passage.text });
          second = r2.figures;
          secondIn += r2.usage.input_tokens;
          secondOut += r2.usage.output_tokens;
          for (const f of r2.figures) console.log(`[eval]   SECOND ${f.subject_company_slug} | ${f.metric}=${f.value} (${f.scope}, unit ${f.unit ?? "none"}, ${f.period ?? "no period"})`);
          if (r2.figures.length === 0) console.log("[eval]   SECOND found no figure in the passage");
          if (r2.invalid > 0) console.log(`[eval]   SECOND returned ${r2.invalid} entr${r2.invalid === 1 ? "y" : "ies"} that failed validation`);
        } catch (err) {
          secondFailed = true;
          secondErrors++;
          console.log(`[eval]   SECOND FAILED: ${err instanceof Error ? err.message : err}`);
        }
        const g = gateFigure({
          primary: { ...m.extracted_metric, subject_company_slug: m.subject_company_slug, confidence: m.confidence, quote: m.quote_text },
          second,
          secondFailed,
          quoteVerified: true,
          tier: "company_disclosed",
          asOf: picked.filingDate,
          // Not compared with what is published: this job has no database.
          published: [],
        });
        console.log(`[eval]   GATE would ${g.decision}${g.reasons.length ? `: ${g.reasons.join(", ")}` : ""} (first reading unit ${m.extracted_metric.unit ?? "none"})`);
      }
    }
    for (const d of r.dropped) {
      droppedCount++;
      console.log(`[eval] DROPPED ${d.reason}: ${d.detail ?? ""} | "${d.quote_text.replace(/\s+/g, " ").slice(0, 160)}"`);
    }
  }
  const cost = (tokensIn * PRICE_USD_PER_MTOK_IN + tokensOut * PRICE_USD_PER_MTOK_OUT) / 1_000_000;
  console.log(`[eval] ${EXTRACTION_MODEL}: ${kept} mention(s) kept, ${droppedCount} dropped, ${tokensIn} in / ${tokensOut} out (~$${cost.toFixed(3)} est.)`);
  if (secondReader) console.log(`[eval] second reader ${SECOND_READER_MODEL}: ${secondIn} in / ${secondOut} out, ${secondErrors} failed call(s)`);
  console.log("[eval] nothing was written");
  // Every second reading failing means the second reader is broken (a bad
  // key, a retired model). That must not look like a clean run.
  if (secondReader && secondErrors > 0 && secondIn === 0) throw new Error("every second reading failed");
}

main().catch((err) => {
  console.error(`[eval] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
