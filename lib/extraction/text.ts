// lib/extraction/text.ts
//
// Turns a stored source document (SEC filing HTML, press-release exhibit
// HTML, or transcript turns.json) into labelled passages, keeps only the
// passages that can contain a Waymo mention, and packs them into chunks
// sized for one model call each.
//
// Pure functions, no I/O: everything here is unit-tested offline.

import type { SpeakerTurn } from "@/lib/scrapers/transcripts";

// A passage is the unit the model quotes from. `id` is what the model
// returns as `locator` and what lands in waymo_mentions.page_or_timestamp.
export interface Passage {
  id: string; // 't12' (transcript turn) or 'p118' (filing paragraph)
  speaker: string | null;
  text: string;
  // Set by joinWrappedLines: the stored lines this passage was joined from,
  // in order. Quotes are verified against these, never the joined text.
  parts?: Passage[];
}

export interface Chunk {
  index: number;
  passages: Passage[];
}

// Alphabet documents talk about Waymo either by name or through the Other
// Bets segment (whose reported revenue and loss are the only financial
// figures that contain Waymo). Both are worth extracting; the model tags
// scope on any metric it lifts from an Other Bets sentence.
export const RELEVANCE_PATTERN = /\bwaymo\b|\bother bets\b/i;

// Model context is not the constraint; precision and cost are. Around 12K
// characters (~3K tokens) per call keeps each request focused enough that
// verbatim quoting stays reliable.
export const CHUNK_TARGET_CHARS = 12_000;

