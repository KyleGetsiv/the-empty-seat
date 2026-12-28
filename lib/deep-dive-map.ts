// lib/deep-dive-map.ts
// The cities a deep dive's map plots. Pure. Spec:
// plans/lane-43-maps-and-financials.md (43c).
//
// The map shows the same city records the page's sentences count: a record
// with a source, a date and a tier (lib/deep-dives.ts, hasStatusSource).
// A record without all three is not drawn. Nothing here is a service area:
// a marker is a point for a city, and no size is claimed.

import { hasStatusSource, type FactCity } from "./deep-dives";

export interface MapSourceCity extends FactCity {
  country: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

export interface DeepDiveMapCity {
  name: string;
  status: string;
  latitude: number;
  longitude: number;
  // A person drives every car of this service here. Drawn in gray, and it
  // never shades its state.
  humanDriver: boolean;
  asOf: string;
  // "company", "regulator", "press" or "community".
  evidence: string;
}

// City centres, for a row that has no point of its own. Rows the city
// status route created from another row (lane 17) took a metro area and a
// country and no coordinates. These are reference facts about where a city
// is, not figures about an operator, and a marker drawn from one claims
// nothing about a service area. Keyed by the name on file and the country.
const CITY_POINTS: Record<string, readonly [number, number]> = {
  "atlanta|US": [33.749, -84.388],
  "austin|US": [30.2672, -97.7431],
  "bay area|US": [37.7749, -122.4194],
  "dallas|US": [32.7767, -96.797],
  "denver|US": [39.7392, -104.9903],
  "fort worth|US": [32.7555, -97.3308],
  "foster city|US": [37.5585, -122.2711],
  "houston|US": [29.7604, -95.3698],
  "las vegas|US": [36.1699, -115.1398],
  "los angeles|US": [34.0522, -118.2437],
  "miami|US": [25.7617, -80.1918],
  "nashville|US": [36.1627, -86.7816],
  "orlando|US": [28.5383, -81.3792],
  "phoenix|US": [33.4484, -112.074],
  "san antonio|US": [29.4241, -98.4936],
  "san diego|US": [32.7157, -117.1611],
  "san francisco|US": [37.7749, -122.4194],
  "san francisco bay area|US": [37.7749, -122.4194],
  "seattle|US": [47.6062, -122.3321],
  "tampa|US": [27.9506, -82.4572],
  "washington dc|US": [38.9072, -77.0369],
};

export function cityPoint(name: string, country: string): readonly [number, number] | null {
  return CITY_POINTS[`${name.trim().toLowerCase()}|${country.trim().toUpperCase()}`] ?? null;
}

const EVIDENCE_WORD: Record<string, string> = { company_disclosed: "company", regulatory: "regulator", press_reported: "press", community_tracked: "community" };

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export interface DeepDiveMapData {
  plotted: DeepDiveMapCity[];
  // Sourced cities with no point on file and none in the table above. Named
  // under the map, so a city is never dropped without a word.
  unplaced: string[];
}

export function deepDiveMapCities(cities: readonly MapSourceCity[]): DeepDiveMapData {
  const plotted: DeepDiveMapCity[] = [];
  const unplaced: string[] = [];
  for (const c of cities) {
    if (!hasStatusSource(c)) continue;
    const own = num(c.latitude) !== null && num(c.longitude) !== null && !(num(c.latitude) === 0 && num(c.longitude) === 0) ? ([num(c.latitude) as number, num(c.longitude) as number] as const) : null;
    const point = own ?? cityPoint(c.name, c.country);
    if (!point) {
      unplaced.push(c.name);
      continue;
    }
    plotted.push({
      name: c.name,
      status: c.status,
      latitude: point[0],
      longitude: point[1],
      humanDriver: c.human_driver === true,
      asOf: (c.status_as_of as string).slice(0, 10),
      evidence: EVIDENCE_WORD[c.status_source_tier ?? ""] ?? "",
    });
  }
  plotted.sort((a, b) => a.name.localeCompare(b.name));
  unplaced.sort((a, b) => a.localeCompare(b));
  return { plotted, unplaced };
}

const STATUS_WORD: Record<string, string> = { public: "open to the public", waitlist: "waitlist", employee: "employees only", announced: "announced", paused: "paused" };

// One city, as the text list under the map gives it.
export function mapCityLabel(c: DeepDiveMapCity): string {
  const parts = [STATUS_WORD[c.status] ?? c.status];
  if (c.humanDriver) parts.push("a human drives");
  if (c.evidence && c.evidence !== "company") parts.push(c.evidence);
  return parts.join(", ");
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number) => (n >= 0 && n <= 10 ? NUMBER_WORDS[n] : n.toLocaleString("en-US"));

// The sentences above the map, from the plotted cities alone.
export function deepDiveMapLine(name: string, data: DeepDiveMapData): string {
  const n = data.plotted.length;
  if (n === 0) return "";
  const open = data.plotted.filter((c) => c.status === "public" && !c.humanDriver).length;
  const human = data.plotted.filter((c) => c.humanDriver).length;
  const first = `${name} is on this map in ${count(n)} ${n === 1 ? "city" : "cities"}, from the city records on this page.`;
  const second =
    open === n
      ? n === 1
        ? "It is open to the public there with no human driver."
        : "All are open to the public with no human driver."
      : open === 0
        ? "None is open to the public with no human driver."
        : `${count(open).charAt(0).toUpperCase() + count(open).slice(1)} ${open === 1 ? "is" : "are"} open to the public with no human driver.`;
  const third = human === 0 ? "" : ` A gray marker is a city where a human drives every car; it does not shade its state.`;
  const away = data.unplaced.length === 0 ? "" : ` Not placed on the map: ${data.unplaced.join(", ")}.`;
  return `${first} ${second}${third} Service areas are not drawn: none is on file with a source.${away}`;
}

// One ink per operator, the same as the landscape map uses for it.
const INK: Record<string, string> = { "tesla-robotaxi": "#8A1E1E", zoox: "#7A4A1E", "waymo-one": "#1E3A5F" };
export const HUMAN_DRIVER_INK = "#6B6B6B";
export function deepDiveInk(programSlug: string): string {
  return INK[programSlug] ?? "#1E3A5F";
}
