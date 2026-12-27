// lib/prose.ts
// Does a quote read as a statement? Pure and client-safe.
//
// A row of table cells ("667,356 99,539 370,597") or a bare heading with
// numbers ("Other Bets 450 411") is in the document, so it passes the
// verbatim check, but it is not something a company said. At least five
// words of letters, and letters outnumber digits. (Seen live, 2026-12-24.)
import { isTableReading } from "@/lib/earnings-table";

export function readsAsProse(quote: string): boolean {
  const words = quote.match(/[\p{L}][\p{L}'’-]{1,}/gu) ?? [];
  const letters = (quote.match(/\p{L}/gu) ?? []).length;
  const digits = (quote.match(/\d/g) ?? []).length;
  return words.length >= 5 && letters > digits;
}

// Is an approved mention shown on the public pages? (Owner's decision,
// 2026-12-25.) A bare fragment is hidden. Two kinds of non-sentence stay:
// a row the parser labelled with its table's headings, which the page
// renders as a table reading and not as a quotation (module 4.6a; nothing
// about that design changes), and any mention a published figure rests on,
// so the figure's evidence stays visible. Nothing is deleted; a hidden
// mention is still approved and still listed in the admin screens.
export function shownAsQuote(m: { quote_text: string | null; disclosed_metric_id?: string | null }): boolean {
  const quote = m.quote_text ?? "";
  return !!m.disclosed_metric_id || isTableReading(quote) || !isBareFragment(quote);
}

// A bare fragment: fewer than three words, or at least as many digits as
// letters. Looser than readsAsProse on purpose. That rule decides what may
// be approved with no person looking, so it is strict; this one hides
// something a person approved, so it must not catch a short, complete
// sentence such as "Waymo expanded to Denver." (Codex review, pull
// request 80).
export function isBareFragment(quote: string): boolean {
  const words = quote.match(/[\p{L}][\p{L}'\u2019-]{1,}/gu) ?? [];
  const letters = (quote.match(/\p{L}/gu) ?? []).length;
  const digits = (quote.match(/\d/g) ?? []).length;
  return words.length < 3 || digits >= letters;
}

// Does the quote open in the middle of a sentence? The model sometimes
// takes only the clause that matters ("targeting full coverage of the core
// urban areas of Abu Dhabi and Dubai by year-end."). It is verbatim, but
// on the page a quotation that starts lowercase reads as a slip. The page
// sets it off with a leading ellipsis, as print does; the stored quote is
// not changed (plans/lane-31-quote-display.md).
//
// The first letter or digit decides. Product names that are lowercase on
// purpose are not a clause.
const LOWERCASE_NAMES = /^(?:iPhone|iPad|iOS|eBay|e-Palette|macOS|watchOS|visionOS|xAI|dba)\b/;

export function opensMidSentence(quote: string): boolean {
  const body = quote.replace(/^[^\p{L}\p{N}]+/u, "");
  return /^\p{Ll}/u.test(body) && !LOWERCASE_NAMES.test(body);
}
