// lib/marker-spread.ts
// Markers that would sit on top of each other, set side by side. Pure.
//
// Two operators in one city share a point, and at the map's opening zoom so
// do neighbouring cities (San Francisco and San Jose are seven pixels apart).
// Drawn as given, the last marker hides the rest, and the map says one
// operator is there when three are (owner's report, 2026-12-28: Waymo could
// not be seen in the Bay Area under Tesla's marker).
//
// Works in screen pixels, so it is run again after each zoom: markers that
// overlap far out come apart on their own once the map is zoomed in.

export interface ScreenPoint {
  x: number;
  y: number;
}

// Points closer than `gap` are one group, and so is a chain of them. A group
// of two is set left and right of its middle. A group of three or more goes
// on a ring around its middle, the first at the top, sized so neighbours on
// the ring are `gap` apart. A point with no neighbour is not moved.
//
// The order of the input is the order on the ring, so the caller sorts for a
// stable picture.
export function spreadOverlaps(points: readonly ScreenPoint[], gap: number): ScreenPoint[] {
  const group = points.map((_, i) => i);
  const find = (i: number): number => {
    while (group[i] !== i) {
      group[i] = group[group[i]];
      i = group[i];
    }
    return i;
  };
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < gap) group[find(j)] = find(i);
    }
  }
  const members = new Map<number, number[]>();
  for (let i = 0; i < points.length; i++) members.set(find(i), [...(members.get(find(i)) ?? []), i]);

  const out = points.map((p) => ({ x: p.x, y: p.y }));
  for (const ids of members.values()) {
    const n = ids.length;
    if (n < 2) continue;
    const cx = ids.reduce((sum, i) => sum + points[i].x, 0) / n;
    const cy = ids.reduce((sum, i) => sum + points[i].y, 0) / n;
    if (n === 2) {
      out[ids[0]] = { x: cx - gap / 2, y: cy };
      out[ids[1]] = { x: cx + gap / 2, y: cy };
      continue;
    }
    const radius = gap / (2 * Math.sin(Math.PI / n));
    ids.forEach((id, k) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * k) / n;
      out[id] = { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
    });
  }
  return out;
}

// Every map's marker sizes, in pixels. A filled marker, a ringed one and a
// thin-ringed one are the same size across; the gap is one marker and a pixel
// of air.
export const MARKER = { filled: 5, ringCore: 3.5, ringStroke: 1.5, thinCore: 4, thinStroke: 1, halo: 7, gap: 11 } as const;

// The same, for a map: cities in, a longitude and latitude to draw each at.
// The map's own project and unproject are passed in, so this stays pure. A
// city that is not moved keeps its exact coordinates.
export interface GeoPoint {
  longitude: number;
  latitude: number;
}
export function spreadOnMap(
  cities: readonly GeoPoint[],
  project: (at: [number, number]) => ScreenPoint,
  unproject: (at: [number, number]) => { lng: number; lat: number },
  gap: number = MARKER.gap,
): [number, number][] {
  const before = cities.map((c) => {
    const p = project([c.longitude, c.latitude]);
    return { x: p.x, y: p.y };
  });
  const after = spreadOverlaps(before, gap);
  return cities.map((c, i) => {
    if (after[i].x === before[i].x && after[i].y === before[i].y) return [c.longitude, c.latitude];
    const at = unproject([after[i].x, after[i].y]);
    return [at.lng, at.lat];
  });
}
