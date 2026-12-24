// lib/refresh/city-status.ts
// Lane 12 (plans/lane-12-city-status-sources.md): give a city's status its
// evidence. Pure rules; the script does the fetching and writing.
//
// A row in the file says: this operator's status in this city is X as of
// this date, here is the page, and here is a sentence on that page that
// says so. The script confirms the sentence is on the page before anything
// is written.

import { CITY_STATUS_ORDER } from "@/lib/operators";

export const STATUS_TIERS = ["company_disclosed", "regulatory", "press_reported", "community_tracked"] as const;

export interface CityStatusEntry {
  // companies.slug and cities.name: the row is found, never created.
  company: string;
  city: string;
  status: string;
  // True only when this entry means to change the status on file. Without
  // it, a status that differs from the one on file is a problem to report,
  // not a change to make.
  changes_status?: boolean;
  // Set with a change to 'public': the day anyone could ride.
  public_access_date?: string;
  status_as_of: string;
  tier: string;
  url: string;
  publisher: string;
  title: string;
  published: string;
  quote: string;
  note?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(s: unknown): s is string {
  return typeof s === "string" && ISO_DATE.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
}

// What is wrong with an entry as written, before any page is fetched.
export function entryProblems(e: CityStatusEntry, today: string): string[] {
  const problems: string[] = [];
  for (const k of ["company", "city", "publisher", "title"] as const) {
    if (typeof e[k] !== "string" || e[k].trim() === "") problems.push(`${k} is missing`);
  }
  if (!(CITY_STATUS_ORDER as readonly string[]).includes(e.status)) problems.push(`status "${e.status}" is not one the site uses`);
  if (!(STATUS_TIERS as readonly string[]).includes(e.tier)) problems.push(`tier "${e.tier}" is not one the site uses`);
  if (!isDate(e.status_as_of)) problems.push("status_as_of is not a date");
  else if (e.status_as_of > today) problems.push("status_as_of is in the future");
  if (!isDate(e.published)) problems.push("published is not a date");
  else if (isDate(e.status_as_of) && e.status_as_of < e.published && e.tier !== "regulatory") {
    // A page cannot be evidence for a date before it existed, except a
    // record that reports an earlier state.
    problems.push("status_as_of is before the page was published");
  }
  if (typeof e.quote !== "string" || e.quote.trim().length < 20) problems.push("quote is missing or too short to check");
  try {
    if (new URL(e.url).protocol !== "https:") problems.push("url is not https");
  } catch {
    problems.push("url is not a URL");
  }
  if (e.public_access_date !== undefined) {
    if (!isDate(e.public_access_date)) problems.push("public_access_date is not a date");
    if (e.status !== "public") problems.push("public_access_date is given but the status is not public");
    if (!e.changes_status) problems.push("public_access_date is given without changes_status");
  }
  return problems;
}

export interface CityRowOnFile {
  id: string;
  status: string;
  public_access_date: string | null;
  status_source_id: string | null;
  status_as_of: string | null;
  status_source_tier: string | null;
  notes: string | null;
}

export type CityPlan =
  | { action: "skip"; reason: string }
  | { action: "already" }
  | { action: "update"; fields: Record<string, string | null>; summary: string };

// What to do with one entry, given the row on file and the id of its
// source (null in a dry run, where no source row is made).
export function planCityUpdate(e: CityStatusEntry, row: CityRowOnFile | null, sourceId: string | null): CityPlan {
  if (!row) return { action: "skip", reason: `no ${e.company} row named "${e.city}" is on file; this script never creates a city` };
  const statusDiffers = row.status !== e.status;
  if (statusDiffers && !e.changes_status) {
    return { action: "skip", reason: `the status on file is "${row.status}", the entry says "${e.status}", and the entry is not marked as a change` };
  }
  // Never replace newer evidence with older.
  if (row.status_as_of && row.status_as_of > e.status_as_of) {
    return { action: "skip", reason: `the row already has evidence dated ${row.status_as_of}, newer than this entry's ${e.status_as_of}` };
  }
  const same =
    !statusDiffers &&
    row.status_as_of === e.status_as_of &&
    row.status_source_tier === e.tier &&
    sourceId !== null &&
    row.status_source_id === sourceId &&
    (e.public_access_date === undefined || row.public_access_date === e.public_access_date);
  if (same) return { action: "already" };

  const fields: Record<string, string | null> = { status_as_of: e.status_as_of, status_source_tier: e.tier };
  if (sourceId) fields.status_source_id = sourceId;
  if (statusDiffers) fields.status = e.status;
  if (e.public_access_date !== undefined) fields.public_access_date = e.public_access_date;
  if (e.note && !(row.notes ?? "").includes(e.note)) fields.notes = [row.notes, e.note].filter(Boolean).join(" ");
  const change = statusDiffers ? `status ${row.status} -> ${e.status}` : `status stays ${row.status}`;
  return { action: "update", fields, summary: `${change}; evidence ${e.publisher}, as of ${e.status_as_of}, ${e.tier}` };
}

export interface CityTally {
  updated: string[];
  already: string[];
  skipped: string[];
}

// A run that changed nothing and found nothing already in place did not
// work, whatever its exit path: it must fail loudly.
export function cityRunFailed(t: CityTally, entries: number): string | null {
  if (entries === 0) return "the file has no entries";
  if (t.updated.length === 0 && t.already.length === 0) return `none of the ${entries} entries could be applied`;
  return null;
}
