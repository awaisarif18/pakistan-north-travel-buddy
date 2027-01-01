// Server only. A friend's photo for their window: small, square, and nothing in it but the picture.
import sharp from "sharp";

const SIDE = 256, LARGEST = 150_000, KEPT = 60_000;
/** Redraws the picture, which leaves out everything a phone writes into a photo, such as where it was taken. Null if it is not a picture. */
export async function cleanFace(base64: string): Promise<string | null> {
  const given = Buffer.from(base64, "base64");
  if (!given.length || given.length > LARGEST) return null;
  try {
    const picture = sharp(given, { limitInputPixels: 2048 * 2048, failOn: "error" }), { format } = await picture.metadata();
    if (format !== "jpeg" && format !== "webp" && format !== "png") return null; // Not an SVG or anything else that can hold more than a picture.
    const small = await picture.rotate().resize(SIDE, SIDE, { fit: "cover" }).flatten({ background: "#14284a" }).webp({ quality: 80 }).toBuffer();
    return small.length <= KEPT ? small.toString("base64") : null;
  } catch { return null; }
}
