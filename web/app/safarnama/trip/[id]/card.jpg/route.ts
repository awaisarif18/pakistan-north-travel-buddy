import { tripPicture } from "@/lib/preview";
import { isPageId, type TripPage } from "@/lib/trip-page";
import { apiRequest } from "@/lib/upstream";

const kept = new Map<string, Buffer>(), MOST = 40; // A chat asks for the same one again and again. A changed page is another picture.
const picture = (bytes: Buffer) => new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=120", "X-Robots-Tag": "noindex" } });

/** The picture a trip page's link shows in a chat. Only for a link, never for a page that is its owner's alone. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, answer = isPageId(id) ? await apiRequest(`pages/${id}`, "guest:public") : null;
  if (!answer?.ok) return new Response(null, { status: 404 });
  const page = (await answer.json()) as TripPage, key = JSON.stringify(page), ready = kept.get(key);
  if (ready) return picture(ready);
  const photos = await Promise.all(page.items.map(async (i) => { const photo = i.photo ? await apiRequest(`pages/${id}/photos/${i.id}`, "guest:public") : null; return photo?.ok ? Buffer.from(await photo.arrayBuffer()) : null; }));
  const made = await tripPicture(page, photos);
  kept.set(key, made);
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  return picture(made);
}
