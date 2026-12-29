// Estimated financials and unit economics, part of the Waymo deep dive
// (renamed by the owner on 2026-12-29 from "Waymo financials", when unit
// economics joined it; the address is unchanged). The revenue build, the
// first model on the site: disclosed weekly paid rides times an assumed
// fare. Then rides per vehicle, the second model, and California miles with
// and without a passenger, the regulator's record.
// Spec: plans/lane-43-maps-and-financials.md (43d).

import Link from "next/link";
import { MilesSplit } from "@/components/cpuc/MilesSplit";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { WideTable } from "@/components/ui/WideTable";
import { RevenueBuild } from "@/components/waymo/RevenueBuild";
import { OtherBets } from "@/components/waymo/OtherBets";
import { getEarningsTimeline } from "@/lib/earnings-public";
import { otherBetsRevenue } from "@/lib/other-bets";
import { Utilization } from "@/components/waymo/Utilization";
import { UnitEconomics } from "@/components/waymo/UnitEconomics";
import { getVehiclesForCompanySlug } from "@/lib/vehicles";
import { unitRides, unitVehicles } from "@/lib/waymo-unit-economics";
import { getWaymoCpucMiles } from "@/lib/cpuc-miles-data";
import { PAGE_COPY } from "@/lib/page-copy";
import { notUsedLine, shortDay } from "@/lib/waymo-revenue";
import { getWaymoRevenueBuild } from "@/lib/waymo-revenue-data";
import { getWaymoUtilization } from "@/lib/waymo-utilization-data";

export const revalidate = 3600;

export const metadata = {
  title: "Waymo: estimated financials and unit economics | The Empty Seat",
  description: PAGE_COPY.waymoFinancials.description,
};

const COPY = PAGE_COPY.waymoFinancials;
const link = "underline decoration-border underline-offset-2 hover:text-accent";
const head = "border-b border-border text-left text-xs uppercase tracking-wide text-muted";

