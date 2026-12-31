// lib/methodology-versions.ts
// The methodology's version and the log of rule changes shown on
// /methodology. A rule change (what counts as disclosed, how a figure is
// chosen, what "old" means) gets a new entry here in the same pull request
// that makes it. An edit to wording does not. Spec: plans/lane-40-changelog.md.

export interface MethodologyVersion {
  version: string;
  date: string;
  changes: string[];
}

// Newest first.
export const METHODOLOGY_VERSIONS: readonly MethodologyVersion[] = [
  {
    version: "1.7",
    date: "2026-12-30",
    // TODO: user to replace with final copy
    changes: [
      "A figure more than 100 days old is no longer marked. Every figure shows its date, and the data files still flag it.",
      "Unit economics: vehicles per remote assistance agent is now an assumption set beside Waymo's own statement of its staffing, and the agent's cost is by the hour. Miles per vehicle is set beside Waymo's statement of its fleet's weekly miles. Every input is this site's assumption.",
    ],
  },
  {
    version: "1.6",
    date: "2026-12-29",
    // TODO: user to replace with final copy
    changes: [
      "A third model: Waymo unit economics, one vehicle for one year. Its vehicle cost is a third party's estimate with a source. Its other inputs are assumptions a reader can change. Like every model, it is marked as one and kept off the scoreboard, the rankings and the data files.",
    ],
  },
  {
    version: "1.5",
    date: "2026-12-29",
    // TODO: user to replace with final copy
    changes: [
      "Scoreboard columns: Waymo, Tesla and Zoox come first, in that order. The other operators follow by rows led. Column order is placement and ranks no one; bold still marks each row's leader.",
    ],
  },
  {
    version: "1.4",
    date: "2026-12-28",
    // TODO: user to replace with final copy
    changes: [
      "A figure converted from kilometers is shown to three digits. The note beside it gives the source's own number and the arithmetic. Rankings and the data files keep the full value.",
    ],
  },
  {
    version: "1.3",
    date: "2026-12-28",
    // TODO: user to replace with final copy
    changes: [
      "A third kind of number, beside disclosed and model: derived. A derived figure is one filed number over another from the same regulator filing, with nothing assumed. It is marked derived and kept off the scoreboard, the rankings and the data files. The first are the shares of California miles with and without a passenger.",
    ],
  },
  {
    version: "1.2",
    date: "2026-12-28",
    // TODO: user to replace with final copy
    changes: [
      "A second model: Waymo's paid rides per vehicle per day, a stated paid ride count over a stated fleet size. It is marked as a model and kept off the scoreboard, the rankings and the data files, as the revenue build is.",
    ],
  },
  {
    version: "1.1",
    date: "2026-12-28",
    // TODO: user to replace with final copy
    changes: [
      "The site now carries one model: the Waymo revenue build. Until this version nothing on the site was estimated. A model value is marked as a model wherever it appears, and is kept off the scoreboard, the rankings and the data files.",
    ],
  },
  {
    version: "1.0",
    date: "2026-12-28",
    // TODO: user to replace with final copy
    changes: ["The first numbered version: the rules as they stood on the day the changelog began. Rule changes are listed here from this version on."],
  },
];

export function currentMethodologyVersion(): MethodologyVersion {
  return METHODOLOGY_VERSIONS[0];
}
