// lib/waymo-model-workbook.ts
// The Waymo models as an Excel workbook (plans/lane-72-excel-model.md).
// The owner, 2026-12-30: the download "needs to have formulas and classic
// investment banking format with hard blue for hard codes, black for
// formulas", so that "somebody could download the Excel sheet and then build
// their own model or mess with the inputs".
//
// Two sheets, the two models on the financials page:
//
//   Revenue build    the disclosed weekly paid ride counts and the fare are
//                    inputs; every figure after them is a formula.
//   Unit economics   the assumptions and each vehicle's cost estimate are
//                    inputs; the statement is formulas.
//
// An input is blue and holds no formula. A formula is black and also
// carries the value it works out to, taken from the same functions the page
// uses (lib/waymo-revenue.ts, lib/waymo-unit-economics.ts), so the file and
// the page cannot disagree. A test works every formula out again and holds
// it to that value.
//
// The workbook is a model's own file, offered on the model's page. It is
// not one of the site's data files: nothing in it is a disclosed figure
// except the inputs, which are labeled as such with their sources.
//
// Pure: no database, no network.

import { buildQuarters, dayNumber, type RideDisclosure } from "@/lib/waymo-revenue";
import { HOURS_PER_YEAR, INPUTS, START, costSourceDetail, unitRides, unitStatement, type UnitVehicle } from "@/lib/waymo-unit-economics";
import type { UtilizationPoint } from "@/lib/waymo-utilization";
import { address, columnLetters, excelDate, type Cell, type CellStyle, type Sheet } from "@/lib/xlsx";

export const MODEL_WORKBOOK_FILE = "/waymo/financials/model.xlsx";
export const MODEL_WORKBOOK_NAME = "the-empty-seat-waymo-model.xlsx";
export const REVENUE_SHEET = "Revenue build";
export const UNIT_SHEET = "Unit economics";
export const LEGEND = "Blue: an input you can change. Black: a formula.";

// A grid that grows as cells are set, rows and columns counted from 0.
class Grid {
  rows: (Cell | null)[][] = [];
  set(r: number, c: number, v: number | string, s?: CellStyle, f?: string): string {
    while (this.rows.length <= r) this.rows.push([]);
    const row = this.rows[r];
    while (row.length <= c) row.push(null);
    row[c] = f === undefined ? { v, s } : { v, s, f };
    return address(r, c);
  }
}
// "$B$6": an address that does not move when a formula is copied.
const fixed = (r: number, c: number) => `$${columnLetters(c)}$${r + 1}`;

// Paid rides on the straight line between two counts that fall between two
// days: the same arithmetic as ridesBetween, for one stretch.
export function segmentRides(a: number, b: number, wa: number, wb: number, from: number, to: number): number {
  const lo = Math.max(a, from);
  const hi = Math.min(b, to);
  if (!(hi > lo)) return 0;
  const at = (day: number) => wa + ((wb - wa) * (day - a)) / (b - a);
  return ((at(lo) + at(hi)) / 2) * ((hi - lo) / 7);
}

const quarterStart = (year: number, quarter: number) => Math.round(Date.UTC(year, (quarter - 1) * 3, 1) / 86_400_000);
const DATE_OFFSET = 25569;

