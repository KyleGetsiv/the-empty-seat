// lib/waymo-unit-economics.ts
// Waymo unit economics: one vehicle, one year. The third model on the site
// (plans/lane-67-unit-economics.md). The owner, 2026-12-29: "use vehicle
// costs, revenue and utilization metrics to infer unit economics".
//
// The statement: ride revenue per vehicle, then remote assistance,
// insurance, charging, repairs and depot, then the vehicle's cost spread
// over its life. What comes from where:
//
//   - rides per vehicle per day: this site's own model, from a paid ride
//     count and a fleet size Waymo stated (lib/waymo-utilization.ts);
//   - the fare: this site's assumption, the same one the revenue build uses;
//   - the vehicle's cost: a third party's estimate on file in vehicle_facts,
//     with its source, shown as an estimate;
//   - every other input: this site's assumption, which the reader can
//     change. Four sit beside a public statement or figure, which is
//     linked. The page prints the assumption and the link, never the
//     figure behind the link: a company's figure may be printed only from
//     a record with its source, date and tier (AGENTS.md; Codex review,
//     pull request 197), and these are not on file as records.
//
// The page credits no one for the assumptions (the owner, 2026-12-30:
// "use generic assumptions"; a credit follows only if the author becomes a
// collaborator). The layout of the cost lines was first borrowed from
// Freda Duan's Robonomics (lane 67), and four starting values (insurance
// share, electricity price, repairs, useful life) are still the ones her
// model uses.
//
// Every output is a model value: marked "model", never bold, never on the
// scoreboard, in a ranking, in the data files or in the changelog.
//
// Pure: no database, no network.

import { DEFAULT_FARE } from "@/lib/waymo-revenue";
import type { VehicleView } from "@/lib/vehicles";
import type { UtilizationPoint } from "@/lib/waymo-utilization";

// The statement the remote assistance assumption sits beside: Waymo's post
// of 17 February 2026 on how many agents are on duty at any time and the
// size of its fleet. The starting value of 43 vehicles per agent is this
// site's assumption, set at the ratio of the two figures in that post. The
// figures themselves are not printed here: they are not on file as records.
export const REMOTE_SOURCE = { url: "https://waymo.com/blog/shorts/advice-not-control-the-role-of-remote-assistance/", label: "Waymo on remote assistance staffing, Feb 2026" } as const;
// The same post gives the miles the fleet drives in a week. The starting
// value of 69,000 miles a vehicle a year is this site's assumption, set at
// that weekly figure times 52 over the fleet in the post, rounded to the
// thousand (the owner's yes, 2026-12-30; it was 35,000). The post's
// figures are not printed here either.
export const MILES_SOURCE = { url: REMOTE_SOURCE.url, label: "Waymo on its fleet's weekly miles, Feb 2026" } as const;
export const HOURS_PER_YEAR = 24 * 365;
// Depot turnaround, cleaning, charging labor and field response, per vehicle
// a day: the depot input in a working paper on autonomous ride-hail
// economics. Because that figure already covers cleaning, the statement has
// no separate cleaning line (lane 69c): two lines would count it twice.
export const DEPOT_SOURCE = { url: "https://www.stoutstreetcapital.com/papers/robotaxi/read/", label: "Stout Street Capital working paper" } as const;
export const ENERGY_SOURCE = { url: "https://www.fueleconomy.gov/feg/Find.do?action=sbs&id=41413", label: "EPA rating, Jaguar I-PACE" } as const;

// Where an input's starting value comes from. Every one is this site's
// assumption. `source`, when there is one, is the public statement or
// figure it sits beside.
export type InputBasis = "site";

export interface InputSpec {
  key: keyof Assumptions;
  label: string;
  unit: string;
  start: number;
  min: number;
  max: number;
  step: number;
  basis: InputBasis;
  source: { url: string; label: string } | null;
}

export interface Assumptions {
  fare: number;
  lifeYears: number;
  vehiclesPerRemoteAgent: number;
  remoteCostPerHour: number;
  insuranceShare: number;
  milesPerYear: number;
  kwhPerMile: number;
  pricePerKwh: number;
  repairsPerYear: number;
  depotPerDay: number;
}

