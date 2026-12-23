// The scoreboard on real data, as a section any page can render. The
// homepage renders it (plans/lane-7-home-scoreboard.md); /scoreboard
// redirects there. Specs: plans/lane-1-scoreboard-live.md for the rules,
// plans/lane-6-data-refresh.md for the per-figure rows.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Scoreboard } from "@/components/scoreboard/Scoreboard";
import { buildScoreboard, type Measure } from "@/lib/scoreboard";
import { asOfRange, getScoreboardLiveInput, staleCellKeys, STALE_AFTER_DAYS, testingNote } from "@/lib/scoreboard-data";
import { SUPERVISION_LABEL } from "@/lib/landscape-types";
import { AS_OF_DATE_LABEL, AUTONOMOUS_MILES_LABEL, RECORDED_DATE_LABEL } from "@/lib/scoreboard-copy";

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export async function WhoIsAhead() {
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
  // Under each cities figure: how many more cities the operator is testing
  // in, from the cities on file (owner decision, 2026-12-22). The count in
  // the cell is cities it is live in; a footprint that includes test cities
  // is not shown as a count at all.
  for (const op of input.ranked) {
    const note = testingNote(input.testing[op.slug] ?? 0, op.cells.cities_live?.value != null);
    if (!note) continue;
    const existing = cellNotes[op.slug]?.cities_live;
    cellNotes[op.slug] = { ...cellNotes[op.slug], cities_live: existing ? `${existing} · ${note}` : note };
  }
  const allAsOf = input.ranked.every((op) =>
    (Object.keys(op.cells) as Measure[]).every((m) => op.cells[m]?.value == null || input.asOfCells.includes(`${op.slug}:${m}`)),
  );

  return (
    <Container className="py-16">
      <Heading level={1}>Who is ahead</Heading>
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
      {/* TODO: user to replace with final copy */}
      <p className="mt-10 max-w-2xl text-sm text-muted">
        Waymo is covered in more depth, with its ride volumes, cities and milestones over time, in the{" "}
        <Link href="/waymo" className="underline underline-offset-2 hover:text-accent">
          Waymo deep dive
        </Link>
        .
      </p>
    </Container>
  );
}
