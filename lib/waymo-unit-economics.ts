// lib/waymo-unit-economics.ts
// Waymo unit economics: one vehicle, one year. The third model on the site
// (plans/lane-67-unit-economics.md). The owner, 2026-12-29: "use vehicle
// costs, revenue and utilization metrics to infer unit economics", borrowing
// "concepts and structures" from Freda Duan's Robonomics.
//
// The structure is hers: ride revenue per vehicle, then remote assistance,
// insurance, charging, cleaning and repairs, then the vehicle's cost spread
// over its life. What comes from where:
//
//   - rides per vehicle per day: this site's own model, from a paid ride
//     count and a fleet size Waymo stated (lib/waymo-utilization.ts);
//   - the fare: this site's assumption, the same one the revenue build uses;
//   - the vehicle's cost: a third party's estimate on file in vehicle_facts,
//     with its source, shown as an estimate;
//   - every other input: an assumption the reader can change. Most start at
//     the value in her published model. Two she leaves open (what a remote
//     worker costs a year, and energy per mile) start at a public figure.
//
// Every output is a model value: marked "model", never bold, never on the
// scoreboard, in a ranking, in the data files or in the changelog.
//
// Pure: no database, no network.

import { DEFAULT_FARE } from "@/lib/waymo-revenue";
import type { VehicleView } from "@/lib/vehicles";
import type { UtilizationPoint } from "@/lib/waymo-utilization";

export const DUAN_SOURCE = { url: "https://robonomics.substack.com/p/waymo-unit-economics", label: "Freda Duan, Robonomics, Sep 2024" } as const;
export const WAGE_SOURCE = { url: "https://www.bls.gov/ooh/office-and-administrative-support/customer-service-representatives.htm", label: "Bureau of Labor Statistics" } as const;
export const ENERGY_SOURCE = { url: "https://www.fueleconomy.gov/feg/Find.do?action=sbs&id=41413", label: "EPA rating, Jaguar I-PACE" } as const;

// Where an input's starting value comes from.
//   duan: the value in Freda Duan's published model.
//   site: this site's assumption, with the public figure it sits near linked.
export type InputBasis = "duan" | "site";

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
  carsPerRemoteWorker: number;
  remoteWorkerCost: number;
  insuranceShare: number;
  milesPerYear: number;
  kwhPerMile: number;
  pricePerKwh: number;
  cleansPerWeek: number;
  costPerClean: number;
  repairsPerYear: number;
}

