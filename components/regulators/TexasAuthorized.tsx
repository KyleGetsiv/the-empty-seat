// The Texas DMV's count of authorized vehicles, as a page shows it.
// Spec: plans/lane-36-texas-dmv.md (part 36b).
//
// Three forms of one fact: the line under an empty scoreboard cell, one
// operator's reports, and the comparison across companies. Each says
// "authorized" and none calls the number a fleet.

import { formatMonthYear } from "@/components/scoreboard/Scoreboard";
import { Tooltip } from "@/components/ui/Tooltip";
import { WideTable } from "@/components/ui/WideTable";
import { TX_EXPLAIN, TX_SHORT, changeText, type TexasMatrix, type TexasPoint } from "@/lib/texas-authorized";

const link = "underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent";

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Under "Not disclosed" in a scoreboard cell. Never the cell's figure: not
// ranked, not bold, not counted.
export function TexasAuthorizedLine({ point }: { point: TexasPoint }) {
  return (
    <span className="flex flex-col gap-0.5 text-xs text-muted">
      <Tooltip
        content={
          <span className="flex flex-col gap-1.5">
            <span>{TX_EXPLAIN}</span>
            <span>It is not ranked and does not count as a disclosed fleet size.</span>
            <span>Report data as of {shortDate(point.asOf)}.</span>
          </span>
        }
      >
        <span className="cursor-help text-foreground">{point.value.toLocaleString("en-US")} authorized in Texas</span>
      </Tooltip>
      <span className="flex flex-wrap items-baseline gap-x-1">
        <a href={point.sourceUrl} target="_blank" className={`whitespace-nowrap ${link}`} rel="noopener noreferrer">
          {formatMonthYear(point.asOf)}
        </a>
        <span>· regulator</span>
      </span>
    </span>
  );
}

// One operator's reports, newest first. Renders nothing when there are none.
export function TexasAuthorizedSeries({ name, series }: { name: string; series: readonly TexasPoint[] }) {
  if (series.length === 0) return null;
  return (
    <section aria-labelledby="texas-heading">
      <h2 id="texas-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
        Authorized in Texas
      </h2>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">{TX_EXPLAIN}</p>
      <WideTable label={`Vehicles ${name} has authorized in Texas, by report`} hint="Scroll sideways to see all 3 columns." fitsFrom="md" className="mt-4">
        <table className="w-full max-w-xl border-collapse text-left text-sm">
          <caption className="sr-only">Vehicles {name} has authorized in Texas, by Texas DMV report</caption>
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="py-2 pr-4 font-normal">Report, data as of</th>
              <th scope="col" className="py-2 pr-4 text-right font-normal">Vehicles authorized</th>
              <th scope="col" className="py-2 text-right font-normal">Change on the report before</th>
            </tr>
          </thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.asOf} className="border-b border-border">
                <th scope="row" className="whitespace-nowrap py-2 pr-4 font-normal">
                  <a href={p.sourceUrl} target="_blank" className={link} rel="noopener noreferrer">
                    {shortDate(p.asOf)}
                  </a>
                </th>
                <td className="py-2 pr-4 text-right tabular-nums text-foreground">{p.value.toLocaleString("en-US")}</td>
                <td className="py-2 text-right tabular-nums text-muted">{changeText(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>
      <p className="mt-3 text-xs text-muted">Source: Texas Department of Motor Vehicles, Company and Vehicle Summary Report. Each date links to that report.</p>
    </section>
  );
}

// Every company with a count on file, across the newest reports.
export function TexasAuthorizedMatrix({ matrix }: { matrix: TexasMatrix | null }) {
  if (!matrix || matrix.companies.length === 0) return null;
  const columns = matrix.dates.length + 1;
  return (
    <section className="mt-14" aria-labelledby="texas-compare">
      <h2 id="texas-compare" className="font-serif text-2xl text-foreground">
        Authorized in Texas, by company
      </h2>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">{TX_EXPLAIN}</p>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
        These counts are not part of the table above and are not ranked. Texas publishes them for every operator in its
        program about every two weeks. Few other numbers are reported the same way for each company.
      </p>
      <WideTable label="Vehicles authorized in Texas by company and report" hint={`Scroll sideways to see all ${columns} columns.`} fitsFrom="lg" className="mt-4">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Vehicles authorized in Texas, by company, for the newest Texas DMV reports</caption>
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="py-2 pr-4 font-normal">Company</th>
              {matrix.dates.map((d) => (
                <th key={d.asOf} scope="col" className="whitespace-nowrap py-2 pl-4 text-right font-normal normal-case tracking-normal">
                  <a href={d.sourceUrl} target="_blank" className={link} rel="noopener noreferrer">
                    {shortDate(d.asOf)}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.companies.map((c) => (
              <tr key={c.name} className="border-b border-border">
                <th scope="row" className="whitespace-nowrap py-2 pr-4 font-normal text-foreground">{c.name}</th>
                {c.values.map((v, i) => (
                  <td key={matrix.dates[i].asOf} className="py-2 pl-4 text-right tabular-nums text-foreground">
                    {v === null ? (
                      <span className="text-muted">not listed</span>
                    ) : (
                      // Every number links to the report it came from, here as everywhere on the site.
                      <a href={matrix.dates[i].sourceUrl} target="_blank" className={link} rel="noopener noreferrer">
                        {v.toLocaleString("en-US")}
                      </a>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>
      <p className="mt-3 max-w-2xl text-xs text-muted">
        {TX_SHORT} Source: Texas Department of Motor Vehicles, Company and Vehicle Summary Report. Each date and
        each number links to its report. &quot;Not listed&quot; means the company was not in that report, not that its count was zero.
        {matrix.olderReports > 0 ? ` ${matrix.olderReports} older ${matrix.olderReports === 1 ? "report is" : "reports are"} on file and shown on each operator's page.` : ""}{" "}
        Trucking companies in the same reports are not tracked here.
      </p>
    </section>
  );
}
