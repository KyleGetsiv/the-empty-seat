// lib/cpuc-miles.ts
// How a carrier's California miles divide: with a passenger, on the way to a
// pickup, and waiting for a request. Pure. Spec: plans/lane-50-utilization.md (50c).
//
// The figures are the regulator's. Each carrier files them monthly with the
// California Public Utilities Commission, by the commission's definitions
// (Decision 20-11-046, Appendix A):
//
//   Period 1  miles with no passenger and no pickup under way
//   Period 2  miles from accepting a trip to the pickup point
//   Period 3  miles from pickup to drop-off
//
// Two kinds of number are kept apart here and on the page:
//
//   filed    trips, the three mileages, passengers. The record.
//   derived  a share or a per-trip figure: one filed number over another
//            from the same filing. Arithmetic, with no assumption in it.
//            Marked "derived" wherever it appears.
//
// A derived figure is not a model (nothing is assumed) and it is still not a
// disclosed figure: no carrier states it. It stays off the scoreboard, the
// rankings and the data files, and a test checks that nothing there reads
// this file. California only: no other state publishes the split.

export interface MilesRow {
  period_start: string;
  period_end: string;
  trips_total: number | string | null;
  vmt_period_1: number | string | null;
  vmt_period_2: number | string | null;
  vmt_period_3: number | string | null;
  vehicle_miles_traveled: number | string | null;
  passengers_carried: number | string | null;
  source: { url: string } | null;
}

export interface MilesQuarter {
  quarter: string;
  periodStart: string;
  sourceUrl: string;
  // Filed.
  trips: number;
  withPassenger: number;
  toPickup: number;
  waiting: number;
  // The three periods added up. Checked against the filed total.
  total: number;
  // The total the filing itself gives, when it gives one. The page shows
  // this one, so it matches the miles shown elsewhere for the quarter.
  filedTotal: number | null;
  passengers: number | null;
  // Derived.
  shareWithPassenger: number;
  shareToPickup: number;
  shareWaiting: number;
  milesPerTrip: number;
  passengersPerTrip: number | null;
}

export interface LeftOutQuarter {
  quarter: string;
  why: string;
}

