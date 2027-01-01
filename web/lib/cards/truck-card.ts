"use client";
import truck from "@/content/truck.json";
import { canvasOf, load, personOf } from "../north-map";
import { isLatin } from "../lettering";
import type { Spot } from "../passport";
import { calledBy } from "../viewer";
import { cover, fonts, foot, INK, letters, rounded, SIZES, text, type Pen, type Size } from "./kit";

const art = truck as Record<string, string>;
const WINDOWS = [["ratti-gali", "Ratti Gali"], ["attabad", "Attabad"], ["passu", "Passu"], ["fairy-meadows", "Fairy Meadows"], ["deosai", "Deosai"], ["mahodand", "Mahodand"]] as const;
/** The places that truck painters have already painted large; every other place has its drawn view. */
const PAINTED: Record<string, string> = { "ratti-gali-lake": "ratti-gali", "attabad-lake": "attabad", passu: "passu", "fairy-meadows": "fairy-meadows", deosai: "deosai", "mahodand-lake": "mahodand" };
export const artOf = (slug: string) => (PAINTED[slug] ? art[`art-${PAINTED[slug]}`]! : `/views/${slug}.webp`);

export type Look = {
  spot: Spot; name: string; when: string; words: Words; night: boolean; urdu: string; // The font of the crown.
  /** The person's own photo, or a painted traveler before the place, or the place alone. */
  picture: { kind: "photo"; image: HTMLCanvasElement | null; x: number; y: number; zoom: number } | { kind: "traveler"; person: number } | { kind: "place" };
};
export type Words = "follow" | "north" | "five";
export const wordsFor = (words: Words, spot: Spot): [string, string] => words === "five" ? ["They said five minutes more", "Bas 5 minute aur"] : words === "north" ? ["Truck card", "I went north"] : spot.seen ? ["I looked up, and there it was", spot.short] : ["I followed the truck", `to ${spot.short}`];

const PLACE = { story: { w: 938, x: 71, y: 394, title: 52, big: 74 }, post: { w: 880, x: 100, y: 186, title: 8, big: 70 } } as const;
/** Where the big window of the truck is on a card, so that a photo can be moved with a finger. */
export const windowOf = (size: Size) => { const { w, x, y } = PLACE[size], k = w / 800; return { x: x + 60 * k, y: y + 160 * k, w: 680 * k, h: 346 * k }; };

/** Everything that is written and shown on a truck besides its big window. */
export type Signs = { windows: { image: CanvasImageSource & { width: number; height: number } | null; name: string }[]; board: string; boardSize: [size: number, max: number]; under: string; plate: string; small: string; large: string; night: boolean; urdu: string };
export type Picture = { kind: "photo"; image: HTMLCanvasElement | null; x: number; y: number; zoom: number } | { kind: "place"; src: string; person?: number };

/** The signs of a card for one person: their name on the board, and the six painted places in the round windows. */
async function signsOf(look: Look): Promise<Signs> {
  const images = await Promise.all(WINDOWS.map(([name]) => load(art[`art-${name}-small`]!))), { spot } = look, [small, large] = wordsFor(look.words, spot);
  return {
    windows: WINDOWS.map(([, name], i) => ({ image: images[i]!, name })), board: ([...look.name.trim()].length > 22 ? calledBy(look.name) : look.name.trim()) || "Musafir", boardSize: [84, 455],
    under: `${spot.short === "K2 Base Camp" ? spot.short : spot.name}${spot.height ? `, ${spot.height.toLocaleString("en")} m` : ""}`, plate: [spot.code, look.when].filter(Boolean).join(" · "), small, large, night: look.night, urdu: look.urdu,
  };
}

/** What lies over the picture in the window, and never changes while it is moved: the truck, its signs and the words. */
async function truckOver(signs: Signs, size: Size): Promise<HTMLCanvasElement> {
  const { w: cw, h: ch, top } = SIZES[size], { w, x: X, y: Y, title, big } = PLACE[size], k = w / 800, h = w * 1.2, c = canvasOf(cw, ch), g = c.getContext("2d")!, body = await load(art.wide!);
  const at = (x: number, y: number) => [X + x * k, Y + y * k] as const;
  signs.windows.forEach(({ image }, i) => { const [x, y] = at(49 + 122 * i, 521); g.save(); g.beginPath(); g.arc(x + 46 * k, y + 46 * k, 46 * k, 0, Math.PI * 2); g.clip(); g.fillStyle = "#14284a"; g.fillRect(x, y, 92 * k, 92 * k); if (image) cover(g, image, x, y, 92 * k, 92 * k); g.restore(); });
  g.drawImage(body, X, Y, w, h);
  // دیکھ مگر پیار سے: look, but with love.
  g.save(); g.font = `700 ${47 * k}px ${signs.urdu}`; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl";
  const [ux, uy] = at(400, 84);
  for (const [d, colour] of [[3.2 * k, "#e02229"], [1.6 * k, "#e02229"], [0, "#ffc814"]] as const) { g.fillStyle = colour; g.fillText("دیکھ مگر پیار سے", ux + d, uy + d); }
  g.restore();
  signs.windows.forEach(({ name }, i) => { if (!name) return; const [x, y] = at(95 + 122 * i, 640.5); text(g, name, x, y, { size: 18.5 * k, colour: "#ffe9a8", align: "center", max: 112 * k }); });
  const latin = isLatin(signs.board), [nx, ny] = at(400, latin ? 731 : 722), [most, room] = signs.boardSize;
  letters(g, signs.board, nx, ny, (latin ? most : most - 6) * k, { align: "center", max: room * k });
  text(g, signs.under, nx, at(0, 776)[1], { size: 24 * k, colour: "#fff", align: "center", max: 470 * k });
  const [px, py] = at(92, 806);
  rounded(g, px, py, 616 * k, 58 * k, 10 * k, "#ffd23c", [INK, 4 * k]);
  text(g, signs.plate, nx, py + 42 * k, { size: 36 * k, weight: 850, wide: true, align: "center", max: 580 * k });

  const shadow = signs.night ? "rgb(12 16 50 / 0.8)" : "#0f4f8f";
  text(g, signs.small, cw / 2, top + title - 14, { size: 40, weight: 750, colour: "#fff", align: "center", shadow, max: 940 });
  text(g, signs.large, cw / 2, top + title + big * 0.84, { size: big, weight: 800, wide: true, colour: "#fff", align: "center", shadow, max: 960 });
  foot(g, size, "#fff", "#14284a");
  return c;
}

