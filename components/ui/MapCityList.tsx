// The cities a map plots, as text. A map draws in the browser, so without
// this a city could be on the page only as a marker.
// Spec: plans/lane-39-machine-readable.md (39b).

import { FiguresDisclosure } from "@/components/ui/FiguresDisclosure";

export interface MapListCity {
  name: string;
  // The operator, where the map shows more than one.
  group?: string;
  status?: string;
}

const STATUS_WORD: Record<string, string> = {
  public: "open to the public",
  waitlist: "waitlist",
  employee: "employees only",
  announced: "announced",
  paused: "paused",
};

export function MapCityList({ cities, summary = "List the cities on this map" }: { cities: readonly MapListCity[]; summary?: string }) {
  if (cities.length === 0) return null;
  const groups = new Map<string, MapListCity[]>();
  for (const c of cities) {
    const key = c.group ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  const item = (c: MapListCity) => (c.status ? `${c.name} (${STATUS_WORD[c.status] ?? c.status})` : c.name);
  return (
    <FiguresDisclosure summary={summary}>
      <ul className="flex flex-col gap-2 text-sm text-foreground">
        {[...groups.entries()].map(([group, list]) => (
          <li key={group || "all"}>
            {group && <span className="font-medium">{group}: </span>}
            {list.map(item).join(", ")}
          </li>
        ))}
      </ul>
    </FiguresDisclosure>
  );
}