// The inputs, in the order the statement uses them.
export const INPUTS: readonly InputSpec[] = [
  { key: "fare", label: "Average fare", unit: "$", start: DEFAULT_FARE, min: 1, max: 200, step: 1, basis: "site", source: null },
  { key: "vehiclesPerRemoteAgent", label: "Vehicles per remote assistance agent on duty", unit: "", start: 43, min: 1, max: 1000, step: 1, basis: "site", source: REMOTE_SOURCE },
  { key: "remoteCostPerHour", label: "Remote assistance cost, per agent hour", unit: "$", start: 15, min: 1, max: 300, step: 1, basis: "site", source: null },
  { key: "insuranceShare", label: "Insurance, share of revenue", unit: "%", start: 10, min: 0, max: 50, step: 1, basis: "site", source: null },
  { key: "milesPerYear", label: "Miles per vehicle, per year", unit: "", start: 69000, min: 1000, max: 150000, step: 1000, basis: "site", source: MILES_SOURCE },
  { key: "kwhPerMile", label: "Energy per mile", unit: "kWh", start: 0.44, min: 0.1, max: 1.5, step: 0.01, basis: "site", source: ENERGY_SOURCE },
  { key: "pricePerKwh", label: "Price of electricity", unit: "$ per kWh", start: 0.24, min: 0.01, max: 2, step: 0.01, basis: "site", source: null },
  { key: "repairsPerYear", label: "Repairs, per year", unit: "$", start: 2000, min: 0, max: 50000, step: 100, basis: "site", source: null },
  { key: "depotPerDay", label: "Depot, cleaning and field operations, per vehicle per day", unit: "$", start: 40, min: 0, max: 500, step: 5, basis: "site", source: DEPOT_SOURCE },
  { key: "lifeYears", label: "Useful life, years", unit: "", start: 4, min: 1, max: 15, step: 1, basis: "site", source: null },
];

export const START: Assumptions = Object.fromEntries(INPUTS.map((i) => [i.key, i.start])) as unknown as Assumptions;

// What the reader typed, or the reason it cannot be used. A blank or a
// value outside the input's range never reaches the arithmetic.
export function readInput(spec: InputSpec, typed: string): { value: number } | { problem: string } {
  const t = typed.trim().replace(/,/g, "");
  if (t === "" || !/^\d*\.?\d+$/.test(t)) return { problem: `${spec.label}: type a number.` };
  const value = Number(t);
  if (!Number.isFinite(value) || value < spec.min || value > spec.max) return { problem: `${spec.label}: between ${spec.min.toLocaleString("en-US")} and ${spec.max.toLocaleString("en-US")}.` };
  return { value };
}

export interface UnitStatement {
  revenue: number;
  remoteAssistance: number;
  insurance: number;
  charging: number;
  repairs: number;
  depotAndField: number;
  operatingCosts: number;
  beforeDepreciation: number;
  depreciation: number;
  afterDepreciation: number;
  // Shares of ride revenue, 0 to 1. Null when revenue is zero.
  marginBefore: number | null;
  marginAfter: number | null;
  // Years of the pre-depreciation result that pay for the vehicle. Null
  // when that result is zero or less: the vehicle never pays for itself.
  paybackYears: number | null;
}

// One vehicle, one year. Each line is one multiplication or division of the
// inputs, so a reader can redo any of them by hand.
export function unitStatement(ridesPerVehiclePerDay: number, vehicleCost: number, a: Assumptions): UnitStatement {
  const revenue = ridesPerVehiclePerDay * 365 * a.fare;
  // An agent's seat is filled around the clock, so one seat costs the hourly
  // figure for every hour of the year, shared by the vehicles it covers.
  const remoteAssistance = (a.remoteCostPerHour * HOURS_PER_YEAR) / a.vehiclesPerRemoteAgent;
  const insurance = (revenue * a.insuranceShare) / 100;
  const charging = a.milesPerYear * a.kwhPerMile * a.pricePerKwh;
  const repairs = a.repairsPerYear;
  const depotAndField = a.depotPerDay * 365;
  const operatingCosts = remoteAssistance + insurance + charging + repairs + depotAndField;
  const beforeDepreciation = revenue - operatingCosts;
  const depreciation = vehicleCost / a.lifeYears;
  const afterDepreciation = beforeDepreciation - depreciation;
  return {
    revenue,
    remoteAssistance,
    insurance,
    charging,
    repairs,
    depotAndField,
    operatingCosts,
    beforeDepreciation,
    depreciation,
    afterDepreciation,
    marginBefore: revenue > 0 ? beforeDepreciation / revenue : null,
    marginAfter: revenue > 0 ? afterDepreciation / revenue : null,
    paybackYears: beforeDepreciation > 0 ? vehicleCost / beforeDepreciation : null,
  };
}

