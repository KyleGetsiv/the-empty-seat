// lib/site.ts
// The site's absolute origin and its public switch, in one place, so the
// metadata, the data files, the sitemap, robots and the noindex header
// cannot disagree.
//
// Each variable is read by name (process.env.X), never through the
// process.env object: a bundler replaces a named read and may not pass the
// whole object along, and proxy.ts depends on this file. A switch that read
// as "off" there would leave the site unindexed after launch with no error.

export interface SiteEnv {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
}

// Absolute origin for metadata and file URLs. Social cards must be absolute:
// a relative OG image is dropped by every crawler. NEXT_PUBLIC_SITE_URL is
// the override the custom domain will use; until then Vercel's own
// production host is the stable answer, and VERCEL_URL covers previews.
export function siteOrigin(env?: SiteEnv): string {
  const e: SiteEnv = env ?? {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_URL: process.env.VERCEL_URL,
  };
  const explicit = e.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  if (e.VERCEL_PROJECT_PRODUCTION_URL) return `https://${e.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (e.VERCEL_URL) return `https://${e.VERCEL_URL}`;
  return "http://localhost:3000";
}

// The discoverability gate. Off until launch day: every page tells search
// engines not to index it. Only the exact string "true" opens it.
export function isSitePublic(value: string | undefined = process.env.SITE_PUBLIC): boolean {
  return value === "true";
}

// Who runs the site, shown in the footer of every page. The owner's choice
// of 2026-12-28 ("Name in the footer") before a preview went to readers in
// the industry.
export const SITE_AUTHOR = "Kyle Getsiv";
