// lib/visits.ts
// Counting visits (lane 55). The owner asked on 2026-12-28 to see who
// visits before a preview goes to a few readers in the industry.
//
// The count is Vercel Web Analytics, switched on in the Vercel project by
// the owner. It sets no cookie. A visitor is told apart from another by a
// hash of the request that Vercel resets every day, so nobody is followed
// from one day to the next or from this site to another. What the owner
// sees is counts: pages, countries, device types and referring sites.
//
// The site says so wherever it says anything about privacy. VISIT_LINES is
// shown on the methodology page at all times, and scripts/test-subscribe.ts
// fails if a counting package is in package.json and these lines are gone.

export const VISIT_LINES: readonly string[] = [
  "The site counts page views, with the country, device type and referring site of each visit.",
  "The count sets no cookies and does not identify a visitor.",
];

// Admin and sign-in pages are the owner's own clicks, and a count of them
// says nothing about readers. An event for one is dropped before it is sent.
export function isCountedPath(url: string): boolean {
  let path = url;
  try {
    path = new URL(url, "https://x.invalid").pathname;
  } catch {
    return false;
  }
  return !["/admin", "/auth", "/api"].some((root) => path === root || path.startsWith(`${root}/`));
}
