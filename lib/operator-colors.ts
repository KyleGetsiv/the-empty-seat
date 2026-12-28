// lib/operator-colors.ts
// One color per operator, for map markers and chart lines. Pure, no imports.
//
// Each is a color from the operator's own brand, so a reader who knows the
// logo can find the company without the legend (owner's ask, 2026-12-28).
// A color is used only as a marker or a line. No logo, wordmark or other
// brand feature is drawn anywhere on the site.
//
// Where each came from, and how sure it is:
//   waymo-one        Waymo's blue, #0078FF. Checked 2026-12-28 against two
//                    brand-color listings; Waymo's trademark page names
//                    "Waymo Blue" without a value.
//   zoox             Amazon's orange, #FF9900, at the owner's word (2026-12-28):
//                    Amazon owns Zoox. Zoox's own logo is black or white only
//                    (its logo guide), and its vehicle is green-teal, which
//                    this used for an hour before he chose the orange.
//   tesla-robotaxi   The dark red in use since lane 28. Kept at the owner's word.
//   uber-nuro-lucid  Uber's black.
//   weride           WeRide's teal (#00C8C7 on a brand-color listing), deepened.
//   avride           Purple, on the owner's recollection. Not confirmed.
//   apollo-go        Baidu's blue. From memory, not checked.
//   pony-ai          A dark blue. A listing describes Pony.ai's palette as teal
//                    with darker blue accents; teal is taken by WeRide, which
//                    runs in the same cities. No value was found.
//   may-mobility     Green. From memory, not checked.
//   didi             DiDi's orange, from memory, not checked, and set a step
//                    redder than it would be so it does not read as Zoox's.
//   motional         Left gray: no color was confirmed.
//
// Two operators that share a city must be told apart at a glance, so a test
// holds every pair of these a set distance apart (scripts/test-operator-colors.ts).

export const PROGRAM_COLORS: Record<string, string> = {
  "waymo-one": "#0078FF",
  zoox: "#FF9900",
  "tesla-robotaxi": "#8A1E1E",
  "uber-nuro-lucid": "#000000",
  weride: "#0097AE",
  avride: "#9A3BD1",
  "apollo-go": "#2932E1",
  "pony-ai": "#1F3F8F",
  "may-mobility": "#4CAF32",
  didi: "#F25C2A",
};

// An operator with no color of its own.
export const FALLBACK_COLOR = "#6B6B6B";

export function programColor(slug: string): string {
  return PROGRAM_COLORS[slug] ?? FALLBACK_COLOR;
}

// The CPUC comparison chart keys its lines by company, not by program.
const COMPANY_PROGRAM: Record<string, string> = { waymo: "waymo-one", zoox: "zoox", "uber-nuro-lucid": "uber-nuro-lucid" };
export function companyColor(key: string): string {
  return programColor(COMPANY_PROGRAM[key] ?? key);
}

// How far apart two colors look, as a distance in CIE Lab (the 1976 measure).
// Around 2 is the least a trained eye can see; markers side by side on a map
// need far more.
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function colorDistance(a: string, b: string): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
