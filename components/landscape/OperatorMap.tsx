"use client";

// OperatorMap: multi-operator deployment map. Distinct from the Waymo
// CoverageMap on purpose (open decision 4, resolved 2026-08-15 as a
// separate lighter component): markers only, no service-area polygons,
// because non-Waymo service areas are mostly undisclosed. One color per
// program, marker style by status: solid = public, ring = employee/waitlist,
// hollow = announced.

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { startMap } from "@/lib/map-unavailable";
import type { LandscapeCity, Supervision } from "@/lib/landscape-types";
import { addStateFill } from "@/lib/state-fill-layer";
import { supervisionCountsAsDriverless, type StateTier } from "@/lib/state-tiers";
import { programColor } from "@/lib/operator-colors";
import { MARKER, groupOverlaps } from "@/lib/marker-spread";
import { leadStatus, markerLabel, markerNote } from "@/lib/landscape-markers";
import { boundsOf, countsForCountry } from "@/lib/country-tiers";
import { addCountryFill } from "@/lib/country-fill-layer";

interface Props {
  cities: LandscapeCity[];
  // 'us' frames the continental US; 'world' frames the whole map.
  region: "us" | "world";
  // Latest snapshot supervision per program slug. Required to keep supervised
  // programs out of the state fill: city.status alone would render Tesla's
  // safety-driver Bay Area service at the same tier as Waymo's paid driverless
  // service, which is the comparison this site exists to refuse.
  supervisionByProgram?: Record<string, Supervision | null>;
  onTiers?: (tiers: Record<string, StateTier>) => void;
}

