// lib/testing-cities.ts
// "Testing in N more" under a cities figure. Spec: plans/lane-8-testing-cities.md.
//
// A test city is one where the operator runs with its own employees as the
// only riders. It is counted only with a source link, a date and a known
// tier, and only while that date is inside the scoreboard's freshness
// window. The count is its own fact with its own sources; it never changes
// the cities figure or which operator leads the row.

import type { SourceTier } from "@/lib/scoreboard";
import { isStale } from "@/lib/scoreboard-data";

export const TESTING_STATUS = "employee";

// Most trusted first. The line's tier is the weakest among its cities.
const TIER_ORDER: readonly SourceTier[] = ["company_disclosed", "regulatory", "press_reported", "community_tracked"];

export interface CityForTesting {
  name: string;
  program_id: string | null;
  company_id: string | null;
  status: string;
  status_as_of: string | null;
  status_source_tier: string | null;
  status_source_url: string | null;
}

export interface TestingCity {
  name: string;
  asOf: string;
  tier: SourceTier;
  sourceUrl: string;
}

export interface TestingLine {
  cities: TestingCity[];
  tier: SourceTier;
}

export interface TestingResult {
  // By program slug. A program with no counted city has no entry.
  bySlug: Record<string, TestingLine>;
  // "slug: city (reason)" for each test city on file that was not counted.
  uncounted: string[];
}

const isLink = (u: string | null): u is string => /^https?:\/\/\S+$/i.test((u ?? "").trim());
const isDate = (d: string | null): d is string => /^\d{4}-\d{2}-\d{2}/.test(d ?? "") && !Number.isNaN(Date.parse((d ?? "").slice(0, 10)));

// A city belongs to the program it names; a row with no program belongs to
// its company's program (Waymo's rows predate the program column), the same
// rule the profiles use.
export function testingCities(
  cities: readonly CityForTesting[],
  programs: readonly { id: string; slug: string; lead_company_id: string }[],
  today: string,
): TestingResult {
  const bySlug: Record<string, TestingLine> = {};
  const uncounted: string[] = [];
  for (const p of programs) {
    const counted: TestingCity[] = [];
    for (const c of cities) {
      if (c.status !== TESTING_STATUS) continue;
      if (!(c.program_id === p.id || (c.program_id === null && c.company_id === p.lead_company_id))) continue;
      const tier = TIER_ORDER.find((t) => t === c.status_source_tier);
      const reason = !isLink(c.status_source_url)
        ? "no source"
        : !isDate(c.status_as_of)
          ? "no date"
          : !tier
            ? "no tier"
            : c.status_as_of.slice(0, 10) > today
              ? "dated in the future"
              : isStale(c.status_as_of, today)
                ? "status is stale"
                : null;
      if (reason !== null) {
        uncounted.push(`${p.slug}: ${c.name} (${reason})`);
        continue;
      }
      counted.push({ name: c.name, asOf: c.status_as_of!.slice(0, 10), tier: tier!, sourceUrl: c.status_source_url!.trim() });
    }
    if (counted.length === 0) continue;
    counted.sort((a, b) => a.name.localeCompare(b.name));
    const weakest = Math.max(...counted.map((c) => TIER_ORDER.indexOf(c.tier)));
    bySlug[p.slug] = { cities: counted, tier: TIER_ORDER[weakest] };
  }
  return { bySlug, uncounted };
}

// "more" only when there is a count of live cities above it to be more than.
export function testingNote(count: number, hasLiveCount: boolean): string | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  return hasLiveCount ? `Testing in ${count} more` : `Testing in ${count}`;
}
