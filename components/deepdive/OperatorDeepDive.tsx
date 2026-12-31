// A deep dive on one operator, from data already read. No clock and no data
// access, so it renders the same from the database or from a fixture.
// Spec: plans/lane-34-deep-dives.md.
//
// Built on the operator profile's data, so the figures, cities, quotes and
// partners are the same rows the profile and the scoreboard show. A section
// with nothing to show is left out, never padded.

import type { ReactNode } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { MarkdownBody } from "@/components/ui/MarkdownBody";
import { CityGroups } from "@/components/operators/CityGroups";
import { DisclosedFigures } from "@/components/operators/DisclosedFigures";
import { TexasAuthorizedSeries } from "@/components/regulators/TexasAuthorized";
import { texasSeries } from "@/lib/texas-authorized";
import { ProfileMentions } from "@/components/operators/ProfileMentions";
import { CityLaunchTimeline, type TimelineCity } from "@/components/operations/CityLaunchTimeline";
import { MilestoneCard } from "@/components/milestones/MilestoneCard";
import { ROLE_LABEL, SUPERVISION_LABEL } from "@/lib/landscape-types";
import { groupCitiesByStatus, profileFigures, type OperatorProfile } from "@/lib/operators";
import { cityRecordsNote, deepDiveFacts, deepDiveForProgram, hasStatusSource, type DeepDiveMilestone } from "@/lib/deep-dives";
import { DeepDiveMapClient } from "@/components/deepdive/DeepDiveMapClient";
import { MapCityList } from "@/components/ui/MapCityList";
import { deepDiveInk, deepDiveMapCities, deepDiveMapLine, mapCityLabel } from "@/lib/deep-dive-map";
import { supervisionCountsAsDriverless } from "@/lib/state-tiers";
import { SectionNav, type SectionLink } from "@/components/sections/SectionNav";
import { PAGE_COPY } from "@/lib/page-copy";
import { Vehicles } from "@/components/deepdive/Vehicles";
import { HeaderSketch } from "@/components/deepdive/HeaderSketch";
import { headerVehicle, type VehicleView } from "@/lib/vehicles";

export interface OperatorDeepDiveProps {
  profile: OperatorProfile;
  today: string;
  // Markdown, framing only. Counts, dates and statuses are written from the
  // rows by deepDiveFacts and are not typed into these.
  intro: string;
  gaps: string;
  // A regulator's own data on this operator, with its heading and its
  // narrative. Null when no regulator publishes any.
  regulator?: ReactNode;
  // True when `regulator` draws the section headed #regulator-heading
  // (RegulatorQuarters draws nothing when no quarter has a filing link).
  // The page says so, since the node is truthy either way; the section
  // links then name that section only when it is there (Codex review, pull
  // request 177).
  regulatorHasQuarters?: boolean;
  milestones?: readonly DeepDiveMilestone[];
  // The operator's vehicles (lane 66c). With none, no section and no link.
  vehicles?: readonly VehicleView[];
}

const CITY_TIER_WORD: Record<string, string> = { regulatory: "regulator", press_reported: "press", community_tracked: "community" };
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const PROSE = "max-w-2xl text-base leading-relaxed text-foreground [&_p]:mb-5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:space-y-3 [&_ul]:pl-5";

