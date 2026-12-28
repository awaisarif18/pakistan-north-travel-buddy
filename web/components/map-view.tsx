"use client";
// The map from live_map.html as a component: 3D terrain, a route that draws itself, a moving traveller, day stones.
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibre, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { commas } from "@/lib/text";
import type { MapData, Path } from "@/lib/types";

const TERRAIN = { type: "raster-dem" as const, encoding: "terrarium" as const, tileSize: 256, maxzoom: 13,
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"] };
const STOP_COLOURS = { fuel: "#e67e22", stay: "#3478f6", food: "#9b59b6", sight: "#27ae60", nature: "#16a085" };
const NORTH = { center: [74.4, 35.7] as [number, number], zoom: 6.6, pitch: 48, bearing: -14 };
const line = (coordinates: Path) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates } });
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Library = typeof import("maplibre-gl");

/** Repaints the public map style in the site's inks: pale lilac ground, turquoise water, navy names. */
function ink(map: MapLibre) {
  const paint = (id: string, property: string, value: unknown) => { try { map.setPaintProperty(id, property as never, value as never); } catch { /* This layer has no such property. */ } };
  for (const { id, type } of map.getStyle().layers) {
    if (type === "background") paint(id, "background-color", "#eceff8");
    else if (type === "raster" || /poi|housenumber|building/.test(id)) map.setLayoutProperty(id, "visibility", "none");
    else if (type === "fill") { paint(id, "fill-color", /water/.test(id) ? "#58b4c4" : /ice|glacier/.test(id) ? "#ffffff" : /wood|forest|grass|park|cover|wetland/.test(id) ? "#cfe0d6" : "#e6e9f4"); if (!/water/.test(id)) paint(id, "fill-opacity", 0.75); }
    else if (type === "line") paint(id, "line-color", /water/.test(id) ? "#58b4c4" : /boundary/.test(id) ? "#a08fae" : /casing/.test(id) ? "#c3cadd" : "#ffffff");
    else if (type === "symbol") { paint(id, "text-color", /water/.test(id) ? "#1d6f80" : "#24365c"); paint(id, "text-halo-color", "#f5f7fc"); }
  }
}

