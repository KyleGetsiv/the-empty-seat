// The scoreboard on real data. Spec: plans/lane-1-scoreboard-live.md.
// Not the homepage and not in the navigation yet: the snapshots behind it
// date from August 2026 and are being refreshed through review
// (plans/lane-6-data-refresh.md). The page says how old its figures are.

import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Scoreboard } from "@/components/scoreboard/Scoreboard";
import { buildScoreboard, type Measure } from "@/lib/scoreboard";
import { asOfRange, getScoreboardLiveInput, staleCellKeys, STALE_AFTER_DAYS } from "@/lib/scoreboard-data";
import { SUPERVISION_LABEL } from "@/lib/landscape-types";
import { AS_OF_DATE_LABEL, AUTONOMOUS_MILES_LABEL, RECORDED_DATE_LABEL } from "@/lib/scoreboard-copy";

export const revalidate = 3600;

export const metadata = {
  title: "Who is ahead | The Empty Seat",
  description:
    "Robotaxi operators compared on fleet size, cities live, autonomous miles and paid rides, each figure with its source, its date and how far to trust it.",
};

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function ScoreboardPage() {
  const input = await getScoreboardLiveInput();
  const data = buildScoreboard(input.ranked);
  // The day this page was rendered. ISR re-renders hourly, so the stale
  // markers move forward on their own.
  const today = new Date().toISOString().slice(0, 10);
  const stale = staleCellKeys(input.ranked, today);
  const range = asOfRange(input.ranked);

  // The miles column holds each operator's own definition of autonomous
  // miles. Where a program does not run fully driverless, say so in the cell.
  const cellNotes: Record<string, Partial<Record<Measure, string>>> = {};
  for (const [slug, supervision] of Object.entries(input.supervision)) {
    if (supervision && supervision !== "driverless") {
      cellNotes[slug] = { driverless_miles: `Supervision: ${SUPERVISION_LABEL[supervision].toLowerCase()}` };
    }
  }

  // A figure narrower than worldwide says so in its cell.
  for (const [slug, notes] of Object.entries(input.scopeNotes)) {
    for (const [measure, note] of Object.entries(notes) as [Measure, string][]) {
      const existing = cellNotes[slug]?.[measure];
      cellNotes[slug] = { ...cellNotes[slug], [measure]: existing ? `${existing} · ${note}` : note };
    }
  }
  const allAsOf = input.ranked.every((op) =>
    (Object.keys(op.cells) as Measure[]).every((m) => op.cells[m]?.value == null || input.asOfCells.includes(`${op.slug}:${m}`)),
  );

  return (
    <Container className="py-16">
      <Heading level={2}>Who is ahead</Heading>
      {/* TODO: user to replace with final copy */}
      <p className="mt-4 max-w-2xl text-muted">
        Six robotaxi operators on four measures. The highest figure in each row is bold, and the operator that leads
        the most rows sits on the left. There is no blended score: the measures are not alike enough to add up, and
        most operators do not disclose all four.
      </p>
      {range && (
        <p className="mt-3 max-w-2xl text-sm text-foreground">
          {range.oldest === range.newest
            ? `Every figure below is dated ${formatDate(range.newest)}.`
            : `Figures below are dated between ${formatDate(range.oldest)} and ${formatDate(range.newest)}.`}{" "}
          {!allAsOf &&
            "A date marked \"as of\" is the figure's own; one marked \"recorded\" is when we entered it, and the disclosure behind it can be older. "}
          {stale.length > 0 &&
            `${stale.length} of them are more than ${STALE_AFTER_DAYS} days old and are marked. Each figure links to its source.`}
        </p>
      )}
      <div className="mt-10">
        <Scoreboard
          data={data}
          caption="Robotaxi operators compared on fleet size, cities live, autonomous miles and paid rides per week"
          staleCells={stale}
          withheldCells={input.withheld}
          dateLabel={RECORDED_DATE_LABEL}
          asOfCells={input.asOfCells}
          cellCaveats={input.caveats}
          asOfLabel={AS_OF_DATE_LABEL}
          operatorHrefBase="/operators"
          cellNotes={cellNotes}
          measureLabels={{ driverless_miles: AUTONOMOUS_MILES_LABEL }}
        />
      </div>
      {input.withheld.length > 0 && (
        <p className="mt-6 max-w-2xl text-sm text-foreground">
          {input.withheld.length === 1 ? "One figure is" : `${input.withheld.length} figures are`} held back because the
          source link is missing from our records. A number without a source is not shown or ranked here.
        </p>
      )}
      {input.emerging.length > 0 && (
        <p className="mt-10 max-w-2xl text-sm text-muted">
          Not ranked yet, because too little is disclosed to compare: {input.emerging.map((e) => e.name).join(", ")}.
        </p>
      )}
    </Container>
  );
}
