import { linkPicture } from "@/lib/preview";
import { sharedPassport } from "@/lib/shared";

const kept = new Map<string, Promise<Buffer>>(), MOST = 40; // Painting one takes a moment, and a chat asks for the same one again and again.
/** The picture a shared link shows in a chat. Gone as soon as its owner takes the link back. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const it = await sharedPassport((await params).id).catch(() => null);
  if (!it) return new Response(null, { status: 404 });
  const key = JSON.stringify([it.name, it.person, it.places]);
  let picture = kept.get(key);
  if (!picture) {
    picture = linkPicture(it);
    kept.set(key, picture);
    picture.catch(() => kept.delete(key));
    if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  }
  return new Response(new Uint8Array(await picture), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
}