// The inputs, in the order the statement uses them.
export const INPUTS: readonly InputSpec[] = [
  { key: "fare", label: "Fare per paid ride", unit: "$", start: DEFAULT_FARE, min: 1, max: 200, step: 1, basis: "site", source: null },
  { key: "carsPerRemoteWorker", label: "Vehicles per remote assistance worker", unit: "", start: 5, min: 1, max: 100, step: 1, basis: "duan", source: DUAN_SOURCE },
  { key: "remoteWorkerCost", label: "Cost of one remote worker, a year", unit: "$", start: 45000, min: 10000, max: 300000, step: 1000, basis: "site", source: WAGE_SOURCE },
  { key: "insuranceShare", label: "Insurance, share of ride revenue", unit: "%", start: 10, min: 0, max: 50, step: 1, basis: "duan", source: DUAN_SOURCE },
  { key: "milesPerYear", label: "Miles per vehicle, a year", unit: "", start: 35000, min: 1000, max: 150000, step: 1000, basis: "duan", source: DUAN_SOURCE },
  { key: "kwhPerMile", label: "Energy per mile", unit: "kWh", start: 0.44, min: 0.1, max: 1.5, step: 0.01, basis: "site", source: ENERGY_SOURCE },
  { key: "pricePerKwh", label: "Price of electricity", unit: "$ per kWh", start: 0.24, min: 0.01, max: 2, step: 0.01, basis: "duan", source: DUAN_SOURCE },
  { key: "cleansPerWeek", label: "Cleanings a week", unit: "", start: 2.5, min: 0, max: 21, step: 0.5, basis: "duan", source: DUAN_SOURCE },
  { key: "costPerClean", label: "Cost of one cleaning", unit: "$", start: 40, min: 0, max: 500, step: 5, basis: "duan", source: DUAN_SOURCE },
  { key: "repairsPerYear", label: "Repairs, a year", unit: "$", start: 2000, min: 0, max: 50000, step: 100, basis: "duan", source: DUAN_SOURCE },
  { key: "lifeYears", label: "Years a vehicle is in service", unit: "", start: 4, min: 1, max: 15, step: 1, basis: "duan", source: DUAN_SOURCE },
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
  cleaning: number;
  repairs: number;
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
  const remoteAssistance = a.remoteWorkerCost / a.carsPerRemoteWorker;
  const insurance = (revenue * a.insuranceShare) / 100;
  const charging = a.milesPerYear * a.kwhPerMile * a.pricePerKwh;
  const cleaning = a.cleansPerWeek * 52 * a.costPerClean;
  const repairs = a.repairsPerYear;
  const operatingCosts = remoteAssistance + insurance + charging + cleaning + repairs;
  const beforeDepreciation = revenue - operatingCosts;
  const depreciation = vehicleCost / a.lifeYears;
  const afterDepreciation = beforeDepreciation - depreciation;
  return {
    revenue,
    remoteAssistance,
    insurance,
    charging,
    cleaning,
    repairs,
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
export const LINES: readonly { key: keyof UnitStatement; label: string; kind: "revenue" | "cost" | "result"; term?: "remote_assist" }[] = [
  { key: "revenue", label: "Ride revenue", kind: "revenue" },
  { key: "remoteAssistance", label: "Remote assistance", kind: "cost", term: "remote_assist" },
  { key: "insurance", label: "Insurance", kind: "cost" },
  { key: "charging", label: "Charging", kind: "cost" },
  { key: "cleaning", label: "Cleaning", kind: "cost" },
  { key: "repairs", label: "Repairs", kind: "cost" },
  { key: "beforeDepreciation", label: "Left before the vehicle's cost", kind: "result" },
  { key: "depreciation", label: "Vehicle cost, spread over its life", kind: "cost" },
  { key: "afterDepreciation", label: "Left for costs not listed", kind: "result" },
];

// A model dollar figure: rounded to the hundred, in parentheses when negative.
export function modelDollars(n: number): string {
  const r = Math.round(n / 100) * 100;
  const body = `$${Math.abs(r).toLocaleString("en-US")}`;
  return r < 0 ? `(${body})` : body;
}
export const modelShare = (x: number | null): string => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
export const modelYears = (y: number | null): string => (y === null ? "never, on these inputs" : `${y.toFixed(1)} years`);

export interface UnitVehicle {
  name: string;
  cost: number;
  // "about $125,000", as the card prints it.
  costText: string;
  estimateBy: string | null;
  source: { url: string; label: string; tierWord: string | null };
}

// The section's first sentence, worked out from the statement at the inputs
// in force. It says "model" before it says a number, and it does not call
// what is left a profit: depots, field staff, support, software and
// overhead are not in the statement, because nothing on file states them.
export function unitTakeaway(vehicle: UnitVehicle, s: UnitStatement): string {
  const left = s.afterDepreciation >= 0 ? `${modelDollars(s.afterDepreciation)} is left to cover everything not listed` : `it falls ${modelDollars(-s.afterDepreciation)} short, before anything not listed`;
  return `On these inputs, a model: one ${vehicle.name} takes in ${modelDollars(s.revenue)} a year in fares. After the costs listed and its own cost, ${left}.`;
}

// The paid rides per vehicle per day the statement starts from: this site's
// own model figure for the latest date Waymo stated a fleet size.
export interface UnitRides {
  value: number;
  // "Nov 2026", the date of the fleet size behind it.
  asOf: string;
}
export const RIDES_INPUT = { label: "Paid rides per vehicle, a day", min: 1, max: 100, step: 1 } as const;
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

