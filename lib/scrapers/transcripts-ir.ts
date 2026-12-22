// lib/scrapers/transcripts-ir.ts
// Module 4.13: Alphabet Investor Relations transcripts, for the quarters
// Motley Fool never publishes (Q3 2024, Q1 2025 and Q2 2026 so far: 3 of 10
// calls). This is a parser and an ingest, NOT a scraper, and that is the
// recorded decision: abc.xyz/robots.txt allows every path (Crawl-delay 10),
// but the site answers a non-browser request with a Cloudflare challenge
// (HTTP 403, "Just a moment...", checked 2026-10-01 with our user agent).
// We do not send a browser user agent to get past it. So a person saves the
// event page from a browser, and scripts/ingest-ir-transcript.ts reads that
// file. Nothing in this module makes a request to abc.xyz.
//
// Page layout, the same on all three pages checked (2024 Q3, 2025 Q1, 2026
// Q2): the transcript is inline in <div class="evergreen-event-body">, one
// <p> per paragraph. A turn starts on a paragraph whose first element is
// <strong>Label:</strong>, where Label is "Operator", "Name, Title" or
// "Name (Firm)". Variations seen: the <strong> wrapped in one or more
// <span>s (2025 Q1), the colon followed by a space or &nbsp; inside the
// <strong>, and a bold phrase that is not a label ("<strong>Great.</strong>",
// 2025 Q1), which is why a label must end in a colon.
//
// The output is the same SpeakerTurn[] the Fool parser writes, stored at the
// same Storage keys, so extraction, the source viewer and the public pages
// need no change.

import { createClient } from "@supabase/supabase-js";
import { SpeakerTurn, TRANSCRIPT_TARGETS, textOf } from "@/lib/scrapers/transcripts";

const STORAGE_BUCKET = "scraped-raw";
export const IR_PUBLISHER = "Alphabet Investor Relations";

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

// "Sundar Pichai, CEO, Alphabet and Google:" -> "Sundar Pichai";
// "Brian Nowak (Morgan Stanley):" -> "Brian Nowak"; "Operator:" -> "Operator".
// Bare names match the speaker strings on the Fool-sourced calls, so one
// person is one speaker across the corpus.
export function irSpeakerName(label: string): string {
  return label
    .replace(/:\s*$/, "")
    .split(/,|\s\(/)[0]
    .trim();
}

// IR sets compound words with U+2011 (non-breaking hyphen): "sixth‑generation",
// "year‑over‑year", 170 of them in the Q2 2026 transcript. It is the same
// word typeset so it cannot wrap. Left in, a model quoting the passage with
// an ordinary hyphen fails verifyQuote and the quote is dropped, and the
// public page shows a character that search and copy-paste do not match.
// Folded here, in the parsed turns only; page.html keeps the original bytes.
function foldHyphens(s: string): string {
  return s.replace(/[‐‑]/g, "-");
}

// The inner HTML of the transcript container, or null if the page has none.
// The container ends at its own closing </div>, found by counting nested
// divs. Cutting at the next <script> instead (the first version) took in any
// paragraph between the container and that script, and the whole rest of the
// page when no script followed, so page chrome could be appended to the last
// speaker and reach extraction (Codex review, pull request 2). If the divs
// never balance (a truncated save), fall back to the next <script> or the end:
// checkIrIngest's truncation warning covers that case.
export function irTranscriptBody(html: string): string | null {
  const m = html.match(/<div\b[^>]*\bclass="(?:[^"]*\s)?evergreen-event-body(?:\s[^"]*)?"[^>]*>/i);
  if (!m || m.index === undefined) return null;
  const from = m.index + m[0].length;
  const tagRe = /<div\b[^>]*>|<\/div\s*>/gi;
  tagRe.lastIndex = from;
  let depth = 1;
  let t: RegExpExecArray | null;
  while ((t = tagRe.exec(html))) {
    if (t[0][1] === "/") {
      depth -= 1;
      if (depth === 0) return html.slice(from, t.index);
    } else if (!/\/>$/.test(t[0])) {
      depth += 1;
    }
  }
  const end = html.indexOf("<script", from);
  return end > from ? html.slice(from, end) : html.slice(from);
}

const LABEL_RE = /^\s*(?:<span\b[^>]*>\s*)*<strong\b[^>]*>([\s\S]*?)<\/strong>/i;

// Parses a saved IR event page into speaker turns. Paragraphs before the
// first label (the PDF link, the "provided for the convenience of investors"
// note) are not part of the call and are dropped. Returns null when the
// container or any speaker label is missing: not an event page with a
// transcript, or the layout changed.
export function parseIrTranscript(html: string): SpeakerTurn[] | null {
  const body = irTranscriptBody(html);
  if (!body) return null;
  const turns: SpeakerTurn[] = [];
  let cur: SpeakerTurn | null = null;
  const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRe.exec(body))) {
    let inner = m[1];
    const lab = inner.match(LABEL_RE);
    const labelText = lab ? textOf(lab[1]) : "";
    if (lab && /:$/.test(labelText) && labelText.length <= 90) {
      if (cur) turns.push(cur);
      cur = { speaker: irSpeakerName(labelText), text: "", index: turns.length };
      inner = inner.slice(lab[0].length);
    }
    if (!cur) continue;
    const t = foldHyphens(textOf(inner));
    if (!t) continue;
    cur.text += (cur.text ? "\n\n" : "") + t;
  }
  if (cur) turns.push(cur);
  return turns.length > 0 ? turns : null;
}

