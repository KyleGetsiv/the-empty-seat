// The newest figures companies have stated, on the homepage. Each is a
// verified quote from an approved mention, drawn by the same component the
// earnings pages use, with the document it came from.
// Spec: plans/lane-49-home-latest.md.

import Link from "next/link";
import { Mention } from "@/components/earnings/Mention";
import { longDate } from "@/lib/changelog";
import { eventTypeLabel } from "@/lib/earnings-mentions";
import type { LatestDisclosure } from "@/lib/home-latest";
import { PAGE_COPY } from "@/lib/page-copy";

const link = "underline underline-offset-2 hover:text-accent";

export function LatestDisclosures({ items }: { items: readonly LatestDisclosure[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="latest-disclosures">
      <h2 id="latest-disclosures" className="font-serif text-2xl text-foreground">
        {PAGE_COPY.home.disclosuresHeading}
      </h2>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
        {PAGE_COPY.home.disclosuresRead} {PAGE_COPY.home.disclosuresLimit}
      </p>
      <ul className="mt-6 space-y-8 border-t border-border pt-6">
        {items.map((d) => (
          <li key={d.mention.id} className="max-w-3xl">
            <p className="mb-2 text-xs text-muted">
              {d.mention.subjectName && <span className="font-medium text-foreground">{d.mention.subjectName}</span>}
              {d.mention.subjectName && " · "}
              {longDate(d.eventDate)}
            </p>
            <Mention mention={d.mention} compact />
            <p className="mt-2 pl-4 text-xs text-muted sm:pl-5">
              <Link href={d.href} className={link}>
                {d.filerName}, {eventTypeLabel(d.eventType)}, {d.fiscalPeriod}
              </Link>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm">
        <Link href="/earnings" className={link}>
          {PAGE_COPY.home.disclosuresAll}
        </Link>
      </p>
    </section>
  );
}
