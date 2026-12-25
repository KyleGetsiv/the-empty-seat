// Fleet comparison. Spec: plans/lane-13-fleet-comparison.md.
// Takes built rows, so it renders the same from a fixture as from the database.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { FLEET_STALE_DAYS, FLEET_TIER_LABEL, fleetSummary, type FleetFigure, type FleetRow } from "@/lib/fleet-page";

const linkClass = "underline underline-offset-2 hover:text-accent";

function Source({ f }: { f: FleetFigure }) {
  return (
    <a href={f.sourceUrl} className={linkClass} target="_blank" rel="noreferrer">
      source
    </a>
  );
}

export function FleetView({ rows }: { rows: FleetRow[] }) {
  return (
    <Container className="py-16">
      <Heading level={1}>Fleet size, as each operator states it</Heading>
      {/* TODO: user to replace with final copy */}
      <p className="mt-4 max-w-2xl text-base text-muted">
        One number per operator hides how differently the companies count. Some state vehicles in service, some
        vehicles built, some every automated vehicle they run and some robotaxis alone. This page shows the figure
        the scoreboard uses for each operator and, beneath it, every fleet figure on file with its date, its source
        and the kind of evidence it is.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        {fleetSummary(rows)} Regulator registrations are not shown yet: the figures here are what companies and the
        press have said, and they are ordered only among figures of the same kind.
      </p>

      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wider text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Operator</th>
              <th scope="col" className="py-2 pr-4 font-medium">Fleet</th>
              <th scope="col" className="py-2 pr-4 font-medium">As of</th>
              <th scope="col" className="py-2 pr-4 font-medium">Evidence</th>
              <th scope="col" className="py-2 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug} className="border-b border-border align-top">
                <th scope="row" className="py-3 pr-4 font-normal">
                  <Link href={`/operators/${r.slug}`} className={`font-serif text-lg text-foreground ${linkClass}`}>
                    {r.name}
                  </Link>
                </th>
                {r.headline ? (
                  <>
                    <td className="py-3 pr-4 font-serif text-lg text-foreground">
                      {r.headline.value.toLocaleString("en-US")}
                      {r.headline.scope && <span className="block text-xs text-muted">Scope: {r.headline.scope}</span>}
                    </td>
                    <td className="py-3 pr-4 text-muted">
                      {r.headline.asOf}
                      {r.stale && <span className="block text-xs">No newer figure in over {FLEET_STALE_DAYS} days</span>}
                    </td>
                    <td className="py-3 pr-4 text-muted">
                      {FLEET_TIER_LABEL[r.headline.tier]}
                      {!r.ranked && <span className="block text-xs">Not ranked against company figures</span>}
                    </td>
                    <td className="py-3"><Source f={r.headline} /></td>
                  </>
                ) : (
                  <td colSpan={4} className="py-3 text-muted">Not disclosed</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="mt-14" aria-labelledby="fleet-history">
        <h2 id="fleet-history" className="font-serif text-2xl text-foreground">Every fleet figure on file</h2>
        {rows.map((r) => (
          <div key={r.slug} className="mt-8">
            <h3 className="font-serif text-xl text-foreground">{r.name}</h3>
            {/* The note on the scoreboard's figure, unless the list below already carries it. */}
            {r.headline?.note && !r.history.some((f) => f.note === r.headline!.note) && (
              <p className="mt-1 max-w-2xl text-sm text-muted">{r.headline.note}</p>
            )}
            {r.history.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                {r.headline ? "No dated fleet figure beyond the one above is on file." : "No fleet figure on file."}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
                {r.history.map((f, i) => (
                  <li key={`${f.asOf}-${f.value}-${i}`} className="py-3">
                    <p className="text-foreground">
                      <span className="font-serif text-base">{f.value.toLocaleString("en-US")}</span>{" "}
                      <span className="text-muted">
                        as of {f.asOf}, {FLEET_TIER_LABEL[f.tier]}
                        {f.scope ? `, scope: ${f.scope}` : ""}. <Source f={f} />
                      </span>
                    </p>
                    {f.note && <p className="mt-1 max-w-2xl text-xs text-muted">{f.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </section>
    </Container>
  );
}
