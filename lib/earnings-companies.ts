// lib/earnings-companies.ts
// Which companies rows the eight-speaker earnings tracker needs, and the
// plan for making sure they exist.
// Spec: plans/lane-3-earnings-eight-companies.md, part A.
//
// Pure: no database, no network. scripts/seed-earnings-companies.ts reads
// the table, calls planCompanySeed, and applies the plan.

import { SUBJECTS } from "@/lib/extraction/subjects";

// The eight companies whose filings and calls are read.
export const SPEAKER_SLUGS = ["alphabet", "tesla", "amazon", "uber", "lyft", "baidu", "pony-ai", "weride"] as const;

export interface CompanySeed {
  slug: string;
  display_name: string;
  founded_year: number;
  parent_company: string | null;
  hq_country: string;
  ownership: string;
}

// Rows this script may create. Only speakers that are not operators and so
// were never seeded: they publish documents and appear nowhere on the
// landscape. No status_summary: that field is editorial and the owner's.
// Baidu the filer is distinct from 'baidu-apollo', the operator it owns.
export const SEEDABLE: readonly CompanySeed[] = [
  { slug: "amazon", display_name: "Amazon", founded_year: 1994, parent_company: null, hq_country: "US", ownership: "Public (Nasdaq: AMZN)" },
  { slug: "lyft", display_name: "Lyft", founded_year: 2012, parent_company: null, hq_country: "US", ownership: "Public (Nasdaq: LYFT)" },
  { slug: "baidu", display_name: "Baidu", founded_year: 2000, parent_company: null, hq_country: "CN", ownership: "Public (Nasdaq: BIDU; HKEX: 9888)" },
];

export function requiredSlugs(): string[] {
  return [...new Set([...SPEAKER_SLUGS, ...SUBJECTS.map((s) => s.slug)])];
}

export interface CompanySeedPlan {
  // Required and already there. Never touched.
  present: string[];
  // Required, missing, and creatable from SEEDABLE.
  toInsert: CompanySeed[];
  // Required, missing, and not creatable here. The run must fail: an
  // operator row carries editorial fields this script will not invent.
  unresolved: string[];
}

export function planCompanySeed(existingSlugs: readonly string[]): CompanySeedPlan {
  const have = new Set(existingSlugs);
  const plan: CompanySeedPlan = { present: [], toInsert: [], unresolved: [] };
  for (const slug of requiredSlugs()) {
    if (have.has(slug)) plan.present.push(slug);
    else {
      const seed = SEEDABLE.find((s) => s.slug === slug);
      if (seed) plan.toInsert.push(seed);
      else plan.unresolved.push(slug);
    }
  }
  return plan;
}
