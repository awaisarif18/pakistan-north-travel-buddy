"use client";
// Someone's own photo for a card. It is opened, drawn and kept in their browser only. When a guest's card is
// finished, it waits in the browser's own storage for up to a day, because signing in leaves the page. Closing the card removes it.
import { hold } from "./hold";
import { canvasOf } from "./north-map";

const LARGEST = 1800, DAY = 864e5;

/** A photo file as a picture to draw, the right way up and no larger than a card needs. */
export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  let source: ImageBitmap | HTMLImageElement;
  try { source = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { // Older browsers read some kinds of photo only this way.
    const url = URL.createObjectURL(file), image = new Image();
    try { image.src = url; await image.decode(); source = image; } finally { URL.revokeObjectURL(url); }
  }
  const k = Math.min(1, LARGEST / Math.max(source.width, source.height)), c = canvasOf(source.width * k, source.height * k);
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  if ("close" in source) source.close();
  return c;
}

const store = <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T | null>((done) => {
  try {
    const opening = indexedDB.open("north", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("photo");
    opening.onerror = () => done(null);
    opening.onsuccess = () => {
      const db = opening.result, work = db.transaction("photo", mode), asked = act(work.objectStore("photo"));
      work.oncomplete = () => { done(asked.result); db.close(); }; // Written for good, not only accepted.
      work.onerror = work.onabort = () => { done(null); db.close(); };
    };
  } catch { done(null); } // A private window. We ask for the photo again.
});
/** What the photo is for: a card, a seat on a crew truck, or one of three on a trip page. */
export type Waits = "card" | "seat" | `trip-${number}`;
/** Puts a photo by: a canvas, or a JPEG that is already made. Not with toBlob, which waits for the browser to be idle: on a busy phone that took longer than signing in, and the photo was lost. */
export const keepPhoto = (photo: HTMLCanvasElement | string, place: Waits = "card") => {
  const blob = new Blob([Uint8Array.from(atob((typeof photo === "string" ? photo : photo.toDataURL("image/jpeg", 0.92)).split(",")[1]!), (c) => c.charCodeAt(0))], { type: "image/jpeg" });
  hold(store("readwrite", (s) => s.put({ blob, at: Date.now() }, place)));
};
export const dropPhoto = (place: Waits = "card") => void store("readwrite", (s) => s.delete(place));
/** A photo that waits, left where it is. `sure`: one must be there, so a busy phone that does not hand it over at once is asked again. */
export async function readPhoto(place: Waits, sure: boolean): Promise<HTMLCanvasElement | null> {
  for (let tries = 0; tries < 4; tries++) {
    if (tries) await new Promise((done) => setTimeout(done, 250 * tries));
    const kept = (await store("readonly", (s) => s.get(place))) as { blob: Blob | null; at: number } | null | undefined;
    if (kept && Date.now() - kept.at > DAY) return null;
    if (!kept?.blob) { if (!sure) return null; console.warn(`No photo waits for ${place} (try ${tries + 1}).`); continue; }
    try { return await openPhoto(kept.blob); } catch (error) { console.warn(`The photo for ${place} did not open (try ${tries + 1}).`, String(error)); }
  }
  return null;
}
/** Takes a photo out. It is removed only when it has been opened, or is of no use. */
export async function takePhoto(place: Waits, sure: boolean): Promise<HTMLCanvasElement | null> {
  const photo = await readPhoto(place, sure);
  dropPhoto(place);
  return photo;
}