export function OperatorDeepDive({ profile, today, intro, gaps, regulator = null, regulatorHasQuarters = false, milestones = [], vehicles = [] }: OperatorDeepDiveProps) {
  const figures = profileFigures(profile.snapshot, today, profile.metrics);
  // Only a city record with a source, a date and a tier is grouped, counted
  // or placed on the timeline. The rest are named apart, uncounted.
  const sourcedCities = profile.cities.filter(hasStatusSource);
  const unsourcedCities = profile.cities.filter((c) => !hasStatusSource(c));
  const groups = groupCitiesByStatus(sourcedCities);
  const facts = deepDiveFacts(profile.name, profile.cities, figures.cells);
  // The map plots the same sourced records, each at a point.
  const mapData = deepDiveMapCities(profile.cities);
  const milesNote =
    profile.supervision && profile.supervision !== "driverless"
      ? `Supervision: ${SUPERVISION_LABEL[profile.supervision].toLowerCase()}`
      : null;
  const ownership = [
    profile.lead.name !== profile.name ? profile.lead.name : null,
    profile.lead.parent ? `part of ${profile.lead.parent}` : null,
  ].filter(Boolean);
  // The timeline needs a date to place a city. Cities without one are still
  // listed by status below it.
  const dated: TimelineCity[] = sourcedCities
    .filter((c) => c.launch_date !== null)
    .sort((a, b) => (a.launch_date as string).localeCompare(b.launch_date as string))
    .map((c) => ({
      id: c.name,
      name: c.name,
      metro_area: null,
      launch_date: c.launch_date as string,
      public_access_date: c.public_access_date ?? null,
      service_area_sq_mi: null,
      status: c.status,
      latitude: null,
      longitude: null,
    }));

  // Links to the sections that are on this page, in page order. A section
  // that is absent for this operator gets no link.
  const names = PAGE_COPY.deepDiveSections;
  const sectionLinks: SectionLink[] = [
    { id: "figures-heading", label: names.figures },
    ...(texasSeries(profile.metrics).length > 0 ? [{ id: "texas-heading", label: names.texas }] : []),
    ...(mapData.plotted.length > 0 ? [{ id: "map-heading", label: names.map }] : []),
    { id: "cities-heading", label: names.cities },
    ...(vehicles.length > 0 ? [{ id: "vehicles-heading", label: names.vehicles }] : []),
    ...(regulator && regulatorHasQuarters ? [{ id: "regulator-heading", label: names.filings }] : []),
    { id: "mentions-heading", label: names.earnings },
    ...(milestones.length > 0 ? [{ id: "milestones-heading", label: names.milestones }] : []),
    { id: "gaps-heading", label: names.gaps },
  ];

  return (
    <Container className="py-16">
      <p className="text-sm text-muted">
        <Link href="/deep-dives" className="underline underline-offset-2 hover:text-accent">
          Deep dives
        </Link>
      </p>
      <div className="mt-3 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between sm:gap-10">
        <div>
          <Heading level={1}>{profile.name}</Heading>
          <p className="mt-3 text-sm text-muted">
            {ownership.length > 0 && <>{ownership.join(", ")}. </>}
            Supervision: {profile.supervision ? SUPERVISION_LABEL[profile.supervision].toLowerCase() : "not on record"}.
          </p>
        </div>
        <HeaderSketch vehicle={headerVehicle(deepDiveForProgram(profile.slug)?.company ?? "", vehicles)} />
      </div>
      <div className={`mt-8 ${PROSE}`}>
        {facts.lead.length > 0 && <p>{facts.lead.join(" ")}</p>}
      </div>
      {facts.counted.length > 0 && (
        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted">
          City records counted:{" "}
          {facts.counted.map((c, i) => (
            <span key={`${c.name}-${c.status}`}>
              {i > 0 && "; "}
              {c.name} (
              <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                {shortDate(c.asOf)}
              </a>
              {c.tier !== "company_disclosed" && <> · {CITY_TIER_WORD[c.tier]}</>})
            </span>
          ))}
          .
        </p>
      )}
      <MarkdownBody content={intro} className={`mt-5 ${PROSE}`} />

      <div className="mt-8">
        <SectionNav label={PAGE_COPY.deepDiveSections.navLabel} links={sectionLinks} />
      </div>

      <div className="mt-12 space-y-20">
        <DisclosedFigures figures={figures} milesNote={milesNote} citiesNote={cityRecordsNote(figures.cells.cities_live, profile.cities)} />

        <TexasAuthorizedSeries name={profile.name} series={texasSeries(profile.metrics)} />

        {mapData.plotted.length > 0 && (
          <section aria-labelledby="map-heading">
            <h2 id="map-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
              Where it runs
            </h2>
            <p className="mb-6 mt-2 max-w-2xl text-xs leading-relaxed text-muted">{deepDiveMapLine(profile.name, mapData)}</p>
            <DeepDiveMapClient
              name={profile.name}
              cities={mapData.plotted}
              ink={deepDiveInk(profile.slug)}
              driverless={supervisionCountsAsDriverless(profile.supervision)}
            />
            <MapCityList cities={mapData.plotted.map((c) => ({ name: c.name, status: mapCityLabel(c) }))} />
          </section>
        )}

        {dated.length > 0 && (
          <section aria-labelledby="where-heading">
            <h2 id="where-heading" className="font-serif text-2xl text-foreground">
              When each city opened
            </h2>
            <CityLaunchTimeline cities={dated} />
          </section>
        )}

        <div>
          <CityGroups groups={groups} />
          {unsourcedCities.length > 0 && (
            <p className="mt-4 max-w-2xl text-sm text-muted">
              Not counted above, no source on file for the status: {unsourcedCities.map((c) => c.name).sort().join(", ")}.
            </p>
          )}
        </div>

        <Vehicles vehicles={vehicles} variant="operator" />

        {regulator}

        <ProfileMentions mentions={profile.mentions} total={profile.mentionsTotal} />

        {milestones.length > 0 && (
          <section aria-labelledby="milestones-heading">
            <h2 id="milestones-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
              Milestones
            </h2>
            <div className="mt-2">
              {milestones.map((m) => (
                <MilestoneCard key={m.id} milestone={m} linked />
              ))}
            </div>
          </section>
        )}

        {profile.partners.length > 0 && (
          <section aria-labelledby="partners-heading">
            <h2 id="partners-heading" className="font-serif text-2xl text-foreground">
              Partners
            </h2>
            <ul className="mt-6 space-y-1.5 border-t border-border pt-6 text-sm">
              {profile.partners.map((p) => (
                <li key={`${p.name}-${p.role}`}>
                  <span className="text-foreground">{p.name}</span> <span className="text-muted">({ROLE_LABEL[p.role] ?? p.role})</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="gaps-heading">
          <h2 id="gaps-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
            What {profile.name} does not disclose
          </h2>
          {facts.gaps.length > 0 && <MarkdownBody content={facts.gaps.map((g) => `- ${g.text}`).join("\n")} className={`mt-6 ${PROSE}`} />}
          <MarkdownBody content={gaps} className={`mt-6 ${PROSE}`} />
        </section>
      </div>
    </Container>
  );
}
