// Preview of the scoreboard on FIXTURE data. Exists so the owner can look at
// the layout on a Vercel preview before real data is wired in. Returns 404 in
// production: invented operators must never appear on the live site.
// Spec: plans/bakeoff-a-scoreboard.md.

import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { Scoreboard } from "@/components/scoreboard/Scoreboard";
import { buildScoreboard } from "@/lib/scoreboard";
import { SCOREBOARD_FIXTURE } from "@/lib/scoreboard-fixture";

export const metadata = {
  title: "Scoreboard preview | The Empty Seat",
  robots: { index: false, follow: false },
};

export default function ScoreboardPreviewPage() {
  if (process.env.VERCEL_ENV === "production") notFound();

  const data = buildScoreboard(SCOREBOARD_FIXTURE);

  return (
    <Container className="py-16">
      <p
        role="note"
        className="mb-8 rounded border-2 border-dashed border-accent bg-surface px-4 py-3 text-sm text-foreground"
      >
        <strong>Fixture data, not real operators.</strong> Every name and number on this page is invented to
        show the layout.
      </p>
      <Heading level={2}>Who is ahead</Heading>
      <p className="mb-10 mt-4 max-w-2xl text-muted">
        Operators are columns and measures are rows. The highest eligible figure in each row is bold. The operator
        that leads the most rows carries a border. On the live page three operators take the first columns by the
        choice of the owner; the rest follow by rows led. There is no blended score.
      </p>
      <Scoreboard
        data={data}
        caption="Fixture scoreboard: six invented operators across four measures, with the source tier and date of each figure."
      />
    </Container>
  );
}
