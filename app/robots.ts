// /robots.txt. Any agent may read the site. While SITE_PUBLIC is off no
// sitemap is named, and the noindex header and the meta robots tag keep the
// pages out of search results (lane 78; the rule is robotsRules in
// lib/site-map.ts). Spec: plans/lane-39-machine-readable.md.
//
// Read at build time. Turning SITE_PUBLIC on takes a redeploy, which the
// launch checklist already calls for.

import type { MetadataRoute } from "next";
import { isSitePublic, siteOrigin } from "@/lib/site";
import { robotsRules } from "@/lib/site-map";

export default function robots(): MetadataRoute.Robots {
  return robotsRules(isSitePublic(), siteOrigin());
}
