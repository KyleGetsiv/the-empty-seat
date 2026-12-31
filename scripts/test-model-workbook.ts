// The Waymo models as an Excel workbook (lane 72c). No database, no network.
// Run: npx tsx scripts/test-model-workbook.ts
// Plan: plans/lane-72-excel-model.md.
//
// The workbook's promise is that a reader can change an input and every
// figure follows. So this file does not trust the values stored beside the
// formulas: it works every formula out again from the inputs alone, with a
// small evaluator for the handful of functions the workbook uses, and holds
// the result to the stored value and to the page's own arithmetic.

import { strict as assert } from "assert";
import { readFileSync, existsSync } from "fs";
import { LEGEND, MODEL_WORKBOOK_FILE, REVENUE_SHEET, UNIT_SHEET, modelSheets, segmentRides } from "@/lib/waymo-model-workbook";
import { trailingYearRevenue } from "@/lib/waymo-financial-ribbon";
import { buildQuarters, buildYears, dayNumber, ridesBetween, runRate, type RideDisclosure } from "@/lib/waymo-revenue";
import { START, unitRides, unitStatement, type UnitVehicle } from "@/lib/waymo-unit-economics";
import { utilization, type FleetDisclosure } from "@/lib/waymo-utilization";
import { address, columnLetters, crc32, excelDate, isInputStyle, sheetNameProblem, workbookParts, writeWorkbook, zipStored, type Cell, type Sheet } from "@/lib/xlsx";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const p = (asOf: string, weeklyRides: number): RideDisclosure => ({ asOf, weeklyRides, statedBy: "Waymo", sourceUrl: `https://example.com/${asOf}`, publisher: "Waymo" });
// Two counts on one day (a step), a fall, and more than a year of counts.
const POINTS = [p("2024-08-20", 100000), p("2024-10-25", 150000), p("2025-02-27", 200000), p("2025-04-24", 250000), p("2025-04-24", 260000), p("2025-11-03", 450000), p("2026-02-17", 400000), p("2026-08-12", 700000), p("2026-12-22", 925000)];
const car = (name: string, cost: number): UnitVehicle => ({ name, cost, costText: `~$${cost.toLocaleString("en-US")}`, estimateBy: "estimate by Morgan Stanley", source: { url: "https://example.com/tnw", label: "The Next Web, May 2026", tierWord: "press" } });
const CARS = [car("Jaguar I-PACE", 200000), car("Ojai", 125000)];
const fleet = (asOf: string, vehicles: number): FleetDisclosure => ({ asOf, vehicles, floor: true, statedBy: "Waymo", sourceUrl: `https://example.com/fleet-${asOf}`, publisher: "Waymo" });
// A fleet size on the day of a stated count (925,000 a week over 7,000 vehicles: 18.9 a day), and an earlier one between two counts.
const USE = utilization([fleet("2026-10-01", 5000), fleet("2026-12-22", 7000)], POINTS).points;
const RIDES = unitRides(USE) as { value: number; asOf: string };
const SHEETS = modelSheets(POINTS, 20, CARS, USE);

// --- a small evaluator for the workbook's formulas ---------------------------

