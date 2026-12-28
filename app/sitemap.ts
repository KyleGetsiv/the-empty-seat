// /sitemap.xml: every public page. Slugs come from the same functions the
// pages use, so a page cannot exist without an entry.
// Spec: plans/lane-39-machine-readable.md.

import type { MetadataRoute } from "next";
import { getCityPages, splitTopCities } from "@/lib/city-pages";
import { getEarningsEventIndex } from "@/lib/earnings-public";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";
import { siteOrigin } from "@/lib/site";
import { sitemapEntries } from "@/lib/site-map";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cities, earnings] = await Promise.all([getCityPages(), getEarningsEventIndex()]);
  return sitemapEntries(siteOrigin(), {
    operators: RANKED_PROGRAMS,
    cities: splitTopCities(cities).top.map((c) => c.slug),
    earnings: earnings.map((e) => e.slug),
  });
}
