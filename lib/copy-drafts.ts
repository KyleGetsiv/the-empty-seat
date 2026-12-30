// lib/copy-drafts.ts
// Drafts for site_content texts written before the 2026-12 rebuild, keyed by
// the row's key. A public page shows the draft until the owner edits the row
// after the rebuild (ownerTextOrDraft, lib/methodology.ts). The admin editor
// reads the same draft, so what the owner sees in the box is what the site
// is showing, and saving it makes it his (Codex review, pull request 88:
// before this, the box held the old text and saving it put the old text
// back on the site).

import { STALE_AFTER_DAYS } from "@/lib/scoreboard-data";

// TODO: user to replace with final copy (edit via /admin/site-content/methodology_body)
const methodology_body = `The Empty Seat tracks who is ahead in robotaxis. It compares operators on a few measures, shows where each figure comes from, and says how far each can be trusted. It reconciles filings, earnings calls, company statements and press reports. Live maps and wait times are left to other sites.

## Four kinds of evidence

Every figure on the site carries one of four labels.

- **Company.** The operator, or its parent, said it in a filing, a results release, an earnings call or an official post.
- **Regulator.** A government body published it or received it in a filing.
- **Press.** A news organization reported it and no company or regulator document confirms it.
- **Community.** A volunteer tracker estimated it.

The label is shown beside the number, and it changes what the number is allowed to do. A community estimate, where one is shown, is there for context and never decides which operator leads a scoreboard row. None is shown today. A press figure is used on the scoreboard only when no company or regulator figure exists for that cell. It carries its label there, and it can lead a row. On the fleet and city pages, press figures are listed apart from company figures and are left out of the ranking.

## The scoreboard

Six operators are compared on four measures: fleet size, cities open to public riders, cumulative autonomous miles, and paid rides per week. The highest figure in each row is bold. Waymo, Tesla and Zoox sit in the first three columns; each has a deep dive on this site. The other operators follow by rows led, with ties settled by paid rides. Column order is placement and ranks no one. There is no blended score. The four measures are different kinds of quantity, and most operators disclose only some of them.

An empty cell reads "Not disclosed". That is a finding about the company, and it is left empty on purpose. Nothing is estimated to fill it.

Each figure has a date. "As of" means the date the figure describes, as stated in its source. "Recorded" means only the date it was entered here, and the disclosure behind it can be older. A figure more than ${STALE_AFTER_DAYS} days old is marked.

Operators count differently. One company's fleet is vehicles in service and another's is vehicles built. One company's miles are fully driverless and another's include a safety operator. Where a figure is a floor, an approximation, or narrower than the row's definition, a note beside it says so. A figure converted from kilometers is shown to three digits, and its note gives the source's own number.

## Cities

A city is listed for an operator with one of five statuses: announced, waitlist, employee riders only, open to the public, or paused. Each status needs a source, a date and an evidence label before it is counted. City rankings count only statuses confirmed by a company or a regulator. Statuses known from the press are shown and labeled, and are left out of the count.

Under a cities figure on the scoreboard, "Testing in N more" counts cities where the operator carries only its own employees. It is a separate fact with its own sources. It does not change the cities figure or the ranking.

## What the companies say

Results releases, annual and quarterly filings, and earnings calls from eight companies are stored in full and searched for passages about robotaxi operators. A quote appears only if it is found word for word in the stored copy of the document. A quote that cannot be found is dropped and counted. Documents where no passage matched the search are listed too.

## What is published without a person

Most of the site is reviewed by hand. Three things are published by rule.

1. A quote from a company document that passes the word-for-word check.
2. A company's own figure for one of the four scoreboard measures, under two conditions. Two AI models from different developers read the passage separately and agree on the operator, the quantity and the value. The wording also passes a set of checks. The checks hold back a fleet that includes vehicles other than robotaxis, a count of cities that includes test cities, miles for a single period, and targets.
3. Figures parsed by code from a regulator's own data file.

Everything else waits for review. That includes any disagreement between the two models, any figure that conflicts with one already published, and anything from the press or a community tracker. Everything published by rule is logged and can be withdrawn.

## Models

Three figures on the [Waymo estimated financials](/waymo/financials) page are models. The first is the revenue build. It multiplies the weekly paid ride counts Waymo and Alphabet have stated by an assumed fare, and fills the time between two stated counts with a straight line. Waymo discloses no fare, so no dollar figure there is a reported one.

The second is Waymo's paid rides per vehicle per day: a stated paid ride count, over seven days, over a stated fleet size. Waymo states both inputs and does not state the result, so the result is a model. No other operator states both.

The third is Waymo's unit economics: one vehicle's revenue for a year, less vehicle operating costs and depreciation. The vehicle's cost is a third party's estimate, shown with its source. Every other input is an assumption the reader can change, and each says where its starting value comes from. The cost lines follow Freda Duan's published model, with her cleaning line folded into one for depot and field operations. The result is contribution profit. Rider support, mapping, R&D and corporate overhead are excluded, so it is not operating income.

A model value is marked as a model wherever it appears. It is never bold, never ranked, never on the scoreboard and never in the data files. Each figure a model stands on is listed with its source, and the fare is an assumption the reader can change.

Above the models the page shows what Alphabet itself reports: revenue for Other Bets, the segment Waymo sits in. Other Bets holds other businesses too, so that line is not Waymo's revenue, and no model reads it. A table that names no year is used only when the cell beside the figure matches last year's quarter from its own filing.

## Regulator data

Two regulator series are shown. California Public Utilities Commission quarterly filings give trip counts and miles in California, on the Waymo and Zoox deep dives and the landscape page. The Texas Department of Motor Vehicles publishes how many vehicles each company has authorized. That count is shown beside fleet figures. It is not a fleet size and it never ranks.

The California filings also split each carrier's miles three ways: waiting for a request, on the way to a pickup, and with a passenger on board. The split is shown as filed on the Waymo financials page and the Zoox deep dive. The shares and per-trip figures under it are marked derived: each is one filed number over another from the same filing, with nothing assumed. No carrier states them, and they are not on the scoreboard or in the data files.

## What is not here yet

- **Other regulator records.** No other state's registration or permit records are shown.
- **Community vehicle counts.** Counts, fares and wait times from community trackers are not used for any figure on this site. For live service maps and vehicle counts in the United States, see [Robotaxi Tracker](https://robotaxitracker.com), an independent community tracker. Its data is its own.

## Corrections

Every figure links to its source. If a number, a date or a label is wrong, write to the contact address at the foot of the page with the link. It will be checked against the source and corrected.`;

