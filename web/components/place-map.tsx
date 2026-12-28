"use client";
import { useEffect, useRef, useState } from "react";
import type { MapData } from "@/lib/types";
import { MapView } from "./live-panel";

/** The 3D map loads only when it is about to be seen. */
export function PlaceMap({ pin, name }: { pin: { lat: number; lon: number; label: string }; name: string }) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  const [data] = useState<MapData>({ pins: [{ lat: pin.lat, lon: pin.lon, label: pin.label, role: "destination" }], route: null, shortcut: null, offroad: null, stops: [] } as unknown as MapData);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: "200px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div>
      <div ref={box} className="h-80 overflow-hidden rounded-2xl bg-ice">{near && <MapView inline data={data} className="h-80" />}</div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-[0.95rem]"><span className="text-muted">{pin.label === name ? `${pin.lat.toFixed(4)}, ${pin.lon.toFixed(4)}` : `The pin is at ${pin.label}`}</span><a className="link" target="_blank" rel="noopener" href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lon}`}>Google Maps</a></p>
    </div>
  );
}
