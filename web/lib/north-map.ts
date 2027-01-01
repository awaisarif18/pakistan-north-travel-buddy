"use client";
// The painted map of the north, drawn by the browser: pencil everywhere, truck paint around the places someone knows.
import art from "@/content/safarnama.json";
import type { Spot } from "./passport";

export const SHAPE = art.shape; // Its height for a width of 1.
const SPREAD = 0.07; // How far the paint of one place reaches, for a width of 1.
const pictures = art.art as Record<string, string>;
export const picture = (name: string) => pictures[name]!;
export const personOf = (number: number, cut = false) => picture(`${cut ? "cut" : "person"}-${number}`);
export const PEOPLE = art.people;
export const stampOf = (slug: string, small = false) => `/passport/stamps/${slug}${small ? "-small" : ""}.webp?v=${art.stamps}`;
export const badgeOf = (id: string, got = true, big = false) => `/passport/badges/${id}${!got ? "-off" : big ? "-big" : ""}.webp?v=${art.badges}`;

const loaded = new Map<string, Promise<HTMLImageElement>>();
/** A picture, ready to draw. One that failed is asked for again next time. */
export function load(src: string): Promise<HTMLImageElement> {
  let it = loaded.get(src);
  if (!it) {
    it = new Promise<HTMLImageElement>((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = () => { loaded.delete(src); fail(new Error(`Could not load ${src}`)); }; image.src = src; });
    loaded.set(src, it);
  }
  return it;
}

export const canvasOf = (width: number, height: number) => { const c = document.createElement("canvas"); c.width = Math.round(width); c.height = Math.round(height); return c; };

export type Art = { width: number; height: number; paint: HTMLImageElement; sketch: HTMLImageElement; splashes: HTMLImageElement[] };
export async function mapArt(width: 1080 | 1600): Promise<Art> {
  const [paint, sketch, ...splashes] = await Promise.all([`paint-${width}`, `sketch-${width}`, "splash-0", "splash-1", "splash-2", "splash-3"].map((name) => load(picture(name))));
  return { width: paint!.naturalWidth, height: paint!.naturalHeight, paint: paint!, sketch: sketch!, splashes };
}

/** The square that the paint of a place can touch: left, top and side, within the map. */
export function reach({ width, height }: Art, spot: Spot): [x: number, y: number, side: number] {
  const r = Math.ceil(SPREAD * spot.wide * width) + 2, side = Math.min(height, r * 2);
  return [Math.max(0, Math.min(width - side, Math.floor(spot.x * width - r))), Math.max(0, Math.min(height - side, Math.floor(spot.y * height - r))), side];
}

let brush: HTMLCanvasElement | null = null;
/** Presses the paint of one place on a map as large as its art. `part` grows from 0 to 1 while it spreads. */
export function splash(to: CanvasRenderingContext2D, { width, height, paint, splashes }: Art, spot: Spot, part = 1) {
  const r = SPREAD * spot.wide * width * part, side = Math.ceil(r * 2);
  if (side < 2) return;
  brush ??= canvasOf(1, 1);
  if (brush.width < side) brush.width = brush.height = side;
  const b = brush.getContext("2d")!, x = spot.x * width, y = spot.y * height, turn = (spot.tilt + 12) % 4;
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.globalCompositeOperation = "source-over";
  b.clearRect(0, 0, brush.width, brush.height);
  b.translate(r, r); b.rotate(spot.tilt * 1.9); b.drawImage(splashes[turn]!, -r, -r, r * 2, r * 2);
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.globalCompositeOperation = "source-in";
  b.drawImage(paint, r - x, r - y, width, height);
  to.drawImage(brush, 0, 0, side, side, x - r, y - r, side, side);
}

/** The whole map at once, for a picture of it. */
export async function mapOf(spots: Spot[], width: 1080 | 1600 = 1600): Promise<HTMLCanvasElement> {
  const source = await mapArt(width), map = canvasOf(source.width, source.height), g = map.getContext("2d")!;
  g.drawImage(source.sketch, 0, 0);
  spots.forEach((spot) => splash(g, source, spot));
  return map;
}
