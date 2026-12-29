// components/scoreboard/Scoreboard.tsx
// Renders the result of buildScoreboard (lib/scoreboard.ts): operators as
// columns, measures as rows, row leaders bold, the overall leader's column
// with a thick accent border. Spec: plans/bakeoff-a-scoreboard.md.
//
// A server component. An empty cell is information, so it always reads
// "Not disclosed", never a dash or a zero.

import type { ReactNode } from "react";
import Link from "next/link";
import { Tooltip } from "@/components/ui/Tooltip";
import { WideTable } from "@/components/ui/WideTable";
import type { Measure, Scoreboard as ScoreboardData, ScoreboardCell, SourceTier } from "@/lib/scoreboard";
import { figureBound, shownValue } from "@/lib/figure-bound";

export const MEASURE_LABEL: Record<Measure, { label: string; note: string }> = {
  fleet_size: { label: "Fleet size", note: "Vehicles" },
  cities_live: { label: "Cities live", note: "Open to public riders" },
  driverless_miles: { label: "Driverless miles", note: "Cumulative" },
  paid_rides: { label: "Paid rides", note: "Per week" },
};

export const TIER_LABEL: Record<SourceTier, { short: string; explain: string }> = {
  company_disclosed: {
    short: "Company",
    explain: "Stated by the company in a filing, an earnings call or an official release.",
  },
  regulatory: {
    short: "Regulator",
    explain: "Reported to or published by a regulator.",
  },
  press_reported: {
    short: "Press",
    explain: "Reported by the press and not confirmed in a company or regulator document.",
  },
  community_tracked: {
    short: "Community",
    explain: "A community-tracked estimate. Shown for context and never counted toward who leads a row.",
  },
};

function MeasureHeading({
  measure,
  override,
}: {
  measure: Measure;
  override?: { label: string; note: string; explain?: string };
}) {
  const { label, note } = override ?? MEASURE_LABEL[measure];
  return (
    <>
      <span className="block text-foreground">
        {override?.explain ? (
          <Tooltip content={override.explain}>
            <span className="cursor-help border-b border-dotted border-muted">{label}</span>
          </Tooltip>
        ) : (
          label
        )}
      </span>
      <span className="block text-xs text-muted">{note}</span>
    </>
  );
}

// The first sentence of a caveat, for the line shown in the cell.
// A period ends a sentence unless it closes an abbreviation ("U.S.",
// "Inc.", "St.") or sits inside a number. Seen live: "'Commercial service'
// in 15 U.S." shown as a whole caveat.
const ABBREVIATION = /(?:\b(?:[A-Za-z]\.)+[A-Za-z]|\b(?:Inc|Corp|Co|Ltd|St|No|vs|approx|est|Mr|Ms|Dr))$/;
export function firstSentence(text: string): string {
  const t = text.trim();
  const ends = /[.!?](?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = ends.exec(t)) !== null) {
    if (m[0] === "." && ABBREVIATION.test(t.slice(0, m.index))) continue;
    return t.slice(0, m.index + 1).trim();
  }
  return t;
}

function formatValue(value: number): string {
  return value.toLocaleString("en-US");
}

// The floor-or-rounding rule lives in lib/figure-bound.ts, shared with the
// data files. Re-exported here because tests and pages import it from the cell.
export { figureBound };

export function formatBounded(value: number, caveat: string | null | undefined): string {
  const bound = figureBound(caveat);
  return `${bound === "approximate" ? "~" : ""}${formatValue(shownValue(value, caveat))}${bound === "floor" ? "+" : ""}`;
}

// The one word a compact cell shows for a figure that is not the company's
// own. A company figure shows none (plans/lane-32-scoreboard-cells.md).
export const TIER_WORD: Record<SourceTier, string | null> = {
  company_disclosed: null,
  regulatory: "regulator",
  press_reported: "press",
  community_tracked: "community",
};

