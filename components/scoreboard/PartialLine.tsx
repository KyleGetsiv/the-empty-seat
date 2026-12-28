// The small line under "Not disclosed": what part of the figure is known.
// Spec: plans/lane-33-partial-figure.md. Its own fact with its own source.
// It is never the cell's figure: not ranked, not bold, not counted.

import { Tooltip } from "@/components/ui/Tooltip";
import { formatBounded, formatDate, formatMonthYear, TIER_LABEL, TIER_WORD } from "@/components/scoreboard/Scoreboard";
import type { PartialLine as PartialLineData } from "@/lib/scoreboard-data";

export function PartialLine({ line }: { line: PartialLineData }) {
  const tierWord = TIER_WORD[line.tier];
  return (
    <span className="flex flex-col gap-0.5 text-xs text-muted">
      <Tooltip
        content={
          <span className="flex flex-col gap-1.5">
            <span>Part of the figure, not the whole of it. It is not ranked and does not count as a disclosed fleet size.</span>
            <span>{TIER_LABEL[line.tier].explain}</span>
            <span>As of {formatDate(line.asOf)}.</span>
            {line.notes && <span>{line.notes}</span>}
          </span>
        }
      >
        <span className="cursor-help text-foreground">
          {formatBounded(line.value, line.notes)} {line.covers}
        </span>
      </Tooltip>
      <span className="flex flex-wrap items-baseline gap-x-1">
        <a href={line.sourceUrl} target="_blank" className="whitespace-nowrap underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent" rel="noopener noreferrer">
          {formatMonthYear(line.asOf)}
        </a>
        {tierWord && <span>· {tierWord}</span>}
      </span>
    </span>
  );
}
