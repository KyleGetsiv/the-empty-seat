// The /changelog page. Takes built days, so it renders the same from a
// fixture as from the database. Spec: plans/lane-40-changelog.md.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { LOG_BEGAN, longDate, type ChangelogDay, type ChangelogEntry } from "@/lib/changelog";
import { FEED_PATH, dayAnchor } from "@/lib/changelog-feed";

const linkClass = "underline underline-offset-2 hover:text-accent";

export { LOG_BEGAN };

const KIND_NOTE: Record<ChangelogEntry["kind"], string> = {
  New: "a figure, a city or a set of quotes that was not on the site before",
  Update: "a newer figure for a later date, or a city whose status moved",
  Correction: "the same date, a different number, date or source: the earlier entry was wrong or incomplete",
  Removed: "taken off the site",
};

function Change({ entry }: { entry: ChangelogEntry }) {
  const moved = entry.from !== null && entry.to !== null;
  return (
    <li className="flex flex-col gap-1 border-t border-border py-3 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-muted">{entry.kind}</span>
      <span className="min-w-0 text-sm text-foreground">
        {entry.whoHref ? (
          <Link href={entry.whoHref} className={`font-medium ${linkClass}`}>
            {entry.who}
          </Link>
        ) : (
          <span className="font-medium">{entry.who}</span>
        )}
        {", "}
        {entry.whatHref ? (
          <Link href={entry.whatHref} className={linkClass}>
            {entry.what}
          </Link>
        ) : (
          <span>{entry.what}</span>
        )}
        {": "}
        {entry.withheld ? (
          <span>a figure with no source on file, so it is not shown</span>
        ) : moved ? (
          <span className="tabular-nums">
            {entry.from} to {entry.to}
          </span>
        ) : entry.to !== null ? (
          <span className="tabular-nums">{entry.to}</span>
        ) : entry.from !== null ? (
          <span className="tabular-nums">was {entry.from}</span>
        ) : (
          <span>changed</span>
        )}
        <span className="text-muted">
          {entry.asOf && ` · as of ${entry.asOf}`}
          {entry.tier && ` · ${entry.tier}`}
          {!entry.withheld && " · "}
          {entry.withheld ? null : entry.sourceUrl ? (
            <a href={entry.sourceUrl} className={linkClass} rel="noopener noreferrer">
              source
            </a>
          ) : entry.whatHref ? (
            <Link href={entry.whatHref} className={linkClass}>
              the document
            </Link>
          ) : (
            "source not on file"
          )}
        </span>
      </span>
    </li>
  );
}

export function ChangelogBody({ days, truncated }: { days: readonly ChangelogDay[]; truncated: boolean }) {
  const total = days.reduce((n, d) => n + d.entries.length, 0);
  return (
    <Container className="py-16">
      <Heading level={1}>Changelog</Heading>
      {/* TODO: user to replace with final copy */}
      <p className="mt-4 max-w-2xl text-base text-muted">
        What changed on this site, newest first: a figure added, updated, corrected or removed, a city whose status moved,
        and earnings quotes published. Each line is written by the database at the moment of the change, not by hand.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        The log began on {longDate(LOG_BEGAN)}. Changes before that date are not listed. Days are in UTC. Edits to a
        note or to wording are not logged; the{" "}
        <Link href="/data" className={linkClass}>
          data files
        </Link>{" "}
        always hold the current figures. To follow changes without visiting, use the{" "}
        <a href={FEED_PATH} className={linkClass}>
          feed
        </a>{" "}
        in any feed reader.
      </p>

      {total === 0 ? (
        <p className="mt-12 max-w-2xl border-t border-border pt-6 text-base text-foreground">
          No changes have been recorded since the log began.
        </p>
      ) : (
        <div className="mt-12 flex max-w-3xl flex-col gap-10">
          {days.map((day) => (
            <section key={day.date} id={dayAnchor(day.date)} className="scroll-mt-24">
              <Heading level={3}>{longDate(day.date)}</Heading>
              <ul className="mt-3 border-b border-border">
                {day.entries.map((entry) => (
                  <Change key={entry.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
          {truncated && <p className="text-sm text-muted">Older changes are kept and not shown on this page.</p>}
        </div>
      )}

      <section className="mt-16 max-w-2xl border-t border-border pt-8">
        <Heading level={3}>What the labels mean</Heading>
        <dl className="mt-4 flex flex-col gap-3 text-sm">
          {(Object.keys(KIND_NOTE) as ChangelogEntry["kind"][]).map((k) => (
            <div key={k} className="flex flex-col gap-1 sm:flex-row sm:gap-4">
              <dt className="w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-muted">{k}</dt>
              <dd className="text-foreground">{KIND_NOTE[k].charAt(0).toUpperCase() + KIND_NOTE[k].slice(1)}.</dd>
            </div>
          ))}
        </dl>
      </section>
    </Container>
  );
}
