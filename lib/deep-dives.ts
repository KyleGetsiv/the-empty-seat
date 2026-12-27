// lib/deep-dives.ts
// The per-operator deep dives. Spec: plans/lane-34-deep-dives.md.
// Waymo's page (/waymo) predates this file and is built from its own
// sections; Tesla's and Zoox's are built from the operator profile's data.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { CpucComparisonSeries } from "@/lib/landscape-types";
import type { DraftKey } from "@/lib/copy-drafts";

export interface DeepDive {
  key: "waymo" | "tesla" | "zoox";
  href: string;
  // The ranked program the page is about.
  program: "waymo-one" | "tesla-robotaxi" | "zoox";
  // The slug of the company its milestones belong to.
  company: string;
  name: string;
  // One line for the index page. States nothing a page below does not show.
  blurb: string;
}

export const DEEP_DIVES: readonly DeepDive[] = [
  {
    key: "waymo",
    href: "/waymo",
    program: "waymo-one",
    company: "waymo",
    name: "Waymo",
    blurb: "The operator that discloses the most: weekly rides over time, every city, and quarterly trip filings in California.",
  },
  {
    key: "tesla",
    href: "/tesla",
    program: "tesla-robotaxi",
    company: "tesla",
    name: "Tesla Robotaxi",
    blurb: "The hardest operator to measure: what Tesla has said, what the press has counted, and what no one has filed.",
  },
  {
    key: "zoox",
    href: "/zoox",
    program: "zoox",
    company: "zoox",
    name: "Zoox",
    blurb: "A purpose-built robotaxi, early and small, and measured by a regulator before it is measured by its owner.",
  },
];

// Where a milestone's own page sends the reader back to.
export function deepDiveForCompany(companySlug: string | null | undefined): DeepDive | null {
  return DEEP_DIVES.find((d) => d.company === companySlug) ?? null;
}

export function deepDiveForProgram(program: string): DeepDive | null {
  return DEEP_DIVES.find((d) => d.program === program) ?? null;
}

// The two narrative drafts a profile-built deep dive uses.
export const DEEP_DIVE_COPY: Record<"tesla" | "zoox", { intro: DraftKey; gaps: DraftKey }> = {
  tesla: { intro: "deepdive_tesla_intro", gaps: "deepdive_tesla_gaps" },
  zoox: { intro: "deepdive_zoox_intro", gaps: "deepdive_zoox_gaps" },
};

export interface DeepDiveMilestone {
  id: string;
  event_date: string;
  headline: string;
  body: string | null;
  tags: string[] | null;
  kyle_annotation: string | null;
}

// A company's published milestones, newest first. Milestones belong to a
// company; a read without the company shows one operator's history under
// another's name.
export async function getMilestonesForCompany(companyId: string | undefined): Promise<DeepDiveMilestone[]> {
  if (!companyId) return [];
  const supabase = createSupabasePublicClient();
  const res = await supabase
    .from("milestones")
    .select("id, event_date, headline, body, tags, kyle_annotation")
    .eq("company_id", companyId)
    .eq("is_published", true)
    .order("event_date", { ascending: false });
  if (res.error) throw new Error(`deep dive: milestones read failed: ${res.error.message}`);
  return res.data ?? [];
}

export interface RegulatorQuarter {
  quarter: string;
  trips: number;
  miles: number | null;
  // The filing the quarter was read from. Every row shown has one.
  sourceUrl: string;
}

export interface RegulatorQuarters {
  rows: RegulatorQuarter[];
  // Quarters on file with no source link. They are counted, not shown: a
  // figure without its filing is not published (AGENTS.md).
  withheld: number;
}

// One program's quarters from the CPUC series the landscape page already
// reads (lib/landscape.ts), oldest first. Nothing from another program, and
// nothing without the link to its filing.
export function quarterRowsFor(series: readonly CpucComparisonSeries[], key: string): RegulatorQuarters {
  const own = series.find((s) => s.key === key);
  if (!own) return { rows: [], withheld: 0 };
  const sorted = [...own.points].sort((a, b) => a.period_start.localeCompare(b.period_start));
  const rows = sorted
    .filter((p) => /^https?:\/\/\S+$/i.test((p.source_url ?? "").trim()))
    .map((p) => ({ quarter: p.quarter, trips: p.trips, miles: p.vmt, sourceUrl: p.source_url!.trim() }));
  return { rows, withheld: sorted.length - rows.length };
}
