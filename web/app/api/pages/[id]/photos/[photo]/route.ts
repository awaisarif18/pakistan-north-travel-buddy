import { askPage } from "@/lib/page-server";
import { isPageId } from "@/lib/trip-page";

/** A photo on a trip page, for its owner or whoever has its link. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; photo: string }> }) {
  const { id, photo } = await params;
  if (!isPageId(id) || !isPageId(photo)) return new Response(null, { status: 404 });
  const answer = await askPage(`${id}/photos/${photo}`);
  if (!answer.ok) return new Response(null, { status: answer.status === 404 ? 404 : 503 });
  return new Response(answer.body, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" } });
}
