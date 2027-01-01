"use client";
// A trip on one page: up to three photos in white frames, each with its stamp, and the way between them.
import { isLatin } from "../lettering";
import { load } from "../north-map";
import { spotOf } from "../passport";
import { codeLines } from "../stamps";
import { byLine, factOf, FRAME, layOut, MOST_PHOTOS as PHOTOS, trail, type TripPage } from "../trip-page";
import { codes, cover, DEEP, family, fonts, foot, INK, paper, printFonts, sans, sheet, SIZES, stamp, text, urdu, type Pen, type Size } from "./kit";
import { artOf } from "./truck-card";

export type Shown = Pick<TripPage, "title" | "called" | "when" | "km"> & { items: { place: string; caption: string; /** Where its picture is: theirs, or our painting. */ src: string }[] };
/** The tape on each photo: its colour, and where along the edge its middle is, clear of the words and stamps above it. */
export const TAPES: [colour: string, at: number][] = [["rgb(255 205 60 / 0.82)", 0.64], ["rgb(214 60 62 / 0.72)", 0.5], ["rgb(40 140 120 / 0.72)", 0.84]];

/** Words by hand under a photo. */
function caption(g: Pen, words: string, x: number, y: number, size: number, max: number) {
  const latin = isLatin(words);
  g.save(); g.font = latin ? `400 ${size}px ${family("painter")}` : `700 ${size * 0.72}px ${family("painter-urdu")}`;
  g.direction = latin ? "ltr" : "rtl"; g.textAlign = latin ? "left" : "right"; g.textBaseline = "alphabetic"; g.fillStyle = INK;
  const k = Math.min(1, max / g.measureText(words).width);
  g.translate(latin ? x : x + max, y); g.scale(k, k); g.fillText(words, 0, 0); g.restore();
}

export async function tripCard(page: Shown, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], from = top + 142, high = bottom - 104 - from, lays = layOut(page.items.length, high), spots = page.items.map((i) => spotOf(i.place)!);
  const [pictures] = await Promise.all([Promise.all(page.items.map((i) => load(i.src).catch(() => load(artOf(i.place))))), fonts(page.title, page.called, ...page.items.map((i) => i.caption)), printFonts()]);
  paper(g, w, h);
  if (isLatin(page.title)) text(g, page.title, 62, top + 68, { size: 92, weight: 850, wide: true, colour: DEEP, max: w - 124 }); else urdu(g, page.title, w - 62, top + 60, 62, DEEP, w - 124);
  text(g, byLine(page), 64, top + 122, { size: 38, weight: 650, max: 640 });
  if (size === "post") urdu(g, "سفرنامہ", w - 64, top + 118, 44, DEEP);
  else { // Above and below is where Instagram lays its own buttons: only what may be covered goes there.
    text(g, "Safarnama", 64, 186, { size: 50, weight: 850, wide: true, colour: DEEP }); urdu(g, "سفرنامہ", w - 64, 184, 48, DEEP);
    g.fillStyle = DEEP; g.fillRect(64, 212, w - 128, 3);
    codes(g, codeLines(page.called.trim(), page.when?.slice(0, 4) ?? "", lays.length, PHOTOS, spots.map((s) => s.code)), 64, h - 148, w - 128, "#8a7c5c");
  }
  g.save(); g.translate(0, from);
  g.save(); g.setLineDash([4, 22]); g.lineCap = "round"; g.lineWidth = 7; g.strokeStyle = "rgb(125 12 19 / 0.5)"; g.stroke(new Path2D(trail(page.items.length, high))); g.restore();
  for (const [i, l] of lays.entries()) {
    const fh = l.w * FRAME.high, e = l.w * FRAME.edge, pw = l.w - e * 2, ph = l.w * FRAME.photo, words = page.items[i]!.caption;
    g.save(); g.translate(l.x + l.w / 2, l.y + fh / 2); g.rotate((l.tilt * Math.PI) / 180); g.translate(-l.w / 2, -fh / 2);
    g.save(); g.shadowColor = "rgb(60 38 8 / 0.42)"; g.shadowBlur = 34; g.shadowOffsetY = 14; g.fillStyle = "#fffefb"; g.fillRect(0, 0, l.w, fh); g.restore();
    g.save(); g.beginPath(); g.rect(e, e, pw, ph); g.clip(); cover(g, pictures[i]!, e, e, pw, ph); g.restore();
    if (words) caption(g, words, e + 6, e + ph + l.w * 0.092, l.w * (lays.length > 1 ? 0.078 : 0.066), (pw - 12) * (lays.length > 1 ? 1 : 0.62));
    g.translate(l.w * TAPES[i]![1], 2); g.rotate(i % 2 ? 0.05 : -0.07); g.fillStyle = TAPES[i]![0]; g.fillRect(-l.w * 0.13, -l.w * 0.035, l.w * 0.26, l.w * 0.07);
    g.restore();
  }
  for (const [i, l] of lays.entries()) await stamp(g, spots[i]!, l.sx - l.ss / 2, l.sy - l.ss / 2, l.ss, false, page.when);
  if (lays.length === 1) { // Room for how high it is.
    const s = spots[0]!, y = high - 70;
    text(g, s.height ? `${s.height.toLocaleString("en")} m` : s.short, 64, y, { size: 118, weight: 900, wide: true, colour: DEEP, max: 560 });
    text(g, s.height ? s.name : s.line, 68, y + 52, { size: 38, weight: 650, max: 560 });
  }
  g.restore();
  g.font = sans(36);
  const fact = factOf(page);
  if (fact) text(g, fact, w / 2, bottom - 58, { size: 36, weight: 650, align: "center", max: w - 120 });
  foot(g, size, DEEP);
  return c;
}
