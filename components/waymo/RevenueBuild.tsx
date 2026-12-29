"use client";

// The Waymo revenue build, with a fare the reader can change. Rendered on
// the server at the default fare, so every figure is in the page as text;
// in the browser, typing a fare reworks the dollar columns in place.
// Spec: plans/lane-43-maps-and-financials.md (43d).
//
// Laid out as a statement: a column for each quarter, each year's total after
// its last quarter, a row for each line of the build (owner's ask, 2026-12-28).
//
// Three kinds of number, kept visibly apart: a disclosed count is a link to
// its source; the fare is an input; a model value sits on a line marked
// "model" and is never bold.

import { useEffect, useRef, useState } from "react";
import { WideTable } from "@/components/ui/WideTable";
import { PAGE_COPY } from "@/lib/page-copy";
import {
  DEFAULT_FARE,
  fareCell,
  modelMillions,
  modelThousands,
  statedDate,
  readFare,
  revenueTakeaway,
  showFare,
  statedThousands,
  statementColumns,
  type QuarterBuild,
  type RideDisclosure,
  type YearBuild,
} from "@/lib/waymo-revenue";

interface Props {
  quarters: readonly QuarterBuild[];
  years: readonly YearBuild[];
  latest: RideDisclosure | null;
}

// The statement's cells. The line names stay in view while the periods
// scroll under them; a year's column is tinted to set it off from its
// quarters; the last line is ruled above and twice below, as a statement's
// total is. No value is bold: every figure in the body but the stated counts
// is a model value.
// On a phone the line names take 8rem and each period 4.25rem, so three periods show at once.
const stub = "sticky left-0 z-10 w-32 min-w-32 max-w-32 bg-background py-2 pr-2 text-left font-normal text-foreground sm:w-56 sm:min-w-56 sm:max-w-56";
const num = "min-w-[4.25rem] px-2 py-2 text-right text-foreground sm:min-w-[4.75rem] sm:px-3";
const line = "border-b border-border";
const total = "border-b-4 border-double border-t border-foreground";
const yearTint = "bg-foreground/[0.04]";
// Small lines carry a whole-pixel line height. A fractional row height makes
// the pinned label column and the scrolling cells round differently, and the
// rules between rows then step by a pixel where they meet.
const tag = "block text-[10px] leading-4 text-muted";
const small = "block text-[11px] leading-4 text-muted";
const link = "underline decoration-border underline-offset-2 hover:text-accent";

