// lib/page-copy.ts
// The fixed wording of the public pages: headings, the "how to read this"
// lines, and search descriptions. Spec: plans/voice.md.
//
// One file so the wording can be read in one sitting and held to one set of
// rules (scripts/test-voice.ts reads every string here). The first sentence
// of a page is not here: it is computed from the page's data in
// lib/takeaways.ts.
//
// Every string below is a draft until the owner says otherwise.
// TODO: user to replace with final copy

export const PAGE_COPY = {
  home: {
    heading: "Who is ahead",
    read: "Bold marks each row's leader. There is no blended score: the measures do not add up.",
    sources: "Each date links to its source. A figure is the company's own unless marked. Tap a number for details.",
    cite: "To cite a figure, open the operator's page: each figure there has a citation to copy. The whole table is on the data page as files.",
    deepDives: "Waymo, Tesla and Zoox each have a deep dive: cities, filings and milestones over time.",
    download: "Download the table:",
    disclosuresHeading: "Latest from earnings filings",
    disclosuresRead: "The newest operating figures from company filings and earnings calls, in the company's own words. Targets are left to the document pages. Each quote was checked word for word against its document.",
    disclosuresLimit: "At most two are shown from one document.",
    disclosuresAll: "All earnings quotes, by company and document",
    changesHeading: "Latest changes",
    changesRead: "The newest lines of the changelog: figures added or corrected, and cities whose status moved.",
  },
  fleet: {
    heading: "Fleet size, as stated",
    read: "The companies count different things: vehicles in service, vehicles built, or every automated vehicle they run.",
    order: "The table holds what companies and the press have said, ordered only among figures of the same kind.",
    description: "Robotaxi fleet sizes as each operator states them: every figure on file, with its date, source and kind of evidence.",
  },
  cities: {
    heading: "Where robotaxis run",
    read: "Cities are ranked by operators carrying public riders, counting only what a company or a regulator confirms. Press reports are shown and labeled, never counted.",
    description: "Where robotaxi operators run, city by city: who carries public riders, who is testing, and the source for each.",
  },
  earnings: {
    heading: "What the companies say",
    read: "Each document is stored whole and searched for passages about a robotaxi operator. Every statement found is quoted word for word and checked against the stored copy. A document with none is listed too.",
    description: "Company filings and earnings calls, read for what they say about robotaxi operators. Every quote is checked word for word against the source.",
  },
  deepDives: {
    heading: "Deep dives",
    intro: "Waymo, Tesla and Zoox each get a page: what the operator discloses, where it runs, what a regulator's files show and what is missing.",
    description: "One page each on Waymo, Tesla and Zoox: what each discloses, where it runs, and what is missing.",
  },
  data: {
    heading: "Data",
    read: "Free to use with credit.",
    rebuilt: "The files are rebuilt from the same reviewed data as the homepage, within the hour.",
    description: "The Empty Seat scoreboard as CSV and JSON files: every figure with its date, who stated it and its source. Free to use with credit.",
  },
  freshness: {
    heading: "Data freshness",
    read: "Each entry is a scheduled job that reads one outside source. Dates are in UTC.",
    asOf: "This page was built on",
    how: "A read is successful when the source answered and gave the job what it expected. A source is late when no read has succeeded within the time its schedule allows.",
    quiet: "For earnings calls, a check that finds no new call is not counted as a successful read. Most weeks no company holds one, so that source has the longest limit.",
    log: "The log of reads began in December 2026. A source with no successful read since then says so, with the day its log began.",
    notScheduled: "Company statements and press reports are not on a schedule. They are entered as they are found, and each figure carries its own date.",
    changes: "What each read changed on the site is in the",
    fromData: "When each source was last read is on the",
    description: "When The Empty Seat last read each scheduled source successfully: regulator reports, SEC filings and earnings calls, with the newest record from each.",
  },
  waymoFinancials: {
    heading: "Estimated financials and unit economics",
    buildHeading: "Revenue build",
    buildJump: "Revenue build, a model of ride revenue.",
    units: "Rides in thousands. Dollars in millions, except the fare.",
    scrollHint: "The latest period is on the right. Scroll sideways for earlier ones.",
    kinds: "Three kinds of number are on this page, and each is marked.",
    kindDisclosed: "Disclosed: a weekly count of paid rides that Waymo or Alphabet stated, linked to its source.",
    kindAssumption: "Assumption: the fare per paid ride. Waymo discloses none.",
    kindModel: "Model: worked out from the two above. A model value is never a reported figure.",
    // The owner's choice of 2026-12-28 (option A): the reason for $20 is
    // Obi's measurement, linked beside the sentence (FARE_REASON_SOURCE).
    // Obi's own number is not printed. A number on a page needs a source
    // row, an as-of date and a tier (AGENTS.md, Data correctness; Codex
    // review, pull request 168), and a price tracker's average has no
    // table to live in yet. The reader gets it one tap away, at the source.
    fareNote: "Waymo discloses no average fare. $20 is this site's assumption, near the average Bay Area price Obi measured for a Waymo ride in late 2025. Type another fare to see the build at it.",
    fareSource: "Obi's figures, as reported by TechCrunch",
    method: "Between two disclosures, the weekly pace is taken to move in a straight line. Rides in a quarter are the area under that line. Revenue is rides times the fare.",
    edges: "Nothing is modelled before the first disclosure or after the latest one. The first and last quarters are part quarters, and so are their years.",
    limits: "The build counts one fare per ride and nothing else: no tips, no fees, and no adjustment for rides booked through a partner's app.",
    floors: "A count stated as a floor, \"more than\" a number, enters the build as that number. Alphabet reports no Waymo revenue to check any of this against.",
    paid: "The build stands only on counts of paid rides. A count whose note on file says its rides were not all paid is listed under Not used, and the build starts after it.",
    inputs: "Every count the build stands on, oldest first. Each links to where it was stated.",
    notUsed: "Weekly ride counts on file that the build does not use, each with the reason.",
    download: "The build by quarter, at $20 a ride, as a file. Each column that holds a model value or the assumption says so in its name.",
    fromWaymo: "A model of ride revenue built on these counts, at an assumed fare, is on the financials page.",
    description: "Waymo's ride revenue and rides per vehicle as models, each marked as one, and its California miles with and without a passenger as filed with the regulator.",
  },
  waymoFinancialsTeaser: {
    heading: "Financials",
    lead: "Alphabet reports no revenue for Waymo alone. The financials page sets what Alphabet does report beside three models built on Waymo's stated ride counts.",
    holdsReported: "Other Bets revenue by quarter, as Alphabet reports it.",
    holdsBuild: "A revenue build from stated weekly paid rides, at a fare the reader can change.",
    holdsUtilization: "Paid rides per vehicle per day, a second model.",
    holdsUnit: "Unit economics: revenue, contribution margin and payback for one vehicle, a third model.",
    holdsMiles: "California miles with and without a passenger, from the regulator.",
    ribbonNote: "Four model figures at this site's starting assumptions; Waymo reports none of them. Contribution profit excludes overhead. The page shows every assumption and lets you change it.",
    button: "Open estimated financials and unit economics",
  },
  waymoSections: {
    navLabel: "Sections of this page",
    trajectory: "Trajectory",
    operations: "Operations",
    vehicles: "Vehicles",
    milestones: "Milestones",
    financials: "Financials",
  },
  deepDiveSections: {
    navLabel: "Sections of this page",
    figures: "Figures",
    texas: "Texas",
    map: "Where it runs",
    cities: "Cities",
    vehicles: "Vehicles",
    filings: "Regulator filings",
    earnings: "Earnings",
    milestones: "Milestones",
    gaps: "Not disclosed",
  },
  // The vehicles section of a deep dive (lane 66c). The first sentence is
  // counted from the cards (lib/vehicles.ts, vehiclesLine); `lead` follows it.
  vehicles: {
    heading: "Vehicles",
    // Not shown: the drawing's name for a screen reader.
    illustration: "Illustration",
    inService: "In service",
    announced: "Announced, not yet in service",
    maker: "Maker",
    baseVehicle: "Base vehicle",
  },
  // Waymo unit economics, the third model (lane 67b). The first sentence is
  // worked out from the statement (lib/waymo-unit-economics.ts, unitTakeaway).
  unitEconomics: {
    heading: "Unit economics",
    jump: "Unit economics, a model of one vehicle for one year.",
    notProfit: "Contribution profit excludes fixed costs: rider support, mapping, R&D and corporate overhead. Nothing on file states them. It is not operating income.",
    credit: "The cost lines follow Freda Duan's model of Waymo in Robonomics. Her cleaning line is folded into depot and field operations.",
    inputsHeading: "Assumptions",
    fromDuan: "starts at the value in",
    fromSite: "this site's assumption, near",
    fareNote: "this site's assumption, the same fare as the revenue build",
    ridesNote: "starts at this site's model figure for",
    scrollHint: "Scroll sideways for the second vehicle.",
    perYear: "Per vehicle, per year. Every figure in this table is a model value.",
    vehicleCost: "Vehicle cost",
    shareBefore: "Contribution margin",
    shareAfter: "Contribution margin after depreciation",
    payback: "Payback period",
    reset: "Reset assumptions",
  },
  otherBets: {
    heading: "Reported by Alphabet",
    jump: "Other Bets revenue, as Alphabet reports it.",
    units: "Dollars in millions.",
    scrollHint: "The latest quarter is on the right. Scroll sideways for earlier ones.",
    line: "Other Bets revenue",
    lineTag: "disclosed, the segment, not Waymo alone",
    segment: "Alphabet reports no revenue for Waymo alone. Other Bets is the smallest unit it reports that holds Waymo.",
    source: "Each figure was read from Alphabet's own filing and links to that filing's page here. Only quarters with a reading on file are shown. None is used by the model below.",
    leftOut: "Not shown:",
  },
  waymoUtilization: {
    heading: "Rides per vehicle",
    scrollHint: "The latest date is on the right. Scroll sideways for earlier ones.",
    method: "Paid rides a week, over seven days, over vehicles. Each fleet size is set against the ride count stated for the same day. Where none was, the pace is read off the revenue build's straight line.",
    fleet: "The fleet is every vehicle Waymo counts. Cars in testing, in cities not yet open and in the depot carry no riders, and they lower the figure.",
    floors: "Where both inputs are stated as \"more than\" a number, the result is neither a floor nor a ceiling. Waymo states no rides per vehicle to check it against.",
    others: "No other operator states both a paid ride count and a fleet size, so none has this figure here.",
    notUsed: "Fleet sizes on file for Waymo that the figure does not stand on, each with the reason.",
    jump: "Paid rides per vehicle per day, a second model.",
  },
  cpucMiles: {
    heading: "Miles with and without a passenger",
    scrollHint: "The latest quarter is on the right. Scroll sideways for earlier ones.",
    source: "Each carrier files these figures every month with the California Public Utilities Commission. Each quarter's heading links to its filing.",
    derived: "The lines marked derived are this site's arithmetic on one filing: one filed number over another. No carrier states them.",
    limits: "California only. No other state publishes this split, so nothing here describes a carrier's other cities.",
    leftOut: "Not shown:",
    waymoPermit: "Waymo files under its deployment permit, which allows fares.",
    zooxPermit: "Zoox files under a pilot permit, which allows passengers and no fares.",
    jump: "California miles with and without a passenger, from the regulator.",
  },
  changelog: {
    heading: "Changelog",
    read: "Each line is written by the database at the moment of the change.",
    limits: "Earlier changes are not listed. Days are in UTC. Edits to notes and wording are not logged.",
    description: "Every figure added, updated, corrected or removed on The Empty Seat, each city status that moved and each set of earnings quotes published, newest first.",
  },
} as const;

