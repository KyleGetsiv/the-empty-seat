// The index of deep dives. Spec: plans/lane-34-deep-dives.md.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { DEEP_DIVES } from "@/lib/deep-dives";

export const metadata = {
  title: "Deep dives | The Empty Seat",
  description: "One page each on Waymo, Tesla and Zoox: what each discloses, where it runs, and what is missing.",
};

export default function DeepDives() {
  return (
    <Container className="py-16">
      <Heading level={1}>Deep dives</Heading>
      {/* TODO: user to replace with final copy */}
      <p className="mt-4 max-w-2xl text-muted">
        The scoreboard compares every operator on the same four measures. These pages take one operator at a time: what
        it discloses, where it runs and since when, what a regulator&apos;s own files show, and what is missing.
      </p>
      <ul className="mt-12 max-w-2xl border-t border-border">
        {DEEP_DIVES.map((d) => (
          <li key={d.key} className="border-b border-border py-8">
            <Link href={d.href} className="font-serif text-2xl text-foreground underline decoration-border underline-offset-4 hover:decoration-accent">
              {d.name}
            </Link>
            <p className="mt-2 text-sm leading-relaxed text-muted">{d.blurb}</p>
          </li>
        ))}
      </ul>
    </Container>
  );
}