export function OperatorMap({ cities, region, supervisionByProgram, onTiers }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

    const frame = region === "world" ? boundsOf(cities) : null;
    const container = containerRef.current;
    const started = startMap(
      container,
      () =>
        new mapboxgl.Map({
            container,
            style: "mapbox://styles/mapbox/light-v11",
            attributionControl: false,
            center: region === "us" ? [-96, 37.5] : [30, 25],
            zoom: region === "us" ? 3.4 : 1.4,
            projection: region === "us" ? "mercator" : "naturalEarth",
            // The world view opens on the box that holds every city, so a
            // phone shows the United States and East Asia in one frame.
            ...(region === "world" && frame ? { bounds: frame, fitBoundsOptions: { padding: 28, maxZoom: 3 } } : {}),
        }),
    );
    if (!started) return;
    const map: mapboxgl.Map = started;
    mapRef.current = map;

    const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, offset: 10, maxWidth: "240px" });

    map.on("load", () => {
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", "#FAFAF7");
        if (layer.id.includes("water") && layer.type === "fill") map.setPaintProperty(layer.id, "fill-color", "#E8E8E3");
        if (layer.id.includes("road") && layer.type === "line") map.setPaintProperty(layer.id, "line-opacity", 0.25);
        if (layer.type === "symbol" && (layer.id.includes("poi") || layer.id.includes("road-label"))) {
          map.setLayoutProperty(layer.id, "visibility", "none");
        }
      }

      // The world view shades countries, the United States as one of them
      // (lib/country-tiers.ts). Only a program that is driverless in every
      // market on record counts: supervision is on file per program, so a
      // "mixed" program cannot be placed in one country or another.
      if (region === "world") {
        addCountryFill(
          map,
          cities.map((c) => ({
            status: c.status,
            country: c.country,
            driverless: countsForCountry(supervisionByProgram?.[c.program_slug] ?? null, c.human_driver),
          })),
          { fillOpacity: 1 }
        ).then((tiers) => {
          if (tiers) onTiers?.(tiers);
        });
      }

      // State presence fill, on the United States view.
      if (region === "us") {
        addStateFill(
          map,
          cities.map((c) => ({
            status: c.status,
            latitude: c.latitude,
            longitude: c.longitude,
            driverless: supervisionCountsAsDriverless(
              supervisionByProgram?.[c.program_slug] ?? null
            ),
          })),
          { fillOpacity: 1 }
        ).then((tiers) => {
          if (tiers) onTiers?.(tiers);
        });
      }

      // Markers that would overlap on screen are set side by side
      // (lib/marker-spread.ts). Within a group each operator gets one
      // marker, standing for all its cities there, so the world view on a
      // phone shows who is in a country without a marker per city. In a fixed
      // order, so the picture is the same on every load: by program, then city.
      const ordered = [...cities].sort((a, b) => a.program_slug.localeCompare(b.program_slug) || a.name.localeCompare(b.name));
      const placed = (): GeoJSON.FeatureCollection => {
        const groups = groupOverlaps(
          ordered.map((c) => {
            const p = map.project([c.longitude, c.latitude]);
            return { x: p.x, y: p.y };
          }),
          ordered.map((c) => c.program_slug),
          MARKER.gap,
        );
        return {
          type: "FeatureCollection",
          features: groups.map((g) => {
            const under = g.members.map((i) => ordered[i]);
            const first = under[0];
            const status = leadStatus(under);
            const moved = g.moved ? map.unproject([g.at.x, g.at.y]) : null;
            return {
              type: "Feature",
              geometry: { type: "Point", coordinates: moved ? [moved.lng, moved.lat] : [first.longitude, first.latitude] },
              properties: {
                name: markerLabel(under),
                program: first.program_name,
                status,
                color: programColor(first.program_slug),
                notes: markerNote(under),
                isPublic: status === "public" ? 1 : 0,
                isAnnounced: status === "announced" ? 1 : 0,
              },
            };
          }),
        };
      };

      map.addSource("ops", { type: "geojson", data: placed() });
      // Overlap is a matter of pixels, so it is worked out again at each zoom.
      map.on("zoomend", () => {
        (map.getSource("ops") as mapboxgl.GeoJSONSource | undefined)?.setData(placed());
      });

      // Public: solid dot. Employee/waitlist: dot with white ring. Announced: hollow.
      map.addLayer({
        id: "ops-halo",
        type: "circle",
        source: "ops",
        paint: {
          "circle-radius": MARKER.halo,
          "circle-color": "#FFFFFF",
          "circle-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "ops-dot",
        type: "circle",
        source: "ops",
        paint: {
          "circle-radius": ["case", ["==", ["get", "isPublic"], 1], MARKER.filled, MARKER.ringCore],
          "circle-color": ["case", ["==", ["get", "isAnnounced"], 1], "#FAFAF7", ["get", "color"]],
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": ["case", ["==", ["get", "isPublic"], 1], 0, MARKER.ringStroke],
          "circle-opacity": ["case", ["==", ["get", "isPublic"], 1], 1, 0.85],
        },
      });

      const statusLabel: Record<string, string> = {
        public: "Public",
        waitlist: "Waitlist",
        employee: "Employee-only",
        announced: "Announced",
        paused: "Paused",
      };

      map.on("mouseenter", "ops-dot", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as { name: string; program: string; status: string; notes: string };
        const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        popup
          .setLngLat([lng, lat])
          .setHTML(
            `<div style="font-family:var(--font-inter,ui-sans-serif,system-ui,sans-serif);font-size:13px;line-height:1.5;color:#0A0A0A;padding:2px 0;">
              <div style="font-weight:600;">${esc(p.name)}</div>
              <div style="color:#6B6B6B;">${esc(p.program)}</div>
              <div style="color:#6B6B6B;">${esc(statusLabel[p.status] ?? p.status)}</div>
              ${p.notes ? `<div style="color:#6B6B6B;">${esc(p.notes)}</div>` : ""}
            </div>`
          )
          .addTo(map);
      });
      map.on("mouseleave", "ops-dot", () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
    });

    return () => {
      popup.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-md border border-border"
      style={{ height: "55vh", minHeight: "320px" }}
      aria-label={region === "us" ? "US robotaxi deployment map by operator" : "Global robotaxi deployment map by operator"}
    />
  );
}
