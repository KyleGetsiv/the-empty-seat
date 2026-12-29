// How a carrier's California miles divide, by quarter, from its filings with
// the California Public Utilities Commission. On the Waymo financials page
// and the Zoox deep dive. Spec: plans/lane-50-utilization.md (50c).
//
// Laid out as a statement: a column for each quarter, oldest on the left,
// each heading a link to the filing. The filed lines come first, down to the
// filing's own ruled total (a line under the table says so when the three
// mileages differ from it by a mile or more). The derived lines sit under it, each marked "derived",
// and nothing is bold.

import { OpenAtEnd } from "@/components/ui/OpenAtEnd";
import { WideTable } from "@/components/ui/WideTable";
import { milesTakeaway, passengerStepLine, passengerSteps, showCount, showMilesPerTrip, showPassengersPerTrip, shownTotal, totalGaps, wholeShares, type LeftOutQuarter, type MilesQuarter } from "@/lib/cpuc-miles";
import { PAGE_COPY } from "@/lib/page-copy";

interface Props {
  // The carrier as the sentence names it: "Waymo", "Zoox".
  name: string;
  quarters: readonly MilesQuarter[];
  leftOut: readonly LeftOutQuarter[];
  // One sentence on the permit these filings are made under.
  permit: string;
  className?: string;
}

const COPY = PAGE_COPY.cpucMiles;
const stub = "sticky left-0 z-10 w-32 min-w-32 max-w-32 bg-background py-2 pr-2 text-left font-normal text-foreground sm:w-56 sm:min-w-56 sm:max-w-56";
const num = "min-w-[5.75rem] px-2 py-2 text-right text-foreground sm:px-3";
const line = "border-b border-border";
const total = "border-b-4 border-double border-t border-foreground";
const tag = "block text-[10px] leading-4 text-muted";
const link = "underline decoration-border underline-offset-2 hover:text-accent";

export function MilesSplit({ name, quarters, leftOut, permit, className = "mt-16" }: Props) {
  const row = (label: string, mark: string, cell: (q: MilesQuarter) => string, rule = line) => (
    <tr>
      <th scope="row" className={`${stub} ${rule} align-top`}>
        {label} <span className={tag}>{mark}</span>
      </th>
      {quarters.map((q) => (
        <td key={q.periodStart} className={`${num} ${rule} align-top`}>
          {cell(q)}
        </td>
      ))}
    </tr>
  );
  const gaps = totalGaps(quarters);
  const steps = passengerSteps(quarters);
  return (
    <section className={className} aria-labelledby="miles-split">
      <h2 id="miles-split" className="font-serif text-2xl text-foreground">
        {COPY.heading}
      </h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-foreground">{milesTakeaway(name, quarters)}</p>

      {quarters.length > 0 && (
        <OpenAtEnd>
          <WideTable className="mt-6" label={`${name}: California miles by quarter, split by whether a passenger was on board`} hint={COPY.scrollHint} fitsFrom={quarters.length > 2 ? "never" : "always"}>
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm tabular-nums">
              <caption className="sr-only">
                {name}&apos;s miles in California by quarter, oldest first, as filed with the California Public Utilities Commission: trips, miles with a passenger, miles to a pickup, miles waiting for a request and the total miles filed. Then
                three lines worked out from those: the share of miles with a passenger, miles per trip and passengers per trip.
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={`${stub} border-b border-foreground`}>
                    <span className="sr-only">Line</span>
                  </th>
                  {quarters.map((q) => (
                    <th key={q.periodStart} scope="col" className={`${num} whitespace-nowrap border-b border-foreground align-bottom font-normal`}>
                      <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                        {q.quarter}
                      </a>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {row("Trips", "filed", (q) => showCount(q.trips))}
                {row("Miles with a passenger", "filed, Period 3", (q) => showCount(q.withPassenger))}
                {row("Miles to a pickup", "filed, Period 2", (q) => showCount(q.toPickup))}
                {row("Miles waiting for a request", "filed, Period 1", (q) => showCount(q.waiting))}
                <tr>
                  <th scope="row" className={`${stub} ${total} align-top`}>
                    Total miles <span className={tag}>{quarters.every((q) => q.filedTotal !== null) ? "filed" : "filed, or added up where marked"}</span>
                  </th>
                  {quarters.map((q) => (
                    <td key={q.periodStart} className={`${num} ${total} align-top`}>
                      {showCount(shownTotal(q))}
                      {/* A filing with no total of its own: the three lines above, added up, and marked so. */}
                      {q.filedTotal === null && <span className={tag}>added up</span>}
                    </td>
                  ))}
                </tr>
                {row("Share with a passenger", "derived", (q) => `${wholeShares(q).withPassenger}%`)}
                {row("Miles per trip, passenger on board", "derived", (q) => showMilesPerTrip(q.milesPerTrip))}
                {row("Passengers per trip", "derived", (q) => (q.passengersPerTrip === null ? "not filed" : showPassengersPerTrip(q.passengersPerTrip)))}
              </tbody>
            </table>
          </WideTable>
        </OpenAtEnd>
      )}

      {steps.length > 0 && (
        <ul className="mt-3 flex max-w-2xl flex-col gap-1 text-xs leading-relaxed text-muted">
          {steps.map((st) => (
            <li key={st.to}>{passengerStepLine(st)}</li>
          ))}
        </ul>
      )}

      {gaps.length > 0 && (
        <ul className="mt-3 flex max-w-2xl flex-col gap-1 text-xs leading-relaxed text-muted">
          {gaps.map((g) => (
            <li key={g.quarter}>
              {g.quarter}: the three mileages add up to {showCount(g.parts)}. The filing gives {showCount(g.filed)} as its total, and that is shown.
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex max-w-2xl flex-col gap-4 text-base leading-relaxed text-foreground">
        <p>
          {COPY.source} {permit}
        </p>
        <p>{COPY.derived}</p>
        <p>{COPY.limits}</p>
      </div>

      {leftOut.length > 0 && (
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
          {COPY.leftOut} {leftOut.map((l) => `${l.quarter}: ${l.why}`).join("; ")}.
        </p>
      )}
    </section>
  );
}
