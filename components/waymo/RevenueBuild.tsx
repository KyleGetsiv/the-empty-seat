"use client";

// The Waymo revenue build, with a fare the reader can change. Rendered on
// the server at the default fare, so every figure is in the page as text;
// in the browser, typing a fare reworks the dollar columns in place.
// Spec: plans/lane-43-maps-and-financials.md (43d).
//
// Three kinds of number, kept visibly apart: a disclosed count is a link to
// its source; the fare is an input; a model value sits in a column headed
// "model" and is never bold.

import { useState } from "react";
import { WideTable } from "@/components/ui/WideTable";
import { PAGE_COPY } from "@/lib/page-copy";
import {
  DEFAULT_FARE,
  quarterLabel,
  readFare,
  revenueTakeaway,
  shortDay,
  showDollars,
  showFare,
  showRides,
  yearLabel,
  type QuarterBuild,
  type RideDisclosure,
  type YearBuild,
} from "@/lib/waymo-revenue";

interface Props {
  quarters: readonly QuarterBuild[];
  years: readonly YearBuild[];
  latest: RideDisclosure | null;
}

const head = "border-b border-border text-left text-xs uppercase tracking-wide text-muted";
const th = "py-2 pr-4 font-normal align-bottom";
const tag = "block text-[10px] normal-case tracking-normal text-muted";
const cell = "py-2 pr-4 align-top tabular-nums text-foreground";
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

  const newestFirst = [...quarters].reverse();
  const yearsNewestFirst = [...years].reverse();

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
          {PAGE_COPY.waymoFinancials.fareNote}
        </p>
      </div>

      {years.length > 0 && (
        <section className="mt-12" aria-labelledby="by-year">
          <h2 id="by-year" className="font-serif text-2xl text-foreground">
            By year
          </h2>
          <WideTable className="mt-4" label="Waymo revenue build by year" hint="Scroll sideways to see all 3 columns." fitsFrom="md">
            <table className="w-full min-w-[20rem] max-w-2xl border-collapse text-sm">
              <caption className="sr-only">Waymo paid rides and ride revenue by year, both model values, at {showFare(fare)} a ride</caption>
              <thead>
                <tr className={head}>
                  <th scope="col" className={th}>Year</th>
                  <th scope="col" className={`${th} text-right`}>
                    Paid rides <span className={tag}>model</span>
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Revenue at {showFare(fare)} <span className={tag}>model</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {yearsNewestFirst.map((y) => (
                  <tr key={y.year} className="border-b border-border">
                    <th scope="row" className="py-2 pr-4 text-left font-normal text-foreground">{yearLabel(y)}</th>
                    <td className={`${cell} text-right`}>{showRides(y.rides)}</td>
                    <td className={`${cell} text-right`}>{showDollars(y.rides * fare)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WideTable>
        </section>
      )}

      {quarters.length > 0 && (
        <section className="mt-12" aria-labelledby="by-quarter">
          <h2 id="by-quarter" className="font-serif text-2xl text-foreground">
            By quarter
          </h2>
          <WideTable className="mt-4" label="Waymo revenue build by quarter" hint="Scroll sideways to see all 5 columns." fitsFrom="lg">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">Waymo revenue build by quarter: the disclosed weekly counts, and the model values worked out from them at {showFare(fare)} a ride</caption>
              <thead>
                <tr className={head}>
                  <th scope="col" className={th}>Quarter</th>
                  <th scope="col" className={th}>
                    Paid rides a week <span className={tag}>disclosed, with its date</span>
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Paid rides a week, average <span className={tag}>model</span>
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Paid rides <span className={tag}>model</span>
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Revenue at {showFare(fare)} <span className={tag}>model</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((q) => (
                  <tr key={q.key} className="border-b border-border">
                    <th scope="row" className="py-2 pr-4 text-left align-top font-normal text-foreground">{quarterLabel(q)}</th>
                    <td className="py-2 pr-4 align-top text-foreground">
                      {q.disclosed.length === 0 ? (
                        <span className="text-muted">None in this quarter</span>
                      ) : (
                        <span className="flex flex-col gap-1">
                          {q.disclosed.map((d, i) => (
                            <a key={`${d.asOf}-${i}`} href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className={`tabular-nums ${link}`}>
                              {d.weeklyRides.toLocaleString("en-US")}, {shortDay(d.asOf)}
                            </a>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className={`${cell} text-right`}>{showRides(q.averageWeeklyRides)}</td>
                    <td className={`${cell} text-right`}>{showRides(q.rides)}</td>
                    <td className={`${cell} text-right`}>{showDollars(q.rides * fare)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WideTable>
        </section>
      )}
    </div>
  );
}
