// lib/site.ts
// The site's absolute origin and its public switch, in one place, so the
// metadata, the data files, the sitemap and robots cannot disagree.

// Absolute origin for metadata and file URLs. Social cards must be absolute:
// a relative OG image is dropped by every crawler. NEXT_PUBLIC_SITE_URL is
// the override the custom domain will use; until then Vercel's own
// production host is the stable answer, and VERCEL_URL covers previews.
export function siteOrigin(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return "http://localhost:3000";
}

// The discoverability gate. Off until launch day: every page tells search
// engines not to index it. Only the exact string "true" opens it.
export function isSitePublic(env: Record<string, string | undefined> = process.env): boolean {
  return env.SITE_PUBLIC === "true";
}
