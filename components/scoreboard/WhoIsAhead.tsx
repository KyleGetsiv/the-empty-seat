// The scoreboard on real data, as a section any page can render. The
// homepage renders it (plans/lane-7-home-scoreboard.md); /scoreboard
// redirects there. Specs: plans/lane-1-scoreboard-live.md for the rules,
// plans/lane-6-data-refresh.md for the per-figure rows.

import { PAGE_COPY } from "@/lib/page-copy";
import { capital, countWord, scoreboardTakeaway } from "@/lib/takeaways";
import { LinkedSentence } from "@/components/ui/LinkedSentence";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Scoreboard } from "@/components/scoreboard/Scoreboard";
import { buildScoreboard, type Measure } from "@/lib/scoreboard";
import { asOfRange, getScoreboardLiveInput, staleCellKeys, STALE_AFTER_DAYS } from "@/lib/scoreboard-data";
import { SUPERVISION_LABEL } from "@/lib/landscape-types";
import { AS_OF_DATE_LABEL, AUTONOMOUS_MILES_LABEL, RECORDED_DATE_LABEL } from "@/lib/scoreboard-copy";
import { TestingLine } from "@/components/scoreboard/TestingLine";
import { TexasAuthorizedLine } from "@/components/regulators/TexasAuthorized";
import { PartialLine } from "@/components/scoreboard/PartialLine";
import type { ReactNode } from "react";
import { DatasetJsonLd } from "@/components/data/DatasetJsonLd";
import { siteOrigin } from "@/lib/site";
import { CHANGED_WITHIN_DAYS, changedCellKeys } from "@/lib/changelog";
import { getFigureChangesSince } from "@/lib/changelog-data";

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
  // Cells whose shown figure the change log wrote in the last 30 days.
  const now = new Date();
  const log = await getFigureChangesSince(new Date(now.getTime() - CHANGED_WITHIN_DAYS * 86_400_000));
  const changed = changedCellKeys(log.rows, log.lookups, data, now);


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
  // Its own fact with its own sources, shown under the cities figure.
  const cellBelow: Record<string, Partial<Record<Measure, (hasFigure: boolean) => ReactNode>>> = {};
  for (const [slug, line] of Object.entries(input.testing)) {
    cellBelow[slug] = { cities_live: (hasFigure) => <TestingLine line={line} hasLiveCount={hasFigure} /> };
  }
  // What is known of a figure that is not disclosed as a whole. Shown only
  // under an empty cell; never the cell's figure (plans/lane-33).
  for (const [slug, lines] of Object.entries(input.partials)) {
    for (const [measure, line] of Object.entries(lines) as [Measure, NonNullable<(typeof lines)[Measure]>][]) {
      cellBelow[slug] = { ...cellBelow[slug], [measure]: (hasFigure: boolean) => (hasFigure ? null : <PartialLine line={line} />) };
    }
  }
  // The Texas DMV's count of authorized vehicles, under an empty fleet cell
  // and beside any partial figure, each labeled for what it is (the owner's
  // choice, 2026-12-27: show both). Beside a real fleet figure it is left
  // off: two numbers in one cell would read as a disagreement.
  for (const [slug, point] of Object.entries(input.authorized)) {
    const partial = input.partials[slug]?.fleet_size;
    cellBelow[slug] = {
      ...cellBelow[slug],
      fleet_size: (hasFigure: boolean) =>
        hasFigure ? null : (
          <span className="flex flex-col gap-2">
            {partial && <PartialLine line={partial} />}
            <TexasAuthorizedLine point={point} />
          </span>
        ),
    };
  }
  return (
    <Container className="py-16">
      <DatasetJsonLd origin={siteOrigin()} range={range} />
      <Heading level={1}>{PAGE_COPY.home.heading}</Heading>
      {/* The first sentences are computed from the table below (plans/voice.md). */}
      <p className="mt-4 max-w-2xl text-foreground">{scoreboardTakeaway(data)}</p>
      <p className="mt-2 max-w-2xl text-muted">{PAGE_COPY.home.read}</p>
      {range && (
        <p className="mt-3 max-w-2xl text-sm text-foreground">
          {range.oldest === range.newest
            ? `Every figure is dated ${formatDate(range.newest)}.`
            : `Figures are dated ${formatDate(range.oldest)} to ${formatDate(range.newest)}.`}{" "}
          {`${PAGE_COPY.home.sources} `}
          {stale.length > 0 && `${capital(countWord(stale.length))} ${stale.length === 1 ? "is" : "are"} over ${STALE_AFTER_DAYS} days old and marked "old".`}
        </p>
      )}
      {changed.length > 0 && (
        <p className="mt-2 max-w-2xl text-sm text-foreground">
          {changed.length === 1 ? "One figure" : `${capital(countWord(changed.length))} figures`} changed in the last {CHANGED_WITHIN_DAYS} days and{" "}
          {changed.length === 1 ? "is" : "are"} marked &quot;changed&quot;. The{" "}
          <a href="/changelog" className="underline underline-offset-2 hover:text-accent">
            changelog
          </a>{" "}
          lists each one.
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
          cellBelow={cellBelow}
          measureLabels={{ driverless_miles: AUTONOMOUS_MILES_LABEL }}
          compact
          changedCells={changed}
        />
      </div>
      <p className="mt-4 max-w-2xl text-sm text-muted">
        <LinkedSentence text={PAGE_COPY.home.cite} phrase="data page" href="/data" />
      </p>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        {PAGE_COPY.home.download}{" "}
        <a href="/data/scoreboard.csv" className="underline underline-offset-2 hover:text-accent" download>
          CSV
        </a>
        {" · "}
        <a href="/data/scoreboard.json" className="underline underline-offset-2 hover:text-accent" download>
          JSON
        </a>
      </p>
      {input.withheld.length > 0 && (
        <p className="mt-6 max-w-2xl text-sm text-foreground">
          {input.withheld.length === 1 ? "One figure is" : `${input.withheld.length} figures are`} held back because the
          source link is missing from our records. A number without a source is not shown or ranked here.
        </p>
      )}
      {input.emerging.length > 0 && (
        <p className="mt-10 max-w-2xl text-sm text-muted">
          Not ranked yet: {input.emerging.map((e) => e.name).join(", ")}.
        </p>
      )}
      {/* TODO: user to replace with final copy */}
      <p className="mt-10 max-w-2xl text-sm text-muted">
        <LinkedSentence text={PAGE_COPY.home.deepDives} phrase="deep dive" href="/deep-dives" />
      </p>
    </Container>
  );
}
