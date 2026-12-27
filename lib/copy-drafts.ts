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
const methodology_body = `The Empty Seat tracks who is ahead in robotaxis. It compares operators on a small number of measures, shows where each figure comes from, and says how far each one can be trusted. Live maps and wait times are left to other sites. This one reconciles filings, earnings calls, company statements and press reports.

## Four kinds of evidence

Every figure on the site carries one of four labels.

- **Company.** The operator, or its parent, said it in a filing, a results release, an earnings call or an official post.
- **Regulator.** A government body published it or received it in a filing.
- **Press.** A news organization reported it and no company or regulator document confirms it.
- **Community.** A volunteer tracker estimated it.

The labels are shown beside the number, and they change what the number is allowed to do. A community estimate, where one is shown, is there for context and never decides which operator leads a scoreboard row. None is shown today. A press figure is used on the scoreboard only when no company or regulator figure exists for that cell. It carries its label there, and it can lead a row. On the fleet and city pages, press figures are listed apart from company figures and are left out of the ranking.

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
- **Community vehicle counts.** Counts, fares and wait times from community trackers are not used for any figure on this site. For live service maps and vehicle counts in the United States, see [Robotaxi Tracker](https://robotaxitracker.com), an independent community tracker. Its data is its own.

## Corrections

Every figure links to its source. If a number, a date or a label is wrong, write to the contact address at the foot of the page with the link, and it will be checked against the source and corrected.`;

// TODO: user to replace with final copy (edit via /admin/site-content/thesis_paragraphs)
const thesis_paragraphs = `The Empty Seat tracks who is ahead in robotaxis, from company filings, earnings calls and regulator data. The [scoreboard](/) compares every operator on the same four measures.

This page is the Waymo deep dive. Waymo gets one because it discloses the most: a weekly ride count, a city list, and quarterly trip filings in California. The sections below chart each of those over time, with the stretches where the company said nothing left visible.`;

// TODO: user to replace with final copy (edit via /admin/site-content/landscape_intro)
const landscape_intro = `The robotaxi field is no longer a one-company story, but it is still a lopsided one. As of December 2026, Waymo is the only operator that discloses a weekly count of paid rides; the [scoreboard](/) has the current figures. In the United States, Tesla runs service without a safety monitor in Texas and Florida and files no trip data with any state, and Zoox began charging fares in Las Vegas in August 2026. The others are smaller, and most disclose almost nothing. In China, Baidu's Apollo Go reports more cumulative driverless miles than any operator except Waymo, and three Chinese operators are exporting driverless service to the Gulf and Europe.

This page tracks each program at the fidelity its own disclosures allow. Where a company files with a regulator, the number is labeled as such. Where the only figure available is an analyst's reading of a company chart, that is labeled too. Blank cells are deliberate: an operator that has not disclosed a fleet size has told you something.`;

// TODO: user to replace with final copy (edit via /admin/site-content/landscape_china)
const landscape_china = `The Chinese operators run a different game. Baidu's Apollo Go reported 3.2 million fully driverless rides in the first quarter of 2026, a weekly peak above 350,000, on a purpose-built RT6 that Baidu says costs about $28,000 to build. Pony.ai claims per-vehicle unit-economics breakeven in Guangzhou on its seventh-generation kit and puts its vehicle cost at a quarter to a fifth of Waymo's. WeRide says its Abu Dhabi operation turned operationally profitable after removing safety officers.

Two caveats travel with those numbers. Chinese fares are lower, so ride counts do not translate to comparable revenue. And the industry hit a wall in the spring of 2026: a mass outage that froze roughly a hundred Apollo Go vehicles on Wuhan streets in March triggered a nationwide freeze on new permits from April to late July, and Wuhan resumed with safety drivers back in the cars.

The more consequential development for US observers is the export. Apollo Go and WeRide run driverless commercial service in Dubai and Abu Dhabi on the Uber app; Pony.ai operates in Zagreb, Doha, Singapore, and Seoul and has committed 2,000 vehicles across five European cities with Uber. Uber is the common rail for nearly every non-Waymo operator on earth, which is a fact about Uber as much as about any of them.`;

// TODO: user to replace with final copy (edit via /admin/site-content/landscape_regulatory)
const landscape_regulatory = `The most honest comparison available in the United States comes from the California Public Utilities Commission, which requires every permitted operator to file the same quarterly data template. Waymo files in the Deployment tier (paid public service). Zoox files in the Pilot tier (passengers allowed, fares not), and Nuro joined the Pilot tier in the second quarter of 2026. Same regulator, same columns, same cadence.

The gap is enormous and the chart does not hide it: Waymo completed roughly 3.9 million California trips in the first quarter of 2026; Zoox completed about 23,000. But the shape of Zoox's line matters more than its level. Its monthly driverless trips doubled across that quarter, from 5,219 in January to 10,685 in March, before it had charged a single fare. Nuro's filings join the chart as they are published, and will show whether the Uber program follows that curve.`;

// The deep dives (lane 34). Each states only what is on the page beneath it
// or in an approved quote shown there.

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_tesla_intro)
const deepdive_tesla_intro = `Tesla's Robotaxi service began in Austin in June 2025. By the press's count in November 2026 it runs with no one in the driver's seat in eight cities in Texas and Florida. In the San Francisco Bay Area a human drives every car, and that market is not counted as driverless anywhere on this site.

Tesla is the hardest of the six ranked operators to measure. It publishes one figure that fits the scoreboard, cumulative miles, and rounds it. It gives no fleet total and no ride count. Most of what follows is what the company has said in its quarterly updates and what the press has counted.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_tesla_gaps)
const deepdive_tesla_gaps = `- **Fleet.** Tesla gives no total. It has spoken of single cities and single vehicle types, which are not a fleet size and are not ranked as one.
- **Rides.** No weekly or cumulative ride count.
- **Trips filed with a regulator.** None. In California, Tesla runs under a permit for chauffeured service, and the California Public Utilities Commission said in March 2026 that the person in the car is the driver, so Tesla files no trip, mileage or incident data there. Texas and Florida publish no comparable series.

A blank on this page is a finding. It means the operator has not said, and this site does not fill it with an estimate.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_zoox_intro)
const deepdive_zoox_intro = `Zoox, owned by Amazon, runs a vehicle built only to be a robotaxi, with no steering wheel. It began carrying the public in Las Vegas in September 2025 and began charging fares there on August 10, 2026, after a federal exemption allowed it to. San Francisco is on a waitlist, and Austin and Miami carry employees only.

Zoox is small and early, and it is measured better than its size would suggest, because California requires it to file the same quarterly data as Waymo. The company itself says little. None of Zoox's figures on the scoreboard comes from Zoox or Amazon: each is a press report, and is labeled as one.`;

// TODO: user to replace with final copy (edit via /admin/site-content/deepdive_zoox_gaps)
const deepdive_zoox_gaps = `- **Fleet.** No company figure. The figure shown is a press report.
- **Rides.** No ride count from the company. The California filings above are the only trip counts on record, and they cover California alone, where Zoox may carry passengers but not charge them.
- **Its own numbers in Amazon's results.** In Amazon's earnings releases Zoox appears as a few sentences of progress. The one figure among them is a count of cities where it operates, which includes cities where it is only testing.

A blank on this page is a finding. It means the operator has not said, and this site does not fill it with an estimate.`;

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
