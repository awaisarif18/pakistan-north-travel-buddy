"use client";
// What every card is painted with. A card is drawn in the visitor's own browser, so a photo on it never leaves their phone.
import { forBoard, isLatin } from "../lettering";
import { canvasOf, INKS, load, stampOf } from "../north-map";
import type { Spot } from "../passport";

export type Size = "story" | "post";
/** What matters stays between `top` and `bottom`: Instagram lays its own buttons over the rest of a story. */
export const SIZES = { story: { w: 1080, h: 1920, top: 252, bottom: 1578 }, post: { w: 1080, h: 1350, top: 56, bottom: 1306 } } as const;
export const ADDRESS = "north.awaisarif.tech";
export type Pen = CanvasRenderingContext2D;
export const INK = "#13233f", DEEP = "#7d0c13";

export const family = (name: "mona" | "painter" | "painter-urdu") => getComputedStyle(document.documentElement).getPropertyValue(`--font-${name}`).trim() || "sans-serif";
export const sans = (size: number, weight = 700, wide = false) => `${weight} ${wide ? "expanded " : ""}${size}px ${family("mona")}`;
const painted = (words: string, size: number) => (isLatin(words) ? `400 ${size}px ${family("painter")}` : `700 ${size * 0.62}px ${family("painter-urdu")}`);
/** Loads the letters a card is going to use. A canvas does not wait for a font by itself. */
export const fonts = (...words: string[]) => {
  const all = words.join(" ") || "A";
  return Promise.all([sans(40), sans(40, 800, true), painted("A", 40), ...(isLatin(all) ? [] : [painted("ا", 40)])].map((font) => document.fonts.load(font, all).catch(() => [])));
};

/** One line, made smaller if it would be wider than `max`. Gives its width. */
export function text(g: Pen, words: string, x: number, y: number, { size, weight = 700, wide = false, colour = INK, align = "left", max = Infinity, shadow }: { size: number; weight?: number; wide?: boolean; colour?: string; align?: CanvasTextAlign; max?: number; shadow?: string }): number {
  g.save();
  g.font = sans(size, weight, wide);
  const full = g.measureText(words).width, k = Math.min(1, max / full);
  if (k < 1) g.font = sans(size * k, weight, wide);
  g.textAlign = align; g.textBaseline = "alphabetic"; g.fillStyle = colour;
  if (shadow) { g.shadowColor = shadow; g.shadowBlur = 18; g.shadowOffsetY = 2; }
  g.fillText(words, x, y);
  g.restore();
  return full * k;
}

/** Words as truck painters letter them: thick, lit from above, with a deep red edge (the same as .lettered in globals.css). Gives the size used. */
export function letters(g: Pen, words: string, x: number, y: number, size: number, { align = "left", max = Infinity, plain = false }: { align?: CanvasTextAlign; max?: number; plain?: boolean } = {}): number {
  const shown = plain ? words : forBoard(words), latin = isLatin(shown);
  g.save();
  g.font = painted(shown, size);
  const k = Math.min(1, max / g.measureText(shown).width), s = size * k;
  g.font = painted(shown, s);
  g.direction = latin ? "ltr" : "rtl";
  g.textAlign = align === "center" ? "center" : latin ? align : align === "left" ? "right" : "left";
  if (!latin && align === "left") x += g.measureText(shown).width;
  g.textBaseline = "alphabetic"; g.lineJoin = "round"; g.lineWidth = s * 0.075;
  for (const [dx, dy, colour] of [[0.075, 0.1, "#5a070c"], [0.06, 0.075, DEEP], [0.04, 0.05, DEEP], [0.02, 0.025, DEEP], [0, 0, DEEP]] as const) {
    g.fillStyle = g.strokeStyle = colour;
    g.strokeText(shown, x + dx * s, y + dy * s); g.fillText(shown, x + dx * s, y + dy * s);
  }
  const face = g.createLinearGradient(0, y - s * 0.78, 0, y + s * 0.2);
  for (const [at, colour] of [[0.24, "#fff6b8"], [0.55, "#ffd21f"], [0.95, "#f79a1c"]] as const) face.addColorStop(at, colour);
  g.fillStyle = face; g.fillText(shown, x, y);
  g.restore();
  return s;
}

export function rounded(g: Pen, x: number, y: number, w: number, h: number, r: number, fill?: string, edge?: [string, number]) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (edge) { [g.strokeStyle, g.lineWidth] = edge; g.stroke(); }
}

