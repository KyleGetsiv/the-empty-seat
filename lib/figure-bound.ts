// lib/figure-bound.ts
// Whether a reviewed note says the figure is a floor or a rounding. The
// refresh route opens such a note with these exact words (lib/refresh/
// propose.ts), so this reads a reviewed statement, not a guess. A compact
// cell writes a floor as 7,000+ and a rounding as ~2,000,000; the data
// files write the same fact in a "bound" column (plans/lane-38).
//
// Lives in lib/ so the cell and the export read one rule. Client-safe.

export function figureBound(caveat: string | null | undefined): "floor" | "approximate" | null {
  if (!caveat) return null;
  if (/(?:^|[.;]\s+)A floor:/.test(caveat)) return "floor";
  if (/(?:^|[.;]\s+)Approximate:/.test(caveat)) return "approximate";
  return null;
}

// A figure this site converted from another unit (lane 56, the owner's
// choice of 2026-12-28: "Round them"). "Over 390 million kilometers" times
// 0.621371 is 242,334,690, and printing every digit claims a precision the
// source never had. The refresh route opens the conversion in the note with
// this exact word (lib/refresh/propose.ts), so this too reads a reviewed
// statement. The stored value is untouched: rankings, the data files and
// the note's own arithmetic keep every digit.
export function figureConverted(caveat: string | null | undefined): boolean {
  return !!caveat && /(?:^|[.;]\s+)Converted:/.test(caveat);
}

// How many leading digits of a converted figure are shown.
export const CONVERTED_DIGITS = 3;

// The number a page prints for a figure. A converted figure is cut to its
// first three digits. A floor is rounded down, so "more than" stays true.
export function shownValue(value: number, caveat: string | null | undefined): number {
  if (!figureConverted(caveat) || !Number.isFinite(value) || value <= 0) return value;
  const step = 10 ** (Math.floor(Math.log10(value)) - (CONVERTED_DIGITS - 1));
  if (step <= 1) return value;
  const units = value / step;
  return (figureBound(caveat) === "floor" ? Math.floor(units) : Math.round(units)) * step;
}
