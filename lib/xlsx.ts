// lib/xlsx.ts
// A small writer for Excel workbooks (.xlsx), with no package behind it
// (plans/lane-72-excel-model.md). An .xlsx file is a zip of XML parts; this
// file writes the parts and the zip.
//
// What it supports is what a financial model needs and no more: numbers,
// text, dates, formulas with the value they work out to, and a fixed set of
// styles in the convention a finance reader expects: an input someone typed
// is blue, a formula is black.
//
// Every formula cell also carries its worked-out value, so a viewer that
// does not calculate (a phone's file preview) still shows numbers, and the
// workbook is flagged to recalculate when Excel opens it.
//
// Pure: no network, no file system.

export type CellStyle =
  | "text"
  | "muted"
  | "title"
  | "heading"
  | "columnHead"
  | "headRight"
  // Inputs: typed by a person, blue.
  | "inputInt"
  | "inputUsd"
  | "inputDec"
  | "inputPct"
  | "inputDate"
  | "inputYear"
  | "inputDateLeft"
  | "inputYearLeft"
  // Formulas: black.
  | "calcInt"
  | "calcUsd"
  | "calcUsd2"
  | "calcPct"
  | "calcDec"
  | "calcDate"
  | "calcText"
  | "calcDateLeft"
  // A result row: a formula with a line above it.
  | "totalInt"
  | "totalUsd";

export interface Cell {
  // The value shown. For a formula, what it works out to.
  v: number | string;
  // A formula, without the leading "=".
  f?: string;
  s?: CellStyle;
}

export interface Sheet {
  name: string;
  // Column widths in characters, from column A.
  widths: readonly number[];
  // Rows from row 1. A null cell is empty; an empty row is skipped.
  rows: readonly (readonly (Cell | null)[])[];
}

// --- styles -----------------------------------------------------------------

const NUM_FORMATS: Record<number, string> = {
  164: "#,##0_);(#,##0)",
  165: '"$"#,##0_);("$"#,##0)',
  166: '"$"#,##0.00_);("$"#,##0.00)',
  167: "0.0%",
  168: "#,##0.00_);(#,##0.00)",
  169: "mmm d, yyyy",
  170: "0",
};
// Fonts: 0 black, 1 blue (an input), 2 bold, 3 large bold, 4 grey.
const FONTS = ['<font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>', '<font><sz val="11"/><color rgb="FF0000FF"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>', '<font><b/><sz val="14"/><color rgb="FF000000"/><name val="Calibri"/></font>', '<font><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font>'];
// Borders: 0 none, 1 a line above, 2 a line below.
const BORDERS = ["<border><left/><right/><top/><bottom/><diagonal/></border>", '<border><left/><right/><top style="thin"><color rgb="FF000000"/></top><bottom/><diagonal/></border>', '<border><left/><right/><top/><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>'];

// Each style: [font, number format, border, horizontal alignment].
const STYLES: Record<CellStyle, readonly [number, number, number, "left" | "right" | null]> = {
  text: [0, 0, 0, null],
  muted: [4, 0, 0, null],
  title: [3, 0, 0, null],
  heading: [2, 0, 0, null],
  columnHead: [2, 0, 2, "right"],
  headRight: [2, 0, 0, "right"],
  inputInt: [1, 164, 0, null],
  inputUsd: [1, 165, 0, null],
  inputDec: [1, 168, 0, null],
  inputPct: [1, 167, 0, null],
  inputDate: [1, 169, 0, "right"],
  inputYear: [1, 170, 0, null],
  // In a table whose first column is also the sheet's label column.
  inputDateLeft: [1, 169, 0, "left"],
  inputYearLeft: [1, 170, 0, "left"],
  calcInt: [0, 164, 0, null],
  calcUsd: [0, 165, 0, null],
  calcUsd2: [0, 166, 0, null],
  calcPct: [0, 167, 0, null],
  calcDec: [0, 168, 0, null],
  calcDate: [0, 169, 0, "right"],
  calcText: [0, 0, 0, "right"],
  calcDateLeft: [0, 169, 0, "left"],
  totalInt: [0, 164, 1, null],
  totalUsd: [0, 165, 1, null],
};
const STYLE_ORDER = Object.keys(STYLES) as CellStyle[];
// Index 0 is the workbook's default; the named styles follow.
const styleIndex = (s: CellStyle | undefined): number => (s ? STYLE_ORDER.indexOf(s) + 1 : 0);

// Which styles mark a typed input. A test holds every such cell to having no
// formula, and every formula cell to not being one of these.
export function isInputStyle(s: CellStyle | undefined): boolean {
  return s !== undefined && s.startsWith("input");
}

function stylesXml(): string {
  const xf = ([font, fmt, border, align]: readonly [number, number, number, "left" | "right" | null]) =>
    `<xf numFmtId="${fmt}" fontId="${font}" fillId="0" borderId="${border}" xfId="0" applyFont="1" applyNumberFormat="1" applyBorder="1"${align ? ` applyAlignment="1"><alignment horizontal="${align}"/></xf>` : "/>"}`;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<numFmts count="${Object.keys(NUM_FORMATS).length}">${Object.entries(NUM_FORMATS)
      .map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`)
      .join("")}</numFmts>`,
    `<fonts count="${FONTS.length}">${FONTS.join("")}</fonts>`,
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
    `<borders count="${BORDERS.length}">${BORDERS.join("")}</borders>`,
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    `<cellXfs count="${STYLE_ORDER.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${STYLE_ORDER.map((k) => xf(STYLES[k])).join("")}</cellXfs>`,
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
    "</styleSheet>",
  ].join("");
}

// --- cells ------------------------------------------------------------------