// `countRow` is the row a disclosed count sits on, so the other sheet can read it.
function revenueSheet(points: readonly RideDisclosure[], fare: number): { sheet: Sheet; fareRef: string; countRow: (index: number) => number } {
  const g = new Grid();
  g.set(0, 0, "Waymo revenue build", "title");
  g.set(1, 0, "The Empty Seat. A model: worked out from Waymo's disclosed weekly paid ride counts and an assumed fare. Waymo discloses no revenue.", "muted");
  g.set(2, 0, LEGEND, "muted");

  g.set(4, 0, "Assumption", "heading");
  g.set(5, 0, "Fare per paid ride ($)");
  g.set(5, 1, fare, "inputDec");
  const fareRef = fixed(5, 1);

  g.set(7, 0, "Disclosed weekly paid rides (inputs, each with its source)", "heading");
  ["Date", "Paid rides per week", "Stated by", "Source"].forEach((h, c) => g.set(8, c, h, c === 1 ? "headRight" : "heading"));
  const first = 9;
  points.forEach((p, i) => {
    g.set(first + i, 0, excelDate(p.asOf), "inputDateLeft");
    g.set(first + i, 1, p.weeklyRides, "inputInt");
    g.set(first + i, 2, p.statedBy ?? p.publisher);
    g.set(first + i, 3, p.sourceUrl);
  });
  const last = first + points.length - 1;
  const widths = [46, 22, 24, 24, 3];

  const quarters = buildQuarters(points);
  const countRow = (index: number) => first + index;
  if (quarters.length === 0) return { sheet: { name: REVENUE_SHEET, widths, rows: g.rows }, fareRef, countRow };

  const firstDay = dayNumber(points[0].asOf);
  const lastDay = dayNumber(points[points.length - 1].asOf);
  // Twelve months to the latest count, when the counts reach back that far.
  const trailing = firstDay <= lastDay - 365;
  type Period = { label: string; year: number | null; quarter: number | null; from: number; to: number };
  const periods: Period[] = quarters.map((q) => {
    const from = Math.max(quarterStart(q.year, q.quarter), firstDay);
    const to = Math.min(quarterStart(q.year, q.quarter + 1), lastDay);
    return { label: `Q${q.quarter} ${q.year}`, year: q.year, quarter: q.quarter, from, to };
  });
  if (trailing) periods.push({ label: "LTM", year: null, quarter: null, from: lastDay - 365, to: lastDay });

  const top = last + 2;
  g.set(top, 0, "Build by period (model)", "heading");
  g.set(top + 1, 0, "Between two disclosed counts the pace is a straight line. Each cell in the grid is the paid rides on one such line that fall in the period.", "muted");
  const rYear = top + 3;
  const rQuarter = top + 4;
  const rLabel = top + 5;
  const rFrom = top + 6;
  const rTo = top + 7;
  const rDays = top + 8;
  g.set(rYear, 0, "Year");
  g.set(rQuarter, 0, "Quarter");
  g.set(rLabel, 0, "Period");
  g.set(rFrom, 0, "Covered from");
  g.set(rTo, 0, "Covered up to (this day is not included)");
  g.set(rDays, 0, "Days covered");
  const P0 = 5;
  const firstDate = fixed(first, 0);
  const lastDate = fixed(last, 0);
  periods.forEach((p, i) => {
    const c = P0 + i;
    const col = columnLetters(c);
    if (p.year !== null && p.quarter !== null) {
      g.set(rYear, c, p.year, "inputYear");
      g.set(rQuarter, c, p.quarter, "inputYear");
      g.set(rLabel, c, p.label, "calcText", `"Q"&${col}${rQuarter + 1}&" "&${col}${rYear + 1}`);
      g.set(rFrom, c, p.from + DATE_OFFSET, "calcDate", `MAX(DATE(${col}${rYear + 1},(${col}${rQuarter + 1}-1)*3+1,1),${firstDate})`);
      g.set(rTo, c, p.to + DATE_OFFSET, "calcDate", `MIN(DATE(${col}${rYear + 1},${col}${rQuarter + 1}*3+1,1),${lastDate})`);
    } else {
      g.set(rLabel, c, p.label, "calcText");
      g.set(rFrom, c, p.from + DATE_OFFSET, "calcDate", `${lastDate}-365`);
      g.set(rTo, c, p.to + DATE_OFFSET, "calcDate", lastDate);
    }
    g.set(rDays, c, p.to - p.from, "calcInt", `${col}${rTo + 1}-${col}${rFrom + 1}`);
    widths[c] = 14;
  });

  // The grid: a row for each line between two counts, a column per period.
  const rHead = rDays + 2;
  ["Line from", "Line to", "Rides per week at start", "Rides per week at end"].forEach((h, c) => g.set(rHead, c, h, c === 0 ? "heading" : "headRight"));
  const m0 = rHead + 1;
  const segments = points.length - 1;
  for (let i = 0; i < segments; i++) {
    const r = m0 + i;
    const a = dayNumber(points[i].asOf);
    const b = dayNumber(points[i + 1].asOf);
    g.set(r, 0, a + DATE_OFFSET, "calcDateLeft", address(first + i, 0));
    g.set(r, 1, b + DATE_OFFSET, "calcDate", address(first + i + 1, 0));
    g.set(r, 2, points[i].weeklyRides, "calcInt", address(first + i, 1));
    g.set(r, 3, points[i + 1].weeklyRides, "calcInt", address(first + i + 1, 1));
    const [A, B, WA, WB] = [0, 1, 2, 3].map((c) => `$${columnLetters(c)}${r + 1}`);
    periods.forEach((p, j) => {
      const col = columnLetters(P0 + j);
      const lo = `MAX(${A},${col}$${rFrom + 1})`;
      const hi = `MIN(${B},${col}$${rTo + 1})`;
      const at = (x: string) => `${WA}+(${WB}-${WA})*(${x}-${A})/(${B}-${A})`;
      g.set(r, P0 + j, segmentRides(a, b, points[i].weeklyRides, points[i + 1].weeklyRides, p.from, p.to), "calcInt", `IF(${hi}>${lo},(${at(lo)}+${at(hi)})/2*(${hi}-${lo})/7,0)`);
    });
  }
  const mLast = m0 + segments - 1;

  const rRides = mLast + 1;
  const rPace = rRides + 1;
  const rFare = rRides + 2;
  const rRevenue = rRides + 3;
  g.set(rRides, 0, "Paid rides (model)");
  g.set(rPace, 0, "Average paid rides per week (model)");
  g.set(rFare, 0, "Fare per paid ride ($, assumption)");
  g.set(rRevenue, 0, "Revenue ($, model)");
  const periodRides: number[] = [];
  periods.forEach((p, j) => {
    const c = P0 + j;
    const col = columnLetters(c);
    let rides = 0;
    for (let i = 0; i < segments; i++) rides += segmentRides(dayNumber(points[i].asOf), dayNumber(points[i + 1].asOf), points[i].weeklyRides, points[i + 1].weeklyRides, p.from, p.to);
    periodRides.push(rides);
    const days = p.to - p.from;
    g.set(rRides, c, rides, "totalInt", `SUM(${col}${m0 + 1}:${col}${mLast + 1})`);
    g.set(rPace, c, days > 0 ? rides / (days / 7) : 0, "calcInt", `IF(${col}${rDays + 1}>0,${col}${rRides + 1}/(${col}${rDays + 1}/7),0)`);
    g.set(rFare, c, fare, "calcUsd2", fareRef);
    g.set(rRevenue, c, rides * fare, "totalUsd", `${col}${rRides + 1}*${col}${rFare + 1}`);
  });

  // By year: each year's quarters added up. The LTM column has no year and is left out.
  const rYears = rRevenue + 2;
  g.set(rYears, 0, "By year (model)", "heading");
  ["Year", "Paid rides", "Revenue ($)", "Days covered"].forEach((h, c) => g.set(rYears + 1, c, h, c === 0 ? "heading" : "headRight"));
  const q0 = columnLetters(P0);
  const q1 = columnLetters(P0 + quarters.length - 1);
  const yearRange = `$${q0}$${rYear + 1}:$${q1}$${rYear + 1}`;
  const across = (r: number) => `$${q0}$${r + 1}:$${q1}$${r + 1}`;
  const years = [...new Set(quarters.map((q) => q.year))].sort((x, y) => x - y);
  years.forEach((year, i) => {
    const r = rYears + 2 + i;
    const mine = periods.map((p, j) => ({ p, j })).filter((x) => x.p.year === year);
    const rides = mine.reduce((n, x) => n + periodRides[x.j], 0);
    g.set(r, 0, year, "inputYearLeft");
    g.set(r, 1, rides, "calcInt", `SUMIF(${yearRange},$A${r + 1},${across(rRides)})`);
    g.set(r, 2, rides * fare, "calcUsd", `SUMIF(${yearRange},$A${r + 1},${across(rRevenue)})`);
    g.set(r, 3, mine.reduce((n, x) => n + (x.p.to - x.p.from), 0), "calcInt", `SUMIF(${yearRange},$A${r + 1},${across(rDays)})`);
  });

  const rHeadline = rYears + 2 + years.length + 1;
  g.set(rHeadline, 0, "Headline figures (model)", "heading");
  const latest = points[points.length - 1];
  g.set(rHeadline + 1, 0, "Run-rate revenue ($): the latest count, times 52, times the fare");
  g.set(rHeadline + 1, 1, latest.weeklyRides * 52 * fare, "calcUsd", `${fixed(last, 1)}*52*${fareRef}`);
  if (trailing) {
    const c = P0 + periods.length - 1;
    g.set(rHeadline + 2, 0, "LTM revenue ($): the twelve months to the latest count");
    g.set(rHeadline + 2, 1, periodRides[periods.length - 1] * fare, "calcUsd", address(rRevenue, c));
  }
  return { sheet: { name: REVENUE_SHEET, widths, rows: g.rows }, fareRef, countRow };
}

