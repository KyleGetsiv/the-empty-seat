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

export default async function LandscapePage() {
  const [programs, competitorCities, waymoCities, cpuc, intro, china, regulatoryCopy] =
    await Promise.all([
      getLandscapePrograms(),
      getLandscapeCities(),
      getWaymoCitiesForMap(),
      getCpucComparison(),
      getSiteContent("landscape_intro"),
      getSiteContent("landscape_china"),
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
          <div className="mb-8" />
          <OperatorMapClient cities={allCities} supervisionByProgram={supervisionByProgram} />
          <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted">Service areas are not drawn: most operators do not disclose them.</p>
          <MapCityList cities={allCities.map((c) => ({ name: c.name, group: c.program_name, status: c.status }))} />
        </Container>
      </section>

      <section id="operators" className="border-b border-border scroll-mt-20">
        <Container className="py-20 sm:py-24">
          <Heading level={2}>The operators</Heading>
          <p className="mt-2 mb-10 max-w-2xl text-xs leading-relaxed text-muted">
            Cities counts public riders, with total operating markets after the slash where they differ.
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

      <section>
        <Container className="py-10 max-w-3xl">
          <p className="text-xs text-muted">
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
