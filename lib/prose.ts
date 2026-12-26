// lib/prose.ts
// Does a quote read as a statement? Pure and client-safe.
//
// A row of table cells ("667,356 99,539 370,597") or a bare heading with
// numbers ("Other Bets 450 411") is in the document, so it passes the
// verbatim check, but it is not something a company said. At least five
// words of letters, and letters outnumber digits. (Seen live, 2026-12-24.)
export function readsAsProse(quote: string): boolean {
  const words = quote.match(/[\p{L}][\p{L}'’-]{1,}/gu) ?? [];
  const letters = (quote.match(/\p{L}/gu) ?? []).length;
  const digits = (quote.match(/\d/g) ?? []).length;
  return words.length >= 5 && letters > digits;
}

// Is an approved mention shown on the public pages? (Owner's decision,
// 2026-12-25.) A table fragment is hidden unless a published figure rests
// on it: that figure's evidence stays visible. Nothing is deleted; a hidden
// mention is still approved and still listed in the admin screens.
export function shownAsQuote(m: { quote_text: string | null; disclosed_metric_id?: string | null }): boolean {
  return !!m.disclosed_metric_id || readsAsProse(m.quote_text ?? "");
}
