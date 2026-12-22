import { notFound } from "next/navigation";
import { Scoreboard } from "@/components/scoreboard/Scoreboard";
import { buildScoreboard, MEASURES } from "@/lib/scoreboard";
import { scoreboardFixture } from "@/lib/scoreboard-fixture";

export default function ScoreboardPreview() {
  if (process.env.VERCEL_ENV === "production") notFound();

  const columns = buildScoreboard(scoreboardFixture);
  const leader = columns[0];

  return (
    <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-10 sm:pt-12">
      <p className="border-l-4 border-accent bg-surface px-4 py-2 text-sm font-medium text-accent">
        Fixture data, not real operators
      </p>
      <h1 className="mt-8 font-serif text-4xl tracking-tight sm:text-5xl">
        Who is ahead?
      </h1>
      <p className="mb-6 mt-3">
        {leader.name} leads {leader.rowsLed} of {MEASURES.length} measures.
        Bold figures mark the leaders in each row.
      </p>
      <p className="mb-2 text-xs text-muted xl:hidden">
        Scroll sideways to compare all {columns.length} operators.
      </p>
      <Scoreboard columns={columns} />
      <p className="mt-5 max-w-3xl text-sm leading-relaxed text-muted">
        Paid rides break ties between operators leading the same number of rows.
        Only company and regulatory figures count as disclosures. Press reports
        can lead a row. Community estimates are excluded from rankings.
      </p>
    </section>
  );
}
