// lib/statement-tier.ts
// Whose statement is it? Pure and client-safe.
//
// A company speaking about its own robotaxi business, or about the one it
// owns, is a company disclosure. A company speaking about someone else's
// (Uber about Waymo) is a third party's statement: real, quotable, and not
// the operator's own number.

const OWNER_OF: Record<string, string> = { waymo: "alphabet", zoox: "amazon", "baidu-apollo": "baidu" };

export function statementTier(filerSlug: string, subjectSlug: string): "company_disclosed" | "press_reported" {
  return filerSlug === subjectSlug || OWNER_OF[subjectSlug] === filerSlug ? "company_disclosed" : "press_reported";
}