type Value = number | string | boolean;
type Token = { t: "num"; v: number } | { t: "str"; v: string } | { t: "ref"; sheet: string | null; col: number; row: number } | { t: "name"; v: string } | { t: "op"; v: string };

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function tokens(f: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < f.length) {
    const rest = f.slice(i);
    let m: RegExpMatchArray | null;
    if (/^\s/.test(rest)) i += 1;
    else if ((m = rest.match(/^(?:'([^']+)'!)?\$?([A-Z]{1,3})\$?(\d+)/))) {
      out.push({ t: "ref", sheet: m[1] ?? null, col: colIndex(m[2]), row: Number(m[3]) - 1 });
      i += m[0].length;
    } else if ((m = rest.match(/^\d+(?:\.\d+)?/))) {
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
    } else if ((m = rest.match(/^"([^"]*)"/))) {
      out.push({ t: "str", v: m[1] });
      i += m[0].length;
    } else if ((m = rest.match(/^[A-Z]+(?=\()/))) {
      out.push({ t: "name", v: m[0] });
      i += m[0].length;
    } else if ((m = rest.match(/^(>=|<=|<>|[-+*/&(),:<>=])/))) {
      out.push({ t: "op", v: m[0] });
      i += m[0].length;
    } else throw new Error(`cannot read "${rest.slice(0, 20)}" in ${f}`);
  }
  return out;
}

function evaluator(sheets: readonly Sheet[]) {
  const memo = new Map<string, Value>();
  const cellOf = (sheet: string, row: number, col: number): Cell | null => sheets.find((s) => s.name === sheet)?.rows[row]?.[col] ?? null;
  function valueOf(sheet: string, row: number, col: number): Value {
    const key = `${sheet}!${address(row, col)}`;
    if (memo.has(key)) return memo.get(key) as Value;
    const cell = cellOf(sheet, row, col);
    assert.ok(cell, `${key} is read by a formula and is empty`);
    const v = cell.f === undefined ? cell.v : run(cell.f, sheet);
    memo.set(key, v);
    return v;
  }
  function run(formula: string, sheet: string): Value {
    const ts = tokens(formula);
    let at = 0;
    const peek = () => ts[at];
    const isOp = (v: string) => peek()?.t === "op" && (peek() as { v: string }).v === v;
    const eat = (v: string) => {
      assert.ok(isOp(v), `expected ${v} in ${formula}`);
      at += 1;
    };
    const num = (v: Value): number => {
      assert.equal(typeof v, "number", `${formula}: ${String(v)} is not a number`);
      return v as number;
    };
    // A reference, or a range when a colon follows: the values it covers.
    function refOrRange(): Value[] {
      const a = ts[at++] as Extract<Token, { t: "ref" }>;
      const where = a.sheet ?? sheet;
      if (!isOp(":")) return [valueOf(where, a.row, a.col)];
      at += 1;
      const b = ts[at++] as Extract<Token, { t: "ref" }>;
      const out: Value[] = [];
      for (let r = a.row; r <= b.row; r++) for (let c = a.col; c <= b.col; c++) out.push(valueOf(where, r, c));
      return out;
    }
    // Skips one argument without working it out: IF is lazy, as in Excel.
    function skip() {
      let depth = 0;
      while (at < ts.length) {
        if (isOp("(")) depth += 1;
        else if (isOp(")")) {
          if (depth === 0) return;
          depth -= 1;
        } else if (isOp(",") && depth === 0) return;
        at += 1;
      }
    }
    function call(name: string): Value {
      eat("(");
      if (name === "IF") {
        const test = expr();
        eat(",");
        let out: Value;
        if (test) {
          out = expr();
          eat(",");
          skip();
        } else {
          skip();
          eat(",");
          out = expr();
        }
        eat(")");
        return out;
      }
      const args: Value[][] = [];
      if (!isOp(")")) {
        for (;;) {
          args.push(peek().t === "ref" && ts[at + 1]?.t === "op" && (ts[at + 1] as { v: string }).v === ":" ? refOrRange() : [expr()]);
          if (!isOp(",")) break;
          at += 1;
        }
      }
      eat(")");
      const flat = args.flat();
      if (name === "SUM") return flat.reduce((n: number, v) => n + num(v), 0);
      if (name === "MAX") return Math.max(...flat.map(num));
      if (name === "MIN") return Math.min(...flat.map(num));
      if (name === "ROUND") return Math.round(num(args[0][0]) * 10 ** num(args[1][0])) / 10 ** num(args[1][0]);
      if (name === "DATE") return Math.round(Date.UTC(num(args[0][0]), num(args[1][0]) - 1, num(args[2][0])) / 86_400_000) + 25569;
      if (name === "SUMIF") return args[0].reduce((n: number, v, i) => (v === args[1][0] ? n + num(args[2][i]) : n), 0);
      throw new Error(`unknown function ${name}`);
    }
    function primary(): Value {
      const tk = peek();
      if (tk.t === "num" || tk.t === "str") {
        at += 1;
        return tk.v;
      }
      if (tk.t === "name") {
        at += 1;
        return call(tk.v);
      }
      if (tk.t === "ref") {
        const got = refOrRange();
        assert.equal(got.length, 1, `a range outside a function in ${formula}`);
        return got[0];
      }
      eat("(");
      const v = expr();
      eat(")");
      return v;
    }
    const unary = (): Value => (isOp("-") ? (at++, -num(unary())) : primary());
    function term(): Value {
      let v = unary();
      while (isOp("*") || isOp("/")) {
        const op = (ts[at++] as { v: string }).v;
        const r = num(unary());
        if (op === "/") assert.notEqual(r, 0, `${formula} divides by zero`);
        v = op === "*" ? num(v) * r : num(v) / r;
      }
      return v;
    }
    function sum(): Value {
      let v = term();
      while (isOp("+") || isOp("-")) {
        const op = (ts[at++] as { v: string }).v;
        const r = num(term());
        v = op === "+" ? num(v) + r : num(v) - r;
      }
      return v;
    }
    function joined(): Value {
      let v = sum();
      while (isOp("&")) {
        at += 1;
        v = `${v}${sum()}`;
      }
      return v;
    }
    function expr(): Value {
      const l = joined();
      for (const op of [">=", "<=", "<>", ">", "<", "="]) {
        if (isOp(op)) {
          at += 1;
          const r = joined();
          return op === ">" ? l > r : op === "<" ? l < r : op === ">=" ? l >= r : op === "<=" ? l <= r : op === "=" ? l === r : l !== r;
        }
      }
      return l;
    }
    const v = expr();
    assert.equal(at, ts.length, `${formula} was not read to its end`);
    return v;
  }
  return { valueOf, cellOf };
}

const cells = (sheet: Sheet) => sheet.rows.flatMap((row, r) => row.flatMap((cell, c) => (cell ? [{ cell, r, c, ref: address(r, c) }] : [])));
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
// The row a label sits on, and the number in a column of it.
const rowOf = (sheet: Sheet, label: string) => {
  const r = sheet.rows.findIndex((row) => row[0]?.v === label);
  assert.ok(r >= 0, `no row "${label}"`);
  return r;
};

test("1. every formula, worked out again from the inputs alone, gives the value stored beside it", () => {
  const ev = evaluator(SHEETS);
  let formulas = 0;
  for (const sheet of SHEETS) {
    for (const { cell, r, c, ref } of cells(sheet)) {
      if (cell.f === undefined) continue;
      formulas += 1;
      const got = ev.valueOf(sheet.name, r, c);
      if (typeof cell.v === "number") assert.ok(typeof got === "number" && close(got, cell.v), `${sheet.name}!${ref} =${cell.f} works out to ${got}, stored ${cell.v}`);
      else assert.equal(got, cell.v, `${sheet.name}!${ref}`);
    }
  }
  assert.ok(formulas > 150, `${formulas} formulas`);
});

test("2. an input is blue and holds no formula; a formula is never styled as an input; and both sheets say which is which", () => {
  for (const sheet of SHEETS) {
    assert.ok(sheet.rows.some((row) => row[0]?.v === LEGEND), sheet.name);
    for (const { cell, ref } of cells(sheet)) {
      if (isInputStyle(cell.s)) assert.equal(cell.f, undefined, `${sheet.name}!${ref} is styled as an input and holds a formula`);
      if (cell.f !== undefined) assert.ok(cell.s && !isInputStyle(cell.s), `${sheet.name}!${ref}`);
      // A bare number with no style would be a hard-coded figure nobody can tell from a formula.
      if (typeof cell.v === "number" && cell.f === undefined) assert.ok(isInputStyle(cell.s), `${sheet.name}!${ref} is a typed number and is not marked as an input`);
      if (typeof cell.v === "string") assert.ok(!cell.v.includes("\u2014"), `${sheet.name}!${ref} has an em dash`);
    }
  }
  const styles = workbookParts(SHEETS).find((f) => f.path === "xl/styles.xml")?.text ?? "";
  assert.ok(styles.includes('<color rgb="FF0000FF"/>') && styles.includes('<color rgb="FF000000"/>'), "blue for inputs, black for formulas");
});

test("3. the revenue build sheet is the page's build: each period, each year, the run rate and the twelve months", () => {
  const sheet = SHEETS[0];
  assert.equal(sheet.name, REVENUE_SHEET);
  const quarters = buildQuarters(POINTS);
  const labels = sheet.rows[rowOf(sheet, "Period")];
  const rides = sheet.rows[rowOf(sheet, "Paid rides (model)")];
  const revenue = sheet.rows[rowOf(sheet, "Revenue ($, model)")];
  for (const q of quarters) {
    const c = labels.findIndex((cell) => cell?.v === `Q${q.quarter} ${q.year}`);
    assert.ok(c >= 0, q.key);
    assert.ok(close(rides[c]?.v as number, q.rides), `${q.key} rides`);
    assert.ok(close(revenue[c]?.v as number, q.rides * 20), `${q.key} revenue`);
  }
  // Every disclosed count is an input, with its date and its source beside it.
  for (const d of POINTS) {
    const row = sheet.rows.find((r) => r[0]?.v === excelDate(d.asOf) && r[1]?.v === d.weeklyRides && r[1]?.f === undefined);
    assert.ok(row && row[3]?.v === d.sourceUrl && isInputStyle(row[0]?.s) && isInputStyle(row[1]?.s), d.asOf);
  }
  for (const y of buildYears(quarters)) {
    const row = sheet.rows.find((r) => r[0]?.v === y.year && r[1]?.f?.startsWith("SUMIF("));
    assert.ok(row && close(row[1]?.v as number, y.rides) && close(row[2]?.v as number, y.rides * 20) && row[3]?.v === y.days, String(y.year));
  }
  const latest = POINTS[POINTS.length - 1];
  const run = sheet.rows.find((r) => typeof r[0]?.v === "string" && r[0].v.startsWith("Run-rate revenue"));
  assert.ok(run && close(run[1]?.v as number, runRate(latest, 20)));
  const ltm = sheet.rows.find((r) => typeof r[0]?.v === "string" && r[0].v.startsWith("LTM revenue"));
  assert.ok(ltm && close(ltm[1]?.v as number, trailingYearRevenue(POINTS, 20) as number));
  // One stretch of the line is the build's own arithmetic, and a step (two counts on one day) adds nothing.
  const [a, b] = [dayNumber("2024-08-20"), dayNumber("2024-10-25")];
  assert.ok(close(segmentRides(a, b, 100000, 150000, a, b), ridesBetween(a, b, POINTS.slice(0, 2))));
  assert.equal(segmentRides(a, a, 250000, 260000, a - 30, a + 30), 0);
  // With less than a year of counts there is no LTM column or line, and with one count no build at all.
  const short = modelSheets(POINTS.slice(-2), 20, [], []);
  assert.equal(short.length, 1, "no unit economics sheet without a vehicle and a utilization figure");
  assert.ok(!cells(short[0]).some(({ cell }) => typeof cell.v === "string" && cell.v.startsWith("LTM")));
  assert.ok(!cells(modelSheets(POINTS.slice(-1), 20, [], [])[0]).some(({ cell }) => cell.f !== undefined));
});

test("4. the unit economics sheet is the page's statement at its starting inputs, and takes its fare from the build", () => {
  const sheet = SHEETS[1];
  assert.equal(sheet.name, UNIT_SHEET);
  const head = sheet.rows[rowOf(sheet, "Line")];
  const lines: [string, (s: ReturnType<typeof unitStatement>) => number][] = [
    ["Revenue", (s) => s.revenue],
    ["Remote assistance", (s) => -s.remoteAssistance],
    ["Insurance", (s) => -s.insurance],
    ["Charging", (s) => -s.charging],
    ["Repairs", (s) => -s.repairs],
    ["Depot, cleaning and field operations", (s) => -s.depotAndField],
    ["Contribution profit", (s) => s.beforeDepreciation],
    ["Depreciation", (s) => -s.depreciation],
    ["Contribution profit after depreciation", (s) => s.afterDepreciation],
    ["Contribution margin", (s) => s.marginBefore as number],
    ["Contribution margin after depreciation", (s) => s.marginAfter as number],
    ["Payback period (years)", (s) => s.paybackYears as number],
  ];
  for (const v of CARS) {
    const c = head.findIndex((cell) => cell?.v === v.name);
    const s = unitStatement(RIDES.value, v.cost, START);
    for (const [label, pick] of lines) assert.ok(close(sheet.rows[rowOf(sheet, label)][c]?.v as number, pick(s)), `${v.name} ${label}`);
    const cost = sheet.rows[rowOf(sheet, "Vehicle cost ($, a third party's estimate)")][c];
    assert.ok(cost?.v === v.cost && isInputStyle(cost?.s));
  }
  const fare = sheet.rows[rowOf(sheet, "Fare per paid ride ($)")][1];
  assert.equal(fare?.f, `'${REVENUE_SHEET}'!$B$6`);
  // A vehicle that never pays for itself reads "n/a", in the formula and in the stored value.
  const IDLE = utilization([fleet("2026-12-22", 132143)], POINTS).points;
  const idle = modelSheets(POINTS, 20, CARS, IDLE)[1];
  const payback = idle.rows[rowOf(idle, "Payback period (years)")][1];
  assert.ok(payback?.v === "n/a" && payback.f?.endsWith(',"n/a")'));
  assert.equal(evaluator(modelSheets(POINTS, 20, CARS, IDLE)).valueOf(UNIT_SHEET, rowOf(idle, "Payback period (years)"), 1), "n/a");
  // Utilization is worked out on the sheet from its two disclosed inputs, each traceable to a source
  // (Codex review, pull request 198): the fleet size, an input with its source below, and the paid
  // ride count for that day, read from the Revenue build sheet.
  assert.equal(RIDES.value, 18.9);
  const fleetRow = sheet.rows[rowOf(sheet, "Fleet size, vehicles (disclosed)")];
  assert.ok(fleetRow[1]?.v === 7000 && isInputStyle(fleetRow[1]?.s) && String(fleetRow[2]?.v).includes("floor"));
  const weekly = sheet.rows[rowOf(sheet, "Paid rides per week on that date")][1];
  assert.ok(weekly?.v === 925000 && weekly.f?.startsWith(`'${REVENUE_SHEET}'!$B$`), "the stated count, read from the first sheet");
  const util = sheet.rows[rowOf(sheet, "Paid rides per vehicle per day (model)")][1];
  assert.ok(util?.v === 18.9 && util.f?.startsWith("ROUND(") && !isInputStyle(util.s));
  assert.ok(cells(sheet).some(({ cell }) => cell.v === "https://example.com/fleet-2026-12-22"), "the fleet figure's source link is on the sheet");
  // A fleet size dated between two counts takes the pace on the line between them, as a formula.
  const between = modelSheets(POINTS, 20, CARS, USE.slice(0, 1));
  const line = between[1].rows[rowOf(between[1], "Paid rides per week on that date (model)")][1];
  assert.ok(line?.f?.includes("-'Revenue build'!$A$") && close(line.v as number, USE[0].weeklyRides));
  assert.ok(close(evaluator(between).valueOf(UNIT_SHEET, rowOf(between[1], "Paid rides per week on that date (model)"), 1) as number, USE[0].weeklyRides));
  // No one is credited for the assumptions (the owner, 2026-12-30).
  for (const { cell } of cells(sheet)) if (typeof cell.v === "string") assert.ok(!/duan|robonomics/i.test(cell.v));
});

test("5. the file is a zip Excel can open: every part present, sizes and checksums right, the same bytes each time", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const bytes = writeWorkbook(SHEETS);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual([...writeWorkbook(SHEETS)], [...bytes], "nothing in the file depends on when it was written");
  // Read the directory back and check each entry against its bytes.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const seen: string[] = [];
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.slice(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(local, true), 0x04034b50, name);
    const data = bytes.slice(local + 30 + nameLength, local + 30 + nameLength + size);
    assert.equal(crc32(data), view.getUint32(at + 16, true), `${name} checksum`);
    assert.ok(decoder.decode(data).startsWith("<?xml"), name);
    seen.push(name);
    at += 46 + nameLength;
  }
  assert.deepEqual(seen, ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
  const book = workbookParts(SHEETS).find((f) => f.path === "xl/workbook.xml")?.text ?? "";
  assert.ok(book.includes('fullCalcOnLoad="1"') && book.includes(`name="${REVENUE_SHEET}"`) && book.includes(`name="${UNIT_SHEET}"`));
  // Text is escaped, a formula is written without its "=", and a number that is not finite never reaches the file.
  const odd: Sheet = { name: "A & B", widths: [10], rows: [[{ v: 'Tom & "Jerry" <1>' }, { v: 2, f: "1+1", s: "calcInt" }]] };
  const xml = workbookParts([odd]).find((f) => f.path === "xl/worksheets/sheet1.xml")?.text ?? "";
  assert.ok(xml.includes("Tom &amp; &quot;Jerry&quot; &lt;1&gt;") && xml.includes("<f>1+1</f><v>2</v>"));
  assert.throws(() => workbookParts([{ name: "x", widths: [], rows: [[{ v: Number.NaN }]] }]));
  assert.throws(() => workbookParts([]));
  assert.throws(() => workbookParts([odd, { ...odd, name: "a & b" }]), /one name/);
  assert.ok(sheetNameProblem("a/b") && sheetNameProblem("") && sheetNameProblem("x".repeat(32)) && !sheetNameProblem(REVENUE_SHEET));
  assert.equal(columnLetters(0), "A");
  assert.equal(columnLetters(25), "Z");
  assert.equal(columnLetters(26), "AA");
  assert.equal(address(5, 1), "B6");
  assert.equal(excelDate("2026-12-22"), 46378);
  assert.equal(zipStored([]).length, 22);
});

