// Waymo's paid rides per vehicle per day, on the financials page. The second
// model on the site: one company statement divided by another.
// Spec: plans/lane-50-utilization.md (50b).
//
// Laid out like the revenue build's statement: a column for each date a fleet
// size was stated, oldest first, a row for each line. A disclosed figure is a
// link to its source; a model value sits on a line or under a mark that says
// "model" and is never bold.

import { OpenAtEnd } from "@/components/ui/OpenAtEnd";
import { WideTable } from "@/components/ui/WideTable";
import { PAGE_COPY } from "@/lib/page-copy";
import { notUsedLine, shortDay } from "@/lib/waymo-revenue";
import { showPace, showRidesPerVehicle, utilizationTakeaway, type ExcludedFleet, type UnpairedFleet, type UtilizationPoint } from "@/lib/waymo-utilization";

interface Props {
  points: readonly UtilizationPoint[];
  unpaired: readonly UnpairedFleet[];
  excluded: readonly ExcludedFleet[];
}

const COPY = PAGE_COPY.waymoUtilization;
const stub = "w-32 min-w-32 max-w-32 py-2 pr-2 text-left font-normal text-foreground sm:w-56 sm:min-w-56 sm:max-w-56";
const num = "min-w-[5.5rem] px-2 py-2 text-right text-foreground sm:px-3";
const line = "border-b border-border";
const total = "border-b-4 border-double border-t border-foreground";
const tag = "block text-[10px] leading-4 text-muted";
const small = "block text-[11px] leading-4 text-muted";
const link = "underline decoration-border underline-offset-2 hover:text-accent";

const count = (n: number): string => Math.round(n).toLocaleString("en-US");
const stated = (n: number, floor: boolean): string => `${count(n)}${floor ? "+" : ""}`;

export function Utilization({ points, unpaired, excluded }: Props) {
  const modelled = points.filter((p) => p.basis.kind === "line");
  const notUsed = excluded.length + unpaired.length;
  return (
    <section className="mt-16" aria-labelledby="rides-per-vehicle">
      <h2 id="rides-per-vehicle" className="font-serif text-2xl text-foreground">
        {COPY.heading}
      </h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-foreground">{utilizationTakeaway(points)}</p>

      {points.length > 0 && (
        <>
          <OpenAtEnd>
          <WideTable className="mt-6" label="Waymo paid rides per vehicle per day, a column for each date a fleet size was stated" hint={COPY.scrollHint} fitsFrom="md">
            <table className="w-max border-separate border-spacing-0 text-sm tabular-nums">
              <caption className="sr-only">
                Waymo paid rides per vehicle per day. Each column is a date on which Waymo stated a fleet size, oldest first. The rows are the fleet as stated, the paid rides a week set against it, and the model value worked out
                from the two.
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={`${stub} border-b border-foreground`}>
                    <span className="sr-only">Line</span>
                  </th>
                  {points.map((p, i) => (
                    <th key={`${p.fleet.asOf}-${i}`} scope="col" className={`${num} whitespace-nowrap border-b border-foreground align-bottom font-normal`}>
                      {shortDay(p.fleet.asOf)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className={`${stub} ${line} align-top`}>
                    Vehicles <span className={tag}>disclosed</span>
                  </th>
                  {points.map((p, i) => (
                    <td key={`${p.fleet.asOf}-${i}`} className={`${num} ${line} align-top`}>
                      <a href={p.fleet.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                        {stated(p.fleet.vehicles, p.fleet.floor)}
                      </a>
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className={`${stub} ${line} align-top`}>
                    Paid rides a week <span className={tag}>disclosed, or model where marked</span>
                  </th>
                  {points.map((p, i) => (
                    <td key={`${p.fleet.asOf}-${i}`} className={`${num} ${line} align-top`}>
                      {p.basis.kind === "stated" ? (
                        <a href={p.basis.count.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                          {stated(p.weeklyRides, p.basis.count.floor === true)}
                        </a>
                      ) : (
                        <>
                          {showPace(p.weeklyRides)}
                          <span className={small}>model</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className={`${stub} ${total}`}>
                    Rides per vehicle per day <span className={tag}>model</span>
                  </th>
                  {points.map((p, i) => (
                    <td key={`${p.fleet.asOf}-${i}`} className={`${num} ${total}`}>
                      {showRidesPerVehicle(p.ridesPerVehiclePerDay)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </WideTable>
          </OpenAtEnd>

          {modelled.length > 0 && (
            <ul className="mt-3 flex max-w-2xl flex-col gap-1 text-xs leading-relaxed text-muted">
              {modelled.map((p, i) =>
                p.basis.kind === "line" ? (
                  <li key={`${p.fleet.asOf}-${i}`}>
                    {shortDay(p.fleet.asOf)}: no ride count was stated that day. The pace is on the straight line from{" "}
                    <a href={p.basis.before.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                      {count(p.basis.before.weeklyRides)} on {shortDay(p.basis.before.asOf)}
                    </a>{" "}
                    to{" "}
                    <a href={p.basis.after.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                      {count(p.basis.after.weeklyRides)} on {shortDay(p.basis.after.asOf)}
                    </a>
                    .
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </>
      )}

      <div className="mt-6 flex max-w-2xl flex-col gap-4 text-base leading-relaxed text-foreground">
        <p>{COPY.method}</p>
        <p>{COPY.fleet}</p>
        <p>{COPY.floors}</p>
        <p>{COPY.others}</p>
      </div>

      {notUsed > 0 && (
        <div className="mt-8 max-w-2xl">
          <h3 className="font-serif text-xl text-foreground">Fleet sizes not used</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted">{COPY.notUsed}</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-foreground">
            {excluded.map((d, i) => {
              const line = notUsedLine({ ...d, value: d.vehicles }, "fleet size", "vehicles");
              return (
                <li key={`x-${d.asOf}-${i}`}>
                  {line.text}
                  {line.link && d.sourceUrl && (
                    <>
                      {" "}
                      (
                      <a href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                        source
                      </a>
                      )
                    </>
                  )}
                  .
                </li>
              );
            })}
            {unpaired.map((u, i) => (
              <li key={`u-${u.fleet.asOf}-${i}`}>
                {stated(u.fleet.vehicles, u.fleet.floor)} vehicles, {shortDay(u.fleet.asOf)}: {u.why} (
                <a href={u.fleet.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                  source
                </a>
                ).
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
