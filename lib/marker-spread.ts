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
// Which points are one group: any two closer than `gap`, and any chain of them.
// Each group lists its points in the order they came in.
function groupsOf(points: readonly ScreenPoint[], gap: number): number[][] {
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
  return [...members.values()];
}

// Where `count` markers go around a middle: one on it, two left and right of
// it, three or more on a ring with the first at the top.
function seats(middle: ScreenPoint, count: number, gap: number): ScreenPoint[] {
  if (count === 1) return [{ x: middle.x, y: middle.y }];
  if (count === 2) return [{ x: middle.x - gap / 2, y: middle.y }, { x: middle.x + gap / 2, y: middle.y }];
  const radius = gap / (2 * Math.sin(Math.PI / count));
  return Array.from({ length: count }, (_, k) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * k) / count;
    return { x: middle.x + radius * Math.cos(angle), y: middle.y + radius * Math.sin(angle) };
  });
}

const middleOf = (ids: readonly number[], points: readonly ScreenPoint[]): ScreenPoint => ({
  x: ids.reduce((sum, i) => sum + points[i].x, 0) / ids.length,
  y: ids.reduce((sum, i) => sum + points[i].y, 0) / ids.length,
});

export function spreadOverlaps(points: readonly ScreenPoint[], gap: number): ScreenPoint[] {
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  for (const ids of groupsOf(points, gap)) {
    if (ids.length < 2) continue;
    const at = seats(middleOf(ids, points), ids.length, gap);
    ids.forEach((id, k) => {
      out[id] = at[k];
    });
  }
  return out;
}

// For a map of several operators, seen from far out. Spreading every city
// would not do: on a phone the whole United States is forty markers in sixty
// pixels, and a ring of forty is wider than the country. So within a group
// each operator gets one marker, standing for all its cities there, and it is
// the operators that are set side by side. Zooming in breaks the group up and
// the cities come back one by one.
//
// `keys` names each point's operator. A marker lists the points it stands
// for, in the order they came in; `moved` is false only for a point left
// exactly where it was.
export interface MarkerGroup {
  at: ScreenPoint;
  members: number[];
  moved: boolean;
}
export function groupOverlaps(points: readonly ScreenPoint[], keys: readonly string[], gap: number): MarkerGroup[] {
  let groups = groupsOf(points, gap);
  // Setting one group's markers apart can push them onto a neighbouring
  // group's. When that happens the two are one group, and the markers are
  // set out again. Each round joins at least two groups, so it ends.
  for (;;) {
    const placed = groups.map((ids) => markersFor(ids, points, keys, gap));
    const join = groups.map((_, g) => g);
    const find = (g: number): number => (join[g] === g ? g : (join[g] = find(join[g])));
    let joined = false;
    for (let a = 0; a < placed.length; a++) {
      for (let b = a + 1; b < placed.length; b++) {
        if (find(a) === find(b)) continue;
        const touch = placed[a].some((m) => placed[b].some((n) => Math.hypot(m.at.x - n.at.x, m.at.y - n.at.y) < gap - 1e-6));
        if (touch) {
          join[find(b)] = find(a);
          joined = true;
        }
      }
    }
    if (!joined) return placed.flat();
    const merged = new Map<number, number[]>();
    groups.forEach((ids, g) => merged.set(find(g), [...(merged.get(find(g)) ?? []), ...ids]));
    groups = [...merged.values()].map((ids) => ids.sort((x, y) => x - y));
  }
}

function markersFor(ids: readonly number[], points: readonly ScreenPoint[], keys: readonly string[], gap: number): MarkerGroup[] {
  if (ids.length === 1) return [{ at: { x: points[ids[0]].x, y: points[ids[0]].y }, members: [...ids], moved: false }];
  const byKey = new Map<string, number[]>();
  for (const id of ids) byKey.set(keys[id], [...(byKey.get(keys[id]) ?? []), id]);
  const at = seats(middleOf(ids, points), byKey.size, gap);
  return [...byKey.values()].map((members, k) => ({ at: at[k], members, moved: true }));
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
