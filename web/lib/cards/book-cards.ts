"use client";
// Cards from the passport itself: a page of stamps, the badges, one badge, and two maps painted together.
import { needs, nearly, sorted, type Badge } from "../badges";
import { badgeOf, load, mapOf, personOf, picture } from "../north-map";
import { FAMOUS, nextDoor, placesOf, rankOf, spots, type Passport, type Spot } from "../passport";
import { frameOf } from "../frame";
import { codeLines } from "../stamps";
import { codes, DEEP, fonts, foot, INK, label, letters, paper, portrait, printFonts, sheet, signature, SIZES, stamp, text, urdu, type Pen, type Size } from "./kit";

const SOFT = "#5b5548";
async function rosette(g: Pen, x: number, y: number, size: number) { const image = await load(picture("rosette")); g.save(); g.globalAlpha = 0.2; g.drawImage(image, x - size / 2, y - size / 2, size, size); g.restore(); }
/** "Safarnama" in both languages over a hairline, with a line of small capitals under it. */
function masthead(g: Pen, w: number, top: number, line: string) {
  text(g, "Safarnama", 66, top + 66, { size: 82, weight: 850, wide: true, colour: DEEP });
  urdu(g, "سفرنامہ", w - 70, top + 62, 60, DEEP);
  g.fillStyle = DEEP; g.fillRect(70, top + 100, w - 140, 4); g.fillRect(70, top + 109, w - 140, 1.5);
  label(g, line, 70, top + 148, 31, INK);
}

/** Up to twelve stamps, as large as their number allows. */
export async function stampsCard({ places, visits, total, name }: { places: Spot[]; visits: Passport["visits"]; total: number; name: string }, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], n = places.length;
  await Promise.all([fonts(name), printFonts()]);
  paper(g, w, h);
  await rosette(g, w / 2, (top + bottom) / 2 + 40, 1000);
  const rank = rankOf(total), next = (nextDoor(visits, 1, placesOf(FAMOUS))[0] ?? nextDoor(visits, 1)[0])?.to; // A name people know, while there is one.
  masthead(g, w, top, `${name || "My passport"} · ${total} of ${spots.length} ${total === 1 ? "stamp" : "stamps"} · ${rank.rank?.name ?? ""}`.replace(/ · $/, ""));
  const space = { x: 40, y: top + 168, w: w - 80, h: bottom - 200 - (top + 168) };
  // The number of columns that gives the largest stamps.
  const [cols, each] = (size === "story" && n > 6 ? [3] : [1, 2, 3, 4]).map((k) => [k, Math.min(space.w / k, space.h / Math.ceil(n / k))] as const).reduce((a, b) => (b[1] > a[1] ? b : a)), rows = Math.ceil(n / cols), side = Math.min(560, each * 1.04);
  const stepX = Math.min(space.w / cols, side * 1.27), stepY = Math.min(space.h / rows, side * 1.02);
  for (const [i, s] of places.entries()) {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), x = w / 2 + ((i % cols) - (inRow - 1) / 2) * stepX + s.tilt * 0.5, y = space.y + space.h / 2 + (row - (rows - 1) / 2) * stepY + ((s.tilt * 7) % 9);
    await stamp(g, s, x - side / 2, y - side / 2, side, false, visits[s.slug] ?? null);
  }
  if (next) text(g, `Next one: ${next.short}?`, w / 2, bottom - 152, { size: 38, align: "center" });
  codes(g, codeLines(name, rank.rank?.name ?? "", total, spots.length, [...places].reverse().map((s) => s.code)), w / 2 - 330, bottom - 102, 660, SOFT);
  foot(g, size, DEEP);
  return c;
}

const medal = async (g: Pen, b: Badge, x: number, y: number, size: number) => g.drawImage(await load(badgeOf(b.id, b.got, size > 340)), x - size / 2, y - size / 2, size, size);
/** Words over two lines at most, as wide as `max`, and centred. Gives the height used. */
function twoLines(g: Pen, words: string, x: number, y: number, size: number, colour: string, max: number): number {
  g.save(); g.font = `400 ${size}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-painter")}`; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = colour;
  const parts = words.split(" "), lines = g.measureText(words).width <= max * 1.22 || parts.length < 2 ? [words] : [parts.slice(0, -1).join(" "), parts.at(-1)!];
  lines.forEach((line, i) => g.fillText(line, x, y + i * size * 1.02, max));
  g.restore();
  return (lines.length - 1) * size * 1.02;
}