const CHANGED_NOTE = "This figure was added or changed in the last 30 days. The changelog lists what it was before.";
const STALE_SINCE = "No newer figure from this operator has been found and reviewed. This is the latest disclosure on file, and it is more than 100 days old.";
const STALE_RECORDED = "This figure was recorded more than 100 days ago, and the disclosure behind it may be older still. The operator may have disclosed a newer one that has not been reviewed and entered yet.";

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// The scoreboard's own short form: month and year. The date under a figure
// is the link to its source, and on a phone six of them share a row, so the
// day is left to the tooltip, which gives the date in full (owner's request,
// 2026-12-28).
export function formatMonthYear(iso: string): string {
  const d = new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

// Also used by the operator profile, so a figure renders the same on both.
export function CellBody({
  cell,
  isLeader,
  stale,
  note,
  withheld,
  dateLabel,
  caveat = null,
  staleSince = false,
  below = null,
  compact = false,
  changed = false,
}: {
  cell: ScoreboardCell;
  isLeader: boolean;
  stale: boolean;
  // The shown figure was written in the last 30 days (lib/changelog.ts).
  changed?: boolean;
  note: string | null;
  withheld: boolean;
  dateLabel: DateLabel;
  // A reviewed qualification on the figure. Its first sentence is shown;
  // the whole of it is in the tooltip.
  caveat?: string | null;
  // True when the date is the figure's own: an old figure then reads "no
  // disclosure since", which is a finding, not a guess that it is stale.
  staleSince?: boolean;
  // A separate, separately sourced fact shown under the cell, whether or
  // not the cell itself has a figure.
  below?: ReactNode;
  // The scoreboard's two-line cell: the number, then the date as the link
  // to the source. Everything else this component prints moves into the
  // number's tooltip. The operator profile does not pass this.
  compact?: boolean;
}) {
  if (cell.value === null && below) {
    return (
      <div className="flex flex-col gap-1">
        <CellBody cell={cell} isLeader={isLeader} stale={stale} note={note} withheld={withheld} dateLabel={dateLabel} />
        {below}
      </div>
    );
  }
  if (cell.value === null) {
    // "Not disclosed" would be untrue for a figure we hold but cannot source.
    return withheld ? (
      <Tooltip content="A figure is on file for this cell, but its source link is missing, so it is not shown or ranked until the source is added.">
        <span className="cursor-help whitespace-nowrap border-b border-dotted border-muted text-sm text-muted">Withheld: no source on file</span>
      </Tooltip>
    ) : (
      <span className="whitespace-nowrap text-sm text-muted">Not disclosed</span>
    );
  }
  const tier = cell.tier ? TIER_LABEL[cell.tier] : null;
  if (compact) {
    const tierWord = cell.tier ? TIER_WORD[cell.tier] : null;
    const date = cell.asOf ? formatDate(cell.asOf) : null;
    const shortDate = cell.asOf ? formatMonthYear(cell.asOf) : null;
    return (
      <div className="flex flex-col gap-1">
        <Tooltip
          content={
            <span className="flex flex-col gap-1.5">
              {tier && <span>{tier.explain}</span>}
              {date && (
                <span>
                  {dateLabel.prefix.charAt(0).toUpperCase() + dateLabel.prefix.slice(1)} {date}.{dateLabel.explain ? ` ${dateLabel.explain}` : ""}
                </span>
              )}
              {caveat && <span>{caveat}</span>}
              {note && <span>{note}</span>}
              {stale && <span>{staleSince ? STALE_SINCE : STALE_RECORDED}</span>}
              {changed && <span>{CHANGED_NOTE}</span>}
            </span>
          }
        >
          <span className={`cursor-help tabular-nums text-lg ${isLeader ? "font-bold text-foreground" : "font-normal text-foreground"}`}>
            {formatBounded(cell.value, caveat)}
          </span>
        </Tooltip>
        <span className="flex flex-wrap items-baseline gap-x-1 text-xs text-muted">
          {date &&
            (cell.sourceUrl ? (
              <a href={cell.sourceUrl} target="_blank" className="whitespace-nowrap underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent" rel="noopener noreferrer">
                {shortDate}
              </a>
            ) : (
              <span className="whitespace-nowrap">{shortDate}</span>
            ))}
          {tierWord && <span>· {tierWord}</span>}
          {stale && <span className="text-foreground">· old</span>}
          {changed && <span className="text-foreground">· changed</span>}
        </span>
        {below}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <span className={`tabular-nums text-lg ${isLeader ? "font-bold text-foreground" : "font-normal text-foreground"}`}>
        {formatValue(shownValue(cell.value, caveat))}
      </span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
        {tier && (
          <Tooltip content={tier.explain}>
            <span
              className={`cursor-help rounded border px-1.5 py-0.5 ${
                cell.tier === "community_tracked" || cell.tier === "press_reported"
                  ? "border-dashed border-muted"
                  : "border-border"
              }`}
            >
              {tier.short}
            </span>
          </Tooltip>
        )}
        {cell.asOf &&
          (dateLabel.explain ? (
            <Tooltip content={dateLabel.explain}>
              <span className="cursor-help border-b border-dotted border-muted">
                {dateLabel.prefix} {formatDate(cell.asOf)}
              </span>
            </Tooltip>
          ) : (
            <span>
              {dateLabel.prefix} {formatDate(cell.asOf)}
            </span>
          ))}
        {cell.sourceUrl && (
          <a href={cell.sourceUrl} target="_blank" className="underline underline-offset-2 hover:text-accent" rel="noopener noreferrer">
            source
          </a>
        )}
      </span>
      {caveat && (
        <span className="text-xs text-foreground">
          <Tooltip content={caveat}>
            <span className="cursor-help border-b border-dotted border-foreground">{firstSentence(caveat)}</span>
          </Tooltip>
        </span>
      )}
      {stale && cell.asOf && (
        <span className="text-xs text-foreground">
          {staleSince ? (
            <Tooltip content={STALE_SINCE}>
              <span className="cursor-help border-b border-dotted border-foreground">No disclosure since {formatDate(cell.asOf)}</span>
            </Tooltip>
          ) : (
            <Tooltip content={STALE_RECORDED}>
              <span className="cursor-help border-b border-dotted border-foreground">May be out of date</span>
            </Tooltip>
          )}
        </span>
      )}
      {note && <span className="text-xs text-muted">{note}</span>}
      {below}
    </div>
  );
}

// What the date beside a figure means. "as of" claims the figure describes
// that date; a page that only knows when a figure was entered must say so.
export interface DateLabel {
  prefix: string;
  explain?: string;
}

const AS_OF: DateLabel = { prefix: "as of" };

export interface ScoreboardProps {
  data: ScoreboardData;
  caption: string;
  // "slug:measure" keys of cells to mark as possibly out of date. The page
  // decides which; this component has no clock.
  staleCells?: readonly string[];
  // "slug:measure" keys of cells whose figure is held back for lack of a
  // source. They render as withheld, not as "Not disclosed".
  withheldCells?: readonly string[];
  // Defaults to "as of". Pass a different label when the date is not the
  // figure's own disclosure date.
  dateLabel?: DateLabel;
  // "slug:measure" keys of cells that use asOfLabel instead of dateLabel:
  // on a page mixing recording dates and true as-of dates, these are the
  // cells whose date is the figure's own.
  asOfCells?: readonly string[];
  asOfLabel?: DateLabel;
  // When set, each operator name links to `${operatorHrefBase}/${slug}`.
  operatorHrefBase?: string;
  // Reviewed caveats, by operator slug then measure. Shown with the figure.
  cellCaveats?: Record<string, Partial<Record<Measure, string>>>;
  // A short note under a cell's figure, by operator slug then measure.
  cellNotes?: Record<string, Partial<Record<Measure, string>>>;
  // A separately sourced fact under a cell, by operator slug then measure.
  // Given whether the cell has a figure, so it can word itself.
  cellBelow?: Record<string, Partial<Record<Measure, (hasFigure: boolean) => ReactNode>>>;
  // Replaces a row's label and sub-label, with an optional explanation.
  measureLabels?: Partial<Record<Measure, { label: string; note: string; explain?: string }>>;
  // Two-line cells: the number, then the date linking to the source.
  compact?: boolean;
  // "slug:measure" keys of cells whose shown figure changed in the last 30
  // days. Marked in the compact layout only.
  changedCells?: readonly string[];
}

export function Scoreboard({
  data,
  caption,
  staleCells = [],
  withheldCells = [],
  dateLabel = AS_OF,
  asOfCells = [],
  asOfLabel = AS_OF,
  operatorHrefBase,
  cellCaveats = {},
  cellNotes = {},
  cellBelow = {},
  measureLabels = {},
  compact = false,
  changedCells = [],
}: ScoreboardProps) {
  const stale = new Set(staleCells);
  const changed = new Set(changedCells);
  const withheld = new Set(withheldCells);
  const datedAsOf = new Set(asOfCells);
  const lastRow = data.rows.length - 1;
  // The overall leader's column gets a thick accent border on all four sides,
  // built from per-cell borders so it survives the sideways scroll.
  const leaderEdge = (isLeaderColumn: boolean, position: "head" | "body" | "last") => {
    if (!isLeaderColumn) return "";
    // Side-specific colors: a plain border-accent loses to the row's
    // border-border rule and the sides render gray.
    const top = position === "head" ? "border-t-4 border-t-accent" : "";
    const bottom = position === "last" ? "border-b-4 border-b-accent" : "";
    return `border-x-4 border-x-accent ${top} ${bottom}`;
  };

  return (
    <WideTable label={caption} hint={`Scroll sideways to compare all ${data.columns.length} operators.`} fitsFrom="lg">
      <table className="w-full min-w-[44rem] border-separate border-spacing-0 text-left">
        {/* Read by screen readers; the page introduces the table for everyone else,
            and a visible caption is cut off when the table scrolls sideways. */}
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-background p-3 text-xs font-normal uppercase tracking-wide text-muted">
              Measure
            </th>
            {data.columns.map((col) => (
              <th
                key={col.slug}
                scope="col"
                className={`min-w-[9.5rem] p-3 align-bottom ${leaderEdge(col.isOverallLeader, "head")}`}
              >
                <span className="block whitespace-nowrap font-serif text-lg font-normal text-foreground">
                  {operatorHrefBase ? (
                    <Link href={`${operatorHrefBase}/${col.slug}`} className="underline decoration-border underline-offset-4 hover:decoration-accent">
                      {col.name}
                    </Link>
                  ) : (
                    col.name
                  )}
                </span>
                <span className="block text-xs font-normal text-muted">{col.disclosedCount} of 4 disclosed</span>
                {col.isOverallLeader && (
                  <span className="mt-1 block text-xs font-normal text-accent">
                    Leads {col.rowsLed} of 4 measures
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr key={row.measure}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-t border-t-border bg-background p-3 align-top font-normal"
              >
                <MeasureHeading measure={row.measure} override={measureLabels[row.measure]} />
              </th>
              {row.cells.map((c, j) => (
                <td
                  key={c.slug}
                  className={`border-t border-t-border p-3 align-top ${leaderEdge(
                    data.columns[j].isOverallLeader,
                    i === lastRow ? "last" : "body",
                  )}`}
                >
                  <CellBody
                    cell={c.cell}
                    isLeader={c.isLeader}
                    stale={stale.has(`${c.slug}:${row.measure}`)}
                    withheld={withheld.has(`${c.slug}:${row.measure}`)}
                    dateLabel={datedAsOf.has(`${c.slug}:${row.measure}`) ? asOfLabel : dateLabel}
                    staleSince={datedAsOf.has(`${c.slug}:${row.measure}`)}
                    caveat={cellCaveats[c.slug]?.[row.measure] ?? null}
                    note={c.cell.value === null ? null : cellNotes[c.slug]?.[row.measure] ?? null}
                    below={cellBelow[c.slug]?.[row.measure]?.(c.cell.value !== null) ?? null}
                    compact={compact}
                    changed={changed.has(`${c.slug}:${row.measure}`)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </WideTable>
  );
}
