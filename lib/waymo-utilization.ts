// lib/waymo-utilization.ts
// Rides per vehicle per day for Waymo. Pure. Spec: plans/lane-50-utilization.md (50b).
//
// The second model on the site, kept apart from the record the same way the
// revenue build is (lib/waymo-revenue.ts):
//
//   disclosed   a fleet size and a weekly paid ride count, each stated by
//               Waymo or Alphabet, each with its date and source.
//   model       the ride pace on a fleet figure's date when no count was
//               stated that day (the revenue build's straight line), and
//               the result: rides a week, over seven, over vehicles.
//
// There is no assumption to change, and the result is still a model: it
// divides one company statement by another, and the two were not stated to
// be divided. Nothing in this file is read by the scoreboard, the data
// files or the changelog, and a test checks that.
//
// Only Waymo states both a ride count and a fleet size. No other operator
// gets this figure, and none is estimated.

import { figureBound } from "./figure-bound";
import { dayNumber, shortDay, type RideDisclosure, type RideRow } from "./waymo-revenue";

export interface FleetDisclosure {
  asOf: string;
  vehicles: number;
  // The note on file says the source gave "more than" this number.
  floor: boolean;
  statedBy: string | null;
  sourceUrl: string;
  publisher: string;
}

export interface ExcludedFleet {
  asOf: string;
  vehicles: number;
  statedBy: string | null;
  sourceUrl: string | null;
  why: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Which fleet figures the model may stand on: the same rule as the ride
// counts. The company stated it and the company's own page is on file.
export function usableFleet(rows: readonly RideRow[]): { used: FleetDisclosure[]; excluded: ExcludedFleet[] } {
  const used: FleetDisclosure[] = [];
  const excluded: ExcludedFleet[] = [];
  for (const r of rows) {
    const url = r.source?.url?.trim() ?? "";
    const base = { asOf: r.as_of, vehicles: Number(r.value), statedBy: r.stated_by };
    const out = (why: string) => excluded.push({ ...base, sourceUrl: url || null, why });
    if (!ISO.test(r.as_of) || !Number.isFinite(base.vehicles) || base.vehicles <= 0) out("the date or the count on file cannot be read");
    else if (r.attribution !== "company") out("not stated by Waymo or Alphabet");
    // A regulator counts something else (vehicles on a permit, vehicles
    // authorized), so its figure is not set against Waymo's ride count.
    else if (r.source_tier === "regulatory") out("a regulator's count, not Waymo's own statement of its fleet");
    else if (r.source_tier !== "company_disclosed") out("the source on file is a press report, not the company's own statement");
    else if (!/^https:\/\/\S+$/.test(url)) out("no source is on file for it");
    else used.push({ ...base, floor: figureBound(r.notes) === "floor", sourceUrl: url, publisher: r.source?.publisher ?? "source" });
  }
  // Oldest first; two figures on one day in a fixed order, lower first.
  used.sort((a, b) => a.asOf.localeCompare(b.asOf) || a.vehicles - b.vehicles);
  excluded.sort((a, b) => a.asOf.localeCompare(b.asOf));
  return { used, excluded };
}

// Where the ride pace beside a fleet figure comes from.
export type RidesBasis =
  // A count Waymo stated for the same day. Nothing is modelled but the division.
  | { kind: "stated"; count: RideDisclosure }
  // No count that day: the pace on the straight line between the counts
  // either side, the line the revenue build draws. A model value.
  | { kind: "line"; before: RideDisclosure; after: RideDisclosure };

export interface UtilizationPoint {
  fleet: FleetDisclosure;
  weeklyRides: number;
  basis: RidesBasis;
  // Model. Rides a week, over seven days, over vehicles.
  ridesPerVehiclePerDay: number;
}

export interface UnpairedFleet {
  fleet: FleetDisclosure;
  why: string;
}

// One point for each usable fleet figure that has a ride pace on its date.
// A fleet figure dated before the first ride count or after the latest one
// has none: nothing is carried forward or back to reach it.
export function utilization(fleet: readonly FleetDisclosure[], rides: readonly RideDisclosure[]): { points: UtilizationPoint[]; unpaired: UnpairedFleet[] } {
  const points: UtilizationPoint[] = [];
  const unpaired: UnpairedFleet[] = [];
  const sorted = [...rides].sort((a, b) => a.asOf.localeCompare(b.asOf) || a.weeklyRides - b.weeklyRides);
  for (const f of fleet) {
    const point = (weeklyRides: number, basis: RidesBasis) => points.push({ fleet: f, weeklyRides, basis, ridesPerVehiclePerDay: weeklyRides / 7 / f.vehicles });
    // Two counts on one day: the higher one. The sort above puts it last.
    const sameDay = sorted.filter((r) => r.asOf === f.asOf).pop();
    if (sameDay) {
      point(sameDay.weeklyRides, { kind: "stated", count: sameDay });
      continue;
    }
    const day = dayNumber(f.asOf);
    const before = sorted.filter((r) => dayNumber(r.asOf) < day).pop();
    const after = sorted.find((r) => dayNumber(r.asOf) > day);
    if (!before) unpaired.push({ fleet: f, why: sorted.length === 0 ? "no paid ride count is on file" : "it is dated before the first paid ride count on file" });
    else if (!after) unpaired.push({ fleet: f, why: "it is dated after the latest paid ride count on file" });
    else {
      const a = dayNumber(before.asOf);
      const b = dayNumber(after.asOf);
      point(before.weeklyRides + ((after.weeklyRides - before.weeklyRides) * (day - a)) / (b - a), { kind: "line", before, after });
    }
  }
  return { points, unpaired };
}

// --- how the page writes it ---------------------------------------------------

// A whole number. Both inputs are round figures, most of them floors; a
// decimal place would claim a precision neither has.
export function showRidesPerVehicle(value: number): string {
  return String(Math.round(value));
}

const count = (n: number): string => Math.round(n).toLocaleString("en-US");
// A pace read off the line, to the nearest thousand: the counts it runs
// between are round numbers, and the last three digits would be noise.
export function showPace(n: number): string {
  return (Math.round(n / 1000) * 1000).toLocaleString("en-US");
}
const moreThan = (floor: boolean, n: number): string => `${floor ? "more than " : ""}${count(n)}`;

// The first sentences of the section: what the newest point shows, with both
// inputs beside it, and the word "model" in front.
export function utilizationTakeaway(points: readonly UtilizationPoint[]): string {
  const p = points[points.length - 1];
  if (!p) return "Waymo has stated no fleet size and paid ride count that can be set against each other here. Rides per vehicle is not shown.";
  const rides = p.basis.kind === "stated" ? `${moreThan(p.basis.count.floor === true, p.weeklyRides)} paid rides a week` : `a pace of ${showPace(p.weeklyRides)} paid rides a week`;
  // The caveat leads (owner, 2026-12-28): the fleet is every vehicle Waymo
  // counts, and a reader who takes the figure for cars in service reads it low.
  return `Model: about ${showRidesPerVehicle(p.ridesPerVehiclePerDay)} paid rides per vehicle per day on ${shortDay(p.fleet.asOf)}, counting every vehicle in the fleet, in service or not. That is ${rides} over ${moreThan(p.fleet.floor, p.fleet.vehicles)} vehicles.`;
}

// What the "paid rides a week" cell says about where its number came from.
export function basisNote(basis: RidesBasis): string {
  if (basis.kind === "stated") return "stated the same day";
  return `model: on the line from ${shortDay(basis.before.asOf)} to ${shortDay(basis.after.asOf)}`;
}
