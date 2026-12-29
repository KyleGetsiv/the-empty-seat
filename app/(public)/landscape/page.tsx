import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { MarkdownBody } from "@/components/ui/MarkdownBody";
import { Term } from "@/components/ui/Term";
import { getSiteContent } from "@/lib/site-content";
import { ownerTextOrDraft } from "@/lib/methodology";
import { getScoreboardLiveInput, type ScoreboardLiveInput } from "@/lib/scoreboard-data";
import type { ScoreboardOperatorInput } from "@/lib/scoreboard";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import {
  getLandscapePrograms,
  getLandscapeCities,
  getWaymoCitiesForMap,
  getCpucComparison,
} from "@/lib/landscape";
import { regulatorCount, regulatorLatest } from "@/lib/landscape-types";
import { OperatorTable } from "@/components/landscape/OperatorTable";
import { SupervisionStrip } from "@/components/landscape/SupervisionStrip";
import { uniqueById } from "@/lib/waymo-map";
import { OperatorMapClient } from "@/components/landscape/OperatorMapClient";
import { CpucComparisonChart } from "@/components/landscape/CpucComparisonChart";
import { CpucComparisonTable } from "@/components/landscape/CpucComparisonTable";
import { MapCityList } from "@/components/ui/MapCityList";

export const revalidate = 3600;

export const metadata = {
  title: "The Landscape | The Empty Seat",
  description:
    "Who is operating robotaxis, at what scale and with what disclosure: Waymo, Zoox, Tesla, Nuro and Lucid with Uber, Baidu Apollo Go, Pony.ai and WeRide.",
};

// The three essays below were written in mid 2026, when the site covered
// Waymo first, and each carried figures typed by hand that have since gone
// stale (a weekly ride count and a count of metros for Waymo, both months old).
// Rewritten 2026-12-26 (lane 22) without hand-typed current figures: a
// current number belongs on the scoreboard, which is derived from data. A
// dated fact keeps its date. Until the owner edits a row after the rebuild,
// the page shows these drafts (ownerTextOrDraft). The drafts are in
// lib/copy-drafts.ts, where the admin editor reads them too.

const METHOD_FALLBACK = `Every figure on this page is a point-in-time reading with a stated disclosure quality: a regulatory filing, an earnings disclosure, a company statement, press reporting, or an estimate. Blank cells mean the operator has not disclosed the figure. Third-party figures are never used for headline claims. Sources are linked from each disclosure badge and cataloged on the sources page. Snapshots are updated as new disclosures land; the as-of date on each row is the date of the underlying disclosure, not the date it was entered here.`;

