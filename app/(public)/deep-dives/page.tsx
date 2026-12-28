// The index of deep dives. Spec: plans/lane-34-deep-dives.md.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { DEEP_DIVES } from "@/lib/deep-dives";
import { PAGE_COPY } from "@/lib/page-copy";

export const metadata = {
  title: "Deep dives | The Empty Seat",
  description: PAGE_COPY.deepDives.description,
};

export default function DeepDives() {
  return (
    <Container className="py-16">
      <Heading level={1}>{PAGE_COPY.deepDives.heading}</Heading>
      <p className="mt-4 max-w-2xl text-muted">{PAGE_COPY.deepDives.intro}</p>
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
