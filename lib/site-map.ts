// lib/site-map.ts
// The site's public pages as one list, and what is built from it: the
// sitemap, robots.txt, llms.txt and the Dataset markup.
// Spec: plans/lane-39-machine-readable.md.
//
// Pure: no I/O, no clock, no environment. The routes pass in the origin and
// the slugs, so everything here is tested without a database.

import { LICENSE } from "@/lib/data-export";

export interface StaticRoute {
  path: string;
  title: string;
  about: string;
}

// Every public page that takes no parameter. A test reads the file tree and
// fails if a page exists that is neither here nor in EXCLUDED_ROUTES, so a
// new page cannot be left out of the sitemap by forgetting.
export const STATIC_ROUTES: readonly StaticRoute[] = [
  { path: "/", title: "Scoreboard", about: "Six robotaxi operators on four measures: fleet size, cities live, autonomous miles and paid rides per week." },
  { path: "/data", title: "Data", about: "The scoreboard as CSV and JSON files, with the license and how to cite them." },
  { path: "/data/freshness", title: "Data freshness", about: "When each scheduled source was last read successfully, how often it is checked and the newest record on file from it." },
  { path: "/changelog", title: "Changelog", about: "Every figure added, updated, corrected or removed, each city status that moved and each set of earnings quotes published, newest first." },
  { path: "/deep-dives", title: "Deep dives", about: "Index of the longer pages on Waymo, Tesla and Zoox." },
  { path: "/waymo", title: "Waymo", about: "Disclosed weekly rides over time, cities, California regulator filings and milestones." },
  { path: "/waymo/financials", title: "Waymo: estimated financials and unit economics", about: "Three models, each marked as one: ride revenue from disclosed weekly paid rides at an assumed fare, paid rides per vehicle per day, and one vehicle's year of fares and costs. Also California miles with and without a passenger, as filed with the regulator." },
  { path: "/tesla", title: "Tesla", about: "Cities, figures, earnings quotes and milestones, and what is not disclosed." },
  { path: "/zoox", title: "Zoox", about: "Cities, figures, California regulator filings, earnings quotes and milestones." },
  { path: "/landscape", title: "Landscape", about: "All tracked programs by supervision level, with regulator data and maps." },
  { path: "/cities", title: "Cities", about: "Which operators run in which cities, each status with its source and date." },
  { path: "/fleet", title: "Fleet", about: "Every fleet figure on file per operator, with what each one counts." },
  { path: "/earnings", title: "Earnings", about: "What eight companies said about robotaxis in filings and on earnings calls, quoted word for word." },
  { path: "/methodology", title: "Methodology", about: "How figures are chosen, labeled and dated, and what the site does not track." },
  { path: "/methodology/sources", title: "Sources", about: "Every source document cited, by publisher." },
];

// Public pages deliberately left out, each with the reason.
export const EXCLUDED_ROUTES: Record<string, string> = {
  "/scoreboard": "redirects to the homepage",
  "/subscribe": "404 until the subscribe box is switched on (lane 41); add it to the list above when it opens",
  "/subscribe/sent": "a step in signing up, not a page to find",
  "/subscribe/confirm": "a step in signing up; opened from an email with a token",
  "/subscribe/confirmed": "a step in signing up, not a page to find",
  "/subscribe/unsubscribe": "opened from an email with a token",
  "/subscribe/unsubscribed": "a step in leaving, not a page to find",
  "/milestones": "unlinked by the owner's decision of 2026-12-27 until it is rewritten",
  "/preview/scoreboard": "fixture data for judging layout; 404 in production",
};

export interface SitemapSlugs {
  operators: readonly string[];
  cities: readonly string[];
  earnings: readonly string[];
}

export interface SitemapEntry {
  url: string;
  changeFrequency: "daily" | "weekly";
}

