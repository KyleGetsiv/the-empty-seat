// One short page of the subscribe flow: a heading, a sentence or two, and
// whatever the step needs under it. Spec: plans/lane-41-subscribe.md.

import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Container className="py-24 sm:py-32 max-w-2xl">
      <Heading level={1}>{title}</Heading>
      <div className="mt-6 flex flex-col gap-4 text-base text-foreground leading-relaxed">{children}</div>
    </Container>
  );
}

export const noticeLink = "underline underline-offset-2 hover:text-accent";

// Steps of a sign-up are not pages to find by search.
export const STEP_ROBOTS = { index: false, follow: false } as const;
