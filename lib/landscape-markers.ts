// lib/landscape-markers.ts
// What one marker on the landscape map says when it stands for several of an
// operator's cities (lib/marker-spread.ts, groupOverlaps). Pure.

import { tierForStatus } from "./state-tiers";

export interface MarkerCity {
  name: string;
  status: string;
}

// The status a marker is drawn in: the most advanced among its cities, so a
// marker is filled when the operator is open to the public anywhere under it.
const ORDER = ["public", "waitlist", "employee", "announced", "paused"];
export function leadStatus(cities: readonly MarkerCity[]): string {
  let best = cities[0]?.status ?? "";
  for (const c of cities) {
    const [a, b] = [tierForStatus(c.status) ?? 0, tierForStatus(best) ?? 0];
    if (a > b || (a === b && ORDER.indexOf(c.status) >= 0 && (ORDER.indexOf(best) < 0 || ORDER.indexOf(c.status) < ORDER.indexOf(best)))) best = c.status;
  }
  return best;
}

// "Austin", "Austin and Dallas", "Austin, Dallas, Houston and 4 more".
export function markerLabel(cities: readonly MarkerCity[], show = 3): string {
  const names = [...new Set(cities.map((c) => c.name))].sort((a, b) => a.localeCompare(b));
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= show) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, show).join(", ")} and ${names.length - show} more`;
}

// The line under the status in the popup, for a marker that stands for more than one city.
export function markerNote(cities: readonly MarkerCity[]): string {
  const count = new Set(cities.map((c) => c.name)).size;
  return count > 1 ? `${count} cities under this marker. Zoom in to see each.` : "";
}
