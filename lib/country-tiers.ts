// lib/country-tiers.ts
// The world view's shading: one tier per country, by the same rule that
// shades a state on the United States view (lib/state-tiers.ts). Pure.
//
// A country takes the highest tier any of its cities has reached. A city's
// country is the one written on its row, an ISO two-letter code, so nothing
// here depends on where a border is drawn. The United States is one country
// on this view (owner's choice, 2026-12-28): it takes the shade of its most
// advanced state.
//
// As with states, shading says an operator is present somewhere in the
// country. It does not say the country is covered.

import type { Supervision } from "./landscape-types";
import { NO_TIER_COLOR, STATE_TIER_COLORS, tierForStatus, type StateTier } from "./state-tiers";

// Whether a city may shade its country. Supervision is on file per program,
// not per city. A program marked "mixed" is driverless in some of its markets
// and not in others, and the record does not say which: Pony.ai is driverless
// in China and runs with safety operators in Zagreb. Shading Croatia
// "driverless, open to the public" on the strength of Guangzhou would be a
// claim nothing on file supports. So on this view only a program that is
// driverless in every market on record counts, and never in a city where a
// human drives every car. Stricter than the state view, where "mixed" counts.
export function countsForCountry(supervision: Supervision | null | undefined, humanDriver: boolean | null | undefined): boolean {
  return supervision === "driverless" && humanDriver !== true;
}

export interface CountryTierCity {
  status: string;
  country: string | null | undefined;
  // False keeps a city out of the shading: a program that runs with a safety
  // operator or a human driver shades nothing, here as on the state view.
  driverless?: boolean;
}

export function computeCountryTiers(cities: readonly CountryTierCity[]): Record<string, StateTier> {
  const out: Record<string, StateTier> = {};
  for (const city of cities) {
    if (city.driverless === false) continue;
    const tier = tierForStatus(city.status);
    const code = (city.country ?? "").trim().toUpperCase();
    if (tier === null || !/^[A-Z]{2}$/.test(code)) continue;
    if ((out[code] ?? 0) < tier) out[code] = tier;
  }
  return out;
}

// A Mapbox 'match' over the outline file's `iso` property.
export function countryFillExpression(tiers: Record<string, StateTier>): unknown {
  const entries = Object.entries(tiers);
  if (entries.length === 0) return NO_TIER_COLOR;
  const expr: unknown[] = ["match", ["get", "iso"]];
  for (const [code, tier] of entries) expr.push(code, STATE_TIER_COLORS[tier]);
  expr.push(NO_TIER_COLOR);
  return expr;
}

// The box that holds every city, for the world view's opening frame.
// [[west, south], [east, north]], or null when there is no city to frame.
export function boundsOf(cities: readonly { longitude: number; latitude: number }[]): [[number, number], [number, number]] | null {
  const ok = cities.filter((c) => Number.isFinite(c.longitude) && Number.isFinite(c.latitude));
  if (ok.length === 0) return null;
  const lngs = ok.map((c) => c.longitude);
  const lats = ok.map((c) => c.latitude);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}