// The statement's lines, top to bottom. `cost` lines are shown as negatives.
// `term` names the glossary entry that explains a label a reader may not know.
export const LINES: readonly { key: keyof UnitStatement; label: string; kind: "revenue" | "cost" | "result"; term?: "remote_assist" | "contribution_margin" }[] = [
  { key: "revenue", label: "Revenue", kind: "revenue" },
  { key: "remoteAssistance", label: "Remote assistance", kind: "cost", term: "remote_assist" },
  { key: "insurance", label: "Insurance", kind: "cost" },
  { key: "charging", label: "Charging", kind: "cost" },
  { key: "repairs", label: "Repairs", kind: "cost" },
  { key: "depotAndField", label: "Depot, cleaning and field operations", kind: "cost" },
  { key: "beforeDepreciation", label: "Contribution profit", kind: "result", term: "contribution_margin" },
  { key: "depreciation", label: "Depreciation", kind: "cost" },
  { key: "afterDepreciation", label: "Contribution profit after depreciation", kind: "result" },
];

// A model dollar figure: rounded to the hundred, in parentheses when negative.
export function modelDollars(n: number): string {
  const r = Math.round(n / 100) * 100;
  const body = `$${Math.abs(r).toLocaleString("en-US")}`;
  return r < 0 ? `(${body})` : body;
}
export const modelShare = (x: number | null): string => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
export const modelYears = (y: number | null): string => (y === null ? "none at these inputs" : `${y.toFixed(1)} years`);

export interface UnitVehicle {
  name: string;
  cost: number;
  // "about $125,000", as the card prints it.
  costText: string;
  estimateBy: string | null;
  source: { url: string; label: string; tierWord: string | null };
}

// The hover text of a vehicle cost's "source" link: who estimated it, the
// publisher and date, and the tier. The page prints only the word.
export function costSourceDetail(v: UnitVehicle): string {
  return [v.estimateBy, v.source.label, v.source.tierWord].filter(Boolean).join(", ");
}

// The section's first sentence, worked out from the statement at the inputs
// in force. It says "model" before it says a number. The result is named
// in the terms a finance reader uses (the owner, 2026-12-29): contribution
// profit, which by definition leaves out fixed costs and overhead.
export function unitTakeaway(vehicle: UnitVehicle, s: UnitStatement): string {
  const result = s.afterDepreciation >= 0 ? `${modelDollars(s.afterDepreciation)} in contribution profit after depreciation, a ${modelShare(s.marginAfter)} margin` : `a contribution loss of ${modelDollars(-s.afterDepreciation)} after depreciation`;
  return `Model, at these inputs: one ${vehicle.name} earns ${modelDollars(s.revenue)} in revenue a year and ${result}.`;
}

// The paid rides per vehicle per day the statement starts from: this site's
// own model figure for the latest date Waymo stated a fleet size.
export interface UnitRides {
  value: number;
  // "Nov 2026", the date of the fleet size behind it.
  asOf: string;
}
export const RIDES_INPUT = { label: "Utilization, paid rides per vehicle per day", min: 1, max: 100, step: 1 } as const;
export function readRides(typed: string): { value: number } | { problem: string } {
  const t = typed.trim();
  if (t === "" || !/^\d*\.?\d+$/.test(t)) return { problem: `${RIDES_INPUT.label}: type a number.` };
  const value = Number(t);
  if (!Number.isFinite(value) || value < RIDES_INPUT.min || value > RIDES_INPUT.max) return { problem: `${RIDES_INPUT.label}: between ${RIDES_INPUT.min} and ${RIDES_INPUT.max}.` };
  return { value };
}

// The vehicles the statement has a column for: in service, with a cost on
// file. The cost keeps its source and its "estimate by" from the card.
export function unitVehicles(views: readonly VehicleView[]): UnitVehicle[] {
  const out: UnitVehicle[] = [];
  for (const v of views) {
    const cost = v.facts.find((f) => f.fact === "cost_usd");
    if (v.status !== "in_service" || !cost || !(cost.value > 0)) continue;
    out.push({ name: v.name, cost: cost.value, costText: cost.text, estimateBy: cost.estimateBy, source: cost.source });
  }
  return out;
}

// The starting rides per vehicle per day: the point with the latest fleet
// date, to one decimal. Null when the site has no such figure.
export function unitRides(points: readonly UtilizationPoint[]): UnitRides | null {
  const latest = [...points].sort((a, b) => a.fleet.asOf.localeCompare(b.fleet.asOf)).at(-1);
  if (!latest || !(latest.ridesPerVehiclePerDay > 0)) return null;
  const asOf = new Date(`${latest.fleet.asOf}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  return { value: Math.round(latest.ridesPerVehiclePerDay * 10) / 10, asOf };
}

