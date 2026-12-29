// The four scoreboard measures for one operator, rendered with the same
// cell the scoreboard uses. Spec: plans/lane-2-operator-profiles.md.

import { CellBody, MEASURE_LABEL } from "@/components/scoreboard/Scoreboard";
import { Tooltip } from "@/components/ui/Tooltip";
import { MEASURES, type Measure } from "@/lib/scoreboard";
import { AS_OF_DATE_LABEL, AUTONOMOUS_MILES_LABEL, RECORDED_DATE_LABEL } from "@/lib/scoreboard-copy";
import { disclosedLine, type ProfileFigures } from "@/lib/operators";
import { CiteDisclosure } from "@/components/ui/CiteDisclosure";
import { FIGURE_ANCHOR, figureCitation } from "@/lib/citations";

export function DisclosedFigures({
  figures,
  milesNote,
  citiesNote = null,
  cite = null,
}: {
  figures: ProfileFigures;
  milesNote: string | null;
  // The page's own city records, where they differ from a press or
  // community count of cities live (cityRecordsNote, lib/deep-dives.ts).
  citiesNote?: string | null;
  // Who the figures belong to and where the page lives, for the citation
  // under each figure. Absent, no citation is offered.
  cite?: { operator: string; slug: string; origin: string } | null;
}) {
  const labelFor = (m: Measure) => (m === "driverless_miles" ? AUTONOMOUS_MILES_LABEL : { ...MEASURE_LABEL[m], explain: undefined });
  return (
    <section aria-labelledby="figures-heading">
      <h2 id="figures-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
        Disclosed figures
      </h2>
      <p className="mt-1 text-sm text-muted">{disclosedLine(figures)}</p>
      <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
        {MEASURES.map((m) => {
          const label = labelFor(m);
          const citation = cite
            ? figureCitation({
                ...cite,
                measure: m,
                cell: figures.cells[m],
                caveat: figures.caveats[m] ?? null,
                datedAsOf: figures.datedAsOf.includes(m),
                scope: figures.scopeNotes[m] ?? null,
                note: m === "driverless_miles" ? milesNote : null,
              })
            : null;
          return (
            <div key={m} id={FIGURE_ANCHOR[m]} className="scroll-mt-24">
              <dt>
                <span className="block text-sm text-foreground">
                  {label.explain ? (
                    <Tooltip content={label.explain}>
                      <span className="cursor-help border-b border-dotted border-muted">{label.label}</span>
                    </Tooltip>
                  ) : (
                    label.label
                  )}
                </span>
                <span className="block text-xs text-muted">{label.note}</span>
              </dt>
              <dd className="mt-2">
                <CellBody
                  cell={figures.cells[m]}
                  isLeader={false}
                  stale={figures.stale.includes(m)}
                  note={[m === "driverless_miles" ? milesNote : null, figures.scopeNotes[m] ?? null, m === "cities_live" ? citiesNote : null].filter(Boolean).join(" · ") || null}
                  withheld={figures.withheld.includes(m)}
                  dateLabel={figures.datedAsOf.includes(m) ? AS_OF_DATE_LABEL : RECORDED_DATE_LABEL}
                  staleSince={figures.datedAsOf.includes(m)}
                  caveat={figures.caveats[m] ?? null}
                />
                {citation && !figures.withheld.includes(m) && <CiteDisclosure citation={citation} />}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