const BEADS = 8, EDGE = 0.01; // The fringe hangs in eight pieces between two small edges, as on the other trucks (app/truck.css).
/** The beads under the bumper. `swing` is how far they lean, in degrees; the finished picture has them still. */
function beads(g: Pen, fringe: HTMLImageElement, size: Size, swing: number) {
  const { x: X, y: Y, w } = PLACE[size], k = w / fringe.naturalWidth, high = fringe.naturalHeight * k, top = Y + w * 1.2 - (w * 136) / 1360, each = (1 - EDGE * 2) / BEADS;
  for (let i = 0; i < BEADS; i++) {
    const at = EDGE + each * i, hang = high * (0.21 - 0.13 * Math.abs((i - 3.5) / 3.5) ** 2); // They hang from the curve of the bumper.
    g.save(); g.translate(X + at * w, top + hang); g.transform(1, 0, Math.tan((-swing * (0.9 + 0.14 * (i % 3)) * Math.PI) / 180), 1, 0, 0);
    g.drawImage(fringe, at * fringe.naturalWidth, 0, each * fringe.naturalWidth, fringe.naturalHeight, 0, -hang, each * w + 0.6, high);
    g.restore();
  }
}

export async function truckCard(look: Look, size: Size) {
  const { picture, spot } = look;
  return paintTruck(await signsOf(look), picture.kind === "photo" ? picture : { kind: "place", src: picture.kind === "place" ? artOf(spot.slug) : `/views/${spot.slug}.webp`, ...(picture.kind === "traveler" && { person: picture.person }) }, size);
}

/** Everything that does not change while a photo is moved is kept, so moving it stays smooth. */
export async function paintTruck(signs: Signs, picture: Picture, size: Size) {
  await Promise.all([fonts(signs.board, signs.under, signs.large, ...signs.windows.map((n) => n.name)), document.fonts.load(`700 40px ${signs.urdu}`, "دیکھ مگر پیار سے").catch(() => [])]);
  const { w, h } = SIZES[size], hole = windowOf(size);
  const [road, over, fringe, place, person] = await Promise.all([
    load(signs.night ? art.dusk! : art.scene!), truckOver(signs, size), load(art["wide-fringe"]!),
    picture.kind === "place" ? load(picture.src) : null, picture.kind === "place" && picture.person ? load(personOf(picture.person, true)) : null,
  ]);
  const low = PLACE[size].y + PLACE[size].w * 1.08; // Everything that swings is under this line.
  return (g: Pen, view?: { x: number; y: number; zoom: number }, swing = 0, onlyBeads = false) => {
    g.save();
    if (onlyBeads) { g.beginPath(); g.rect(0, low, w, PLACE[size].w * 0.16); g.clip(); }
    cover(g, road!, 0, 0, w, h, size === "story" ? { y: 1, zoom: 1.12 } : { y: 0.54 }); // On a story its cloud goes above the words.
    if (!signs.night) { // Open sky behind the words: white letters would be lost on a white cloud.
      const { top } = SIZES[size], middle = top + PLACE[size].title + 18, sky = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      sky.addColorStop(0, "rgb(52 150 222 / 0.95)"); sky.addColorStop(0.62, "rgb(52 150 222 / 0.8)"); sky.addColorStop(1, "rgb(52 150 222 / 0)");
      g.save(); g.translate(w / 2, middle); g.scale(500, 104); g.fillStyle = sky; g.fillRect(-1, -1, 2, 2); g.restore();
    }
    g.save(); g.beginPath(); g.rect(hole.x, hole.y, hole.w, hole.h); g.clip();
    g.fillStyle = "#14284a"; g.fillRect(hole.x, hole.y, hole.w, hole.h);
    if (picture.kind === "photo") { if (picture.image) cover(g, picture.image, hole.x, hole.y, hole.w, hole.h, view ?? picture); }
    else cover(g, place!, hole.x, hole.y, hole.w, hole.h, { y: 0.6 });
    if (person) { const side = hole.w * 0.4; g.drawImage(person, hole.x + (hole.w - side) / 2, hole.y + hole.h - side * 0.96, side, side); }
    g.restore();
    g.drawImage(over, 0, 0);
    beads(g, fringe, size, swing);
    g.restore();
  };
}
