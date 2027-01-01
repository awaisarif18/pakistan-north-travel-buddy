import { isCrewId, type Crew } from "@/lib/crew";
import { crewPicture } from "@/lib/preview";
import { apiRequest } from "@/lib/upstream";

const kept = new Map<string, Buffer>(), MOST = 40; // A chat asks for the same one again and again. A changed crew is another picture.
const picture = (bytes: Buffer) => new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=120", "X-Robots-Tag": "noindex" } });

/** The picture a crew truck's link shows in a chat: who is aboard, and how many seats are left. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, answer = isCrewId(id) ? await apiRequest(`crews/${id}`, "guest:public") : null;
  if (!answer?.ok) return new Response(null, { status: 404 });
  const crew = (await answer.json()) as Crew;
  const key = JSON.stringify([crew.name, crew.place, crew.when, crew.night, crew.seats]), ready = kept.get(key);
  if (ready) return picture(ready);
  const faces = await Promise.all(crew.seats.map(async (s) => { const face = s.face ? await apiRequest(`crews/${id}/faces/${s.seat}`, "guest:public") : null; return { ...s, photo: face?.ok ? Buffer.from(await face.arrayBuffer()) : null }; }));
  const made = await crewPicture(crew, faces);
  kept.set(key, made);
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  return picture(made);
}
