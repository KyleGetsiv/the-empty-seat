// lib/waymo-map.ts
// Which Waymo city rows the operations map plots, and how. Pure.
//
// Until lane 43b the map drew only cities with a launch date, so a city
// Waymo had announced and not opened was nowhere on it. The owner asked for
// every city on Waymo's own "Up Next" list to be shaded. An announced city
// is drawn as a hollow marker and gives its state the lightest shade. It has
// no launch date, no cohort colour and no service area, and it is not a city
// live anywhere on the site.

export interface WaymoCityRow {
  id: string;
  name: string;
  launch_date: string | null;
  service_area_sq_mi: number | string | null;
  status: string;
  latitude: number | string | null;
  longitude: number | string | null;
}

export interface WaymoMapCity {
  id: string;
  name: string;
  // Null only for an announced city.
  launch_date: string | null;
  service_area_sq_mi: number | null;
  status: string;
  latitude: number;
  longitude: number;
}

const num = (v: number | string | null): number | null => {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// A row is plotted when it has a point and either a launch date or the
// status "announced". A row with no launch date and any other status says
// it is running without saying since when; that is a gap in the record and
// it stays off the map, as before.
export function waymoMapCities(rows: readonly WaymoCityRow[]): WaymoMapCity[] {
  const out: WaymoMapCity[] = [];
  for (const r of rows) {
    const latitude = num(r.latitude);
    const longitude = num(r.longitude);
    if (latitude === null || longitude === null) continue;
    const announced = r.status === "announced";
    if (r.launch_date === null && !announced) continue;
    out.push({
      id: r.id,
      name: r.name,
      // An announced row can carry a date someone typed for a planned
      // launch. It is not a launch, so it is not passed on as one.
      launch_date: announced ? null : r.launch_date,
      service_area_sq_mi: announced ? null : num(r.service_area_sq_mi),
      status: r.status,
      latitude,
      longitude,
    });
  }
  return out;
}

export const isAnnounced = (c: { status: string }) => c.status === "announced";

// The continental frame the map opens on. A city outside it (London, Tokyo)
// is on the map but out of view, so the page names those in words.
export function outsideOpeningView(c: { latitude: number; longitude: number }): boolean {
  return c.longitude < -128 || c.longitude > -64 || c.latitude < 22 || c.latitude > 52;
}

export const ANNOUNCED_NOTE = "Announced by Waymo. No date for riders.";

// The sentence above the map, when there is an announced city to explain.
export function announcedSentence(count: number, outOfView: readonly string[]): string {
  if (count === 0) return "";
  const what = count === 1 ? "A hollow marker is the one city" : `Hollow markers are the ${count} cities`;
  const none = count === 1 ? "It is not open to riders and does not count as a city live." : "None is open to riders, and none counts as a city live.";
  const names = outOfView.length <= 1 ? outOfView.join("") : `${outOfView.slice(0, -1).join(", ")} and ${outOfView[outOfView.length - 1]}`;
  const away = outOfView.length === 0 ? "" : ` ${names} ${outOfView.length === 1 ? "is" : "are"} outside the opening view.`;
  return ` ${what} Waymo has announced and not opened. ${none}${away}`;
}

// One list from two readers of the cities table, with no row twice.
//
// The landscape page reads Waymo's rows by company (they predate the
// program column and have none) and every other operator's by program. A
// Waymo row created by the city status route does get a program, so it
// comes back from both readers. Without this it would be two markers on
// one spot and two lines in the list under the map. First seen wins, so
// Waymo's reading of its own row is the one kept.
export function uniqueById<T extends { id: string }>(...lists: readonly (readonly T[])[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const row of list) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
  }
  return out;
}
