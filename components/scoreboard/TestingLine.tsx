// The small line under a cities figure: "Testing in N more".
// Spec: plans/lane-8-testing-cities.md. Its own fact, with its own sources.

import { Tooltip } from "@/components/ui/Tooltip";
import { testingNote, type TestingLine as TestingLineData } from "@/lib/testing-cities";
import type { SourceTier } from "@/lib/scoreboard";

const TIER_WORDS: Record<SourceTier, string> = {
  company_disclosed: "company",
  regulatory: "regulator",
  press_reported: "press",
  community_tracked: "community",
};

// What the tooltip holds: every counted city, its date and its source.
export function TestingCityList({ line }: { line: TestingLineData }) {
  return (
    <span className="flex flex-col gap-1.5">
      <span>
        Cities where the operator runs with its own employees as the only riders. Not counted as live, and not part of
        any ranking.
      </span>
      {line.cities.map((c) => (
        <span key={c.name} className="block">
          {c.name}: as of {c.asOf}, {TIER_WORDS[c.tier]},{" "}
          <a href={c.sourceUrl} target="_blank" className="underline underline-offset-2" rel="noopener noreferrer">
            source
          </a>
        </span>
      ))}
    </span>
  );
}

export function TestingLine({ line, hasLiveCount }: { line: TestingLineData; hasLiveCount: boolean }) {
  const text = testingNote(line.cities.length, hasLiveCount);
  if (text === null) return null;
  return (
    <span className="block text-xs text-muted">
      <Tooltip content={<TestingCityList line={line} />}>
        <span className="cursor-help border-b border-dotted border-muted">{text}</span>
      </Tooltip>{" "}
      <span>({TIER_WORDS[line.tier]})</span>
    </span>
  );
}
