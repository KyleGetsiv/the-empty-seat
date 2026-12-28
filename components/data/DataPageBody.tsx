// The /data page. Takes what the files hold, so it renders the same from a
// fixture as from the database. Spec: plans/lane-38-data-download.md.

import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { CopyButton } from "@/components/ui/CopyButton";
import { WideTable } from "@/components/ui/WideTable";
import { formatDate } from "@/components/scoreboard/Scoreboard";
import { CSV_COLUMNS, LICENSE, type ExportRow } from "@/lib/data-export";

const linkClass = "underline underline-offset-2 hover:text-accent";

// What each column means, in the order the files hold them.
export const FIELD_NOTES: Record<keyof ExportRow, string> = {
  operator: "The robotaxi program, as named on the scoreboard.",
  operator_slug: "A stable short name for the program. Use it to join files.",
  measure: "One of fleet_size, cities_live, driverless_miles, paid_rides.",
  measure_label: "The measure as the scoreboard labels it. The miles row holds each operator's own definition of autonomous miles.",
  status: "figure, not disclosed, withheld, partial or authorized. See below.",
  value: "The number. Empty unless status is figure, partial or authorized. An empty value is never zero.",
  bound: "exact, floor (the source said \"more than\") or approximate (the source rounded).",
  unit: "What the number counts.",
  scope: "What the number covers, when that is narrower than the whole measure.",
  supervision: "On the miles row, how the program is supervised when it does not run fully driverless.",
  date: "The date beside the figure, as YYYY-MM-DD.",
  date_meaning: "\"as of\": the date the figure describes. \"recorded\": the day it was entered here, which can be later than the disclosure.",
  source_tier: "Who stated the figure: company, regulator, press or community.",
  source_url: "The source document.",
  source_title: "The source's title.",
  source_publisher: "Who published the source.",
  note: "The reviewed caveat on the figure, in full.",
  older_than_100_days: "true when the date is more than 100 days before the file was made.",
  leads_row: "true for the highest figure on a measure. Community figures never lead.",
};

export function DataPageBody({
  rows,
  range,
  citation,
  generatedAt,
}: {
  rows: readonly ExportRow[];
  range: { oldest: string; newest: string } | null;
  citation: string;
  generatedAt: string;
}) {
  const figures = rows.filter((r) => r.status === "figure").length;
  const blanks = rows.filter((r) => r.status === "not disclosed").length;
  const operators = new Set(rows.map((r) => r.operator_slug)).size;
  return (
    <Container className="py-16">
      <Heading level={1}>Data</Heading>
      {/* TODO: user to replace with final copy */}
      <p className="mt-4 max-w-2xl text-base text-muted">
        The scoreboard as files. Every figure on the homepage is here with its date, who stated it, a link to the
        source and the reviewed note. The files are free to use with credit.
      </p>

      <section className="mt-12 max-w-2xl">
        <Heading level={3}>The files</Heading>
        <ul className="mt-4 flex flex-col gap-3 text-base text-foreground">
          <li>
            <a href="/data/scoreboard.csv" className={linkClass} download>
              scoreboard.csv
            </a>
            <span className="text-muted">: one row per operator per measure. Opens in any spreadsheet.</span>
          </li>
          <li>
            <a href="/data/scoreboard.json" className={linkClass}>
              scoreboard.json
            </a>
            <span className="text-muted">: the same rows, with the license, the measures and the reading rules in one document.</span>
          </li>
        </ul>
        <p className="mt-4 text-sm text-muted">
          {operators} operators, {figures} figures and {blanks} cells marked not disclosed.
          {range && ` Figures are dated between ${formatDate(range.oldest)} and ${formatDate(range.newest)}.`} The files are
          rebuilt from the same reviewed data as the homepage, within the hour. This page was built on{" "}
          {formatDate(generatedAt.slice(0, 10))}.
        </p>
      </section>

      <section className="mt-12 max-w-2xl">
        <Heading level={3}>How to read a row</Heading>
        <ul className="mt-4 flex list-disc flex-col gap-2 pl-5 text-base text-foreground">
          <li>
            <strong>figure</strong>: a number is shown on the scoreboard. Read its tier and its note before using it.
          </li>
          <li>
            <strong>not disclosed</strong>: nothing is on file. The value is empty. It is not zero.
          </li>
          <li>
            <strong>withheld</strong>: a number is on file without a source, so it is not shown here or on the scoreboard.
          </li>
          <li>
            <strong>partial</strong>: a number that covers only part of the measure, such as one city. It sits under a
            not disclosed row and does not stand for the whole.
          </li>
          <li>
            <strong>authorized</strong>: a state regulator&apos;s count of vehicles a company has authorized, today from
            the Texas Department of Motor Vehicles. It is not the number in service and it is not a fleet size. It sits
            after an operator&apos;s fleet row and never ranks.
          </li>
        </ul>
        <p className="mt-4 text-sm text-muted">
          There is no blended score in the files, as there is none on the site. The measures are each operator&apos;s own
          definitions and are not like for like. The{" "}
          <a href="/methodology" className={linkClass}>
            methodology
          </a>{" "}
          says how each figure is chosen.
        </p>
      </section>

      <section className="mt-12">
        <Heading level={3}>Columns</Heading>
        <WideTable label="Columns in the data files" hint="Scroll sideways to read the whole table." fitsFrom="md" className="mt-4 max-w-3xl">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted">
                <th scope="col" className="py-2 pr-6 font-normal">
                  Column
                </th>
                <th scope="col" className="py-2 font-normal">
                  What it holds
                </th>
              </tr>
            </thead>
            <tbody>
              {CSV_COLUMNS.map((c) => (
                <tr key={c} className="border-b border-border align-top">
                  <th scope="row" className="whitespace-nowrap py-2 pr-6 font-mono text-xs font-normal text-foreground">
                    {c}
                  </th>
                  <td className="py-2 text-foreground">{FIELD_NOTES[c]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </WideTable>
      </section>

      <section className="mt-12 max-w-2xl">
        <Heading level={3}>License</Heading>
        <p className="mt-4 text-base text-foreground">
          The dataset is released under{" "}
          <a href={LICENSE.url} className={linkClass} rel="license noopener noreferrer">
            {LICENSE.name}
          </a>
          . You may copy, share and adapt it, including commercially, if you credit The Empty Seat and link to this page.
        </p>
        <p className="mt-3 text-sm text-muted">{LICENSE.scope}</p>
      </section>

      <section className="mt-12 max-w-2xl">
        <Heading level={3}>Cite this</Heading>
        <p className="mt-4 rounded border border-border bg-surface p-4 text-sm text-foreground" data-citation>
          {citation}
        </p>
        <div className="mt-3 flex items-center gap-4">
          <CopyButton text={citation} label="Copy citation" />
          <span className="text-sm text-muted">Add the date you retrieved it.</span>
        </div>
      </section>
    </Container>
  );
}
