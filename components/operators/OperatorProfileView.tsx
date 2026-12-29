// The whole profile, from data already read. No clock and no data access,
// so it renders the same from the database or from a fixture.
// Spec: plans/lane-2-operator-profiles.md.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { CityGroups } from "@/components/operators/CityGroups";
import { DisclosedFigures } from "@/components/operators/DisclosedFigures";
import { TexasAuthorizedSeries } from "@/components/regulators/TexasAuthorized";
import { texasSeries } from "@/lib/texas-authorized";
import { ProfileMentions } from "@/components/operators/ProfileMentions";
import { ROLE_LABEL, SUPERVISION_LABEL } from "@/lib/landscape-types";
import { groupCitiesByStatus, profileFigures, type OperatorProfile } from "@/lib/operators";
import { cityRecordsNote, deepDiveForProgram } from "@/lib/deep-dives";

// origin: the site's absolute address, for the citation under each figure.
// Absent (fixtures, older callers), no citation is offered.
export function OperatorProfileView({ profile, today, origin }: { profile: OperatorProfile; today: string; origin?: string }) {
  const figures = profileFigures(profile.snapshot, today, profile.metrics);
  const groups = groupCitiesByStatus(profile.cities);
  const milesNote =
    profile.supervision && profile.supervision !== "driverless"
      ? `Supervision: ${SUPERVISION_LABEL[profile.supervision].toLowerCase()}`
      : null;
  const ownership = [
    profile.lead.name !== profile.name ? profile.lead.name : null,
    profile.lead.parent ? `part of ${profile.lead.parent}` : null,
  ].filter(Boolean);

  return (
    <Container className="py-16">
      <p className="text-sm text-muted">
        <Link href="/" className="underline underline-offset-2 hover:text-accent">
          Who is ahead
        </Link>
      </p>
      <Heading level={2} className="mt-3">
        {profile.name}
      </Heading>
      <p className="mt-3 text-sm text-muted">
        {ownership.length > 0 && <>{ownership.join(", ")}. </>}
        Supervision: {profile.supervision ? SUPERVISION_LABEL[profile.supervision].toLowerCase() : "not on record"}.
      </p>
      {profile.lead.statusSummary && <p className="mt-4 max-w-2xl text-foreground">{profile.lead.statusSummary}</p>}
      {deepDiveForProgram(profile.slug) && (
        <p className="mt-4 text-sm">
          <Link href={deepDiveForProgram(profile.slug)!.href} className="text-accent underline underline-offset-2 hover:text-accent-hover">
            Read the {deepDiveForProgram(profile.slug)!.name} deep dive
          </Link>
        </p>
      )}

      <div className="mt-14 space-y-16">
        <DisclosedFigures figures={figures} milesNote={milesNote} citiesNote={cityRecordsNote(figures.cells.cities_live, profile.cities)} cite={origin ? { operator: profile.name, slug: profile.slug, origin } : null} />
        <TexasAuthorizedSeries name={profile.name} series={texasSeries(profile.metrics)} />
        <CityGroups groups={groups} />
        <ProfileMentions mentions={profile.mentions} total={profile.mentionsTotal} />
        <section aria-labelledby="partners-heading">
          <h2 id="partners-heading" className="font-serif text-2xl text-foreground">
            Partners
          </h2>
          {profile.partners.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No partner companies on record for this program.</p>
          ) : (
            <ul className="mt-6 space-y-1.5 border-t border-border pt-6 text-sm">
              {profile.partners.map((p) => (
                <li key={`${p.name}-${p.role}`}>
                  <span className="text-foreground">{p.name}</span> <span className="text-muted">({ROLE_LABEL[p.role] ?? p.role})</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Container>
  );
}
