import { isCrewId } from "@/lib/crew";
import { apiRequest } from "@/lib/upstream";

/** A friend's photo in their window, for whoever has the truck's address. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; seat: string }> }) {
  const { id, seat } = await params;
  if (!isCrewId(id) || !/^[1-6]$/.test(seat)) return new Response(null, { status: 404 });
  const answer = await apiRequest(`crews/${id}/faces/${seat}`, "guest:public");
  if (!answer.ok) return new Response(null, { status: answer.status === 404 ? 404 : 503 });
  return new Response(answer.body, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" } });
}
