"use client";
import { useEffect, useRef, useState } from "react";
import { canvasOf } from "@/lib/north-map";

export type View = { x: number; y: number; zoom: number };
/** The part of a photo that shows in its window or frame, as a picture of that size. */
export function cutPhoto(photo: HTMLCanvasElement, view: View, wide = 256, high = 256): HTMLCanvasElement {
  const c = canvasOf(wide, high), k = Math.max(wide / photo.width, high / photo.height) * view.zoom, w = photo.width * k, h = photo.height * k;
  c.getContext("2d")!.drawImage(photo, (wide - w) * view.x, (high - h) * view.y, w, h);
  return c;
}

/** Moving a photo inside its window or frame: with a finger, two fingers, the slider or the arrow keys. */
export function MovePhoto({ photo, view, change, wide = 256, high = 256, className = "w-44 rounded-full border-[6px] border-[#ffd21f]" }: { photo: HTMLCanvasElement; view: View; change: (view: View) => void; wide?: number; high?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), fingers = useRef(new Map<number, { x: number; y: number }>()), [held, setHeld] = useState(false);
  useEffect(() => { const g = canvas.current!.getContext("2d")!; g.drawImage(cutPhoto(photo, view, wide, high), 0, 0); }, [photo, view, wide, high]);
  const limit = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
  const shift = (dx: number, dy: number) => { const k = Math.max(wide / photo.width, high / photo.height) * view.zoom, w = photo.width * k - wide, h = photo.height * k - high; change({ ...view, x: w > 1 ? limit(view.x - dx / w, 0, 1) : 0.5, y: h > 1 ? limit(view.y - dy / h, 0, 1) : 0.5 }); };
  const at = (e: React.PointerEvent) => { const b = canvas.current!.getBoundingClientRect(), k = wide / b.width; return { x: (e.clientX - b.left) * k, y: (e.clientY - b.top) * k }; };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId), now = at(e);
    if (!was) return;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) change({ ...view, zoom: limit(view.zoom * (Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y))), 1, 4) });
    else shift(now.x - was.x, now.y - was.y);
    fingers.current.set(e.pointerId, now);
  };
  const up = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); if (!fingers.current.size) setHeld(false); };
  const keys = (e: React.KeyboardEvent) => { const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (by) { e.preventDefault(); shift(by[0]!, by[1]!); } };
  return (
    <div className="grid justify-items-center gap-3">
      <canvas ref={canvas} width={wide} height={high} tabIndex={0} role="img" aria-label="Your photo in its frame. Move it with the arrow keys." className={`touch-none ${className} ${held ? "cursor-grabbing" : "cursor-grab"}`} onPointerDown={(e) => { fingers.current.set(e.pointerId, at(e)); canvas.current!.setPointerCapture(e.pointerId); setHeld(true); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} />
      <label className="flex w-full max-w-72 items-center gap-3 text-[0.95rem] font-semibold"><span className="whitespace-nowrap">Drag to move. Closer</span><input type="range" min="1" max="4" step="0.05" value={view.zoom} className="w-full accent-night" onChange={(e) => change({ ...view, zoom: Number(e.target.value) })} /></label>
    </div>
  );
}
