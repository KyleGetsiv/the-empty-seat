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
  changelog: {
    heading: "Changelog",
    read: "Each line is written by the database at the moment of the change.",
    limits: "Earlier changes are not listed. Days are in UTC. Edits to notes and wording are not logged.",
    description: "Every figure added, updated, corrected or removed on The Empty Seat, each city status that moved and each set of earnings quotes published, newest first.",
  },
} as const;

// Every string, with where it is from, for the voice check.
export function allPageCopy(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const [page, entries] of Object.entries(PAGE_COPY)) {
    for (const [key, text] of Object.entries(entries)) out.push({ where: `${page}.${key}`, text });
  }
  return out;
}
