"use client";

// The map on a deep dive: one operator's cities as markers, with the state
// shading the other maps use. Markers only. No service area is drawn,
// because none is on file with a source (plans/lane-43-maps-and-financials.md).
//
// Marker shape is the status, as on the landscape map: solid = open to the
// public, ringed = waitlist or employees only, hollow = announced. Colour
// is who drives: the operator's ink where no human drives, gray where a
// person drives every car. A gray city does not shade its state.

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { HUMAN_DRIVER_INK, type DeepDiveMapCity } from "@/lib/deep-dive-map";
import { startMap } from "@/lib/map-unavailable";
import { MARKER, spreadOnMap } from "@/lib/marker-spread";
import { addStateFill } from "@/lib/state-fill-layer";
import type { StateTier } from "@/lib/state-tiers";

interface Props {
  name: string;
  cities: readonly DeepDiveMapCity[];
  ink: string;
  // False when the operator's own supervision is a safety operator or a
  // human legal driver everywhere: then no city shades a state.
  driverless: boolean;
  onTiers?: (tiers: Record<string, StateTier>) => void;
}

const STATUS_LABEL: Record<string, string> = { public: "Open to the public", waitlist: "Waitlist", employee: "Employees only", announced: "Announced", paused: "Paused" };

// Text that came from the database goes into the popup as text, never as markup.
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);

export function DeepDiveMap({ name, cities, ink, driverless, onTiers }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

    const container = containerRef.current;
    const started = startMap(
      container,
      () =>
        new mapboxgl.Map({
          container,
          style: "mapbox://styles/mapbox/light-v11",
          attributionControl: false,
          center: [-96, 37.5],
          zoom: 3.4,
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

      addStateFill(
        map,
        cities.map((c) => ({ status: c.status, latitude: c.latitude, longitude: c.longitude, driverless: driverless && !c.humanDriver, name: c.name })),
        { fillOpacity: 1 },
      ).then((tiers) => {
        if (tiers) onTiers?.(tiers);
      });

      // Markers that would overlap on screen are set side by side, as on the
      // landscape map (lib/marker-spread.ts), in a fixed order.
      const ordered = [...cities].sort((a, b) => a.name.localeCompare(b.name));
      const placed = (): GeoJSON.FeatureCollection => {
        const at = spreadOnMap(ordered, (p) => map.project(p), (p) => map.unproject(p));
        return { type: "FeatureCollection", features: ordered.map((c, i) => feature(c, at[i])) };
      };
      const feature = (c: DeepDiveMapCity, at: [number, number]): GeoJSON.Feature => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: at },
        properties: {
          name: c.name,
          status: c.status,
          color: c.humanDriver ? HUMAN_DRIVER_INK : ink,
          humanDriver: c.humanDriver ? 1 : 0,
          asOf: c.asOf,
          evidence: c.evidence,
          isPublic: c.status === "public" ? 1 : 0,
          isAnnounced: c.status === "announced" ? 1 : 0,
        },
      });

      map.addSource("cities", { type: "geojson", data: placed() });
      // Overlap is a matter of pixels, so it is worked out again at each zoom.
      map.on("zoomend", () => {
        (map.getSource("cities") as mapboxgl.GeoJSONSource | undefined)?.setData(placed());
      });
      map.addLayer({ id: "city-halo", type: "circle", source: "cities", paint: { "circle-radius": MARKER.halo, "circle-color": "#FFFFFF", "circle-opacity": 0.9 } });
      map.addLayer({
        id: "city-dot",
        type: "circle",
        source: "cities",
        paint: {
          // The landscape map's sizes: each kind of marker is 10px across.
          "circle-radius": ["case", ["==", ["get", "isPublic"], 1], MARKER.filled, ["==", ["get", "isAnnounced"], 1], MARKER.thinCore, MARKER.ringCore],
          // The legend's three markers: filled for open to the public, a
          // thick ring for waitlist or employees only, a thin ring for announced.
          "circle-color": ["case", ["==", ["get", "isPublic"], 1], ["get", "color"], "#FAFAF7"],
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": ["case", ["==", ["get", "isPublic"], 1], 0, ["==", ["get", "isAnnounced"], 1], MARKER.thinStroke, MARKER.ringStroke],
        },
      });

      const show = (e: mapboxgl.MapMouseEvent & { features?: mapboxgl.MapboxGeoJSONFeature[] }) => {
        map.getCanvas().style.cursor = "pointer";
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as { name: string; status: string; humanDriver: number; asOf: string; evidence: string };
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        const date = new Date(`${p.asOf}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
        popup
          .setLngLat([lng, lat])
          .setHTML(
            `<div style="font-family:var(--font-inter,ui-sans-serif,system-ui,sans-serif);font-size:13px;line-height:1.5;color:#0A0A0A;padding:2px 0;">
              <div style="font-weight:600;">${esc(p.name)}</div>
              <div style="color:#6B6B6B;">${esc(STATUS_LABEL[p.status] ?? p.status)}${p.humanDriver ? ", a human drives" : ""}</div>
              <div style="color:#6B6B6B;">As of ${esc(date)}${p.evidence ? ` · ${esc(p.evidence)}` : ""}</div>
            </div>`,
          )
          .addTo(map);
      };
      const hide = () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      };
      map.on("mouseenter", "city-dot", show);
      map.on("click", "city-dot", show);
      map.on("mouseleave", "city-dot", hide);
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
      aria-label={`Map of the cities where ${name} runs`}
    />
  );
}