test("6. the page offers the workbook, the route builds it from the page's own reads, and no package was added for it", () => {
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  // The address is written out on the page, as the CSV's is, so the check that every on-site link stays in its tab can read it.
  assert.equal(page.split(`<a href="${MODEL_WORKBOOK_FILE}" className={link} download>`).length - 1, 2);
  assert.ok(page.includes("{COPY.downloadJump}"));
  // The CSV stays for a reader who wants the plain table.
  assert.ok(page.includes('href="/waymo/financials/revenue-build.csv"'));
  assert.ok(existsSync(`app/(public)${MODEL_WORKBOOK_FILE}/route.ts`));
  const route = readFileSync(`app/(public)${MODEL_WORKBOOK_FILE}/route.ts`, "utf8");
  for (const read of ["getWaymoRevenueBuild()", 'getVehiclesForCompanySlug("waymo")', "getWaymoUtilization(build.used)", "modelSheets(build.used, DEFAULT_FARE, unitVehicles(vehicles), use.points)", "XLSX_CONTENT_TYPE"]) assert.ok(route.includes(read), read);
  const pkg = readFileSync("package.json", "utf8");
  for (const lib of ["exceljs", "xlsx", "sheetjs", "jszip", "archiver"]) assert.ok(!pkg.includes(`"${lib}"`), lib);
  // A model's own file on the model's page, not one of the site's data files, the scoreboard or the changelog.
  assert.ok(!readFileSync("lib/site-map.ts", "utf8").includes("model.xlsx"));
  for (const f of ["lib/data-export.ts", "lib/scoreboard.ts", "lib/changelog.ts"]) assert.ok(!readFileSync(f, "utf8").includes("model-workbook"), f);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall model workbook tests passed");