// TODO: user to replace with final copy (edit via /admin/site-content/thesis_paragraphs)
const thesis_paragraphs = `Waymo discloses more than any other operator: a weekly ride count, a city list and quarterly trip filings in California. The sections below chart each over time and leave visible the stretches where the company said nothing.

The [scoreboard](/) compares every operator on the same four measures, from company filings, earnings calls and regulator data.`;

// TODO: user to replace with final copy (edit via /admin/site-content/landscape_intro)
const landscape_intro = `Waymo is the only operator that discloses a weekly count of paid rides, as of December 2026. The [scoreboard](/) has the current figures. In the United States, Tesla runs service without a safety monitor in Texas and Florida and files no trip data with any state. Zoox began charging fares in Las Vegas in August 2026. The others are smaller, and most disclose almost nothing. In China, Baidu's Apollo Go reports more cumulative driverless miles than any operator except Waymo. Three Chinese operators are exporting driverless service to the Gulf and Europe.

Each program is tracked as far as its own disclosures allow. A number filed with a regulator is labeled as such, and so is an analyst's reading of a company chart. Blank cells are deliberate: a fleet size left undisclosed is a fact about the operator.`;

// Lane 59: every claim is linked to where it was reported, and the draft
// states no figure. A number on a page needs a source row, a date and a
// tier; a sentence with a link needs only to be true to its source.
// Sources read 2026-12-28.
// TODO: user to replace with final copy (edit via /admin/site-content/landscape_china)
const landscape_china = `On their own statements, the Chinese operators build cheap vehicles, and each says at least one city covers its costs. Baidu builds the RT6 only to be a robotaxi, and [its build cost is reported at a fraction of Waymo's](https://recodechinaai.substack.com/p/as-tesla-enters-the-robotaxi-race). Pony.ai says [its newest vehicles break even across Guangzhou](https://www.eweek.com/news/ponyai-gen7-robotaxi-breakeven-expansion/). WeRide reports positive unit economics there, and [Baidu says one of its markets breaks even](https://technode.com/2026/12/03/chinas-robotaxi-push-puts-its-business-models-to-a-new-test/).

Two caveats travel with those claims. Chinese fares are lower, so ride counts do not translate to comparable revenue. On March 31, 2026, [a system failure stalled Apollo Go cars across Wuhan](https://cnevpost.com/2026/04/29/china-suspends-new-robotaxi-permits-after-baidu-outage/), and China stopped issuing new robotaxi permits. [Permits resumed that summer](https://www.automotiveworld.com/news/china-resumes-robotaxi-permits-after-three-month-freeze/), and some cars in Wuhan came back with safety drivers.

For US observers the export matters most. Apollo Go [runs driverless commercial service in Dubai](/earnings/baidu-q2-2026-6-k-2026-08-18-dd6af0), with rides also offered in the Uber app. WeRide [runs in Abu Dhabi with Uber](https://spectrum.ieee.org/tesla-robotaxi-chinese-competitors). Pony.ai launched in Zagreb in 2026 and [plans a larger European fleet with Uber](https://cnevpost.com/2026/08/14/pony-ai-uber-2000-robotaxis-europe/). Uber is the common rail for nearly every operator other than Waymo, which says as much about Uber as about them.`;

