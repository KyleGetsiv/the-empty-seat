// Every point the disclosed rides chart plots, as a table.
// Spec: plans/lane-39-machine-readable.md (39b).

import { FiguresDisclosure, figuresHeadClass, figuresTableClass } from "@/components/ui/FiguresDisclosure";
import { WideTable } from "@/components/ui/WideTable";
import type { DisclosedChartPoint } from "@/components/charts/DisclosedRidesChart";

function fullDate(t: number): string {
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Who stated the figure, in the chart's own two kinds: the company's line,
// or a third party's dot that never joined it.
function statedBy(p: DisclosedChartPoint): string {
  if (p.company !== null) return p.statedBy ?? "Waymo";
  return `${p.statedBy ?? p.attribution} (third party, not confirmed by Waymo)`;
}

export function DisclosedRidesTable({ points }: { points: readonly DisclosedChartPoint[] }) {
  if (points.length === 0) return null;
  return (
    <FiguresDisclosure>
      <WideTable label="Waymo weekly rides, each public disclosure" hint="Scroll sideways to see all 4 columns." fitsFrom="md">
      <table className={figuresTableClass}>
        <caption className="sr-only">Waymo weekly rides, each public disclosure</caption>
        <thead>
          <tr className={figuresHeadClass}>
            <th scope="col" className="py-2 pr-4 font-normal">As of</th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">Rides per week</th>
            <th scope="col" className="py-2 pr-4 font-normal">Stated by</th>
            <th scope="col" className="py-2 font-normal">Source</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => {
            const value = p.company ?? p.thirdParty;
            return (
              <tr key={`${p.t}-${p.attribution}-${value}`} className="border-b border-border align-top">
                <th scope="row" className="whitespace-nowrap py-2 pr-4 font-normal text-foreground">{fullDate(p.t)}</th>
                <td className="py-2 pr-4 text-right tabular-nums text-foreground">{value === null ? "" : value.toLocaleString("en-US")}</td>
                <td className="py-2 pr-4 text-foreground">{statedBy(p)}</td>
                <td className="py-2 text-foreground">
                  {p.sourceUrl ? (
                    <a href={p.sourceUrl} target="_blank" className="underline decoration-border underline-offset-2 hover:text-accent" rel="noopener noreferrer">
                      {p.sourcePublisher ?? "source"}
                    </a>
                  ) : (
                    <span className="text-muted">source not on file</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </WideTable>
    </FiguresDisclosure>
  );
}
