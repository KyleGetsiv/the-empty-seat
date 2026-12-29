// The /data/freshness page. Takes the lines, so it renders the same from a
// fixture as from the database. Spec: plans/lane-51-freshness.md.
//
// A list, not a wide table: five sources with four facts each read better
// stacked on a phone. Nothing is colored green or red and nothing is bold:
// the page is dates, and a late source says so in words.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { PAGE_COPY } from "@/lib/page-copy";
import { freshnessTakeaway, lastReadText, type SourceLine } from "@/lib/source-checks";

const COPY = PAGE_COPY.freshness;
const link = "underline decoration-border underline-offset-2 hover:text-accent";
const term = "text-xs uppercase tracking-wide text-muted";

export function FreshnessBody({ lines, asOf }: { lines: readonly SourceLine[]; asOf: string }) {
  return (
    <Container className="py-16">
      <p className="text-sm text-muted">
        <Link href="/data" className={link}>
          Data
        </Link>
      </p>
      <Heading level={1} className="mt-3">
        {COPY.heading}
      </Heading>
      {/* The first sentences are computed from the lines below (plans/voice.md). */}
      <p className="mt-4 max-w-2xl text-base text-foreground">{freshnessTakeaway(lines)}</p>
      <p className="mt-2 max-w-2xl text-base text-muted">
        {COPY.read} {COPY.asOf} {asOf}.
      </p>

      <ul className="mt-10 max-w-2xl border-t border-border">
        {lines.map((l) => (
          <li key={l.job} className="border-b border-border py-6" data-state={l.state}>
            <h2 className="font-serif text-xl text-foreground">{l.source}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{l.gives}</p>
            <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
              <div>
                <dt className={term}>Last successful read</dt>
                <dd className="mt-1 text-foreground">{lastReadText(l)}</dd>
              </div>
              <div>
                <dt className={term}>Checked</dt>
                <dd className="mt-1 text-foreground">{l.schedule}</dd>
              </div>
              {l.newestLabel && (
                <div>
                  <dt className={term}>{l.newestLabel}</dt>
                  <dd className="mt-1 text-foreground">{l.newest ?? "None on file"}</dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>

      <section className="mt-12 flex max-w-2xl flex-col gap-4 text-base leading-relaxed text-foreground" aria-label="How to read this page">
        <p>{COPY.how}</p>
        <p>{COPY.quiet}</p>
        <p>{COPY.log}</p>
        <p>{COPY.notScheduled}</p>
        <p>
          {COPY.changes}{" "}
          <Link href="/changelog" className={link}>
            Changelog
          </Link>
          .
        </p>
      </section>
    </Container>
  );
}
