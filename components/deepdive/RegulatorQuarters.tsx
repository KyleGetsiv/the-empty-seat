// A program's quarterly filings with the California Public Utilities
// Commission: the chart the landscape page draws, and the same quarters as
// a table. Regulator data only. Spec: plans/lane-34-deep-dives.md.

import { CpucComparisonChart } from "@/components/landscape/CpucComparisonChart";
import { WideTable } from "@/components/ui/WideTable";
import type { CpucComparisonSeries } from "@/lib/landscape-types";
import type { RegulatorQuarter } from "@/lib/deep-dives";

export function RegulatorQuarters({
  name,
  series,
  rows,
  withheld = 0,
  note,
}: {
  name: string;
  series: CpucComparisonSeries[];
  rows: readonly RegulatorQuarter[];
  // Quarters on file that have no link to their filing, and so are not listed.
  withheld?: number;
  // One paragraph on what the filings are and are not.
  note: string;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="regulator-heading">
      <h2 id="regulator-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
        What it has filed with a regulator
      </h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-foreground">{note}</p>
      <div className="mt-8">
        <CpucComparisonChart series={series} />
      </div>
      <WideTable className="mt-10" label={`${name}: quarterly filings with the California Public Utilities Commission`} hint="Scroll sideways to see all 3 columns." fitsFrom="md">
        <table className="w-full min-w-[24rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="py-2 pr-4 font-normal">Quarter</th>
              <th scope="col" className="py-2 pr-4 text-right font-normal">Trips</th>
              <th scope="col" className="py-2 text-right font-normal">Miles</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.quarter} className="border-b border-border">
                <th scope="row" className="py-2 pr-4 font-normal text-foreground">
                  <a href={r.sourceUrl} target="_blank" className="underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent" rel="noopener noreferrer">
                    {r.quarter}
                  </a>
                </th>
                <td className="py-2 pr-4 text-right tabular-nums text-foreground">{r.trips.toLocaleString("en-US")}</td>
                <td className="py-2 text-right tabular-nums text-foreground">{r.miles === null ? <span className="text-muted">not filed</span> : Math.round(r.miles).toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>
      <p className="mt-3 text-xs text-muted">
        California only. Each quarter links to the filing it was read from, a quarterly data report to the California Public Utilities Commission.
        {withheld > 0 && ` ${withheld} more ${withheld === 1 ? "quarter is" : "quarters are"} on file without a link to the filing and ${withheld === 1 ? "is" : "are"} not listed.`}
      </p>
    </section>
  );
}
