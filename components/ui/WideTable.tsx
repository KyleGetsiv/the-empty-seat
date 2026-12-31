import { ReactNode } from "react";

// A table wider than a phone. It scrolls sideways inside this region, and a
// one-line hint above it says so, shown only below the width at which the
// table fits. Without the hint a table is simply cut off at the screen edge
// (found on /fleet and /landscape, 2026-12-26; plans/lane-30-phone-layout.md).
//
// The region is labeled and focusable so a keyboard user can scroll it and a
// screen reader announces what the scrolling area is.

// Written out in full: Tailwind only keeps class names it can read whole.
const HIDE_FROM = {
  md: "md:hidden",
  lg: "lg:hidden",
  // A table with a column per period never fits: the hint always shows.
  never: "",
  // A table known to fit a phone (a statement with one or two periods): no hint.
  always: "hidden",
} as const;

interface WideTableProps {
  /** What the region is, for screen readers. */
  label: string;
  /** The sentence shown above the table on a narrow screen. */
  hint: string;
  /** The breakpoint from which the table fits and the hint is hidden. */
  fitsFrom: keyof typeof HIDE_FROM;
  /** Classes for the whole block, hint included (spacing). */
  className?: string;
  /** Classes for the scrolling region alone. */
  regionClassName?: string;
  children: ReactNode;
}

export function WideTable({ label, hint, fitsFrom, className, regionClassName = "", children }: WideTableProps) {
  return (
    <div className={className}>
      <p className={`mb-2 text-xs text-muted ${HIDE_FROM[fitsFrom]}`}>{hint}</p>
      {/* `relative`: text hidden for screen readers inside the table is positioned
          absolutely. Without a positioned scroller it escapes the clip, stays where
          the unscrolled table would put it, and makes the whole page scroll
          sideways (seen on /waymo/financials at desktop width, 2026-12-30). */}
      <div className={`relative overflow-x-auto focus-visible:outline-accent ${regionClassName}`} role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
