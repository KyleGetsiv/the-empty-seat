// The Financials section of the Waymo deep dive (lane 65). The owner,
// 2026-12-29: "I do want financials on that deep dive page, and I want to
// have a button so that people can easily see it and click it. It's not
// easily visible or findable right now."
//
// It says what the financials page holds and links to it with one button.
// It prints no figure: every number stays on the financials page, beside
// its source or its "model" mark.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { PAGE_COPY } from "@/lib/page-copy";

export function WaymoFinancialsTeaser() {
  const copy = PAGE_COPY.waymoFinancialsTeaser;
  return (
    <section id="financials" className="border-b border-border scroll-mt-20">
      <Container className="py-20 sm:py-28">
        <Heading level={2}>{copy.heading}</Heading>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted">{copy.lead}</p>
        <ul className="mt-6 max-w-2xl list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground">
          {[copy.holdsReported, copy.holdsBuild, copy.holdsUtilization, copy.holdsUnit, copy.holdsMiles].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-8">
          <Link
            href="/waymo/financials"
            className="inline-block rounded bg-accent px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            {copy.button}
          </Link>
        </p>
      </Container>
    </section>
  );
}
