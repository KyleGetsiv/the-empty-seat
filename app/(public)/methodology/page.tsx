import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { MarkdownBody } from "@/components/ui/MarkdownBody";
import { STALE_AFTER_DAYS } from "@/lib/scoreboard-data";
import { ownerHasEdited } from "@/lib/methodology";

export const revalidate = 3600;

// The methodology text in the database (site_content, methodology_body) was
// written when the site covered Waymo alone. Until the owner edits that row,
// the page shows the draft below, which describes the multi-operator site.
// An edit in /admin/site-content/methodology_body after this date replaces
// the draft at once.

// TODO: user to replace with final copy (paste into /admin/site-content/methodology_body and edit)
const DRAFT = `The Empty Seat tracks who is ahead in robotaxis. It compares operators on a small number of measures, shows where each figure comes from, and says how far each one can be trusted. Live maps and wait times are left to other sites. This one reconciles filings, earnings calls, company statements and press reports.

## Four kinds of evidence

Every figure on the site carries one of four labels.

- **Company.** The operator, or its parent, said it in a filing, a results release, an earnings call or an official post.
- **Regulator.** A government body published it or received it in a filing.
- **Press.** A news organization reported it and no company or regulator document confirms it.
- **Community.** A volunteer tracker estimated it.

The labels are shown beside the number, and they change what the number is allowed to do. A community estimate is displayed for context and never decides which operator leads a scoreboard row. A press figure is used on the scoreboard only when no company or regulator figure exists for that cell. It carries its label there, and it can lead a row. On the fleet and city pages, press figures are listed apart from company figures and are left out of the ranking.

## The scoreboard

Six operators are compared on four measures: fleet size, cities open to public riders, cumulative autonomous miles, and paid rides per week. The highest figure in each row is bold. The operator that leads the most rows sits in the left column, with ties settled by paid rides. There is no blended score, because the four measures are different kinds of quantity and most operators disclose only some of them.

An empty cell reads "Not disclosed". That is a finding about the company, and it is left empty on purpose. Nothing is estimated to fill it.

Each figure has a date. "As of" means the date the figure describes, as stated in its source. "Recorded" means only the date it was entered here, and the disclosure behind it may be older. A figure more than ${STALE_AFTER_DAYS} days old is marked.

Operators count differently. One company's fleet is vehicles in service and another's is vehicles built. One company's miles are fully driverless and another's include a safety operator. Where a figure is a floor, an approximation, or narrower than the row's definition, a note beside it says so.

## Cities

A city is listed for an operator with one of five statuses: announced, waitlist, employee riders only, open to the public, or paused. Each status needs a source, a date and an evidence label before it is counted. City rankings count only statuses confirmed by a company or a regulator. Statuses known from the press are shown and labeled, and are left out of the count.

Under a cities figure on the scoreboard, "Testing in N more" counts cities where the operator carries only its own employees. It is a separate fact with its own sources, and it does not change the cities figure or the ranking.

## What the companies say

Results releases, annual and quarterly filings, and earnings calls from eight companies are read in full. A quote appears only if it is found word for word in the stored copy of the document. A quote that cannot be found is dropped and counted. Documents that say nothing about robotaxis are listed too.

## What is published without a person

Most of the site is reviewed by hand. Three things are published by rule.

1. A quote from a company document that passes the word-for-word check.
2. A company's own figure for one of the four scoreboard measures, when two AI models from different developers read the passage separately and agree on the operator, the quantity and the value, and the wording passes a set of checks. Those checks hold back a fleet that includes vehicles other than robotaxis, a count of cities that includes test cities, miles for a single period, and targets.
3. Figures parsed by code from a regulator's own data file.

Everything else waits for review, including any disagreement between the two models, any figure that conflicts with one already published, and anything from the press or a community tracker. Everything published by rule is logged and can be withdrawn.

## What is not here yet

- **Regulator fleet and permit data.** State registration and permit records are not shown on the comparison pages yet. The Waymo deep dive uses California Public Utilities Commission quarterly filings for its trip data.
- **Community vehicle counts.** Counts, fares and wait times from community trackers are not used.

## Corrections

Every figure links to its source. If a number, a date or a label is wrong, write to the contact address at the foot of the page with the link, and it will be checked against the source and corrected.`;

export default async function MethodologyPage() {
  const supabase = await createSupabaseServerClient();

  const { data: row, error } = await supabase
    .from("site_content")
    .select("markdown_body, updated_at")
    .eq("key", "methodology_body")
    .maybeSingle();
  if (error) console.warn(`[methodology] site_content read failed; showing the draft: ${error.message}`);

  // The owner's text once it has been edited since the rebuild; the draft
  // until then.
  const content = ownerHasEdited(row ?? null) ? row!.markdown_body : DRAFT;

  return (
    <section>
      <Container className="py-24 sm:py-32 max-w-3xl">
        <Heading level={1}>Methodology</Heading>
        <div className="mt-8">
          <MarkdownBody content={content} />
        </div>

        {/* Section method lives with the section it defends, so the reader
            meets it where the data is. This block is the index. Static rather
            than part of methodology_body so a new section cannot ship with no
            route from here. (4.6a) */}
        <div className="mt-16 border-t border-border pt-8">
          <h2 className="text-xs uppercase tracking-wide font-medium text-muted">Method by section</h2>
          <dl className="mt-4 flex flex-col gap-4 text-sm">
            <div>
              <dt>
                <Link
                  href="/earnings#method"
                  className="text-accent underline hover:text-accent-hover transition-colors"
                >
                  How company quotes are produced
                </Link>
              </dt>
              <dd className="mt-1 text-muted leading-relaxed">
                How filings and call transcripts are ingested, how quotes are verified character by
                character against the stored document, and what a human approves before anything is
                published.
              </dd>
            </div>
            <div>
              <dt>
                <Link
                  href="/landscape#method"
                  className="text-accent underline hover:text-accent-hover transition-colors"
                >
                  How to read the landscape page
                </Link>
              </dt>
              <dd className="mt-1 text-muted leading-relaxed">
                The disclosure-quality taxonomy: what separates a regulatory filing from a company
                statement from an estimate, and why blank cells are left blank.
              </dd>
            </div>
            <div>
              <dt>
                <Link
                  href="/methodology/sources"
                  className="text-accent underline hover:text-accent-hover transition-colors"
                >
                  Every source, by publisher
                </Link>
              </dt>
              <dd className="mt-1 text-muted leading-relaxed">
                The full catalog of primary sources behind the figures on this site.
              </dd>
            </div>
          </dl>
        </div>
      </Container>
    </section>
  );
}
