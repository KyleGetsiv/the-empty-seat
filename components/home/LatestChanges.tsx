// The newest lines of the changelog, on the homepage. The same line the
// changelog page draws, with its day beside it.
// Spec: plans/lane-49-home-latest.md.

import Link from "next/link";
import { Change } from "@/components/changelog/ChangelogBody";
import type { LatestChange } from "@/lib/home-latest";
import { PAGE_COPY } from "@/lib/page-copy";

const link = "underline underline-offset-2 hover:text-accent";

function shortDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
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
        {items.map((c) => (
          <Change key={c.entry.id} entry={c.entry} date={shortDay(c.date)} />
        ))}
      </ul>
      <p className="mt-6 text-sm">
        <Link href="/changelog" className={link}>
          {more === null || more === 0 ? "The full changelog" : `The full changelog, with ${more.toLocaleString("en-US")} more`}
        </Link>
      </p>
    </section>
  );
}
