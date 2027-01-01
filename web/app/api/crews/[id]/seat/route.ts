import { callApi } from "@/lib/api";
import { isCrewId } from "@/lib/crew";
import { cleanFace } from "@/lib/face";
import { isSameOrigin } from "@/lib/routes";

const MAX_BODY = 220_000;
const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** Takes a seat on a crew truck, or changes one's own. The only way in for a photo, so that none is kept as it was sent. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isCrewId(id)) return refuse(404, "not_found", "This truck was not found.");
  if (!isSameOrigin(request.headers)) return refuse(403, "forbidden", "This request came from another site.");
  const text = await request.text();
  if (text.length > MAX_BODY) return refuse(413, "invalid", "That picture is too large.");
  let body;
  try { body = JSON.parse(text); } catch { return refuse(400, "invalid", "That could not be read."); }
  const { seat, called, person, face, keep_face } = body ?? {}, clean = typeof face === "string" ? await cleanFace(face) : null;
  if (face && !clean) return refuse(422, "invalid", "That picture could not be used. Try another one.");
  const answer = await callApi(`crews/${id}/seat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seat: seat ?? null, called, person, face: clean, keep_face: !clean && keep_face === true }) });
  return new Response(answer.body, { status: answer.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
