// Server only. Photos that are kept: small, cut to shape, and nothing in them but the picture.
import sharp from "sharp";

/** Redraws the picture, which leaves out everything a phone writes into a photo, such as where it was taken. Null if it is not a picture. */
async function redraw(base64: string, { w, h, largest, kept, ground }: { w: number; h: number; largest: number; kept: number; ground: string }): Promise<string | null> {
  const given = Buffer.from(base64, "base64");
  if (!given.length || given.length > largest) return null;
  try {
    const picture = sharp(given, { limitInputPixels: 2048 * 2048, failOn: "error" }), { format } = await picture.metadata();
    if (format !== "jpeg" && format !== "webp" && format !== "png") return null; // Not an SVG or anything else that can hold more than a picture.
    const cut = await picture.rotate().resize(w, h, { fit: "cover" }).flatten({ background: ground }).raw().toBuffer({ resolveWithObject: true });
    for (const quality of [80, 66, 50, 34]) { // A forest in the rain takes more room than a lake.
      const small = await sharp(cut.data, { raw: cut.info }).webp({ quality }).toBuffer();
      if (small.length <= kept) return small.toString("base64");
    }
  } catch { /* Not a picture after all. */ }
  return null;
}
/** A friend's photo for their window on a crew truck. */
export const cleanFace = (base64: string) => redraw(base64, { w: 256, h: 256, largest: 150_000, kept: 60_000, ground: "#14284a" });
/** A photo for a trip page. */
export const cleanPhoto = (base64: string) => redraw(base64, { w: 1000, h: 800, largest: 900_000, kept: 180_000, ground: "#fffefb" });