// Text made safe for XML. Characters XML 1.0 does not allow are dropped.
function esc(s: string): string {
  return s
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// "A", "B", ... "Z", "AA": the letters of a column, counted from 0.
export function columnLetters(index: number): string {
  let n = index;
  let out = "";
  for (;;) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
    if (n < 0) return out;
  }
}
// "B7": the address of a cell, row and column counted from 0.
export const address = (row: number, col: number): string => `${columnLetters(col)}${row + 1}`;

// An Excel date: days since December 30, 1899.
export function excelDate(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) + 25569;
}

function cellXml(cell: Cell, ref: string): string {
  const s = styleIndex(cell.s);
  const formula = cell.f === undefined ? "" : `<f>${esc(cell.f)}</f>`;
  if (typeof cell.v === "number") {
    if (!Number.isFinite(cell.v)) throw new Error(`${ref}: not a finite number`);
    return `<c r="${ref}" s="${s}">${formula}<v>${cell.v}</v></c>`;
  }
  // A formula that works out to text carries the text as its value.
  if (cell.f !== undefined) return `<c r="${ref}" s="${s}" t="str">${formula}<v>${esc(cell.v)}</v></c>`;
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`;
}

function sheetXml(sheet: Sheet): string {
  const cols = sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row.map((cell, c) => (cell ? cellXml(cell, address(r, c)) : "")).join("");
      return cells === "" ? "" : `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>',
    '<sheetFormatPr defaultRowHeight="15"/>',
    cols ? `<cols>${cols}</cols>` : "",
    `<sheetData>${rows}</sheetData>`,
    "</worksheet>",
  ].join("");
}

// A sheet's name as Excel allows it: 1 to 31 characters, none of : \ / ? * [ ].
export function sheetNameProblem(name: string): string | null {
  if (name.length < 1 || name.length > 31) return "a sheet name is 1 to 31 characters";
  if (/[:\\/?*[\]]/.test(name)) return "a sheet name cannot hold : \\ / ? * [ or ]";
  return null;
}

// --- the zip ----------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A zip with every file stored as it is (no compression): the parts are a
// few kilobytes, and stored entries are the simplest thing every reader of
// the format accepts. The date on each entry is fixed, so the same workbook
// is the same bytes every time.
export function zipStored(files: readonly { path: string; text: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map((f) => {
    const name = encoder.encode(f.path);
    const data = encoder.encode(f.text);
    return { name, data, crc: crc32(data) };
  });
  const DOS_TIME = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const localSize = entries.reduce((n, e) => n + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let at = 0;
  const offsets: number[] = [];
  for (const e of entries) {
    offsets.push(at);
    view.setUint32(at, 0x04034b50, true);
    view.setUint16(at + 4, 20, true);
    // Bit 11: the file name is UTF-8.
    view.setUint16(at + 6, 0x0800, true);
    view.setUint16(at + 8, 0, true);
    view.setUint16(at + 10, DOS_TIME, true);
    view.setUint16(at + 12, DOS_DATE, true);
    view.setUint32(at + 14, e.crc, true);
    view.setUint32(at + 18, e.data.length, true);
    view.setUint32(at + 22, e.data.length, true);
    view.setUint16(at + 26, e.name.length, true);
    view.setUint16(at + 28, 0, true);
    out.set(e.name, at + 30);
    out.set(e.data, at + 30 + e.name.length);
    at += 30 + e.name.length + e.data.length;
  }
  const centralStart = at;
  for (const [i, e] of entries.entries()) {
    view.setUint32(at, 0x02014b50, true);
    view.setUint16(at + 4, 20, true);
    view.setUint16(at + 6, 20, true);
    view.setUint16(at + 8, 0x0800, true);
    view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, DOS_TIME, true);
    view.setUint16(at + 14, DOS_DATE, true);
    view.setUint32(at + 16, e.crc, true);
    view.setUint32(at + 20, e.data.length, true);
    view.setUint32(at + 24, e.data.length, true);
    view.setUint16(at + 28, e.name.length, true);
    // Extra, comment, disk, internal and external attributes: all zero.
    view.setUint32(at + 42, offsets[i], true);
    out.set(e.name, at + 46);
    at += 46 + e.name.length;
  }
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 8, entries.length, true);
  view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, at - centralStart, true);
  view.setUint32(at + 16, centralStart, true);
  return out;
}

// --- the workbook -----------------------------------------------------------

export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// The parts of the workbook, as text. Split from the zip so a test can read
// them.
export function workbookParts(sheets: readonly Sheet[]): { path: string; text: string }[] {
  if (sheets.length === 0) throw new Error("a workbook needs a sheet");
  const names = new Set<string>();
  for (const s of sheets) {
    const problem = sheetNameProblem(s.name);
    if (problem) throw new Error(`${s.name}: ${problem}`);
    if (names.has(s.name.toLowerCase())) throw new Error(`${s.name}: two sheets with one name`);
    names.add(s.name.toLowerCase());
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return [
    {
      path: "[Content_Types].xml",
      text: `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    },
    { path: "_rels/.rels", text: `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    {
      path: "xl/workbook.xml",
      // fullCalcOnLoad: Excel works every formula out again when it opens the file.
      text: `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${doc}"><sheets>${sheets
        .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    },
    {
      path: "xl/_rels/workbook.xml.rels",
      text: `${head}<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${doc}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${doc}/styles" Target="styles.xml"/></Relationships>`,
    },
    { path: "xl/styles.xml", text: stylesXml() },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(s) })),
  ];
}

export function writeWorkbook(sheets: readonly Sheet[]): Uint8Array {
  return zipStored(workbookParts(sheets));
}
