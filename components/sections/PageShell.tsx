import { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { subscribeAction } from "@/app/(public)/subscribe/actions";
import { SubscribeForm } from "@/components/subscribe/SubscribeForm";
import { getGlobalLastUpdated } from "@/lib/last-updated";
import { isSubscribeOpen } from "@/lib/subscribe-env";
import { SITE_AUTHOR } from "@/lib/site";
import { format } from "date-fns";

// Only routes that exist are linked. Planned sections (financials,
// earnings, unit economics, safety, outlook) are added here as they ship;
// linking to a 404 is worse than not linking (3.5).
const navLinks = [
  { label: "Scoreboard", href: "/" },
  { label: "Deep dives", href: "/deep-dives" },
  { label: "Landscape", href: "/landscape" },
  { label: "Cities", href: "/cities" },
  { label: "Fleet", href: "/fleet" },
  { label: "Earnings", href: "/earnings" },
];

interface PageShellProps {
  children: ReactNode;
}

// The drawings beside the site's name, in order. Files are in public/brand,
// made from the vehicle drawings at four times the shown size, lines darkened
// so they hold beside the wordmark.
export const HEADER_MARKS = [
  { src: "/brand/mark-zoox.png", width: 177, height: 104 },
  { src: "/brand/mark-cybercab.png", width: 212, height: 104 },
] as const;

export async function PageShell({ children }: PageShellProps) {
  const lastUpdatedDate = await getGlobalLastUpdated();
  const lastUpdated = lastUpdatedDate ? format(lastUpdatedDate, "MMMM d, yyyy") : null;

  return (
    <>
      {/* Pinned only from lg up. On a phone the navigation sits on its own
          row under the title, and a two-row pinned header would take a
          seventh of the screen (plans/lane-30-phone-layout.md). */}
      <header className="z-50 border-b border-border bg-background/95 backdrop-blur-sm lg:sticky lg:top-0">
        <Container>
          <div className="flex flex-col pt-3 lg:h-14 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:pt-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-serif text-[1.0625rem] font-normal tracking-tight text-foreground hover:text-accent transition-colors whitespace-nowrap"
            >
              The Empty Seat
              {/* The mark beside the name: two of the vehicle drawings, 26 pixels
                  tall (the owner's pick, 2026-12-30). Decoration: the link's name
                  stays "The Empty Seat". A phone shows the first one only. */}
              {HEADER_MARKS.map((mark, i) => (
                <Image
                  key={mark.src}
                  src={mark.src}
                  alt=""
                  aria-hidden="true"
                  width={mark.width}
                  height={mark.height}
                  unoptimized
                  className={`h-[26px] w-auto ${i > 0 ? "hidden sm:block" : ""}`}
                />
              ))}
            </Link>
            <nav
              aria-label="Main navigation"
              className="hidden lg:flex items-center gap-6 overflow-x-auto"
            >
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-sm text-muted hover:text-foreground transition-colors whitespace-nowrap"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="/methodology"
                className="text-sm text-muted hover:text-foreground transition-colors whitespace-nowrap opacity-70"
              >
                Methodology
              </a>
            </nav>
            {/* Phone and tablet: the same links on their own row, wrapping.
                Every link is on screen. Slicing to the first four silently
                hid whichever section shipped last; one scrolling row hid
                the last two with nothing to say so (found 2026-12-26). */}
            <nav
              aria-label="Mobile navigation"
              className="lg:hidden flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 pb-3 text-sm"
            >
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-muted hover:text-foreground transition-colors whitespace-nowrap"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>
        </Container>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-24 border-t border-border bg-surface">
        <Container className="py-12">
          {/* Shown only when the box is switched on and can send (lane 41). */}
          {isSubscribeOpen() && (
            <div className="mb-10 border-b border-border pb-10">
              <SubscribeForm idPrefix="footer" action={subscribeAction} />
            </div>
          )}
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-2">
              <p className="font-serif text-base text-foreground">
                The Empty Seat
              </p>
              <p className="text-sm text-muted max-w-md leading-relaxed">
                The Empty Seat is an independent research project. Not affiliated
                with any company it covers. Not investment advice.
              </p>
            </div>
            <div className="flex flex-col gap-2 text-sm text-muted sm:text-right">
              <a
                href="/methodology"
                className="hover:text-foreground transition-colors"
              >
                Methodology
              </a>
              <a
                href="/data"
                className="hover:text-foreground transition-colors"
              >
                Data
              </a>
              <a
                href="/changelog"
                className="hover:text-foreground transition-colors"
              >
                Changelog
              </a>
              <p>By {SITE_AUTHOR}</p>
              <a
                href="mailto:getsivkyle@gmail.com"
                className="hover:text-foreground transition-colors"
              >
                Contact
              </a>
              {lastUpdated && (
                <p className="mt-1 text-xs text-muted">
                  {/* The date links to when each source was last read (lane 51). */}
                  <a href="/data/freshness" className="hover:text-foreground transition-colors">
                    Last updated: {lastUpdated}
                  </a>
                </p>
              )}
            </div>
          </div>
        </Container>
      </footer>
    </>
  );
}
