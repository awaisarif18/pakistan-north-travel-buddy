import type { Spot } from "./passport.ts";

/** The part of the map that shows someone's places as large as they fit, in the shape asked for (width over height). */
export function frameOf(places: Pick<Spot, "x" | "y">[], w: number, h: number, ratio: number) {
  const edge = 0.105, xs = places.map((p) => p.x), ys = places.map((p) => (p.y * h) / w), tall = h / w;
  const left = Math.max(0, Math.min(1, ...xs) - edge), right = Math.min(1, Math.max(0, ...xs) + edge), top = Math.max(0, Math.min(tall, ...ys) - edge), bottom = Math.min(tall, Math.max(0, ...ys) + edge);
  const wide = Math.min(1, tall * ratio, Math.max(0.5, right - left, (bottom - top) * ratio)), high = wide / ratio;
  return { x: Math.min(1 - wide, Math.max(0, (left + right - wide) / 2)), y: Math.min(tall - high, Math.max(0, (top + bottom - high) / 2)), wide, high };
}
