"use client";

// Lazy-loads DeepDiveMap so mapbox-gl never runs on the server, and draws
// the legend: the state shades present (from the map) and the marker key.

import dynamic from "next/dynamic";
import { useState } from "react";
import { HUMAN_DRIVER_INK, type DeepDiveMapCity } from "@/lib/deep-dive-map";
import { STATE_TIER_COLORS, WAYMO_TIER_LABEL, tiersPresent, type StateTier } from "@/lib/state-tiers";

const DeepDiveMapInner = dynamic(() => import("./DeepDiveMap").then((m) => ({ default: m.DeepDiveMap })), {
  ssr: false,
  loading: () => (
    <div className="w-full animate-pulse rounded-md border border-border bg-surface" style={{ height: "55vh", minHeight: "320px" }} aria-label="Loading map" />
  ),
});

export function DeepDiveMapClient({ name, cities, ink, driverless }: { name: string; cities: readonly DeepDiveMapCity[]; ink: string; driverless: boolean }) {
  const [tiers, setTiers] = useState<Record<string, StateTier> | null>(null);
  const present = tiers ? tiersPresent(tiers) : [];
  const has = (test: (c: DeepDiveMapCity) => boolean) => cities.some(test);
  const dot = "inline-block h-2.5 w-2.5 rounded-full";

  return (
    <div>
      <DeepDiveMapInner name={name} cities={cities} ink={ink} driverless={driverless} onTiers={setTiers} />

      {present.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <span className="w-24 shrink-0 text-foreground">State shading</span>
          {present.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-[2px] border border-border" style={{ backgroundColor: STATE_TIER_COLORS[t] }} />
              {WAYMO_TIER_LABEL[t]}
            </span>
          ))}
          <span className="w-full text-[11px] leading-relaxed sm:ml-auto sm:w-auto">Presence in a state, not statewide coverage.</span>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
        <span className="w-24 shrink-0 text-foreground">Marker</span>
        {has((c) => c.status === "public") && (
          <span className="inline-flex items-center gap-1.5">
            <span className={dot} style={{ backgroundColor: ink }} />
            open to the public
          </span>
        )}
        {has((c) => c.status === "waitlist" || c.status === "employee") && (
          <span className="inline-flex items-center gap-1.5">
            <span className={`${dot} bg-background`} style={{ border: `2px solid ${ink}` }} />
            waitlist or employees only
          </span>
        )}
        {has((c) => c.status === "announced") && (
          <span className="inline-flex items-center gap-1.5">
            <span className={`${dot} bg-background`} style={{ border: `1px solid ${ink}` }} />
            announced
          </span>
        )}
        {has((c) => c.humanDriver) && (
          <span className="inline-flex items-center gap-1.5">
            <span className={dot} style={{ backgroundColor: HUMAN_DRIVER_INK }} />
            a human drives every car
          </span>
        )}
      </div>
    </div>
  );
}
