"use client";
// The cards on passport paper: the painted map, and the list for the year.
import { load, mapOf, personOf } from "../north-map";
import { placesOf, progress, regions, spots, type Spot } from "../passport";
import { isLatin } from "../lettering";
import { DEEP, fonts, foot, letters, paper, portrait, sheet, signature, SIZES, stamp, text, type Size } from "./kit";

/** The part of the map that shows someone's places as large as they fit, in the shape asked for. */
export function frameOf(places: Spot[], w: number, h: number, shape: number) {
  const ratio = shape, edge = 0.105, xs = places.map((p) => p.x), ys = places.map((p) => p.y * h / w);
  const tall = h / w, left = Math.max(0, Math.min(1, ...xs) - edge), right = Math.min(1, Math.max(0, ...xs) + edge), top = Math.max(0, Math.min(tall, ...ys) - edge), bottom = Math.min(tall, Math.max(0, ...ys) + edge);
  const wide = Math.min(1, tall * ratio, Math.max(0.5, right - left, (bottom - top) * ratio)), high = wide / ratio;
  return { x: Math.min(1 - wide, Math.max(0, (left + right - wide) / 2)), y: Math.min(tall - high, Math.max(0, (top + bottom - high) / 2)), wide, high };
}

export async function mapCard({ visits, person, name }: { visits: Record<string, string | null>; person: number; name: string }, size: Size) {
  const places = placesOf(Object.keys(visits)), [c, g] = sheet(size), { w, h, top } = SIZES[size], story = size === "story";
  const [map, face] = await Promise.all([mapOf(places), load(personOf(person)), fonts(name)]);
  paper(g, w, h);
  letters(g, "Paint the north", 70, top + (story ? 100 : 104), 118, { max: 930, plain: true });
  const say = top + (story ? 172 : 178);
  text(g, "Every place I visit gets its colours.", 72, say, { size: 40, weight: 650 });
  text(g, "The rest is still in pencil.", 72, say + 50, { size: 40, weight: 650 });
  // Framed like a photo, and close enough that the painted part fills it.
  const fx = 40, fy = say + 92, fw = w - 80, fh = story ? 720 : 660, e = 14, part = frameOf(places, map.width, map.height, (fw - e * 2) / (fh - e * 2));
  g.save(); g.shadowColor = "rgb(60 40 10 / 0.35)"; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillStyle = "#fff"; g.fillRect(fx, fy, fw, fh); g.restore();
  const px = (v: number) => v * map.width, ix = fx + e, iy = fy + e, iw = fw - e * 2, ih = fh - e * 2, k = iw / px(part.wide);
  g.drawImage(map, px(part.x), px(part.y), px(part.wide), px(part.high), ix, iy, iw, ih);
  const taken: number[][] = [], at = (s: Spot) => [ix + (s.x * map.width - px(part.x)) * k, iy + (s.y * map.height - px(part.y)) * k] as const;
  for (const s of places) { const [x, y] = at(s); taken.push([x - 10, y - 10, x + 10, y + 10]); g.beginPath(); g.arc(x, y, places.length > 60 ? 5 : 8, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = places.length > 60 ? 3 : 5; g.strokeStyle = "#13233f"; g.stroke(); }
  g.font = `800 25px ${getComputedStyle(document.documentElement).getPropertyValue("--font-mona")}`;
  let named = 0;
  for (const s of [...places].sort((a, b) => (b.height ?? 0) - (a.height ?? 0))) { // The highest first; as many names as fit without covering each other.
    const [x, y] = at(s), tw = g.measureText(s.short).width + 20, th = 36;
    const free = [[x + 16, y - 18], [x - 16 - tw, y - 18], [x - tw / 2, y - 16 - th], [x - tw / 2, y + 16]].find(([l, t]) => l! > ix + 6 && t! > iy + 6 && l! + tw < ix + iw - 6 && t! + th < iy + ih - 6 && !taken.some(([a, b, cc, d]) => l! < cc! + 4 && l! + tw > a! - 4 && t! < d! + 4 && t! + th > b! - 4));
    if (!free || named > 11) continue;
    const [l, t] = free as [number, number];
    named++; taken.push([l, t, l + tw, t + th]);
    g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(l, t, tw, th, 8); g.fill();
    g.fillStyle = "#13233f"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(s.short, l + 10, t + 27);
  }
  const base = fy + fh + (story ? 152 : 138), number = story ? 140 : 124, done = progress(visits).filter((r) => r.done).length;
  const first = text(g, String(places.length), 68, base, { size: number, weight: 800, wide: true, colour: DEEP });
  text(g, `of ${spots.length} places`, 72, base + 48, { size: 36 });
  const second = Math.max(360, 68 + first + 70);
  text(g, String(done), second, base, { size: number, weight: 800, wide: true, colour: DEEP });
  text(g, `of ${regions.length} regions`, second + 4, base + 48, { size: 36 });
  const side = name ? 150 : 176, middle = w - 72 - 88;
  portrait(g, face, middle - side / 2, base - number * 0.86, side);
  if (name) letters(g, name, middle, base + (isLatin(name) ? 86 : 72), 62, { align: "center", max: 300 });
  foot(g, size, DEEP);
  return c;
}

export async function pakkaCard({ year, places, visits, person, name }: { year: number; places: Spot[]; visits: Record<string, string | null>; person: number; name: string }, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], story = size === "story";
  const [face] = await Promise.all([load(personOf(person)), fonts(name)]), signed = name ? 92 : 0;
  paper(g, w, h);
  letters(g, `${year} mein`, 62, top + 104, story ? 146 : 128, { plain: true, max: 940 });
  const second = top + (story ? 270 : 240);
  letters(g, "pakka!", 62, second, story ? 204 : 176, { plain: true });
  text(g, places.length === 1 ? "One place I’m really going to this year." : `${["", "", "Two", "Three", "Four", "Five"][places.length]} places I’m really going to this year.`, 70, second + (story ? 116 : 104), { size: 40, weight: 650 });
  const start = second + (story ? 146 : 130), space = bottom - 66 - signed - start, each = Math.min(200, space / places.length), from = start + Math.max(0, (space - each * places.length) / 2) * 0.5;
  for (const [i, s] of places.entries()) {
    const y = from + i * each, middle = y + each / 2, went = s.slug in visits, side = Math.min(176, each - 4);
    g.save(); g.translate(100, middle); g.rotate(([-4, 3, -2, 4, -3][i]! * Math.PI) / 180); g.beginPath(); g.roundRect(-28, -28, 56, 56, 11); g.strokeStyle = DEEP; g.lineWidth = 6; g.stroke();
    if (went) { g.beginPath(); g.moveTo(-15, 0); g.lineTo(-3, 14); g.lineTo(22, -24); g.lineWidth = 11; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#146842"; g.stroke(); }
    g.restore();
    g.font = `400 62px ${getComputedStyle(document.documentElement).getPropertyValue("--font-painter")}`;
    const k = Math.min(1, 640 / g.measureText(s.short).width);
    if (k < 1) g.font = `400 ${62 * k}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-painter")}`;
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#26364f"; g.fillText(s.short, 164, middle + 6);
    text(g, s.line, 166, middle + 50, { size: 31, weight: 600, colour: "#5b5548", max: 650 });
    await stamp(g, s, w - 70 - side, middle - side / 2, side, !went);
    if (i < places.length - 1) { g.beginPath(); g.setLineDash([9, 7]); g.moveTo(70, y + each); g.lineTo(w - 70, y + each); g.strokeStyle = "#b9a77c"; g.lineWidth = 3; g.stroke(); g.setLineDash([]); }
  }
  if (name) signature(g, name, face, w / 2, bottom - 100, 76);
  foot(g, size, DEEP);
  return c;
}