/** Draws one answer or trip and returns the function that takes it off the map again. */
function draw(lib: Library, map: MapLibre, data: MapData, narrow: boolean) {
  const reduced = still(), markers: Marker[] = [], layers: string[] = [], sources: string[] = [];
  let live = true, frame = 0, timer = 0;
  const source = (id: string, value: any) => { map.addSource(id, { type: "geojson", data: value }); sources.push(id); };
  const layer = (spec: any) => { map.addLayer(spec); layers.push(spec.id); };
  const stroke = (id: string, from: string, colour: string, width: number, paint = {}, cap = "round") =>
    layer({ id, type: "line", source: from, layout: { "line-cap": cap, "line-join": "round" }, paint: { "line-color": colour, "line-width": width, ...paint } });

  if (data.shortcut) { source("shortcut", line(data.shortcut)); stroke("shortcut-casing", "shortcut", "#ffffff", 6, { "line-opacity": 0.85 }); stroke("shortcut", "shortcut", "#5b6b99", 3, { "line-dasharray": [1.5, 1.5] }); }
  if (data.stops.length) {
    source("stops", { type: "FeatureCollection", features: data.stops.map((s) => ({ type: "Feature", properties: { label: s.label, kind: s.kind }, geometry: { type: "Point", coordinates: [s.lon, s.lat] } })) });
    layer({ id: "stops", type: "circle", source: "stops", paint: { "circle-radius": 5, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
      "circle-color": ["match", ["get", "kind"], ...Object.entries(STOP_COLOURS).flat(), "#787878"] } });
  }
  for (const pin of data.pins) {
    const element = document.createElement("div");
    const dot = element.appendChild(document.createElement("div"));
    dot.className = "map-pin";
    dot.dataset.role = pin.role;
    dot.textContent = pin.number ?? "";
    if (pin.role !== "day" && (pin.role !== "other" || data.pins.length <= 4)) {
      const label = element.appendChild(document.createElement("div"));
      label.className = "map-pin-label";
      label.textContent = commas(pin.label);
    }
    const marker = new lib.Marker({ element }).setLngLat([pin.lon, pin.lat])
      .setPopup(new lib.Popup({ offset: 16, closeButton: false }).setText(commas(pin.label))).addTo(map);
    element.setAttribute("aria-label", pin.label);
    markers.push(marker);
  }

  // Two places can be close enough on the map for their numbers to touch (Karimabad and Aliabad): the later one steps aside.
  const days = markers.filter((_, i) => data.pins[i]!.role === "day");
  const apart = () => {
    const taken: { x: number; y: number; half: number }[] = [];
    for (const marker of days) {
      const at = map.project(marker.getLngLat()), half = marker.getElement().offsetWidth / 2 || 14;
      let x = at.x;
      for (const other of taken) if (Math.abs(other.y - at.y) < 26 && Math.abs(other.x - x) < other.half + half) x = other.x + other.half + half + 1;
      taken.push({ x, y: at.y, half });
      const step = Math.round(x - at.x);
      if (marker.getOffset().x !== step) marker.setOffset([step, 0]);
    }
  };
  map.on("move", apart);
  apart();

  const offroad = () => {
    if (!data.offroad) return;
    source("offroad", line(data.offroad.path));
    stroke("offroad", "offroad", "#1f5f5a", 3.5, { "line-dasharray": [0, 4, 3] }, "butt");
    if (reduced) return;
    const dashes = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
    let i = 0;
    timer = window.setInterval(() => map.setPaintProperty("offroad", "line-dasharray", dashes[(i = (i + 1) % dashes.length)]), 90);
  };
  const traveller = (path: Path) => {
    if (reduced || path.length < 2) return;
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
    const total = lengths.at(-1) || 1, period = Math.min(14000, Math.max(6000, path.length * 25));
    source("traveller", { type: "Point", coordinates: path[0] });
    layer({ id: "traveller", type: "circle", source: "traveller", paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#c8322d", "circle-stroke-width": 3 } });
    let j = 0;
    const move = (t: number) => {
      if (!live) return;
      const target = ((t % period) / period) * total;
      if (lengths[j]! > target) j = 0;
      while (j < lengths.length - 2 && lengths[j + 1]! < target) j++;
      const a = path[j]!, b = path[j + 1]!, part = (target - lengths[j]!) / (lengths[j + 1]! - lengths[j]! || 1);
      map.getSource<GeoJSONSource>("traveller")?.setData({ type: "Point", coordinates: [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part] });
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
  };
  const route = () => {
    if (!live) return;
    const path = data.route;
    if (!path) return offroad();
    source("route", line(reduced ? path : path.slice(0, 2)));
    stroke("route-casing", "route", "#ffffff", 7.5);
    stroke("route", "route", "#c8322d", 4.5);
    const finish = () => { offroad(); traveller(path); };
    if (reduced) return finish();
    const start = performance.now();
    const grow = (now: number) => {
      if (!live) return;
      const shown = Math.max(2, Math.ceil(path.length * Math.min(1, (now - start) / 2200)));
      map.getSource<GeoJSONSource>("route")!.setData(line(path.slice(0, shown)));
      if (shown < path.length) frame = requestAnimationFrame(grow); else finish();
    };
    frame = requestAnimationFrame(grow);
  };

  const points = [...(data.route ?? []), ...(data.shortcut ?? []), ...(data.offroad?.path ?? []), ...data.pins.map((p): [number, number] => [p.lon, p.lat])];
  const bounds = points.reduce((b, p) => b.extend(p), new lib.LngLatBounds(points[0]!, points[0]!));
  const duration = reduced ? 0 : 2200;
  map.resize(); // The panel may have just changed height; frame the points for its size now.
  map.once("moveend", route);
  if (bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 3000)
    map.flyTo({ center: bounds.getCenter(), zoom: 10.5, pitch: narrow ? 40 : 55, bearing: -20, duration, essential: true });
  else map.fitBounds(bounds, { padding: narrow ? { top: 45, bottom: data.shortcut || data.offroad ? 100 : 70, left: 30, right: 50 } : 70, maxZoom: 11, pitch: narrow ? 28 : data.route ? 45 : 35, bearing: -12, duration, essential: true });

  return () => {
    live = false;
    map.off("moveend", route);
    map.off("move", apart);
    cancelAnimationFrame(frame);
    clearInterval(timer);
    markers.forEach((m) => m.remove());
    layers.forEach((id) => map.getLayer(id) && map.removeLayer(id));
    sources.forEach((id) => map.getSource(id) && map.removeSource(id));
  };
}

export function MapView({ data, inline = false, className }: { data: MapData | null; inline?: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ lib: Library; map: MapLibre } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: MapLibre | undefined, cancelled = false;
    import("maplibre-gl").then((lib) => {
      if (cancelled || !box.current) return;
      lib.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      const view = new lib.Map({
        container: box.current, style: "https://tiles.openfreemap.org/styles/liberty", ...NORTH, maxPitch: 70,
        cooperativeGestures: inline, // On a phone one finger scrolls the page and two move the map.
        attributionControl: { compact: true, customAttribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles</a>' },
      });
      map = view;
      view.addControl(new lib.NavigationControl({ visualizePitch: true }), "top-right");
      view.addControl(new lib.FullscreenControl(), "top-right");
      view.on("load", () => {
        ink(view);
        view.addSource("dem", TERRAIN);
        view.addSource("shade", TERRAIN);
        view.addLayer({ id: "hillshade", type: "hillshade", source: "shade", paint: { "hillshade-exaggeration": 0.7, "hillshade-shadow-color": "#3a4a7a", "hillshade-highlight-color": "#ffe9d6", "hillshade-accent-color": "#a08fae" } },
          view.getStyle().layers.find((l) => l.type === "symbol")?.id);
        view.setTerrain({ source: "dem", exaggeration: 1.35 });
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        const popup = new lib.Popup({ closeButton: false, offset: 8 });
        view.on("mousemove", (e) => {
          const stop = view.getLayer("stops") && view.queryRenderedFeatures(e.point, { layers: ["stops"] })[0];
          view.getCanvas().style.cursor = stop ? "pointer" : "";
          if (stop && stop.geometry.type === "Point") popup.setLngLat(stop.geometry.coordinates as [number, number]).setText(commas(stop.properties.label)).addTo(view);
          else popup.remove();
        });
        setReady({ lib, map: view });
      });
    }).catch(() => setFailed(true)); // No WebGL: the facts and the Google Maps link still work.
    return () => { cancelled = true; setReady(null); map?.remove(); };
  }, [inline]);

  useEffect(() => {
    if (ready && data?.pins.length) return draw(ready.lib, ready.map, data, ready.map.getContainer().clientWidth < 520);
  }, [ready, data]);

  if (failed) return <p className="p-5 text-muted">The map can’t be drawn on this device.</p>;
  const key = [
    data?.route && { colour: "bg-ember", label: "Road route (estimate)" },
    data?.shortcut && { colour: "bg-[#5b6b99]", label: "Seasonal shortcut" },
    data?.offroad && { colour: "bg-valley", label: data.offroad.mapped ? "Track or trail" : "Off-road leg" },
  ].filter((row) => !!row);
  return (
    <div className={`relative bg-ice ${className}`}>
      <div ref={box} className="size-full" /> {/* MapLibre sets this box to position: relative. */}
      {key.length > 0 && (
        <ul className="absolute bottom-2.5 left-2.5 rounded-lg bg-white/95 px-3 py-1.5 text-[0.85rem] font-semibold leading-relaxed shadow">
          {key.map((row) => <li key={row.label} className="flex items-center gap-2"><span className={`mb-0.5 h-1 w-5 rounded ${row.colour}`} />{row.label}</li>)}
        </ul>
      )}
    </div>
  );
}
