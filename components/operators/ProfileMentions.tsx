// Reviewed mentions of one operator in earnings calls and filings.
// Spec: plans/lane-2-operator-profiles.md.
//
// Each mention goes through components/earnings/Mention.tsx, the same
// component the earnings pages use, so a row read from a financial table is
// shown as a reading and only something a person said or wrote is shown as
// a quotation (Codex review, pull request 17).

import Link from "next/link";
import { Mention } from "@/components/earnings/Mention";
import { profileSourceLine, type ProfileMention } from "@/lib/operators";

export function ProfileMentions({ mentions, total }: { mentions: ProfileMention[]; total: number }) {
  return (
    <section aria-labelledby="mentions-heading">
      <h2 id="mentions-heading" className="scroll-mt-24 font-serif text-2xl text-foreground">
        In earnings calls and filings
      </h2>
      {mentions.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No reviewed earnings mentions yet.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">
            {total > mentions.length
              ? `The ${mentions.length} most recent of ${total} reviewed mentions.`
              : `${total} reviewed ${total === 1 ? "mention" : "mentions"}.`}{" "}
            Quotations are checked word for word against the source document; figures read from a financial table are
            shown as readings.
          </p>
          <ul className="mt-6 space-y-8 border-t border-border pt-6">
            {mentions.map((m) => (
              <li key={m.id} className="max-w-3xl">
                <Mention mention={m.mention} compact />
                <p className="mt-2 pl-4 text-xs text-muted sm:pl-5">
                  <Link href={m.href} className="underline underline-offset-2 hover:text-accent">
                    {profileSourceLine(m)}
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
