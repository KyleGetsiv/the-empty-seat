// lib/chart-tables.ts
// Every component that draws in the browser, beside the server-rendered
// text that carries what it shows. The rule (AGENTS.md, Data principles):
// every published figure is present in the server-rendered HTML as text.
// A test reads the file tree and fails for a chart or map that is not
// listed here, and for a page that renders one without its text.
// Spec: plans/lane-39-machine-readable.md (39b).

export interface BrowserDrawn {
  // The client component that draws.
  component: string;
  // The server component that carries the same values as text.
  text: string;
  // Every file that renders the component, and so must render the text too.
  // ownText: the file prints the same values itself (named in the note).
  usedIn: { file: string; ownText?: string }[];
}

export const BROWSER_DRAWN: readonly BrowserDrawn[] = [
  {
    component: "components/charts/DisclosedRidesChart.tsx",
    text: "components/charts/DisclosedRidesTable.tsx",
    usedIn: [{ file: "components/sections/NationalTrajectory.tsx" }],
  },
  {
    component: "components/operations/QuarterlyTripsChart.tsx",
    text: "components/operations/QuarterlyTripsTable.tsx",
    usedIn: [{ file: "components/sections/Operations.tsx" }],
  },
  {
    component: "components/landscape/CpucComparisonChart.tsx",
    text: "components/landscape/CpucComparisonTable.tsx",
    usedIn: [
      { file: "app/(public)/landscape/page.tsx" },
      // The deep dive charts only the quarters its own table lists, each with its filing linked.
      { file: "components/deepdive/RegulatorQuarters.tsx", ownText: "the quarterly filings table in the same component" },
    ],
  },
  {
    component: "components/operations/CoverageMapClient.tsx",
    text: "components/ui/MapCityList.tsx",
    usedIn: [{ file: "components/sections/Operations.tsx" }],
  },
  {
    component: "components/landscape/OperatorMapClient.tsx",
    text: "components/ui/MapCityList.tsx",
    usedIn: [{ file: "app/(public)/landscape/page.tsx" }],
  },
  {
    // The map on the Tesla and Zoox deep dives (lane 43c).
    component: "components/deepdive/DeepDiveMapClient.tsx",
    text: "components/ui/MapCityList.tsx",
    usedIn: [{ file: "components/deepdive/OperatorDeepDive.tsx" }],
  },
];

// Files that import a drawing library without being a chart or map a page
// renders directly: the inner halves of the three maps, loaded by their
// client wrappers above.
export const DRAWN_INNER: readonly string[] = ["components/operations/CoverageMap.tsx", "components/landscape/OperatorMap.tsx", "components/deepdive/DeepDiveMap.tsx"];
