// The Financials section of the Waymo deep dive (lane 65). The owner,
// 2026-12-29: "I do want financials on that deep dive page, and I want to
// have a button so that people can easily see it and click it. It's not
// easily visible or findable right now."
//
// It says what the financials page holds and links to it with one button.
// Above the button, since lane 68b, a ribbon of up to four figures from that
// page (the owner, 2026-12-29: "flash some numbers in a big ribbon above the
// link"). Each is a model value: large, never bold, with "model" beside its
// label. With no tiles passed, the section prints no figure.

import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { PAGE_COPY } from "@/lib/page-copy";
import type { RibbonTile } from "@/lib/waymo-financial-ribbon";

export function WaymoFinancialsTeaser({ tiles = [] }: { tiles?: readonly RibbonTile[] }) {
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
        {tiles.length > 0 && (
          <div className="mt-10 max-w-4xl">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 sm:gap-x-8">
              {tiles.map((t) => (
                <div key={t.key} className="flex flex-col-reverse justify-end gap-2">
                  <dt className="text-xs tracking-wide text-foreground">
                    <span className="uppercase">{t.label}</span> <span className="text-muted">model</span>
                    <span className="mt-1 block normal-case tracking-normal text-muted">{t.basis}</span>
                  </dt>
                  <dd className="font-serif text-[1.75rem] font-normal leading-none tabular-nums text-foreground sm:text-[2.5rem]">{t.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 max-w-2xl text-xs leading-relaxed text-muted">{copy.ribbonNote}</p>
          </div>
        )}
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