export default async function WaymoFinancials() {
  const build = await getWaymoRevenueBuild();
  // The same ride counts the build stands on, so the two models cannot differ on them.
  const use = await getWaymoUtilization(build.used);
  const miles = await getWaymoCpucMiles();
  // Unit economics needs a vehicle cost on file and a rides-per-vehicle
  // figure. With either missing, the section and its link are left off.
  const unitCars = unitVehicles(await getVehiclesForCompanySlug("waymo"));
  const unitStart = unitRides(use.points);
  const showUnit = unitCars.length > 0 && unitStart !== null;
  // What Alphabet reports for the segment Waymo sits in: readings already on
  // the earnings pages, chosen by lib/other-bets.ts. Disclosed, not modelled.
  const otherBets = otherBetsRevenue(await getEarningsTimeline());
  return (
    <Container className="py-16">
      <p className="text-sm text-muted">
        <Link href="/deep-dives" className={link}>
          Deep dives
        </Link>{" "}
        ·{" "}
        <Link href="/waymo" className={link}>
          Waymo
        </Link>
      </p>
      <Heading level={1} className="mt-3">
        {COPY.heading}
      </Heading>
      <ul className="mt-3 flex flex-col gap-1 text-sm text-muted">
        {(otherBets.quarters.length > 0 || otherBets.withheld.length > 0) && (
          <li>
            <a href="#other-bets" className={link}>
              {PAGE_COPY.otherBets.jump}
            </a>
          </li>
        )}
        <li>
          <a href="#revenue-build" className={link}>
            {COPY.buildJump}
          </a>
        </li>
        <li>
          <a href="#rides-per-vehicle" className={link}>
            {PAGE_COPY.waymoUtilization.jump}
          </a>
        </li>
        {showUnit && (
          <li>
            <a href="#unit-economics" className={link}>
              {PAGE_COPY.unitEconomics.jump}
            </a>
          </li>
        )}
        <li>
          <a href="#miles-split" className={link}>
            {PAGE_COPY.cpucMiles.jump}
          </a>
        </li>
      </ul>

      <OtherBets result={otherBets} />

      <h2 id="revenue-build" className="mt-12 scroll-mt-20 font-serif text-2xl text-foreground">
        {COPY.buildHeading}
      </h2>
      <RevenueBuild quarters={build.quarters} years={build.years} latest={build.latest} />

      <section className="mt-16 max-w-2xl" aria-labelledby="how-to-read">
        <h2 id="how-to-read" className="font-serif text-2xl text-foreground">
          How to read it
        </h2>
        <p className="mt-4 text-base leading-relaxed text-foreground">{COPY.kinds}</p>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-base leading-relaxed text-foreground">
          <li>{COPY.kindDisclosed}</li>
          <li>{COPY.kindAssumption}</li>
          <li>{COPY.kindModel}</li>
        </ul>
        <p className="mt-6 text-base leading-relaxed text-foreground">{COPY.method}</p>
        <p className="mt-4 text-base leading-relaxed text-foreground">{COPY.edges}</p>
        <p className="mt-4 text-base leading-relaxed text-foreground">{COPY.limits}</p>
        <p className="mt-4 text-base leading-relaxed text-foreground">{COPY.paid}</p>
        <p className="mt-4 text-base leading-relaxed text-foreground">{COPY.floors}</p>
      </section>

      {build.used.length > 0 && (
        <section className="mt-16" aria-labelledby="inputs">
          <h2 id="inputs" className="font-serif text-2xl text-foreground">
            The disclosed counts
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{COPY.inputs}</p>
          <WideTable className="mt-4" label="Waymo weekly paid rides, each disclosure the build uses" hint="Scroll sideways to see all 4 columns." fitsFrom="md">
            <table className="w-full min-w-[32rem] max-w-3xl border-collapse text-sm">
              <caption className="sr-only">Waymo weekly paid rides, each disclosure the build uses</caption>
              <thead>
                <tr className={head}>
                  <th scope="col" className="py-2 pr-4 font-normal">As of</th>
                  <th scope="col" className="py-2 pr-4 text-right font-normal">Paid rides a week</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Stated by</th>
                  <th scope="col" className="py-2 font-normal">Source</th>
                </tr>
              </thead>
              <tbody>
                {build.used.map((d, i) => (
                  <tr key={`${d.asOf}-${i}`} className="border-b border-border align-top">
                    <th scope="row" className="whitespace-nowrap py-2 pr-4 text-left font-normal text-foreground">{shortDay(d.asOf)}</th>
                    <td className="py-2 pr-4 text-right tabular-nums text-foreground">{d.weeklyRides.toLocaleString("en-US")}</td>
                    <td className="py-2 pr-4 text-foreground">{d.statedBy ?? "Waymo"}</td>
                    <td className="py-2 text-foreground">
                      <a href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
                        {d.publisher}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WideTable>
        </section>
      )}

      {build.excluded.length > 0 && (
        <section className="mt-12 max-w-2xl" aria-labelledby="not-used">
          <h2 id="not-used" className="font-serif text-xl text-foreground">
            Not used
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{COPY.notUsed}</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-foreground">
            {build.excluded.map((d, i) => {
              const line = notUsedLine({ ...d, value: d.weeklyRides }, "weekly ride count", "a week");
              return (
                <li key={`${d.asOf}-${i}`}>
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
                  .{line.link && d.note && <span className="mt-1 block text-xs leading-relaxed text-muted">Note on file: {d.note}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {build.quarters.length > 0 && (
        <section className="mt-12 max-w-2xl" aria-labelledby="download">
          <h2 id="download" className="font-serif text-xl text-foreground">
            Download
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{COPY.download}</p>
          <p className="mt-3 text-base">
            <a href="/waymo/financials/revenue-build.csv" className={link} download>
              waymo-revenue-build.csv
            </a>
          </p>
        </section>
      )}

      <Utilization points={use.points} unpaired={use.unpaired} excluded={use.excluded} />
      <UnitEconomics vehicles={unitCars} rides={unitStart} />
      <MilesSplit name="Waymo" quarters={miles.quarters} leftOut={miles.leftOut} permit={PAGE_COPY.cpucMiles.waymoPermit} />
    </Container>
  );
}