// The two longer drafts on the earnings page. Each is shown only while the
// site_content row of the same name is empty; the owner's text wins.
// TODO: user to replace with final copy (edit via /admin/site-content/earnings_intro)
export const EARNINGS_INTRO_DRAFT = `Alphabet does not report Waymo: no revenue line, no segment, no margin. What exists is a scatter of sentences. A number Sundar Pichai gives on a call. A clause in a 10-K risk factor. A figure in an Other Bets table that includes Waymo and six other businesses. Read in sequence, they are the only first-party record of Waymo's pace.

This section is that sequence. Every Alphabet 10-K, 10-Q, earnings release and earnings call since 2023 is stored whole, searched for passages that mention Waymo or Other Bets, and quoted. Nothing here is paraphrase. Every quote was checked character by character against the source document before it was stored.

Documents where no passage matched are listed too, and say so.`;

// TODO: user to replace with final copy (edit via /admin/site-content/earnings_methodology)
export const EARNINGS_METHOD_DRAFT = `**How a quote gets here.** Filings arrive from the SEC's own submissions API: the 10-K, the 10-Q, and the 8-K earnings releases, where the segment tables live. Call transcripts arrive from published sitemaps, never by guessing URLs. Each document is stored whole, so extraction can be run again on the exact bytes that were read.

**What the model does, and what it is not trusted to do.** The document is split into labeled passages. Only passages that mention a robotaxi operator or the subject itself, plus one neighbor for context, are sent to the model. The model returns quotes and points at the passage each came from. It is not trusted to transcribe. Every returned quote is matched character by character against the passage it cites. A quote that does not appear there word for word is discarded and logged, never corrected. Speaker names come from the transcript's own turn structure, not from the model.

**What is published by rule.** A quote that passes the word-for-word check is published without waiting for a person. A company's own figure for one of the four scoreboard measures is published under two conditions. Two AI models from different developers read the passage separately and agree, and the wording passes a set of checks. Everything else waits for review, including any disagreement between the two models and any figure that conflicts with one already published. Everything published by rule is logged and can be withdrawn. The [methodology](/methodology) has the rule in full.

**What this page cannot tell you.** Companies choose what to say. A quarter of silence is a fact about a company's disclosure, not about its business. Figures given on a call are not audited segment reporting. Where a quarter's transcript was never published, the document is absent, not assumed.`;

// Every string, with where it is from, for the voice check.
export function allPageCopy(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const [page, entries] of Object.entries(PAGE_COPY)) {
    for (const [key, text] of Object.entries(entries)) out.push({ where: `${page}.${key}`, text });
  }
  return out;
}
