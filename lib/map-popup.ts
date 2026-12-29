// lib/map-popup.ts
// The popup every map on the site shows for a city marker. Pure and
// client-safe: it returns markup as a string, for Mapbox's setHTML.
//
// One shape for all three maps (owner, 2026-12-28): the operator is the
// bold first line, the city is under it, and the rest is in gray. The
// landscape map had this first; the Waymo, Tesla and Zoox maps led with the
// city, which on a page about one operator repeated nothing but meant the
// two kinds of map read differently.
//
// Everything that came from the database goes in as text, never as markup.
// The Waymo map used to write a city's name straight into the markup.

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);

const BOX = "font-family:var(--font-inter,ui-sans-serif,system-ui,sans-serif);font-size:13px;line-height:1.5;color:#0A0A0A;padding:2px 0;";
const GRAY = "color:#6B6B6B;";

// `lines` are the gray lines under the city, in order. An empty or missing
// one is left out, so a caller can pass a line that may not apply.
export function popupHtml(operator: string, city: string, lines: readonly (string | null | undefined | false)[] = []): string {
  const gray = lines.filter((l): l is string => typeof l === "string" && l.trim() !== "");
  return (
    `<div style="${BOX}">` +
    `<div style="font-weight:600;font-size:14px;">${escapeHtml(operator)}</div>` +
    `<div>${escapeHtml(city)}</div>` +
    gray.map((l) => `<div style="${GRAY}">${escapeHtml(l)}</div>`).join("") +
    `</div>`
  );
}
