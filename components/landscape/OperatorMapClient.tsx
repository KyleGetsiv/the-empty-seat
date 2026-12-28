"use client";

// Lazy-loads OperatorMap with ssr: false so mapbox-gl never runs on the
// server. Also renders the switch between the two views, the program legend
// and the shading legend, which need data the map computes or owns.

import dynamic from "next/dynamic";
import { useState } from "react";
import { programColor } from "@/lib/operator-colors";
import type { LandscapeCity, Supervision } from "@/lib/landscape-types";
import {
  STATE_TIER_COLORS,
  STATE_TIER_LABEL,
  tiersPresent,
  type StateTier,
} from "@/lib/state-tiers";

const OperatorMapInner = dynamic(
  () => import("./OperatorMap").then((m) => ({ default: m.OperatorMap })),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-full animate-pulse rounded-md border border-border bg-surface"
        style={{ height: "55vh", minHeight: "320px" }}
        aria-label="Loading operator map"
      />
    ),
  }
);

// One map, two views (owner's choice, 2026-12-28). It opens on the United
// States, where states are shaded. World shows every country an operator is
// in, shaded by the same rule, with the United States as one country.
const VIEWS = [
  { id: "us", label: "United States" },
  { id: "world", label: "World" },
] as const;
type View = (typeof VIEWS)[number]["id"];

export const SHADING_COPY: Record<View, { heading: string; note: string }> = {
  us: { heading: "State shading", note: "Presence, not statewide coverage. Programs running with a safety operator or driver do not shade a state." },
  world: { heading: "Country shading", note: "Presence, not nationwide coverage: a shaded country can mean one city. Only programs that are driverless in every market on record shade a country." },
};

export function OperatorMapClient({
  cities,
  supervisionByProgram,
}: {
  // Every city, in every country. The United States view shows the ones in the United States.
  cities: LandscapeCity[];
  supervisionByProgram?: Record<string, Supervision | null>;
}) {
  const [view, setView] = useState<View>("us");
  // Tiers come back from whichever view drew them, and are kept apart so a
  // switch never shows one view's legend over the other's map.
  const [tiers, setTiers] = useState<Partial<Record<View, Record<string, StateTier>>>>({});
  const shown = view === "us" ? cities.filter((c) => c.country === "US") : cities;
  const drawn = tiers[view];
  const present = drawn ? tiersPresent(drawn) : [];

  const programs = Array.from(
    new Map(shown.map((c) => [c.program_slug, c.program_name])).entries()
  ).sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div>
      <div className="mb-3 inline-flex rounded-md border border-border p-0.5 text-sm" role="group" aria-label="Map view">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            onClick={() => setView(v.id)}
            className={`min-h-9 rounded px-3 py-1.5 transition-colors focus-visible:outline-accent ${view === v.id ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* A new map for each view: the two differ in projection and frame. */}
      <OperatorMapInner
        key={view}
        cities={shown}
        region={view}
        supervisionByProgram={supervisionByProgram}
        onTiers={(t) => setTiers((was) => ({ ...was, [view]: t }))}
      />

      {present.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <span className="text-foreground">{SHADING_COPY[view].heading}</span>
          {present.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-4 rounded-[2px] border border-border"
                style={{ backgroundColor: STATE_TIER_COLORS[t] }}
              />
              {STATE_TIER_LABEL[t]}
            </span>
          ))}
          <span className="w-full text-[11px] leading-relaxed sm:w-auto sm:ml-auto">{SHADING_COPY[view].note}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
        {programs.map(([slug, name]) => (
          <span key={slug} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: programColor(slug) }}
            />
            {name}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 ml-auto">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-foreground" /> public
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-foreground bg-background ml-3" /> limited
          <span className="inline-block h-2.5 w-2.5 rounded-full border border-muted bg-background ml-3" /> announced
        </span>
      </div>
    </div>
  );
}