// The latest utilization point: the one unitRides reads.
function latestPoint(points: readonly UtilizationPoint[]): UtilizationPoint | null {
  return [...points].sort((a, b) => a.fleet.asOf.localeCompare(b.fleet.asOf)).at(-1) ?? null;
}

function unitSheet(vehicles: readonly UnitVehicle[], point: UtilizationPoint, counts: readonly RideDisclosure[], countRow: (index: number) => number, fare: number, fareRef: string): Sheet {
  const g = new Grid();
  g.set(0, 0, "Waymo unit economics: one vehicle, one year", "title");
  g.set(1, 0, "The Empty Seat. A model. Contribution profit excludes fixed costs: rider support, mapping, R&D and corporate overhead. It is not operating income.", "muted");
  g.set(2, 0, LEGEND, "muted");

  g.set(4, 0, "Assumptions", "heading");
  const start = (key: keyof typeof START) => START[key];
  const label = (key: keyof typeof START) => INPUTS.find((i) => i.key === key)?.label ?? key;
  let r = 5;
  const line = (text: string, v: number, s: CellStyle, f?: string, note?: string): string => {
    g.set(r, 0, text);
    const ref = fixed(r, 1);
    g.set(r, 1, v, s, f);
    if (note) g.set(r, 2, note, "muted");
    r += 1;
    return ref;
  };
  // Utilization is worked out here from its two disclosed inputs, each with
  // its source, so a reader can trace it (Codex review, pull request 198):
  // the fleet size Waymo stated, and the paid ride count for that day on the
  // Revenue build sheet (the stated count, or the straight line between the
  // counts either side of the date).
  const other = (index: number, col: number) => `'${REVENUE_SHEET}'!${fixed(countRow(index), col)}`;
  const at = (count: RideDisclosure) => counts.indexOf(count);
  const fleetRef = line("Fleet size, vehicles (disclosed)", point.fleet.vehicles, "inputInt", undefined, `${point.fleet.statedBy ?? point.fleet.publisher}${point.fleet.floor ? ", stated as a floor" : ""}. Source below.`);
  const fleetDateRef = line("Date of that fleet size", excelDate(point.fleet.asOf), "inputDate");
  let weeklyRef: string;
  if (point.basis.kind === "stated" && at(point.basis.count) >= 0) {
    weeklyRef = line("Paid rides per week on that date", point.weeklyRides, "calcInt", other(at(point.basis.count), 1), "Waymo's count for that day, on the Revenue build sheet");
  } else if (point.basis.kind === "line" && at(point.basis.before) >= 0 && at(point.basis.after) >= 0) {
    const [i, j] = [at(point.basis.before), at(point.basis.after)];
    weeklyRef = line("Paid rides per week on that date (model)", point.weeklyRides, "calcInt", `${other(i, 1)}+(${other(j, 1)}-${other(i, 1)})*(${fleetDateRef}-${other(i, 0)})/(${other(j, 0)}-${other(i, 0)})`, "On the straight line between the counts either side, on the Revenue build sheet");
  } else {
    weeklyRef = line("Paid rides per week on that date", point.weeklyRides, "inputInt", undefined, "This site's figure for that date");
  }
  const ridesValue = unitRides([point])?.value ?? 0;
  const ridesRef = line("Paid rides per vehicle per day (model)", ridesValue, "calcDec", `ROUND(${weeklyRef}/7/${fleetRef},1)`, "Rides a week, over seven days, over the fleet");
  const fareHere = line("Fare per paid ride ($)", fare, "calcUsd2", `'${REVENUE_SHEET}'!${fareRef}`, "From the Revenue build sheet");
  const near = (key: keyof typeof START) => {
    const source = INPUTS.find((i) => i.key === key)?.source;
    return source ? `Assumption, near ${source.label}` : "Assumption";
  };
  const perAgentRef = line(label("vehiclesPerRemoteAgent"), start("vehiclesPerRemoteAgent"), "inputInt", undefined, near("vehiclesPerRemoteAgent"));
  const hourlyRef = line(`${label("remoteCostPerHour")} ($)`, start("remoteCostPerHour"), "inputDec", undefined, "Assumption");
  const hoursRef = line("Hours in a year", HOURS_PER_YEAR, "calcInt", "24*365");
  const insuranceRef = line(label("insuranceShare"), start("insuranceShare") / 100, "inputPct", undefined, "Assumption");
  const milesRef = line(label("milesPerYear"), start("milesPerYear"), "inputInt", undefined, "Assumption");
  const energyRef = line(`${label("kwhPerMile")} (kWh)`, start("kwhPerMile"), "inputDec", undefined, near("kwhPerMile"));
  const priceRef = line(`${label("pricePerKwh")} ($ per kWh)`, start("pricePerKwh"), "inputDec", undefined, "Assumption");
  const repairsRef = line(`${label("repairsPerYear")} ($)`, start("repairsPerYear"), "inputUsd", undefined, "Assumption");
  const depotRef = line(`${label("depotPerDay")} ($)`, start("depotPerDay"), "inputUsd", undefined, near("depotPerDay"));
  const lifeRef = line(label("lifeYears"), start("lifeYears"), "inputInt", undefined, "Assumption");

  const top = r + 1;
  g.set(top, 0, "Statement, per vehicle per year (model)", "heading");
  g.set(top + 1, 0, "Line", "heading");
  const rows = { cost: top + 2, revenue: top + 3, remote: top + 4, insurance: top + 5, charging: top + 6, repairs: top + 7, depot: top + 8, contribution: top + 9, depreciation: top + 10, after: top + 11, margin: top + 12, marginAfter: top + 13, payback: top + 14 };
  g.set(rows.cost, 0, "Vehicle cost ($, a third party's estimate)");
  g.set(rows.revenue, 0, "Revenue");
  g.set(rows.remote, 0, "Remote assistance");
  g.set(rows.insurance, 0, "Insurance");
  g.set(rows.charging, 0, "Charging");
  g.set(rows.repairs, 0, "Repairs");
  g.set(rows.depot, 0, "Depot, cleaning and field operations");
  g.set(rows.contribution, 0, "Contribution profit");
  g.set(rows.depreciation, 0, "Depreciation");
  g.set(rows.after, 0, "Contribution profit after depreciation");
  g.set(rows.margin, 0, "Contribution margin");
  g.set(rows.marginAfter, 0, "Contribution margin after depreciation");
  g.set(rows.payback, 0, "Payback period (years)");
  const widths = [58, 16, 16, 16];
  vehicles.forEach((v, i) => {
    const c = 1 + i;
    const col = columnLetters(c);
    const at = (row: number) => `${col}${row + 1}`;
    const s = unitStatement(ridesValue, v.cost, { ...START, fare });
    g.set(top + 1, c, v.name, "columnHead");
    g.set(rows.cost, c, v.cost, "inputUsd");
    g.set(rows.revenue, c, s.revenue, "calcUsd", `${ridesRef}*365*${fareHere}`);
    g.set(rows.remote, c, -s.remoteAssistance, "calcUsd", `-${hourlyRef}*${hoursRef}/${perAgentRef}`);
    g.set(rows.insurance, c, -s.insurance, "calcUsd", `-${at(rows.revenue)}*${insuranceRef}`);
    g.set(rows.charging, c, -s.charging, "calcUsd", `-${milesRef}*${energyRef}*${priceRef}`);
    g.set(rows.repairs, c, -s.repairs, "calcUsd", `-${repairsRef}`);
    g.set(rows.depot, c, -s.depotAndField, "calcUsd", `-${depotRef}*365`);
    g.set(rows.contribution, c, s.beforeDepreciation, "totalUsd", `SUM(${at(rows.revenue)}:${at(rows.depot)})`);
    g.set(rows.depreciation, c, -s.depreciation, "calcUsd", `-${at(rows.cost)}/${lifeRef}`);
    g.set(rows.after, c, s.afterDepreciation, "totalUsd", `${at(rows.contribution)}+${at(rows.depreciation)}`);
    g.set(rows.margin, c, s.marginBefore ?? 0, "calcPct", `IF(${at(rows.revenue)}>0,${at(rows.contribution)}/${at(rows.revenue)},0)`);
    g.set(rows.marginAfter, c, s.marginAfter ?? 0, "calcPct", `IF(${at(rows.revenue)}>0,${at(rows.after)}/${at(rows.revenue)},0)`);
    g.set(rows.payback, c, s.paybackYears ?? "n/a", "calcDec", `IF(${at(rows.contribution)}>0,${at(rows.cost)}/${at(rows.contribution)},"n/a")`);
    if (c >= widths.length) widths[c] = 16;
  });

  const notes = rows.payback + 2;
  g.set(notes, 0, "Vehicle cost sources", "heading");
  vehicles.forEach((v, i) => {
    g.set(notes + 1 + i, 0, `${v.name}: ${costSourceDetail(v)}`);
    g.set(notes + 1 + i, 1, v.source.url);
  });
  // The public statement or figure an assumption sits beside, with its link.
  const beside = INPUTS.filter((i) => i.source !== null);
  const fleetNote = notes + 1 + vehicles.length + 1;
  g.set(fleetNote, 0, "Fleet size source", "heading");
  g.set(fleetNote + 1, 0, `${point.fleet.statedBy ?? point.fleet.publisher}, ${point.fleet.publisher}, ${point.fleet.asOf}`);
  g.set(fleetNote + 1, 1, point.fleet.sourceUrl);
  const linked = fleetNote + 3;
  g.set(linked, 0, "Sources beside the assumptions", "heading");
  beside.forEach((i, n) => {
    g.set(linked + 1 + n, 0, `${i.label}: ${i.source?.label}`);
    g.set(linked + 1 + n, 1, i.source?.url ?? "");
  });
  return { name: UNIT_SHEET, widths, rows: g.rows };
}

// The workbook's sheets. The unit economics sheet is there only when the
// page shows that model: a vehicle with a cost on file and a utilization
// figure to start from.
export function modelSheets(points: readonly RideDisclosure[], fare: number, vehicles: readonly UnitVehicle[], utilizationPoints: readonly UtilizationPoint[]): Sheet[] {
  const { sheet, fareRef, countRow } = revenueSheet(points, fare);
  const point = latestPoint(utilizationPoints);
  // Drawn exactly when the page draws the section: a vehicle with a cost and a utilization figure above zero.
  return vehicles.length > 0 && point && unitRides(utilizationPoints) ? [sheet, unitSheet(vehicles, point, points, countRow, fare, fareRef)] : [sheet];
}