// Framing only since lane 58: the counts are written from the filed rows
// (regulatorLatest, lib/landscape-types.ts), so they cannot go stale here.
// TODO: user to replace with final copy (edit via /admin/site-content/landscape_regulatory)
const landscape_regulatory = `The closest like-for-like comparison in the United States comes from the California Public Utilities Commission. It requires every permitted operator to file the same quarterly data template. Waymo files in the Deployment tier (paid public service). Zoox files in the Pilot tier (passengers allowed, fares not), and Nuro joined the Pilot tier in the second quarter of 2026. Same regulator, same columns, same cadence.

Nuro's filings join the chart as they are published. The newest quarter each carrier has filed is given below, from the filings themselves.`;

// The deep dives (lane 34). Framing only: no count, date or city status.
// Those are written from the rows themselves (deepDiveFacts,
// lib/deep-dives.ts), so a corrected row corrects the page (Codex review,
// pull request 121).

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_tesla_intro)
const deepdive_tesla_intro = `Tesla is the hardest of the ranked operators to measure. No state where it runs without a driver publishes trip counts, and the company discloses little. Most of what follows comes from Tesla's quarterly updates and from what the press has counted.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_tesla_gaps)
const deepdive_tesla_gaps = `Tesla files no trip data with any state. Its California permit covers a conventional vehicle with a driver. The state's utilities commission has said Tesla holds no authorization to carry the public in an autonomous vehicle. Texas publishes how many vehicles each company has authorized and no trip counts. Florida publishes no comparable series.

A blank on this page is a finding: the operator has not said, and no estimate fills it.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_zoox_intro)
const deepdive_zoox_intro = `Zoox is small, early and measured better than its size suggests, because California requires it to file the same quarterly data as Waymo. The company itself says little. Owned by Amazon, it runs a vehicle built only to be a robotaxi, with no steering wheel.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_zoox_gaps)
const deepdive_zoox_gaps = `The California filings on this page are the only trip counts on record. They cover California alone, where Zoox may carry passengers but not charge them. In Amazon's earnings releases Zoox gets a few sentences of progress and no fleet, ride or revenue figure of its own.

A blank on this page is a finding: the operator has not said, and no estimate fills it.`;

export const COPY_DRAFTS = {
  methodology_body,
  thesis_paragraphs,
  landscape_intro,
  landscape_china,
  landscape_regulatory,
  deepdive_tesla_intro,
  deepdive_tesla_gaps,
  deepdive_zoox_intro,
  deepdive_zoox_gaps,
} as const;
export type DraftKey = keyof typeof COPY_DRAFTS;

export function draftFor(key: string): string | null {
  return Object.prototype.hasOwnProperty.call(COPY_DRAFTS, key) ? COPY_DRAFTS[key as DraftKey] : null;
}

// Draft keys the database has no row for yet. The admin lists them and its
// editor opens them, so a draft can be found and edited before it has ever
// been saved (Codex review, pull request 121).
export function missingDraftKeys(existing: readonly string[]): string[] {
  const have = new Set(existing);
  return Object.keys(COPY_DRAFTS).filter((k) => !have.has(k));
}
