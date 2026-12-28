// Every quarter the quarterly trips chart plots, as a table.
// Spec: plans/lane-39-machine-readable.md (39b).

import { FiguresDisclosure, figuresHeadClass, figuresTableClass } from "@/components/ui/FiguresDisclosure";
import { WideTable } from "@/components/ui/WideTable";
import type { ChartDataPoint } from "@/components/operations/QuarterlyTripsChart";

export function QuarterlyTripsTable({ data }: { data: readonly ChartDataPoint[] }) {
  if (data.length === 0) return null;
  return (
    <FiguresDisclosure>
      <WideTable label="Waymo trips in California by quarter" hint="Scroll sideways to see all 3 columns." fitsFrom="md">
      <table className={figuresTableClass}>
        <caption className="sr-only">Waymo trips in California by quarter, from California Public Utilities Commission filings</caption>
        <thead>
          <tr className={figuresHeadClass}>
            <th scope="col" className="py-2 pr-4 font-normal">Quarter</th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">Trips, California</th>
            <th scope="col" className="py-2 text-right font-normal">Change on the quarter before</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label} className="border-b border-border">
              <th scope="row" className="whitespace-nowrap py-2 pr-4 font-normal text-foreground">{d.label}</th>
              <td className="py-2 pr-4 text-right tabular-nums text-foreground">{Math.round(d.trips).toLocaleString("en-US")}</td>
              <td className="py-2 text-right tabular-nums text-foreground">
                {d.qoqGrowth === null ? <span className="text-muted">first quarter on file</span> : `${d.qoqGrowth >= 0 ? "+" : "-"}${Math.abs(d.qoqGrowth).toFixed(1)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </WideTable>
      <p className="mt-3 text-xs text-muted">Quarterly totals from California Public Utilities Commission filings, as the chart plots them. Links to each quarter&apos;s filing are not on file for this series yet.</p>
    </FiguresDisclosure>
  );
}
