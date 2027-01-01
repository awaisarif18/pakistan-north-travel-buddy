import { callApi } from "@/lib/api";
import { isCrewId } from "@/lib/crew";
import { askCrew } from "@/lib/crew-server";
import { isSameOrigin } from "@/lib/routes";

type Context = { params: Promise<{ id: string }> };
const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
const pass = (answer: Response) => new Response(answer.body, { status: answer.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** The truck as it is now, also for a friend who has no account and no cookie. */
export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  return isCrewId(id) ? pass(await askCrew(id)) : refuse(404, "not_found", "This truck was not found.");
}
async function change(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isCrewId(id)) return refuse(404, "not_found", "This truck was not found.");
  if (!isSameOrigin(request.headers)) return refuse(403, "forbidden", "This request came from another site.");
  const body = await request.text();
  if (body.length > 2000) return refuse(413, "invalid", "That is too long.");
  const answer = await callApi(`crews/${id}`, { method: request.method, body: body || undefined, headers: { "Content-Type": "application/json" } });
  return answer.status === 204 ? new Response(null, { status: 204 }) : pass(answer);
}
export { change as DELETE, change as POST };