/** Twelve badges: the earned ones first, then those that are closest. */
export async function badgesCard({ badges, name, person }: { badges: Badge[]; name: string; person: number }, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], got = badges.filter((b) => b.got).length, close = nearly(badges), story = size === "story";
  const [face] = await Promise.all([load(personOf(person)), fonts(name), printFonts()]);
  paper(g, w, h);
  letters(g, "My badges", 62, top + 92, 104, { plain: true, max: 590 });
  text(g, `${got} earned.${close ? ` ${needs(close)}` : ""}`, 70, top + 158, { size: 36, weight: 650, max: w - 140 });
  const shown = sorted(badges).slice(0, 12), cols = story ? 3 : 4, rows = 12 / cols, from = top + 190, each = (bottom - 62 - from) / rows, size_ = Math.min((w - 90) / cols - 30, each - 60);
  for (const [i, b] of shown.entries()) {
    const x = 45 + ((w - 90) / cols) * ((i % cols) + 0.5), y = from + each * Math.floor(i / cols) + size_ / 2, colour = b.got ? DEEP : "#857a62";
    await medal(g, b, x, y, size_);
    const extra = twoLines(g, b.name, x, y + size_ / 2 + 22, story ? 32 : 27, colour, (w - 90) / cols - 24);
    text(g, b.words, x, y + size_ / 2 + 50 + extra, { size: story ? 26 : 22, weight: 600, colour: b.got ? "#3b3a46" : "#857a62", align: "center", max: (w - 90) / cols - 16 });
  }
  portrait(g, face, w - 70 - 104, top - 6, 104);
  if (name) letters(g, name, w - 190, top + 62, 50, { align: "right", max: 230 });
  foot(g, size, DEEP);
  return c;
}

/** One badge, as large as it deserves. */
export async function badgeCard({ badge, name, person }: { badge: Badge; name: string; person: number }, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], story = size === "story", middle = top + (story ? 530 : 470), side = story ? 800 : 690;
  const [face] = await Promise.all([load(personOf(person)), fonts(name, badge.name), printFonts()]);
  paper(g, w, h);
  await rosette(g, w / 2, middle, 1180);
  label(g, badge.region ? "A whole region, painted" : "New badge", w / 2, top + 50, 36, DEEP, "center");
  await medal(g, badge, w / 2, middle, side);
  letters(g, badge.name, w / 2, middle + side / 2 + 112, 128, { align: "center", plain: true, max: 930 });
  text(g, badge.words.replace(/^./, (x) => x.toUpperCase()), w / 2, middle + side / 2 + 192, { size: 42, weight: 650, align: "center", max: 900 });
  if (name) signature(g, name, face, w / 2, bottom - (story ? 108 : 88), 76);
  foot(g, size, DEEP);
  return c;
}

/** Two people, one map: every place that either has been to. */
export async function togetherCard({ mine, theirs, names, people }: { mine: string[]; theirs: string[]; names: [string, string]; people: [number, number] }, size: Size) {
  const [c, g] = sheet(size), { w, h, top, bottom } = SIZES[size], all = placesOf([...new Set([...mine, ...theirs])]), story = size === "story";
  const [map, left, right] = await Promise.all([mapOf(all), load(personOf(people[0])), load(personOf(people[1])), fonts(...names), printFonts()]);
  paper(g, w, h);
  portrait(g, left, w / 2 - 170, top, 180); portrait(g, right, w / 2 - 10, top, 180);
  letters(g, names[0], w / 2 - 196, top + 112, 66, { align: "right", max: 300 }); letters(g, names[1], w / 2 + 196, top + 112, 66, { align: "left", max: 300 });
  label(g, "Together we’ve painted", w / 2, top + 246, 36, INK, "center");
  const tall = story ? 200 : 168, base = top + 246 + tall * 0.95;
  g.save(); g.font = `900 expanded ${tall}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-mona")}`; const wide = g.measureText(String(all.length)).width; g.restore();
  text(g, String(all.length), w / 2 - 118, base, { size: tall, weight: 900, wide: true, colour: DEEP, align: "center" });
  text(g, `of ${spots.length}`, w / 2 - 118 + wide / 2 + 22, base - 52, { size: 46, weight: 800 }); text(g, "places", w / 2 - 118 + wide / 2 + 22, base, { size: 46, weight: 800 });
  const fx = 40, fy = base + 44, fw = w - 80, fh = bottom - 76 - fy, e = 14, part = frameOf(all, map.width, map.height, (fw - e * 2) / (fh - e * 2)), px = (v: number) => v * map.width, k = (fw - e * 2) / px(part.wide);
  g.save(); g.shadowColor = "rgb(60 40 10 / 0.35)"; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillStyle = "#fff"; g.fillRect(fx, fy, fw, fh); g.restore();
  g.drawImage(map, px(part.x), px(part.y), px(part.wide), px(part.high), fx + e, fy + e, fw - e * 2, fh - e * 2);
  for (const s of all) {
    const both = mine.includes(s.slug) && theirs.includes(s.slug);
    g.beginPath(); g.arc(fx + e + (s.x * map.width - px(part.x)) * k, fy + e + (s.y * map.height - px(part.y)) * k, both ? 10 : 7, 0, 7); g.fillStyle = both ? "#ffd21f" : "#fff"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#13233f"; g.stroke();
  }
  foot(g, size, DEEP);
  return c;
}