export default async function LandscapePage() {
  const [programs, competitorCities, waymoCities, cpuc, intro, china, method, regulatoryCopy] =
    await Promise.all([
      getLandscapePrograms(),
      getLandscapeCities(),
      getWaymoCitiesForMap(),
      getCpucComparison(),
      getSiteContent("landscape_intro"),
      getSiteContent("landscape_china"),
      getSiteContent("landscape_methodology"),
      getSiteContent("landscape_regulatory"),
    ]);
  const hasPilotSeries = cpuc.some((s) => s.tier === "pilot");

  // The table's cities, vehicles and weekly rides come from the scoreboard's
  // own cells where it has one, so the two pages cannot say different things
  // about an operator (lib/landscape-figures.ts). If the scoreboard cannot
  // be read the table falls back to the snapshots, as it always did.
  let scoreboardCells: Record<string, ScoreboardOperatorInput["cells"]> = {};
  // What qualifies a scoreboard figure travels with it: reviewed caveats
  // (a floor, an approximation) and scope narrower than the whole service.
  let figureNotes: Pick<ScoreboardLiveInput, "caveats" | "scopeNotes"> = { caveats: {}, scopeNotes: {} };
  try {
    const board = await getScoreboardLiveInput();
    scoreboardCells = Object.fromEntries(board.ranked.map((o) => [o.slug, o.cells]));
    figureNotes = { caveats: board.caveats, scopeNotes: board.scopeNotes };
  } catch (err) {
    console.error("[landscape] scoreboard figures unavailable; the table shows snapshots only", err);
  }

  const allCities = uniqueById(waymoCities, competitorCities);

  // Supervision per program drives the state fill: a program running with a
  // safety operator or a human legal driver does not shade a state, so Tesla's
  // seven metros never read as driverless deployment. Waymo's own cities come
  // from getWaymoCitiesForMap under the 'waymo-one' slug and are covered by the
  // Waymo program's snapshot.
  const supervisionByProgram = Object.fromEntries(
    programs.map((p) => [p.slug, p.snapshot?.supervision ?? null])
  );

  return (
    <>
      <section className="border-b border-border">
        <Container className="pt-24 pb-12 sm:pt-32 sm:pb-16 max-w-3xl">
          <Heading level={1}>The landscape</Heading>
          <p className="mt-3 text-muted text-base">
            Who is operating robotaxis, at what scale, and how well it is documented.
          </p>
          <div className="mt-10">
            <MarkdownBody content={ownerTextOrDraft(intro, COPY_DRAFTS.landscape_intro)} />
          </div>
        </Container>
      </section>

      <section id="map" className="border-b border-border scroll-mt-20">
        <Container className="pt-12 pb-20 sm:pt-16 sm:pb-24">
          <Heading level={2}>Where they operate</Heading>
          <p className="mt-3 mb-8 text-muted text-base max-w-2xl">
            Deployments by operator, in the United States or across the world. Solid markers are
            public service, ringed markers are employee-only or waitlisted, and hollow markers are
            announced. Service areas are not drawn because most operators do not disclose them.
            Shading marks the most advanced driverless service each state has reached, or each
            country on the World view. A program running with a safety operator or a human legal
            driver leaves its state or country unshaded, however many markets it has entered. On
            the World view a program that is driverless in some markets and not in others shades
            no country, because the record does not say which markets those are.
            Where markers would overlap, each operator gets one marker for its cities there, set
            beside the others. Zooming in separates them.
          </p>
          <OperatorMapClient cities={allCities} supervisionByProgram={supervisionByProgram} />
          <MapCityList cities={allCities.map((c) => ({ name: c.name, group: c.program_name, status: c.status }))} />
        </Container>
      </section>

      <section id="operators" className="border-b border-border scroll-mt-20">
        <Container className="py-20 sm:py-24">
          <Heading level={2}>The operators</Heading>
          <p className="mt-3 mb-10 text-muted text-base max-w-2xl">
            One row per program on the road. Cities counts public riders, with total operating
            markets after the slash where they differ. Cities, vehicles and weekly rides are the
            scoreboard&apos;s figures where it has one, dated beneath the number when newer than the
            row. Tap a disclosure badge for the reading&apos;s source.
          </p>
          <OperatorTable programs={programs} scoreboardCells={scoreboardCells} caveats={figureNotes.caveats} scopeNotes={figureNotes.scopeNotes} />
        </Container>
      </section>

      <section id="supervision" className="border-b border-border bg-surface scroll-mt-20">
        <Container className="py-20 sm:py-24">
          <Heading level={2}>Who is in the driver&apos;s seat</Heading>
          <div className="mt-8">
            <SupervisionStrip programs={programs} cities={allCities} />
          </div>
        </Container>
      </section>

      <section id="regulatory" className="border-b border-border scroll-mt-20">
        <Container className="py-20 sm:py-24">
          <Heading level={2}>The same regulator, side by side</Heading>
          <div className="mt-8 max-w-3xl">
            <MarkdownBody content={ownerTextOrDraft(regulatoryCopy, COPY_DRAFTS.landscape_regulatory)} />
            {/* The newest filed quarter, written from the rows (lane 58). */}
            {regulatorLatest(cpuc).length > 0 && (
              <p className="mt-6 text-base leading-relaxed text-foreground">
                {regulatorLatest(cpuc).map((l) => (
                  <span key={l.name}>
                    For {l.quarter}, {l.name} filed{" "}
                    <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-accent">
                      {regulatorCount(l)}
                    </a>{" "}
                    trips in California.{" "}
                  </span>
                ))}
              </p>
            )}
          </div>
          {hasPilotSeries ? (
            <div className="mt-10">
              <CpucComparisonChart series={cpuc} />
              <CpucComparisonTable series={cpuc} />
            </div>
          ) : (
            <p className="mt-10 font-serif text-[1.75rem] sm:text-[2.25rem] leading-tight font-normal text-foreground max-w-2xl">
              Pilot-tier CPUC data for Zoox (and Nuro from Q2 2026) charts here once the
              scraper has ingested the pilot filings.
            </p>
          )}
          <aside className="mt-12 max-w-3xl border-l-2 border-accent pl-5">
            <p className="font-serif text-lg text-foreground">Why Tesla is not on this chart</p>
            <p className="mt-2 text-sm text-muted leading-relaxed">
              Tesla runs its Bay Area service under a{" "}
              <Term term="tcp_permit">charter-party (TCP) permit</Term>, the authorization
              limousine companies hold. It holds no California autonomous vehicle permit. In March
              2026 the CPUC stated that Tesla is not operating an autonomous vehicle service and
              that the person in the car is the driver. Tesla therefore files no per-trip, mileage
              or incident data with the state. Its Texas and Florida operations are unsupervised,
              and neither state publishes trip counts. What exists for Tesla is its own earnings
              charts and statements, from which the press and analysts derive their own counts. A
              derived count and a regulatory filing are different kinds of fact, and they are kept
              off one axis here.
            </p>
          </aside>
        </Container>
      </section>

      <section id="international" className="border-b border-border scroll-mt-20">
        <Container className="py-20 sm:py-24">
          <Heading level={2}>China and the export</Heading>
          <div className="mt-8 max-w-3xl">
            <MarkdownBody content={ownerTextOrDraft(china, COPY_DRAFTS.landscape_china)} />
          </div>
          <p className="mt-8 max-w-2xl text-sm text-muted">
            <a href="#map" className="underline underline-offset-2 hover:text-foreground">
              The map at the top of this page
            </a>{" "}
            has a World view with these markets on it.
          </p>
        </Container>
      </section>

      <section id="method" className="scroll-mt-20">
        <Container className="py-16 sm:py-20 max-w-3xl">
          <h2 className="font-serif text-xl text-foreground">How to read this page</h2>
          <div className="mt-4 text-sm text-muted leading-relaxed">
            <MarkdownBody content={method?.markdown_body ?? METHOD_FALLBACK} className="[&_p]:text-sm [&_p]:text-muted" />
          </div>
          <p className="mt-6 text-xs text-muted">
            Terms: <Term term="supervision_level">supervision level</Term>,{" "}
            <Term term="disclosure_quality">disclosure quality</Term>,{" "}
            <Term term="tcp_permit">TCP permit</Term>,{" "}
            <Term term="nhtsa_exemption">NHTSA exemption</Term>,{" "}
            <Term term="cpuc">CPUC</Term>. Full source list on the{" "}
            <a href="/methodology/sources" className="underline hover:text-foreground transition-colors">
              sources page
            </a>
            .
          </p>
        </Container>
      </section>
    </>
  );
}
