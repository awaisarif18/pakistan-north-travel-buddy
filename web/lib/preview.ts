// Server only. The picture that WhatsApp shows for a passport link: that person's own map, name and number. Painted here the same
// way as in a browser (lib/north-map.ts), with the letters' shapes from content/letters.json, so the server needs no fonts.
import { join } from "node:path";
import sharp from "sharp";
import letters from "@/content/letters.json";
import { frameOf } from "./frame";
import { forBoard, isLatin } from "./lettering";
import type { Crew, Seat } from "./crew";
import { plateOf, SEATS } from "./crew";
import { placesOf, spotOf, spots } from "./passport";
import { inkOf } from "./stamps";
import { byLine, FRAME, type TripPage } from "./trip-page";

const SPREAD = 0.07; // As in lib/north-map.ts.
const BOX = { x: 574, y: 60, w: 566, h: 510 }; // The hole in the frame of tools/build_safarnama.py build_link().
const file = (name: string) => join(process.cwd(), "public", "passport", name), truckFile = (name: string) => join(process.cwd(), "public", "truck", name);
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

const PAINTED: Record<string, string> = { "ratti-gali-lake": "ratti-gali", "attabad-lake": "attabad", passu: "passu", "fairy-meadows": "fairy-meadows", deosai: "deosai", "mahodand-lake": "mahodand" }; // As in lib/cards/truck-card.ts.
/** A crew truck for a chat: the truck with its friends aboard on the right, its name and the free seats on the left. */
export async function crewPicture(crew: Crew, seats: (Seat & { photo: Buffer | null })[]): Promise<Buffer> {
  const spot = spotOf(crew.place) ?? spotOf("hunza-valley")!, left = SEATS - seats.length, w = 496, h = Math.round(w * 1.2), X = 672, Y = 22, k = w / 800, at = (v: number) => Math.round(v * k);
  const round = (side: number) => Buffer.from(`<svg width="${side}" height="${side}"><circle cx="${side / 2}" cy="${side / 2}" r="${side / 2}"/></svg>`), side = at(96);
  const road = await sharp(truckFile(crew.night ? "dusk.webp" : "scene.webp")).resize(1200, 630, { fit: "cover", position: "centre" }).toBuffer();
  const view = PAINTED[spot.slug] ? truckFile(`art-${PAINTED[spot.slug]}.webp`) : join(process.cwd(), "public", "views", `${spot.slug}.webp`);
  const inside = await sharp(view).resize(at(688), at(350), { fit: "cover" }).toBuffer(), spare = ["ratti-gali", "attabad", "passu", "fairy-meadows", "deosai", "mahodand"];
  const faces = await Promise.all(spare.map(async (name, i) => {
    const seat = seats.find((s) => s.seat === i + 1), from = seat ? seat.photo ?? file(`person-${seat.person}.webp`) : truckFile(`art-${name}-small.webp`);
    return { input: await sharp(from).resize(side, side).composite([{ input: round(side), blend: "dest-in" }]).png().toBuffer(), left: X + at(47 + 122 * i), top: Y + at(519) };
  }));
  const board = isLatin(crew.name) ? crew.name : "", half = board.split(" "), cut = Math.ceil(half.length / 2), two = board.length > 11 && half.length > 1 ? [half.slice(0, cut).join(" "), half.slice(cut).join(" ")] : [board], say = left === 0 ? "Full house" : left === SEATS ? "Six seats free" : `${left} ${left === 1 ? "seat" : "seats"} left`;
  const over = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><linearGradient id="dim" x2="1"><stop offset="0" stop-color="#0c1a33" stop-opacity=".82"/><stop offset=".5" stop-color="#0c1a33" stop-opacity=".45"/><stop offset=".62" stop-color="#0c1a33" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="630" fill="url(#dim)"/>`
    + two.map((line, i) => lettered(line, 60, (two.length > 1 ? 196 : 250) + i * 118, 112, 560) ?? "").join("") + plain(say, 62, 452, 62, 560, "#fff") + plain(left ? "Take yours" : "north.awaisarif.tech", 62, 528, left ? 62 : 44, 560, "#fff") + "</svg>";
  const signs = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect x="${X + at(92)}" y="${Y + at(806)}" width="${at(616)}" height="${at(58)}" rx="6" fill="#ffd23c" stroke="#13233f" stroke-width="3"/>`
    + centred(board, X + 400 * k, Y + 752 * k, 74 * k, 545 * k) + plain(plateOf(spot, crew.when).replace(" · ", " "), X + 400 * k, Y + 849 * k, 40 * k, 560 * k, "#13233f", true) + seats.map((s) => plain(s.name.split(" ")[0]!, X + (95 + 122 * (s.seat - 1)) * k, Y + 641 * k, 21 * k, 108 * k, "#ffe9a8", true)).join("") + "</svg>";
  return sharp(road).composite([
    { input: Buffer.from(over), left: 0, top: 0 }, { input: inside, left: X + at(56), top: Y + at(158) }, ...faces,
    { input: await sharp(truckFile("wide.webp")).resize(w, h).png().toBuffer(), left: X, top: Y }, { input: await sharp(truckFile("wide-fringe.webp")).resize(w).png().toBuffer(), left: X, top: Y + h - Math.round((w * 136) / 1360) },
    { input: Buffer.from(signs), left: 0, top: 0 }, { input: await sharp(file("crown.webp")).resize(at(620)).png().toBuffer(), left: X + at(90), top: Y + at(26) },
  ]).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
const shapes = letters.glyphs as unknown as Record<string, [number, string]>, widthOf = (words: string) => [...words].reduce((sum, c) => sum + (shapes[c]?.[0] ?? 0), 0) / letters.unit;
const centred = (words: string, x: number, y: number, size: number, max: number) => { const s = Math.min(size, max / (widthOf(words) || 1)); return lettered(words, x - (widthOf(words) * s) / 2, y, s, max + 1) ?? ""; };
/** Words in one flat colour, from `x` or around it. */
const plain = (words: string, x: number, y: number, size: number, max: number, colour: string, middle = false) => {
  const s = Math.min(size, max / (widthOf(words) || 1)), k = s / letters.unit;
  let at = 0;
  const word = [...words].map((c) => { const g = shapes[c]; if (!g) return ""; const path = `<path transform="translate(${at} 0)" d="${g[1]}"/>`; at += g[0]; return path; }).join("");
  return `<g transform="translate(${middle ? x - (widthOf(words) * s) / 2 : x} ${y}) scale(${k} ${-k})" fill="${colour}">${word}</g>`;
};

/** A trip page for a chat: its photos fanned out on passport paper, a stamp, and what the trip is called. */
export async function tripPicture(page: TripPage, photos: (Buffer | null)[]): Promise<Buffer> {
  const n = page.items.length, W = n === 1 ? 500 : n === 2 ? 404 : 356, e = Math.round(W * FRAME.edge), H = Math.round(W * FRAME.high), inner = [W - e * 2, Math.round(W * FRAME.photo)] as const;
  const at = n === 1 ? [[890, 292, 3]] : n === 2 ? [[790, 214, -5], [960, 410, 4]] : [[732, 196, -6], [992, 236, 5], [822, 436, -2]];
  const waves = Array.from({ length: 26 }, (_, i) => { const y = 10 + i * 25; return `<path d="M-20,${y}${Array.from({ length: 7 }, () => "q45,-26 90,0q45,26 90,0").join("")}" stroke="${["#b2222a", "#1c3f8c", "#146842"][i % 3]}"/>`; }).join("");
  const ground = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><radialGradient id="p" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#fbf3df"/><stop offset=".75" stop-color="#f0e2c2"/><stop offset="1" stop-color="#e2cfa6"/></radialGradient></defs><rect width="1200" height="630" fill="url(#p)"/><g fill="none" stroke-width="2" opacity=".16">${waves}</g></svg>`);
  const frames = await Promise.all(page.items.map(async (item, i) => {
    const from = photos[i] ?? (PAINTED[item.place] ? truckFile(`art-${PAINTED[item.place]}.webp`) : join(process.cwd(), "public", "views", `${item.place}.webp`)), [cx, cy, turn] = at[i] as [number, number, number], pad = 40;
    const flat = await sharp({ create: { width: W + pad * 2, height: H + pad * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([
      { input: await sharp(Buffer.from(`<svg width="${W + pad * 2}" height="${H + pad * 2}"><rect x="${pad}" y="${pad + 8}" width="${W}" height="${H}" fill="#3c2608" opacity=".5"/></svg>`)).blur(12).png().toBuffer() },
      { input: Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fffefb"/>${plain(i === n - 1 ? item.caption : "", e + 4, e + inner[1] + W * 0.092, W * 0.078, inner[0] - 8, "#13233f")}</svg>`), left: pad, top: pad },
      { input: await sharp(from).resize(...inner, { fit: "cover" }).toBuffer(), left: pad + e, top: pad + e },
    ]).png().toBuffer(), turned = await sharp(flat).rotate(turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
    return { input: turned.data, left: Math.round(cx - turned.info.width / 2), top: Math.max(0, Math.round(cy - turned.info.height / 2)) };
  }));
  const spot = spotOf(page.items[0]!.place)!, side = 196, ink = await sharp({ create: { width: side, height: side, channels: 3, background: inkOf(spot, page.when) } }).png().toBuffer();
  const print = await sharp(ink).composite([{ input: await sharp(join(process.cwd(), "public", "passport", "stamps", `${spot.slug}.webp`)).resize(side, side).ensureAlpha().png().toBuffer(), blend: "dest-in" }]).png().toBuffer();
  const title = isLatin(page.title) ? page.title : "Safarnama", half = title.split(" "), cut = Math.ceil(half.length / 2), two = title.length > 11 && half.length > 1 ? [half.slice(0, cut).join(" "), half.slice(cut).join(" ")] : [title];
  const words = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${two.map((line, i) => lettered(line, 56, (two.length > 1 ? 150 : 190) + i * 104, 100, 460) ?? "").join("")}${plain(byLine(page), 60, (two.length > 1 ? 150 + 104 : 190) + 78, 40, 440, "#13233f")}${plain("north.awaisarif.tech", 60, 598, 32, 420, "#7d0c13")}</svg>`;
  return sharp(ground).composite([{ input: print, left: 60, top: 354 }, ...frames, { input: Buffer.from(words), left: 0, top: 0 }]).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