// Chrome writes the address it saved from as a comment on line one.
export function savedFromUrl(html: string): string | null {
  const m = html.slice(0, 600).match(/<!--\s*saved from url=\(\d+\)(\S+)\s*-->/i);
  return m ? m[1] : null;
}

export function parseFiscalPeriod(period: string): { q: number; year: number } | null {
  const m = period.match(/^Q([1-4]) (\d{4})$/);
  return m ? { q: parseInt(m[1], 10), year: parseInt(m[2], 10) } : null;
}

export interface IrIngestInput {
  html: string;
  url: string; // the IR event page the file was saved from
  fiscalPeriod: string; // "Q2 2026"
  eventDate: string; // call date, YYYY-MM-DD
}

// Everything that can be wrong with a hand-run ingest that the file itself
// can tell us. A person supplies four values by hand; each is checked against
// the page so a wrong file cannot be filed under the wrong quarter.
// Returns problems (fatal) and warnings (shown, not fatal).
export function checkIrIngest(input: IrIngestInput, turns: SpeakerTurn[] | null): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const fp = parseFiscalPeriod(input.fiscalPeriod);
  if (!fp) problems.push(`--period must look like "Q2 2026", got "${input.fiscalPeriod}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate) || Number.isNaN(Date.parse(input.eventDate))) {
    problems.push(`--date must be YYYY-MM-DD, got "${input.eventDate}"`);
  }
  if (!/^https:\/\/abc\.xyz\/investor\/events\//.test(input.url)) {
    problems.push(`--url must be an https://abc.xyz/investor/events/ page, got "${input.url}"`);
  }
  if (/<title>\s*Just a moment/i.test(input.html)) {
    problems.push("the file is Cloudflare's challenge page, not the transcript; save the page from a browser");
  }
  const saved = savedFromUrl(input.html);
  if (saved && saved !== input.url) problems.push(`the file says it was saved from ${saved}, which is not --url`);
  if (!saved) warnings.push("no 'saved from url' comment in the file, so --url could not be checked against it");
  if (fp) {
    const title = textOf((input.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? ["", ""])[1]);
    if (!new RegExp(`\\b${fp.year} Q${fp.q} Earnings Call\\b`, "i").test(title)) {
      problems.push(`page title "${title}" does not name the ${fp.year} Q${fp.q} Earnings Call`);
    }
  }
  if (!turns) {
    problems.push("no transcript found in the file (container or speaker labels missing; layout change?)");
  } else {
    if (turns.length < 20) problems.push(`only ${turns.length} speaker turns; a full call has 40 or more`);
    if (turns[0].speaker !== "Operator") warnings.push(`first speaker is "${turns[0].speaker}", expected the Operator`);
    if (!/disconnect/i.test(turns[turns.length - 1].text)) warnings.push("last turn is not the operator's sign-off; the transcript may be cut short");
  }
  return { problems, warnings };
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

