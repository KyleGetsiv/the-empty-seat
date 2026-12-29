// What Alphabet reports for the segment Waymo sits in, above the Waymo
// revenue model (lane 60). Disclosed figures, each a link to the page of the
// filing it was read from. Never bold, never an input to the model.

import { OpenAtEnd } from "@/components/ui/OpenAtEnd";
import { WideTable } from "@/components/ui/WideTable";
import { PAGE_COPY } from "@/lib/page-copy";
import {
  otherBetsTakeaway,
  showMillions,
  type OtherBetsResult,
} from "@/lib/other-bets";

const COPY = PAGE_COPY.otherBets;
const stub =
  "sticky left-0 z-10 w-32 min-w-32 max-w-32 bg-background py-2 pr-2 text-left font-normal text-foreground sm:w-56 sm:min-w-56 sm:max-w-56";
const num =
  "min-w-[4.25rem] px-2 py-2 text-right text-foreground sm:min-w-[4.75rem] sm:px-3";
const tag = "block text-[10px] leading-4 text-muted";
const link = "underline decoration-border underline-offset-2 hover:text-accent";

export function OtherBets({ result }: { result: OtherBetsResult }) {
  const takeaway = otherBetsTakeaway(result);
  // Nothing on file at all: no section. A quarter that was withheld is still
  // named, even when it is the only one (Codex review, pull request 172).
  if (!takeaway && result.withheld.length === 0) return null;
  return (
    <section
      className="mt-12 scroll-mt-20"
      id="other-bets"
      aria-labelledby="other-bets-heading"
    >
      <h2
        id="other-bets-heading"
        className="font-serif text-2xl text-foreground"
      >
        {COPY.heading}
      </h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-foreground">
        {takeaway}
      </p>
      {result.quarters.length > 0 && (
        <>
          <p className="mt-4 text-xs text-muted">{COPY.units}</p>
          <OpenAtEnd>
            <WideTable
              className="mt-3"
              label="Alphabet Other Bets revenue as reported, a column for each quarter on file"
              hint={COPY.scrollHint}
              fitsFrom={result.quarters.length > 3 ? "never" : "always"}
            >
              <table className="w-max min-w-full border-separate border-spacing-0 text-sm tabular-nums">
                <caption className="sr-only">
                  Alphabet&apos;s reported Other Bets revenue by quarter, oldest
                  first, in millions of dollars. Each figure links to the filing
                  it was read from.
                </caption>
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className={`${stub} border-b border-foreground align-bottom text-xs font-normal text-muted`}
                    >
                      <span className="sr-only">Line</span>
                    </th>
                    {result.quarters.map((q) => (
                      <th
                        key={q.quarter}
                        scope="col"
                        className={`${num} whitespace-nowrap border-b border-foreground align-bottom font-normal`}
                      >
                        {q.quarter}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th
                      scope="row"
                      className={`${stub} border-b border-border align-top`}
                    >
                      {COPY.line} <span className={tag}>{COPY.lineTag}</span>
                    </th>
                    {result.quarters.map((q) => (
                      <td
                        key={q.quarter}
                        className={`${num} border-b border-border align-top`}
                      >
                        <a href={`/earnings/${q.slug}`} className={link}>
                          {showMillions(q.revenueUsd)}
                        </a>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </WideTable>
          </OpenAtEnd>
        </>
      )}
      <div className="mt-4 flex max-w-2xl flex-col gap-2 text-sm leading-relaxed text-muted">
        <p>{COPY.segment}</p>
        <p>{COPY.source}</p>
        {result.withheld.length > 0 && (
          <p>
            {COPY.leftOut}{" "}
            {result.withheld.map((w) => `${w.quarter}: ${w.why}`).join("; ")}.
          </p>
        )}
      </div>
    </section>
  );
}
