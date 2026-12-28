// The newest lines of the changelog, on the homepage. The same line the
// changelog page draws, with its day beside it.
// Spec: plans/lane-49-home-latest.md.

import Link from "next/link";
import { Change } from "@/components/changelog/ChangelogBody";
import { foldedCities, type LatestChange } from "@/lib/home-latest";
import { PAGE_COPY } from "@/lib/page-copy";

const link = "underline underline-offset-2 hover:text-accent";

function shortDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Several cities that took the same status on one day, as one line. The
// changelog page lists each on its own.
function Folded({ change }: { change: LatestChange }) {
  const e = change.entry;
  return (
    <li className="flex flex-col gap-1 border-t border-border py-3 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted sm:w-40">
        {e.kind}
        <span className="font-normal normal-case tracking-normal"> · {shortDay(change.date)}</span>
      </span>
      <span className="min-w-0 text-sm text-foreground">
        {e.whoHref ? (
          <Link href={e.whoHref} className={`font-medium ${link}`}>
            {e.who}
          </Link>
        ) : (
          <span className="font-medium">{e.who}</span>
        )}
        {`, ${change.lines} cities${e.to !== null ? `: ${e.from !== null ? `${e.from} to ${e.to}` : e.to}` : ""}`}
        <span className="text-muted">
          {` · ${foldedCities(change)}`}
          {e.asOf && ` · as of ${e.asOf}`}
          {e.tier && ` · ${e.tier}`}
          {" · "}
          {e.sourceUrl ? (
            <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
              source
            </a>
          ) : (
            "source not on file"
          )}
        </span>
      </span>
    </li>
  );
}

// more: how many lines the changelog holds beyond these, or null when that
// is not known.
export function LatestChanges({ items, more }: { items: readonly LatestChange[]; more: number | null }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="latest-changes">
      <h2 id="latest-changes" className="font-serif text-2xl text-foreground">
        {PAGE_COPY.home.changesHeading}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">{PAGE_COPY.home.changesRead}</p>
      <ul className="mt-6 max-w-3xl border-b border-border">
        {items.map((c) =>
          c.alsoCities.length === 0 ? <Change key={c.entry.id} entry={c.entry} date={shortDay(c.date)} /> : <Folded key={c.entry.id} change={c} />,
        )}
      </ul>
      <p className="mt-6 text-sm">
        <Link href="/changelog" className={link}>
          {more === null || more === 0 ? "The full changelog" : `The full changelog, with ${more.toLocaleString("en-US")} more`}
        </Link>
      </p>
    </section>
  );
}