export interface IrIngestResult {
  status: "created" | "exists";
  eventId: string;
  turns: number;
  storageKey: string;
}

// Stores the saved page and its turns, then creates the source and a
// 'pending' earnings_events row for extraction to pick up. Idempotent: if a
// call event already exists for the filer and period it writes nothing.
export async function ingestIrTranscript(input: IrIngestInput): Promise<IrIngestResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");

  const turns = parseIrTranscript(input.html);
  const { problems } = checkIrIngest(input, turns);
  if (problems.length > 0 || !turns) throw new Error(problems.join("; "));
  const fp = parseFiscalPeriod(input.fiscalPeriod)!;
  const t = TRANSCRIPT_TARGETS[0];

  const client = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: companies, error: cErr } = await client.from("companies").select("id, slug");
  if (cErr) throw new Error(`companies read failed: ${cErr.message}`);
  const idBySlug = new Map((companies ?? []).map((c) => [c.slug as string, c.id as string]));
  const filerId = idBySlug.get(t.companySlug);
  const subjectId = idBySlug.get(t.subjectSlug);
  if (!filerId || !subjectId) throw new Error(`company rows missing for ${t.companySlug} or ${t.subjectSlug}`);

  const prefix = `transcripts/${t.companySlug}/${fp.year}-q${fp.q}`;
  const storageKey = `${prefix}/turns.json`;

  const { data: existing, error: eErr } = await client
    .from("earnings_events")
    .select("id")
    .eq("company_id", filerId)
    .eq("fiscal_period", input.fiscalPeriod)
    .eq("event_type", "earnings_call");
  if (eErr) throw new Error(`earnings_events read failed: ${eErr.message}`);
  if (existing && existing.length > 0) {
    return { status: "exists", eventId: existing[0].id as string, turns: turns.length, storageKey };
  }

  const up1 = await client.storage.from(STORAGE_BUCKET).upload(`${prefix}/page.html`, new TextEncoder().encode(input.html).buffer as ArrayBuffer, { contentType: "text/html", upsert: true });
  if (up1.error) throw new Error(`page.html upload failed: ${up1.error.message}`);
  const up2 = await client.storage.from(STORAGE_BUCKET).upload(storageKey, new TextEncoder().encode(JSON.stringify(turns, null, 2)).buffer as ArrayBuffer, { contentType: "application/json", upsert: true });
  if (up2.error) throw new Error(`turns.json upload failed: ${up2.error.message}`);

  let sourceId: string;
  const { data: src, error: sErr } = await client.from("sources").select("id").eq("url", input.url).maybeSingle();
  if (sErr) throw new Error(`sources read failed: ${sErr.message}`);
  if (src) {
    sourceId = src.id as string;
  } else {
    const { data: created, error } = await client
      .from("sources")
      .insert({
        url: input.url,
        publisher: IR_PUBLISHER,
        title: `${t.label} ${input.fiscalPeriod} earnings call transcript`,
        published_at: input.eventDate + "T00:00:00Z",
        scraped_at: new Date().toISOString(),
        storage_key: storageKey,
      })
      .select("id")
      .single();
    if (error || !created) throw new Error(`source insert failed: ${error?.message}`);
    sourceId = created.id as string;
  }

  const { data: ev, error: iErr } = await client
    .from("earnings_events")
    .insert({
      company_id: filerId,
      subject_company_id: subjectId,
      fiscal_period: input.fiscalPeriod,
      event_type: "earnings_call",
      event_date: input.eventDate,
      source_id: sourceId,
      storage_key: storageKey,
      processing_status: "pending",
    })
    .select("id")
    .single();
  if (iErr || !ev) throw new Error(`earnings_events insert failed: ${iErr?.message}`);
  return { status: "created", eventId: ev.id as string, turns: turns.length, storageKey };
}
