// Every point the regulator comparison chart plots, as a table: one row per
// quarter, one column per program. Spec: plans/lane-39-machine-readable.md (39b).

import { FiguresDisclosure, figuresHeadClass, figuresTableClass } from "@/components/ui/FiguresDisclosure";
import { WideTable } from "@/components/ui/WideTable";
import type { CpucComparisonSeries } from "@/lib/landscape-types";

export function CpucComparisonTable({ series }: { series: readonly CpucComparisonSeries[] }) {
  if (series.length === 0) return null;
  const quarters = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.period_start)))).sort();
  const label = (ps: string) => series.flatMap((s) => s.points).find((p) => p.period_start === ps)?.quarter ?? ps;
  return (
    <FiguresDisclosure>
      <WideTable label="Trips per quarter in California by program" hint="Scroll sideways to see every program." fitsFrom="md">
      <table className={figuresTableClass}>
        <caption className="sr-only">Trips per quarter in California by program, from California Public Utilities Commission quarterly data reports</caption>
        <thead>
          <tr className={figuresHeadClass}>
            <th scope="col" className="py-2 pr-4 font-normal">Quarter</th>
            {series.map((s) => (
              <th key={s.key} scope="col" className="py-2 pr-4 text-right font-normal">
                {s.label} ({s.tier} tier)
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {quarters.map((ps) => (
            <tr key={ps} className="border-b border-border">
              <th scope="row" className="whitespace-nowrap py-2 pr-4 font-normal text-foreground">{label(ps)}</th>
              {series.map((s) => {
                const point = s.points.find((p) => p.period_start === ps);
                return (
                  <td key={s.key} className="py-2 pr-4 text-right tabular-nums text-foreground">
                    {!point ? (
                      <span className="text-muted">no filing</span>
                    ) : point.source_url ? (
                      <a href={point.source_url} target="_blank" className="underline decoration-border underline-offset-2 hover:text-accent" rel="noopener noreferrer">
                        {point.trips.toLocaleString("en-US")}
                      </a>
                    ) : (
                      point.trips.toLocaleString("en-US")
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      </WideTable>
      <p className="mt-3 text-xs text-muted">Trips per quarter, California only. A linked figure opens the filing it was read from. A figure with no link has no filing link on file yet.</p>
    </FiguresDisclosure>
  );
}
