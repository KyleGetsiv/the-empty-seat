// lib/waymo-financial-ribbon.ts
// The figures shown above the button in the Financials section of the Waymo
// deep dive (lane 68b). The owner, 2026-12-29: "flash some numbers in a big
// ribbon above the link, kind of like the top of the waymo page. Run rate
// revenue, LTM revenue, best payback period between their vehicles, maybe
// even the profit on a $20 trip."
//
// Every one of the four is a model value from the financials page, at that
// page's starting inputs. Each tile says "model" and is never bold. A tile
// whose inputs are not on file is left out, never filled.
//
// The terms are a finance reader's (the owner, 2026-12-29): run-rate and LTM
// revenue, payback period, contribution profit per ride. Contribution profit
// by definition leaves out fixed costs and overhead, and the note under the
// ribbon and the financials page both say which.
//
// Pure: no database, no network.

import { DEFAULT_FARE, dayNumber, ridesBetween, runRate, showDollars, showFare, type RideDisclosure } from "@/lib/waymo-revenue";
import { START, modelYears, unitStatement, type UnitRides, type UnitVehicle } from "@/lib/waymo-unit-economics";

export interface RibbonTile {
  key: "runRate" | "trailingYear" | "payback" | "leftPerRide";
  // The figure as shown: "$962M", "0.7 years", "$13.30".
  value: string;
  label: string;
  // One short line under the label: what the figure stands on.
  basis: string;
}

// Fares for the twelve months ending on the latest disclosed ride count, or
// null when the ride counts on file do not reach back a full year.
export function trailingYearRevenue(points: readonly RideDisclosure[], fare: number): number | null {
  if (points.length < 2) return null;
  const to = dayNumber(points[points.length - 1].asOf);
  const from = to - 365;
  if (dayNumber(points[0].asOf) > from) return null;
  return ridesBetween(from, to, points) * fare;
}

const monthYear = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

export function ribbonTiles(points: readonly RideDisclosure[], vehicles: readonly UnitVehicle[], rides: UnitRides | null): RibbonTile[] {
  const tiles: RibbonTile[] = [];
  const fare = DEFAULT_FARE;
  const latest = points[points.length - 1];
  if (latest) {
    tiles.push({ key: "runRate", value: showDollars(runRate(latest, fare)), label: "Run-rate revenue", basis: `${latest.weeklyRides.toLocaleString("en-US")} paid rides a week at ${showFare(fare)}` });
    const year = trailingYearRevenue(points, fare);
    if (year !== null) tiles.push({ key: "trailingYear", value: showDollars(year), label: "LTM revenue", basis: `Twelve months to ${monthYear(latest.asOf)} at ${showFare(fare)}` });
  }
  if (rides && vehicles.length > 0) {
    // The vehicle that pays for itself soonest at the starting inputs.
    const ranked = vehicles
      .map((v) => ({ v, s: unitStatement(rides.value, v.cost, START) }))
      .filter((x) => x.s.paybackYears !== null)
      .sort((a, b) => (a.s.paybackYears as number) - (b.s.paybackYears as number));
    const best = ranked[0];
    if (best) {
      tiles.push({ key: "payback", value: modelYears(best.s.paybackYears), label: "Payback period", basis: `${best.v.name}, on contribution profit` });
      const perRide = best.s.afterDepreciation / (rides.value * 365);
      tiles.push({ key: "leftPerRide", value: `${perRide < 0 ? "-" : ""}$${Math.abs(perRide).toFixed(2)}`, label: `Contribution per ${showFare(fare)} ride`, basis: `${best.v.name}, after depreciation` });
    }
  }
  return tiles;
}