const DAY_MS = 86_400_000;
const num = (v: number | string | null): number | null => {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function quarterName(periodStart: string): string {
  const [y, m] = periodStart.split("-").map(Number);
  return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
}

// The periods are the total taken apart. If a filing's three periods do not
// add up to its own total, one of the four numbers is wrong and a share
// worked out from them would be too. Half a percent allows for rounding in
// the filing and nothing else.
export const SUM_TOLERANCE = 0.005;

// Which quarters can be shown, oldest first, and which cannot, with why.
export function milesQuarters(rows: readonly MilesRow[]): { quarters: MilesQuarter[]; leftOut: LeftOutQuarter[] } {
  const quarters: MilesQuarter[] = [];
  const leftOut: LeftOutQuarter[] = [];
  const sorted = [...rows].sort((a, b) => a.period_start.localeCompare(b.period_start));
  for (const r of sorted) {
    const span = (Date.parse(`${r.period_end}T00:00:00Z`) - Date.parse(`${r.period_start}T00:00:00Z`)) / DAY_MS;
    // Quarter-length rows only, as the trip chart reads the same table.
    if (!(span >= 80 && span <= 100)) continue;
    const quarter = quarterName(r.period_start);
    const out = (why: string) => leftOut.push({ quarter, why });
    const trips = num(r.trips_total);
    const p1 = num(r.vmt_period_1);
    const p2 = num(r.vmt_period_2);
    const p3 = num(r.vmt_period_3);
    const filedTotal = num(r.vehicle_miles_traveled);
    const url = r.source?.url?.trim() ?? "";
    // Said without "yet": a quarter older than the files the scraper reads
    // (Waymo's Q1 2025, seen live on 2026-12-28) will never be refilled, and
    // "not read yet" promised that it would be.
    if (trips === null && p1 === null && p2 === null && p3 === null) out("the split is not on file for this quarter");
    else if (p1 === null || p2 === null || p3 === null) out("the filing does not give all three mileages");
    else if (trips === null || trips <= 0) out("the filing gives no trip count");
    else if (!/^https:\/\/\S+$/.test(url)) out("no link to the filing is on file");
    else {
      const total = p1 + p2 + p3;
      if (total <= 0) out("the filing reports no miles");
      else if (filedTotal !== null && filedTotal > 0 && Math.abs(total - filedTotal) / filedTotal > SUM_TOLERANCE) out("its three mileages do not add up to the total it files");
      else {
        const passengers = num(r.passengers_carried);
        quarters.push({
          quarter,
          periodStart: r.period_start,
          sourceUrl: url,
          trips,
          withPassenger: p3,
          toPickup: p2,
          waiting: p1,
          total,
          filedTotal: filedTotal !== null && filedTotal > 0 ? filedTotal : null,
          passengers,
          shareWithPassenger: p3 / total,
          shareToPickup: p2 / total,
          shareWaiting: p1 / total,
          milesPerTrip: p3 / trips,
          passengersPerTrip: passengers === null ? null : passengers / trips,
        });
      }
    }
  }
  return { quarters, leftOut };
}

// --- how the page writes it ---------------------------------------------------

// The total the page shows: the filing's own when it gives one.
export const shownTotal = (q: Pick<MilesQuarter, "total" | "filedTotal">): number => q.filedTotal ?? q.total;

// Quarters whose three mileages, shown to the mile, do not add up to the
// total shown. The gap is the filing's (always inside SUM_TOLERANCE, or the
// quarter would not be shown at all), and a reader who adds the column up
// should be told before they find it. Zoox, Q1 2026: 121,301 against 121,297.
export function totalGaps(quarters: readonly MilesQuarter[]): { quarter: string; parts: number; filed: number }[] {
  return quarters
    .filter((q) => q.filedTotal !== null && Math.round(q.total) !== Math.round(q.filedTotal))
    .map((q) => ({ quarter: q.quarter, parts: Math.round(q.total), filed: Math.round(q.filedTotal as number) }));
}

export const showCount = (n: number): string => Math.round(n).toLocaleString("en-US");

// Three shares that read as one hundred. Each rounded alone can make 99 or
// 101, and a reader adds them up. The largest takes the difference.
export function wholeShares(q: Pick<MilesQuarter, "shareWithPassenger" | "shareToPickup" | "shareWaiting">): { withPassenger: number; toPickup: number; waiting: number } {
  const raw = [q.shareWithPassenger, q.shareToPickup, q.shareWaiting].map((s) => s * 100);
  const rounded = raw.map((v) => Math.round(v));
  const diff = 100 - rounded.reduce((a, b) => a + b, 0);
  if (diff !== 0) rounded[raw.indexOf(Math.max(...raw))] += diff;
  return { withPassenger: rounded[0], toPickup: rounded[1], waiting: rounded[2] };
}

// A quarter in which passengers per trip moved by a fifth or more from the
// quarter before. The filing gives the count and no reason, and a move that
// size may be a change in how a carrier counts as easily as a change in who
// rides. The page says what moved and that the filing does not say why
// (owner, 2026-12-28, on Waymo's 1.26 to 1.58 in Q2 2026). Only quarters
// next to each other are compared.
export const PASSENGER_STEP = 0.2;

export interface PassengerStep {
  from: string;
  to: string;
  before: number;
  after: number;
  rose: boolean;
}

export function passengerSteps(quarters: readonly MilesQuarter[]): PassengerStep[] {
  const out: PassengerStep[] = [];
  for (let i = 1; i < quarters.length; i++) {
    const a = quarters[i - 1];
    const b = quarters[i];
    if (a.passengersPerTrip === null || b.passengersPerTrip === null || a.passengersPerTrip <= 0) continue;
    // Next to each other in time, not just in the list: a missing quarter between them is not a step.
    const months = (Number(b.periodStart.slice(0, 4)) - Number(a.periodStart.slice(0, 4))) * 12 + Number(b.periodStart.slice(5, 7)) - Number(a.periodStart.slice(5, 7));
    if (months !== 3) continue;
    // The small allowance is for arithmetic: 1.2 over 1.0 comes out a hair under a fifth.
    if (Math.abs(b.passengersPerTrip - a.passengersPerTrip) / a.passengersPerTrip >= PASSENGER_STEP - 1e-9) {
      out.push({ from: a.quarter, to: b.quarter, before: a.passengersPerTrip, after: b.passengersPerTrip, rose: b.passengersPerTrip > a.passengersPerTrip });
    }
  }
  return out;
}

export function passengerStepLine(s: PassengerStep): string {
  return `Passengers per trip ${s.rose ? "rose" : "fell"} from ${showPassengersPerTrip(s.before)} in ${s.from} to ${showPassengersPerTrip(s.after)} in ${s.to}. That is as filed. The filing does not say why.`;
}

export const showMilesPerTrip = (n: number): string => n.toFixed(1);
export const showPassengersPerTrip = (n: number): string => n.toFixed(2);

// The first sentences of the section, from the newest quarter that can be shown.
export function milesTakeaway(name: string, quarters: readonly MilesQuarter[]): string {
  const q = quarters[quarters.length - 1];
  if (!q) return `No California filing on file here splits ${name}'s miles by whether a passenger was on board.`;
  const s = wholeShares(q);
  return `In California in ${q.quarter}, ${s.withPassenger}% of ${name}'s miles carried a passenger. The other ${s.toPickup + s.waiting}% were empty: ${s.waiting}% waiting for a request and ${s.toPickup}% on the way to a pickup.`;
}