function join(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, "")}${path === "/" ? "/" : path}`;
}

export function sitemapEntries(origin: string, slugs: SitemapSlugs): SitemapEntry[] {
  const paths = [
    ...STATIC_ROUTES.map((r) => r.path),
    "/data/scoreboard.csv",
    "/data/scoreboard.json",
    ...slugs.operators.map((s) => `/operators/${s}`),
    ...slugs.cities.map((s) => `/cities/${s}`),
    ...slugs.earnings.map((s) => `/earnings/${s}`),
  ];
  return [...new Set(paths)].map((p) => ({ url: join(origin, p), changeFrequency: p.startsWith("/earnings/") ? "weekly" : "daily" }));
}

export interface RobotsRules {
  rules: { userAgent: string; allow?: string; disallow?: string };
  sitemap?: string;
}

// Before launch (SITE_PUBLIC off): any agent may read the pages, and no
// sitemap is named. The owner, 2026-12-31, before a preview went to a few
// industry readers: "We also need to make sure the website is viewable by
// other LLMs and agents." With every crawler turned away, as it was until
// then, an assistant a reader pasted the link into refused to open it.
// His choice on a card: "Any agent, no search listing".
//
// What keeps the site out of search results until launch is the noindex
// header (proxy.ts) and the meta robots tag (app/layout.tsx), which the
// same switch still drives. A search engine may fetch a page and must not
// list it. At launch the sitemap is named here and those two marks go.
export function robotsRules(isPublic: boolean, origin: string): RobotsRules {
  const rules = { userAgent: "*", allow: "/", disallow: "/admin" };
  return isPublic ? { rules, sitemap: join(origin, "/sitemap.xml") } : { rules };
}

// llms.txt: a short plain-text guide for a language model reading the site.
// Whether crawlers honor the file is not established; it costs nothing, and
// the rules in it are the ones a reader most often gets wrong.
export function llmsText(origin: string, operators: readonly { slug: string; name: string }[]): string {
  const link = (title: string, path: string, about: string) => `- [${title}](${join(origin, path)}): ${about}`;
  const lines = [
    "# The Empty Seat",
    "",
    "> A scoreboard of what robotaxi operators and regulators have disclosed about commercial service: fleet size, cities open to public riders, autonomous miles and paid rides per week. Every figure carries its date, who stated it and a link to its source.",
    "",
    "## How to read a figure",
    "",
    "- A figure is the company's own statement unless it is marked regulator, press or community. Only company and regulator figures count as disclosed.",
    '- "Not disclosed" means nothing is on file. It never means zero.',
    '- "Withheld" means a figure is on file without a source link, so it is not shown.',
    '- "Authorized in Texas" is the Texas DMV\'s count of vehicles a company has authorized. It is not vehicles in service and it is not a fleet size.',
    '- A date is either "as of" (the date the figure describes) or "recorded" (the day it was entered here, which can be later than the disclosure).',
    "- There is no blended score and no overall ranking. The highest figure on each measure is marked, and community figures never lead.",
    "- The measures are each operator's own definitions and are not like for like. Read the note on a figure before comparing it.",
    "- Community-tracked vehicle counts, fares and wait times are not used. The site covers what was officially said, not what is observed on the street.",
    "- Earnings quotes are verbatim and were checked word for word against the stored source document.",
    "",
    "## Data",
    "",
    link("scoreboard.json", "/data/scoreboard.json", "every scoreboard figure with its date, tier, source and note, plus the license and reading rules. Start here."),
    link("scoreboard.csv", "/data/scoreboard.csv", "the same rows for a spreadsheet."),
    `- License: ${LICENSE.short} (${LICENSE.url}). Credit The Empty Seat and link to ${join(origin, "/data")}.`,
    "",
    "## Changes",
    "",
    link("Changelog feed", "/changelog/feed.xml", "an Atom feed of the newest changes: figures added, updated, corrected or removed, city statuses that moved and earnings quotes published."),
    "",
    "## Pages",
    "",
    ...STATIC_ROUTES.map((r) => link(r.title, r.path, r.about)),
    "",
    "## Operators",
    "",
    ...operators.map((o) => link(o.name, `/operators/${o.slug}`, "cities by status, disclosed figures over time and earnings quotes.")),
    "",
  ];
  return lines.join("\n");
}

// Schema.org Dataset markup for the scoreboard. Every value is already on
// the page it is rendered into: the range of figure dates and the files.
export function datasetJsonLd(origin: string, range: { oldest: string; newest: string } | null): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "The Empty Seat robotaxi scoreboard",
    description:
      "Robotaxi operators compared on fleet size, cities open to public riders, autonomous miles and paid rides per week. Each figure carries its date, who stated it and a link to its source.",
    url: join(origin, "/data"),
    license: LICENSE.url,
    isAccessibleForFree: true,
    creator: { "@type": "Organization", name: "The Empty Seat", url: join(origin, "/") },
    keywords: ["robotaxi", "autonomous vehicles", "Waymo", "Tesla Robotaxi", "Zoox", "Baidu Apollo Go", "Pony.ai", "WeRide"],
    ...(range ? { temporalCoverage: `${range.oldest}/${range.newest}`, dateModified: range.newest } : {}),
    distribution: [
      { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: join(origin, "/data/scoreboard.csv") },
      { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: join(origin, "/data/scoreboard.json") },
    ],
  };
}

// The markup as the text of a script tag. "<" is escaped so a value can
// never close the tag (the framework's own guidance for JSON-LD).
export function jsonLdText(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
