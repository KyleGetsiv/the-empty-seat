// Fleet comparison. Spec: plans/lane-13-fleet-comparison.md.
// Takes built rows, so it renders the same from a fixture as from the database.

import Link from "next/link";
import { TexasAuthorizedMatrix } from "@/components/regulators/TexasAuthorized";
import type { TexasMatrix } from "@/lib/texas-authorized";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Tooltip } from "@/components/ui/Tooltip";
import { WideTable } from "@/components/ui/WideTable";
import { TIER_LABEL, formatBounded, formatDate } from "@/components/scoreboard/Scoreboard";
import { FLEET_STALE_DAYS, FLEET_TIER_LABEL, fleetCounts, type FleetFigure, type FleetRow } from "@/lib/fleet-page";
import { PAGE_COPY } from "@/lib/page-copy";
import { fleetTakeaway, type FleetLead } from "@/lib/takeaways";
import { AS_OF_DATE_LABEL, RECORDED_DATE_LABEL } from "@/lib/scoreboard-copy";

const hint = "cursor-help border-b border-dotted border-muted";
const FLEET_EXPLAIN =
  "The number of vehicles the source gives for the operator's robotaxi fleet. Operators count differently: vehicles in service, vehicles built, or every automated vehicle they run. The scope and note beside each figure say which.";
const UNRANKED_EXPLAIN =
  "Press and community figures are not confirmed in a company or regulator document, so they are listed after the confirmed figures and never ordered against them.";
const SCOPE_EXPLAIN = "The part of the operator's fleet this figure covers, when the source gives less than the worldwide total.";

function Tier({ f }: { f: FleetFigure }) {
  return (
    <Tooltip content={TIER_LABEL[f.tier].explain}>
      <span className={hint}>{FLEET_TIER_LABEL[f.tier]}</span>
    </Tooltip>
  );
}

// "as of" only when the date is the figure's own; otherwise "recorded".
function DateOf({ f }: { f: FleetFigure }) {
  const label = f.dated ? AS_OF_DATE_LABEL : RECORDED_DATE_LABEL;
  return (
    <Tooltip content={label.explain}>
      <span className={hint}>
        {label.prefix} {formatDate(f.asOf)}
      </span>
    </Tooltip>
  );
}

const linkClass = "underline underline-offset-2 hover:text-accent";

function Source({ f }: { f: FleetFigure }) {
  return (
    <a href={f.sourceUrl} className={linkClass} target="_blank" rel="noopener noreferrer">
      source
    </a>
  );
}

// The largest fleet figure a company or a regulator stands behind, worded as
// the scoreboard words it ("7,000+" for a floor).
export function fleetLead(rows: readonly FleetRow[]): FleetLead | null {
  const ranked = rows.filter((r) => r.ranked && r.headline !== null);
  if (ranked.length === 0) return null;
  const top = ranked.reduce((a, b) => (b.headline!.value > a.headline!.value ? b : a));
  const f = top.headline!;
  return { name: top.name, value: f.value, shown: formatBounded(f.value, f.note), dated: `${f.dated ? AS_OF_DATE_LABEL.prefix : RECORDED_DATE_LABEL.prefix} ${formatDate(f.asOf)}`, source: f.tier === "regulatory" ? "regulator" : "company" };
}

export function FleetView({ rows, texas = null }: { rows: FleetRow[]; texas?: TexasMatrix | null }) {
  return (
    <Container className="py-16">
      <Heading level={1}>{PAGE_COPY.fleet.heading}</Heading>
      {/* The first sentences are computed from the rows below (plans/voice.md). */}
      <p className="mt-4 max-w-2xl text-base text-foreground">{fleetTakeaway(fleetLead(rows), fleetCounts(rows))}</p>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">{PAGE_COPY.fleet.read}</p>
      <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted">
        {PAGE_COPY.fleet.order} A regulator&apos;s count of vehicles authorized in Texas is shown separately{" "}
        <a href="#texas-compare" className="underline underline-offset-2 hover:text-accent">
          at the foot of this page
        </a>
        : it is not a fleet size and is not part of this table.
      </p>

      <WideTable className="mt-10" label="Fleet size by operator" hint="Scroll sideways to see all 5 columns." fitsFrom="md">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wider text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Operator</th>
              <th scope="col" className="py-2 pr-4 font-medium">
                <Tooltip content={FLEET_EXPLAIN}>
                  <span className={hint}>Fleet</span>
                </Tooltip>
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">Date</th>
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
                      {r.headline.scope && (
                        <span className="block text-xs text-muted">
                          <Tooltip content={SCOPE_EXPLAIN}>
                            <span className={hint}>Scope</span>
                          </Tooltip>
                          : {r.headline.scope}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-muted">
                      <DateOf f={r.headline} />
                      {r.stale && (
                        <span className="block text-xs">
                          {r.headline.dated ? (
                            <Tooltip content={`No newer figure from this operator has been found and reviewed. This is the latest disclosure on file, and it is more than ${FLEET_STALE_DAYS} days old.`}>
                              <span className={hint}>No disclosure since</span>
                            </Tooltip>
                          ) : (
                            <Tooltip content={`This figure was recorded more than ${FLEET_STALE_DAYS} days ago, and the disclosure behind it may be older still. The operator may have disclosed a newer one that has not been reviewed and entered yet.`}>
                              <span className={hint}>May be out of date</span>
                            </Tooltip>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-muted">
                      <Tier f={r.headline} />
                      {!r.ranked && (
                        <span className="block text-xs">
                          <Tooltip content={UNRANKED_EXPLAIN}>
                            <span className={hint}>Not ranked against company figures</span>
                          </Tooltip>
                        </span>
                      )}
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
      </WideTable>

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
                        <DateOf f={f} />, <Tier f={f} />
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

      <TexasAuthorizedMatrix matrix={texas} />
    </Container>
  );
}
