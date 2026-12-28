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
