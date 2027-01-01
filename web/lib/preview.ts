// Server only. The picture that WhatsApp shows for a passport link: that person's own map, name and number. Painted here the same
// way as in a browser (lib/north-map.ts), with the letters' shapes from content/letters.json, so the server needs no fonts.
import { join } from "node:path";
import sharp from "sharp";
import letters from "@/content/letters.json";
import { frameOf } from "./frame";
import { forBoard } from "./lettering";
import { placesOf, spots } from "./passport";

const SPREAD = 0.07; // As in lib/north-map.ts.
const BOX = { x: 574, y: 60, w: 566, h: 510 }; // The hole in the frame of tools/build_safarnama.py build_link().
const file = (name: string) => join(process.cwd(), "public", "passport", name);
type Raw = { data: Buffer; width: number; height: number };
const raw = async (name: string, channels: 3 | 4): Promise<Raw> => { const { data, info } = await (channels === 4 ? sharp(file(name)).ensureAlpha() : sharp(file(name)).removeAlpha()).raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; };
let art: Promise<{ paint: Raw; sketch: Raw; splashes: Raw[] }> | null = null;
const loaded = () => (art ??= Promise.all([raw("paint-1600.webp", 3), raw("sketch-1600.webp", 3), ...[0, 1, 2, 3].map((k) => raw(`splash-${k}.webp`, 4))]).then(([paint, sketch, ...splashes]) => ({ paint: paint!, sketch: sketch!, splashes })).catch((error) => { art = null; throw error; }));

/** Words in the painter's letters as shapes, no wider than `max`. Null when a letter has no shape here, as in an Urdu name. */
function lettered(words: string, x: number, y: number, size: number, max: number): string | null {
  const glyphs = letters.glyphs as unknown as Record<string, [number, string]>, parts = [...words].map((c) => glyphs[c]);
  if (!words || parts.some((g) => !g)) return null;
  const wide = parts.reduce((sum, g) => sum + g![0], 0), k = Math.min(size / letters.unit, max / wide), s = k * letters.unit;
  let at = 0;
  const word = parts.map((g) => { const path = `<path transform="translate(${at} 0)" d="${g![1]}"/>`; at += g![0]; return path; }).join("");
  const layer = (dx: number, dy: number, style: string) => `<g transform="translate(${x + dx * s} ${y + dy * s}) scale(${k} ${-k})" ${style}>${word}</g>`, edge = (colour: string) => `fill="${colour}" stroke="${colour}" stroke-width="${letters.unit * 0.075}" stroke-linejoin="round"`;
  return `<defs><linearGradient id="g${Math.round(y)}" gradientUnits="userSpaceOnUse" x1="0" y1="${letters.unit * 0.78}" x2="0" y2="${-letters.unit * 0.2}"><stop offset=".24" stop-color="#fff6b8"/><stop offset=".55" stop-color="#ffd21f"/><stop offset=".95" stop-color="#f79a1c"/></linearGradient></defs>`
    + layer(0.075, 0.1, edge("#5a070c")) + layer(0.06, 0.075, edge("#7d0c13")) + layer(0.03, 0.04, edge("#7d0c13")) + layer(0, 0, edge("#7d0c13")) + layer(0, 0, `fill="url(#g${Math.round(y)})"`);
}

export async function linkPicture({ name, person, places: slugs }: { name: string; person: number; places: string[] }): Promise<Buffer> {
  const { paint, sketch, splashes } = await loaded(), places = placesOf(slugs), W = paint.width, H = paint.height, part = frameOf(places, W, H, BOX.w / BOX.h);
  const fx = Math.floor(part.x * W), fy = Math.floor(part.y * W), fw = Math.min(W - fx, Math.round(part.wide * W)), fh = Math.min(H - fy, Math.round(part.high * W)), mask = new Uint8Array(fw * fh);
  for (const spot of places) { // Every place presses its splash, turned the way it always is.
    const r = SPREAD * spot.wide * W, cx = spot.x * W - fx, cy = spot.y * H - fy, turn = spot.tilt * 1.9, cos = Math.cos(turn), sin = Math.sin(turn), s = splashes[(spot.tilt + 12) % 4]!, k = s.width / (2 * r);
    for (let y = Math.max(0, Math.floor(cy - r * 1.3)); y < Math.min(fh, cy + r * 1.3); y++) for (let x = Math.max(0, Math.floor(cx - r * 1.3)); x < Math.min(fw, cx + r * 1.3); x++) {
      const dx = x - cx, dy = y - cy, u = Math.round((dx * cos + dy * sin + r) * k), v = Math.round((dy * cos - dx * sin + r) * k);
      if (u < 0 || v < 0 || u >= s.width || v >= s.height) continue;
      const a = s.data[(v * s.width + u) * 4 + 3]!, i = y * fw + x;
      if (a > mask[i]!) mask[i] = a;
    }
  }
  const map = Buffer.allocUnsafe(fw * fh * 3);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const i = y * fw + x, from = ((y + fy) * W + x + fx) * 3, a = mask[i]! / 255; for (let c = 0; c < 3; c++) map[i * 3 + c] = sketch.data[from + c]! * (1 - a) + paint.data[from + c]! * a; }

  const k = BOX.w / fw, dots = places.map((p) => `<circle cx="${(BOX.x + (p.x * W - fx) * k).toFixed(1)}" cy="${(BOX.y + (p.y * H - fy) * k).toFixed(1)}" r="${places.length > 60 ? 3.5 : 5.5}" fill="#fff" stroke="#13233f" stroke-width="${places.length > 60 ? 2 : 3}"/>`).join("");
  const title = lettered(forBoard(name), 62, 204, 112, 430), number = lettered(String(places.length), 60, 392, 184, 430), over = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${dots}${title ?? ""}${number}<circle cx="1064" cy="506" r="82" fill="#ffd21f"/></svg>`;
  const face = await sharp(file(`person-${person}.webp`)).resize(148, 148).composite([{ input: Buffer.from('<svg width="148" height="148"><circle cx="74" cy="74" r="74"/></svg>'), blend: "dest-in" }]).png().toBuffer();
  return sharp(file("link.webp")).composite([
    { input: await sharp(map, { raw: { width: fw, height: fh, channels: 3 } }).resize(BOX.w, BOX.h, { fit: "fill" }).png().toBuffer(), left: BOX.x, top: BOX.y },
    { input: Buffer.from(over), left: 0, top: 0 }, { input: face, left: 1064 - 74, top: 506 - 74 },
  ]).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
export const ALL = spots.length;