/** A picture that fills a box like a cover. `x` and `y` say which part stays in view, `zoom` how close it is. */
export function cover(g: Pen, image: CanvasImageSource & { width: number; height: number }, bx: number, by: number, bw: number, bh: number, { x = 0.5, y = 0.5, zoom = 1 } = {}) {
  const iw = "naturalWidth" in image ? (image as HTMLImageElement).naturalWidth : image.width, ih = "naturalHeight" in image ? (image as HTMLImageElement).naturalHeight : image.height;
  const k = Math.max(bw / iw, bh / ih) * zoom, w = iw * k, h = ih * k;
  g.drawImage(image, bx + (bw - w) * x, by + (bh - h) * y, w, h);
}

/** Old paper with the fine waves of a passport page. */
export function paper(g: Pen, w: number, h: number) {
  const light = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.hypot(w / 2, h * 0.6));
  light.addColorStop(0, "#fbf3df"); light.addColorStop(0.75, "#f0e2c2"); light.addColorStop(1, "#e2cfa6");
  g.fillStyle = light; g.fillRect(0, 0, w, h);
  g.save(); g.globalAlpha = 0.16; g.lineWidth = 2;
  for (let i = 0, y = 20; y < h + 20; y += 26, i++) {
    const lift = 34 - (i % 3) * 9;
    g.strokeStyle = ["#b2222a", "#1c3f8c", "#146842"][i % 3]!;
    g.beginPath(); g.moveTo(-20, y);
    for (let k = 0, x = -20; k < 7; k++, x += 180) { g.quadraticCurveTo(x + 45, y - lift, x + 90, y); g.quadraticCurveTo(x + 135, y + lift, x + 180, y); }
    g.stroke();
  }
  g.restore();
}

/** A place's stamp in its ink, or still in pencil, turned the way it always is. */
export async function stamp(g: Pen, spot: Spot, x: number, y: number, size: number, pencil = false) {
  const print = await load(stampOf(spot.slug)), side = Math.ceil(size), ink = canvasOf(side, side), i = ink.getContext("2d")!;
  i.drawImage(print, 0, 0, side, side);
  i.globalCompositeOperation = "source-in"; i.fillStyle = pencil ? "#6f6a72" : INKS[spot.ink]; i.fillRect(0, 0, side, side);
  g.save(); g.globalCompositeOperation = "multiply"; g.globalAlpha = pencil ? 0.5 : 0.92;
  g.translate(x + size / 2, y + size / 2); g.rotate((spot.tilt * Math.PI) / 180); g.drawImage(ink, -size / 2, -size / 2, size, size);
  g.restore();
}

/** A round picture with the truck's yellow ring. */
export function portrait(g: Pen, image: HTMLImageElement, x: number, y: number, size: number) {
  g.save(); g.beginPath(); g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2); g.clip(); g.drawImage(image, x, y, size, size); g.restore();
  g.beginPath(); g.arc(x + size / 2, y + size / 2, size / 2 - 5, 0, Math.PI * 2); g.strokeStyle = "#ffd21f"; g.lineWidth = 10; g.stroke();
}

/** Whose card it is: their traveler and their painted name, in the middle of a line. */
export function signature(g: Pen, name: string, face: HTMLImageElement, x: number, y: number, size: number) {
  g.save(); g.font = painted(forBoard(name), size * 0.84);
  const wide = Math.min(560, g.measureText(forBoard(name)).width), left = x - (size + 22 + wide) / 2;
  g.restore();
  portrait(g, face, left, y - size / 2, size);
  letters(g, name, left + size + 22, y + size * (isLatin(name) ? 0.25 : 0.1), size * 0.84, { max: 560 });
}

/** Where to make one. The only thing on every card that is for us. */
export function foot(g: Pen, size: Size, colour: string, pill?: string) {
  const { w, bottom } = SIZES[size], words = `Make yours at ${ADDRESS}`;
  g.font = sans(34);
  const wide = g.measureText(words).width;
  if (pill) rounded(g, w / 2 - wide / 2 - 30, bottom - 49, wide + 60, 64, 16, pill);
  text(g, words, w / 2, bottom - 5, { size: 34, colour, align: "center" });
}

export const sheet = (size: Size) => { const c = canvasOf(SIZES[size].w, SIZES[size].h); return [c, c.getContext("2d")!] as const; };
/** A picture file with a name people can find again. */
export const fileOf = (canvas: HTMLCanvasElement, name: string) => new Promise<File>((done, fail) => canvas.toBlob((blob) => (blob ? done(new File([blob], `${name}.jpg`, { type: "image/jpeg" })) : fail(new Error("The picture could not be made."))), "image/jpeg", 0.93));
