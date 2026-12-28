// /robots.txt. Closed while SITE_PUBLIC is off, like the noindex header and
// the meta robots tag. Spec: plans/lane-39-machine-readable.md.
//
// Read at build time. Turning SITE_PUBLIC on takes a redeploy, which the
// launch checklist already calls for.

import type { MetadataRoute } from "next";
import { isSitePublic, siteOrigin } from "@/lib/site";
import { robotsRules } from "@/lib/site-map";

export default function robots(): MetadataRoute.Robots {
  return robotsRules(isSitePublic(), siteOrigin());
}