export function RevenueBuild({ quarters, years, latest }: Props) {
  const [text, setText] = useState(String(DEFAULT_FARE));
  const [fare, setFare] = useState(DEFAULT_FARE);
  const [problem, setProblem] = useState("");

  function onFare(value: string) {
    setText(value);
    const read = readFare(value);
    if ("problem" in read) {
      // The tables keep the last fare that could be used.
      setProblem(read.problem);
      return;
    }
    setProblem("");
    setFare(read.fare);
  }

  const columns = statementColumns(quarters, years);

  // Oldest on the left, as a statement reads, so the latest period starts
  // off screen on a phone. Open the table at its right edge.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const region = scroller.current?.querySelector<HTMLElement>('[role="region"]');
    if (!region) return;
    // After the first paint, when the table has its final width.
    const frame = requestAnimationFrame(() => {
      region.scrollLeft = region.scrollWidth;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div>
      <p className="mt-4 max-w-2xl text-base text-foreground" aria-live="polite" aria-atomic="true">
        {revenueTakeaway(latest, fare)}
      </p>

      <div className="mt-8 max-w-2xl rounded-md border border-border p-4">
        <label htmlFor="fare" className="block text-sm font-medium text-foreground">
          Fare per paid ride, in dollars <span className="font-normal text-muted">(assumption)</span>
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-lg text-foreground" aria-hidden="true">$</span>
          <input
            id="fare"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(e) => onFare(e.target.value)}
            aria-describedby="fare-note fare-problem"
            aria-invalid={problem !== ""}
            className="w-24 rounded border border-border bg-background px-3 py-2 text-lg tabular-nums text-foreground focus-visible:outline-accent"
          />
          {fare !== DEFAULT_FARE && (
            <button type="button" onClick={() => onFare(String(DEFAULT_FARE))} className={`text-sm text-muted ${link}`}>
              Back to {showFare(DEFAULT_FARE)}
            </button>
          )}
        </div>
        <p id="fare-problem" className="mt-2 min-h-5 text-sm text-foreground" aria-live="polite">
          {problem}
        </p>
        <p id="fare-note" className="text-sm leading-relaxed text-muted">
          {PAGE_COPY.waymoFinancials.fareNote}{" "}
          <a href="https://techcrunch.com/2026/01/27/the-price-gap-between-waymo-and-uber-is-narrowing" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-accent">
            {PAGE_COPY.waymoFinancials.fareSource}
          </a>
          .
        </p>
      </div>

      {columns.length > 0 && (
        <section className="mt-12" aria-labelledby="statement">
          <h2 id="statement" className="font-serif text-2xl text-foreground">
            By quarter and year
          </h2>
          <p className="mt-2 text-xs text-muted">{PAGE_COPY.waymoFinancials.units}</p>
          <div ref={scroller}>
            <WideTable className="mt-3" label="Waymo revenue build, a column for each quarter and year" hint={PAGE_COPY.waymoFinancials.scrollHint} fitsFrom="never">
              <table className="w-max min-w-full border-separate border-spacing-0 text-sm tabular-nums">
                <caption className="sr-only">
                  Waymo revenue build at {showFare(fare)} a ride. Each column is a quarter or a year, oldest first. Each row is a line of the build: the weekly counts as stated, then the model values worked out from them, then
                  the fare, then revenue.
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className={`${stub} border-b border-foreground align-bottom text-xs font-normal text-muted`}>
                      <span className="sr-only">Line</span>
                    </th>
                    {columns.map((c) => (
                      <th key={c.key} scope="col" className={`${num} border-b border-foreground align-bottom font-normal text-foreground ${c.kind === "year" ? yearTint : ""}`}>
                        <span className="block whitespace-nowrap">{c.head}</span>
                        <span className={`${small} min-h-4 whitespace-nowrap`}>{c.note ?? ""}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row" className={`${stub} ${line} align-top`}>
                      Weekly paid rides, stated <span className={tag}>disclosed, with its date</span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={`${num} ${line} align-top ${c.kind === "year" ? yearTint : ""}`}>
                        {c.disclosed.length === 0 ? (
                          <span className="sr-only">{c.kind === "year" ? "See its quarters" : "None stated"}</span>
                        ) : (
                          c.disclosed.map((d, i) => (
                            <a key={`${d.asOf}-${i}`} href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className={`block ${link}`}>
                              {statedThousands(d.weeklyRides)}
                              <span className={`${small} whitespace-nowrap`}>{statedDate(d.asOf, c.year)}</span>
                            </a>
                          ))
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className={`${stub} ${line}`}>
                      Weekly paid rides, average <span className={tag}>model</span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={`${num} ${line} ${c.kind === "year" ? yearTint : ""}`}>
                        {modelThousands(c.averageWeeklyRides)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className={`${stub} ${line}`}>
                      Paid rides <span className={tag}>model</span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={`${num} ${line} ${c.kind === "year" ? yearTint : ""}`}>
                        {modelThousands(c.rides)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className={`${stub} ${line}`}>
                      Fare per paid ride <span className={tag}>assumption</span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={`${num} ${line} ${c.kind === "year" ? yearTint : ""}`}>
                        {fareCell(fare)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className={`${stub} ${total} font-medium`}>
                      Revenue <span className={`${tag} font-normal`}>model</span>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className={`${num} ${total} ${c.kind === "year" ? yearTint : ""}`}>
                        {modelMillions(c.rides * fare)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </WideTable>
          </div>
        </section>
      )}
    </div>
  );
}
