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
/** `place` is what the photo is for: a card, or a seat on a crew truck. */
export const keepPhoto = (photo: HTMLCanvasElement, place: "card" | "seat" = "card") => hold(new Promise<void>((done) => photo.toBlob((blob) => { void store("readwrite", (s) => s.put({ blob, at: Date.now() }, place)).then(() => done()); }, "image/jpeg", 0.92)));
export const dropPhoto = (place: "card" | "seat" = "card") => void store("readwrite", (s) => s.delete(place));
export async function takePhoto(place: "card" | "seat" = "card"): Promise<HTMLCanvasElement | null> {
  const kept = (await store("readonly", (s) => s.get(place))) as { blob: Blob; at: number } | null | undefined;
  if (kept) void store("readwrite", (s) => s.delete(place));
  return kept?.blob && Date.now() - kept.at < DAY ? openPhoto(kept.blob).catch(() => null) : null;
}
