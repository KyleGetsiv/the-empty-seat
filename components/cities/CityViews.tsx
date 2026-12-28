// City index and city page. Spec: plans/lane-9-city-pages.md.
// Views take built data, so they render the same from a fixture as from the
// database.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Tooltip } from "@/components/ui/Tooltip";
import { WideTable } from "@/components/ui/WideTable";
import { cityDateLine } from "@/lib/operators";
import { PAGE_COPY } from "@/lib/page-copy";
import { citiesTakeaway } from "@/lib/takeaways";
import { citySummary, sourceLine, unsourcedLine, unsourcedNote, type CityPage } from "@/lib/city-pages";

const linkClass = "underline underline-offset-2 hover:text-accent";

// Where a reader can see each operator's map (AGENTS.md: never build live maps,
// link out). A link with credit only: nothing of the tracker's is ingested.
export const OUTSIDE_MAP = { name: "Robotaxi Tracker", url: "https://robotaxitracker.com/map" } as const;

const HUMAN_DRIVER_EXPLAIN =
  "A person is in the driver's seat of every car of this service in this city. Riders can book it, but it is not a driverless service, so it is not counted among the operators carrying riders driverless here.";

export function CityIndexView({ top, rest }: { top: CityPage[]; rest: CityPage[] }) {
  const all = [...top, ...rest];
  const operators = new Set(all.flatMap((c) => c.operators.map((o) => o.name))).size;
  const unsourced = all.reduce((n, c) => n + c.unsourced, 0);
  return (
    <Container className="py-16">
      <Heading level={1}>{PAGE_COPY.cities.heading}</Heading>
      {/* The first sentence is computed from the cities below (plans/voice.md). */}
      {all.length > 0 && <p className="mt-4 max-w-2xl text-base text-foreground">{citiesTakeaway(all)}</p>}
      <p className="mt-2 max-w-2xl text-base text-muted">
        {PAGE_COPY.cities.read} The record is uneven{unsourcedNote(unsourced)}, so a city can show fewer operators
        than are present.
      </p>
      {all.length === 0 ? (
        <p className="mt-10 font-serif text-2xl text-foreground">No cities are on record yet.</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted">
            On file: {all.length} {all.length === 1 ? "city" : "cities"}, {operators} {operators === 1 ? "operator" : "operators"}.
          </p>
          <ol className="mt-10 divide-y divide-border border-y border-border">
            {top.map((c) => (
              <li key={c.slug} className="py-5">
                <Link href={`/cities/${c.slug}`} className={`font-serif text-2xl text-foreground ${linkClass}`}>
                  {c.name}
                </Link>
                <p className="mt-1 text-sm text-muted">{citySummary(c)}</p>
              </li>
            ))}
          </ol>
          {rest.length > 0 && (
            <section className="mt-12" aria-labelledby="other-cities">
              <h2 id="other-cities" className="font-serif text-xl text-foreground">
                Other cities on record
              </h2>
              <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((c) => (
                  <li key={c.slug} className="flex items-baseline justify-between gap-4">
                    <span className="text-foreground">{c.name}</span>
                    <span className="text-xs text-muted">
                      {c.operators.length} on record, {c.operators.length - c.unsourced - c.reported} confirmed
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Container>
  );
}

export function CityPageView({ page }: { page: CityPage }) {
  const unsourced = page.unsourced;
  return (
    <Container className="py-16">
      <p className="text-sm text-muted">
        <Link href="/cities" className={linkClass}>
          Cities
        </Link>
      </p>
      <Heading level={1}>{page.name}</Heading>
      <p className="mt-4 max-w-2xl text-base text-foreground">{citySummary(page)}</p>
      <WideTable className="mt-10" label={`Operators in ${page.name}`} hint="Scroll sideways to see all 4 columns." fitsFrom="md">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="py-3 pr-6 font-normal">Operator</th>
              <th scope="col" className="py-3 pr-6 font-normal">Status</th>
              <th scope="col" className="py-3 pr-6 font-normal">Dates</th>
              <th scope="col" className="py-3 font-normal">Source for the status</th>
            </tr>
          </thead>
          <tbody>
            {page.operators.map((o) => (
              <tr key={o.name} className="border-b border-border align-top">
                <th scope="row" className="py-4 pr-6 font-normal text-foreground">
                  {o.href ? (
                    <Link href={o.href} className={linkClass}>
                      {o.name}
                    </Link>
                  ) : (
                    o.name
                  )}
                  {o.recordedAs && <span className="block text-xs text-muted">recorded as {o.recordedAs}</span>}
                </th>
                <td className="py-4 pr-6 text-foreground">
                  {o.statusExplain ? (
                    <Tooltip content={o.statusExplain}>
                      <span className="cursor-help border-b border-dotted border-muted">{o.statusLabel}</span>
                    </Tooltip>
                  ) : (
                    o.statusLabel
                  )}
                  {o.humanDriver && (
                    <span className="block text-xs text-muted">
                      <Tooltip content={HUMAN_DRIVER_EXPLAIN}>
                        <span className="cursor-help border-b border-dotted border-muted">Human driver on board</span>
                      </Tooltip>
                    </span>
                  )}
                </td>
                <td className="py-4 pr-6 text-muted">
                  {cityDateLine({ name: page.name, country: page.country, status: o.status, launch_date: o.launch_date, public_access_date: o.public_access_date })}
                </td>
                <td className="py-4 text-muted">
                  {o.source ? (
                    <a href={o.source.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                      {sourceLine(o)}
                    </a>
                  ) : (
                    <span className="rounded border border-dashed border-muted px-1.5 py-0.5 text-xs">{sourceLine(o)}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>
      {unsourced > 0 && (
        <p className="mt-6 max-w-2xl text-sm text-muted">
          {unsourcedLine(unsourced, page.operators.length)} An unsourced status is the site&apos;s own record and is not
          counted into any published figure.
        </p>
      )}
      {page.country === "US" && (
        <p className="mt-6 max-w-2xl text-sm text-muted">
          This page does not map where each operator runs within the city. For that, see the{" "}
          <a href={OUTSIDE_MAP.url} className="underline hover:text-foreground transition-colors" rel="noopener noreferrer" target="_blank">
            {OUTSIDE_MAP.name} service map
          </a>
          , a community tracker of US robotaxi services. Its counts and maps are its own and are not used for any figure here.
        </p>
      )}
    </Container>
  );
}
