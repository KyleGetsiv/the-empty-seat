// Reviewed earnings-call quotes about one operator.
// Spec: plans/lane-2-operator-profiles.md.

import Link from "next/link";
import type { ProfileMention } from "@/lib/operators";

export function ProfileMentions({ mentions, total }: { mentions: ProfileMention[]; total: number }) {
  return (
    <section aria-labelledby="mentions-heading">
      <h2 id="mentions-heading" className="font-serif text-2xl text-foreground">
        On earnings calls
      </h2>
      {mentions.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No reviewed earnings mentions yet.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">
            {total > mentions.length ? `The ${mentions.length} most recent of ${total} reviewed mentions.` : `${total} reviewed ${total === 1 ? "mention" : "mentions"}.`}{" "}
            Every quote is checked word for word against the source document.
          </p>
          <ul className="mt-6 space-y-6 border-t border-border pt-6">
            {mentions.map((m) => (
              <li key={m.id} className="max-w-3xl">
                <blockquote className="border-l-2 border-border pl-4 font-serif text-lg leading-snug text-foreground">
                  {m.quote}
                </blockquote>
                <p className="mt-2 pl-4 text-xs text-muted">
                  {m.speaker ? `${m.speaker}, ` : ""}
                  {m.speakingCompany},{" "}
                  <Link href={m.href} className="underline underline-offset-2 hover:text-accent">
                    {m.fiscalPeriod}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-6 text-sm">
        <Link href="/earnings" className="underline underline-offset-2 hover:text-accent">
          All earnings mentions
        </Link>
      </p>
    </section>
  );
}