// ---------------------------------------------------------------------------
// HTML to paragraphs (filings, exhibits)
// ---------------------------------------------------------------------------

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8216;|&lsquo;/g, "‘")
    .replace(/&#8220;|&ldquo;/g, "“")
    .replace(/&#8221;|&rdquo;/g, "”")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "\u2014")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function rowText(rowHtml: string): string {
  return decodeEntities(rowHtml.replace(/<(td|th)[^>]*>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

// Financial tables lose their meaning row by row ("Other Bets 450 411"
// says nothing about periods or units), so each data row is prefixed with
// the table's header row: the first row whose text has no digits-only
// cells, i.e. the one naming the periods. Prefix capped so it stays a
// label rather than a second passage.
export function annotateTableRows(html: string): string {
  return html.replace(/(<p\b[^>]*>[\s\S]*?<\/p>\s*)?(<table\b[\s\S]*?<\/table>)/gi, (whole, captionHtml: string | undefined, table: string) => {
    const rows = table.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
    if (rows.length < 2) return whole;
    // A short paragraph right before the table is its caption ("in
    // millions; unaudited") and travels with the header.
    const caption = captionHtml ? rowText(captionHtml) : "";
    const captionPart = caption && caption.length <= 120 ? caption : "";
    // Header = the leading rows whose first cell is empty (SEC financial
    // tables put period labels above an empty stub column), e.g. "Quarter
    // Ended March 31," + "2025 2026" + "(unaudited)". Capped at 4 rows /
    // 160 chars.
    const firstCellEmpty = (r: string) => {
      const cell = r.match(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/i);
      return !cell || rowText(cell[1]).length === 0;
    };
    const headerParts: string[] = [];
    let headerRows = 0;
    for (const r of rows) {
      const t = rowText(r);
      if (!t) { headerRows++; continue; }
      if (!firstCellEmpty(r) || headerParts.length >= 4) break;
      headerParts.push(t);
      headerRows++;
    }
    const header = [captionPart, headerParts.join(" ")].filter(Boolean).join(" ").slice(0, 200).trim();
    if (!header || headerRows >= rows.length) return whole;
    // Section rows (text, no digits, e.g. "Operating income (loss):") label
    // the data rows beneath them and are carried into the prefix.
    let section = "";
    const out = rows.map((r, i) => {
      const t = rowText(r);
      if (!t) return "";
      if (i < headerRows) return `<tr>${t}</tr>`;
      if (!/\d/.test(t)) {
        section = t.slice(0, 80);
        return `<tr>[${header}] ${t}</tr>`;
      }
      return `<tr>[${header}${section ? " | " + section : ""}] ${t}</tr>`;
    });
    return (captionHtml ?? "") + out.join("\n");
  });
}

// Splits filing HTML into paragraphs on block-level boundaries. Inline XBRL
// (10-K/10-Q) wraps numbers in ix: tags, which are inline and survive as
// text; hidden ix:header blocks are dropped. Table rows become one line
// each, prefixed with the table header (see annotateTableRows).
export function htmlToParagraphs(html: string): string[] {
  const cleaned = annotateTableRows(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<ix:header[\s\S]*?<\/ix:header>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
  )
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section|article|blockquote|pre)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(td|th)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(cleaned)
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

// ---------------------------------------------------------------------------
// Passages
// ---------------------------------------------------------------------------

export function passagesFromHtml(html: string): Passage[] {
  return htmlToParagraphs(html).map((text, i) => ({ id: `p${i}`, speaker: null, text }));
}

// Some filings are saved with a hard break at the end of every printed
// line, so one sentence arrives as several "paragraphs" (Baidu's results
// release: "...was selected as a" / "Representative Case of..."). The model
// then quotes one line, and the site shows half a sentence. Before the
// model reads a filing, lines that are plainly the middle of a sentence are
// joined back together.
//
// A passage is joined to the next when it is long enough to be prose, does
// not end a sentence, and either the next one starts in lower case or this
// one ends on a comma or a word that cannot end a sentence. A joined
// passage keeps the id of its first line, so locators still point into the
// document as stored, and never spans more lines than findQuote will
// search (MAX_QUOTE_SPAN), so a quote from it still verifies against the
// stored text. Table rows and headings are left alone: they are short, or
// end in a number, and the next row starts with a capital.
const ENDS_SENTENCE = /[.!?:;\u3002]["'\u201d\u2019)\]]*$/;
const CANNOT_END = /(?:,|\b(?:a|an|the|of|in|to|and|or|for|with|by|at|as|on|its|from|that|which|our|their|is|was|were|are|has|have|into|than))$/i;
const MIN_PROSE_LINE = 40;

export function joinWrappedLines(passages: Passage[]): Passage[] {
  const out: Passage[] = [];
  let span = 1;
  for (const p of passages) {
    const prev = out[out.length - 1];
    const text = p.text.trim();
    const prevText = prev?.text.trim() ?? "";
    const midSentence =
      !!prev &&
      prev.speaker === null &&
      p.speaker === null &&
      span < MAX_QUOTE_SPAN &&
      prevText.length >= MIN_PROSE_LINE &&
      !ENDS_SENTENCE.test(prevText) &&
      (/^\p{Ll}/u.test(text) || CANNOT_END.test(prevText));
    if (midSentence) {
      out[out.length - 1] = { ...prev, text: `${prevText} ${text}`, parts: [...(prev.parts ?? [{ id: prev.id, speaker: prev.speaker, text: prev.text }]), p] };
      span++;
    } else {
      out.push(p);
      span = 1;
    }
  }
  return out;
}

// The passages as stored, for verifying a quote: a joined passage is
// replaced by the lines it was joined from, so ids are consecutive again
// and a quote may run from the end of one joined passage into the next
// (Codex review, pull request 79).
export function storedPassages(passages: readonly Passage[]): Passage[] {
  return passages.flatMap((p) => p.parts ?? [p]);
}

export function passagesFromTurns(turns: SpeakerTurn[]): Passage[] {
  return turns.map((t) => ({ id: `t${t.index}`, speaker: t.speaker, text: t.text }));
}

// Keeps passages that match RELEVANCE_PATTERN plus `context` neighbours on
// each side, so a pronoun ("it grew 5x") in the following sentence still
// resolves. Neighbours are included once even when windows overlap.
// `pattern` defaults to today's filter. Only which passages are kept
// depends on it: ids and numbering come from the passage derivation above
// and are never touched here.
export function selectRelevantPassages(passages: Passage[], context = 1, pattern: RegExp = RELEVANCE_PATTERN): Passage[] {
  const keep = new Set<number>();
  passages.forEach((p, i) => {
    if (!pattern.test(p.text)) return;
    for (let j = Math.max(0, i - context); j <= Math.min(passages.length - 1, i + context); j++) keep.add(j);
  });
  return passages.filter((_, i) => keep.has(i));
}

// Packs passages into chunks near CHUNK_TARGET_CHARS. A single oversize
// passage becomes its own chunk (never split mid-passage: the model must be
// able to quote it whole).
export function chunkPassages(passages: Passage[], targetChars = CHUNK_TARGET_CHARS): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Passage[] = [];
  let size = 0;
  for (const p of passages) {
    const len = p.text.length + (p.speaker?.length ?? 0) + 16;
    if (current.length > 0 && size + len > targetChars) {
      chunks.push({ index: chunks.length, passages: current });
      current = [];
      size = 0;
    }
    current.push(p);
    size += len;
  }
  if (current.length > 0) chunks.push({ index: chunks.length, passages: current });
  return chunks;
}

// The text the model sees for one chunk. Each passage is labelled with its
// id (and speaker for transcripts) so the model can cite a locator.
export function renderChunk(chunk: Chunk): string {
  return chunk.passages
    .map((p) => (p.speaker ? `[${p.id}] ${p.speaker}: ${p.text}` : `[${p.id}] ${p.text}`))
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// Quote verification
// ---------------------------------------------------------------------------

// Normalises the differences a faithful copy can legitimately introduce
// (curly vs straight quotes, dash variants, whitespace runs, case) without
// forgiving actual paraphrase.
export function normalizeForMatch(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// A quote is verified when it appears verbatim (after normalisation) in the
// passage it cites, or, failing that, anywhere in the chunk (models
// occasionally cite the neighbouring locator). Returns the passage id the
// quote was actually found in, or null.
export function verifyQuote(quote: string, locator: string, chunk: Chunk): string | null {
  // Against the lines as stored, not the joined text the model read.
  return findQuote(quote, locator, storedPassages(chunk.passages))?.id ?? null;
}

// The most filing paragraphs one quote may run across.
export const MAX_QUOTE_SPAN = 6;

// The number in a filing paragraph's id ('p118' -> 118), or null for a
// transcript turn or anything else.
function paragraphNumber(p: Passage): number | null {
  if (p.speaker !== null) return null;
  const m = /^p(\d+)$/.exec(p.id);
  return m ? Number(m[1]) : null;
}

// Where a quote is, word for word: in one passage, or running across
// neighbouring paragraphs of a filing.
//
// Some filings (the Hong Kong format Baidu, Pony AI and WeRide use) put a
// line of a sentence in each block, so a sentence is three or four
// "paragraphs" and a quote of the whole sentence was in none of them. On
// 2026-12-24 that lost 34 quotes across 13 releases, WeRide's fleet figure
// among them. The quote is still required to be the document's own words in
// the document's own order: the paragraphs must be next to each other in
// the source (consecutive numbers, so nothing between them was skipped),
// are joined by a single space, and the quote must start in the first and
// end in the last. Transcript turns are never joined: a quote cannot run
// from one speaker into the next.
//
// Returns the id of the passage the quote starts in and the text it was
// found in, or null.
export function findQuote(quote: string, locator: string, passages: readonly Passage[]): { id: string; text: string } | null {
  const q = normalizeForMatch(quote);
  if (q.length < 10) return null;
  const cited = passages.find((p) => p.id === locator);
  if (cited && normalizeForMatch(cited.text).includes(q)) return { id: cited.id, text: cited.text };
  for (const p of passages) {
    if (p.id !== locator && normalizeForMatch(p.text).includes(q)) return { id: p.id, text: p.text };
  }
  for (let i = 0; i < passages.length; i++) {
    const first = paragraphNumber(passages[i]);
    if (first === null) continue;
    let joined = normalizeForMatch(passages[i].text);
    const firstLength = joined.length;
    const texts = [passages[i].text];
    for (let j = i + 1; j < passages.length && j - i < MAX_QUOTE_SPAN; j++) {
      if (paragraphNumber(passages[j]) !== first + (j - i)) break;
      const before = joined.length;
      joined = `${joined} ${normalizeForMatch(passages[j].text)}`;
      texts.push(passages[j].text);
      const at = joined.indexOf(q);
      if (at === -1) continue;
      // Starts in the first paragraph and reaches into the last one added;
      // otherwise a shorter run starting later is the real location.
      if (at < firstLength && at + q.length > before) return { id: passages[i].id, text: texts.join(" ") };
      break;
    }
  }
  return null;
}
