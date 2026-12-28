// lib/country-fill-layer.ts
// Mapbox wiring for the world view's country shading. The twin of
// lib/state-fill-layer.ts, kept apart from country-tiers.ts so that file
// stays pure.
//
// The outlines are Natural Earth's (public domain), cut down to an ISO code
// and a name per country: the 1:110m set, with the 1:50m shape for the small
// places the coarser set leaves out (Hong Kong, Singapore). They show borders
// as Natural Earth draws them and take no position on any that are disputed.

import type mapboxgl from "mapbox-gl";
import { computeCountryTiers, countryFillExpression, type CountryTierCity } from "./country-tiers";
import type { StateTier } from "./state-tiers";

export const COUNTRIES_URL = "/world-countries.json";

function insertionPoint(map: mapboxgl.Map): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  const water = layers.find((l) => l.id.includes("water"));
  if (water) return water.id;
  const line = layers.find((l) => l.type === "line");
  if (line) return line.id;
  return layers.find((l) => l.type === "symbol")?.id;
}

// Resolves to the tiers drawn, so the legend lists only the steps present.
// Null if the outlines cannot be fetched or the map went away first: the map
// works without the shading.
export async function addCountryFill(map: mapboxgl.Map, cities: readonly CountryTierCity[], { fillOpacity, sourceId = "world-countries" }: { fillOpacity: number; sourceId?: string }): Promise<Record<string, StateTier> | null> {
  let countries: GeoJSON.FeatureCollection;
  try {
    const res = await fetch(COUNTRIES_URL);
    if (!res.ok) return null;
    countries = (await res.json()) as GeoJSON.FeatureCollection;
  } catch {
    return null;
  }
  if (!map.getStyle || !map.getStyle()) return null;
  if (map.getSource(sourceId)) return null;

  const tiers = computeCountryTiers(cities);
  const before = insertionPoint(map);
  map.addSource(sourceId, { type: "geojson", data: countries });
  map.addLayer({ id: `${sourceId}-fill`, type: "fill", source: sourceId, paint: { "fill-color": countryFillExpression(tiers) as never, "fill-opacity": fillOpacity } }, before);
  map.addLayer({ id: `${sourceId}-outline`, type: "line", source: sourceId, paint: { "line-color": "#DCDCD5", "line-width": 0.5, "line-opacity": 0.9 } }, before);
  return tiers;
}
