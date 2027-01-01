// Server only. Trip pages: read as whoever asks may see them, and written through one door that redraws every photo.
import { cache } from "react";
import { callApi } from "./api";
import { getViewer } from "./auth";
import { cleanPhoto } from "./face";
import { isSameOrigin } from "./routes";
import { isPageId, MOST_PHOTOS, type TripPage } from "./trip-page";
import { apiRequest } from "./upstream";

export const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
export const missing = () => refuse(404, "not_found", "This page was not found.");
export const pass = (answer: Response) => (answer.status === 204 ? new Response(null, { status: 204 }) : new Response(answer.body, { status: answer.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }));
/** As a member, or as anyone with the link: no cookie is needed for that. */
export const askPage = async (path: string) => { const viewer = await getViewer(); return apiRequest(`pages/${path}`, viewer ? `user:${viewer.id}` : "guest:public"); };
export const pageOf = cache(async (id: string): Promise<TripPage | null> => {
  if (!isPageId(id)) return null;
  const answer = await askPage(id);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`API answered ${answer.status}`);
  return answer.json() as Promise<TripPage>;
});

const MAX_BODY = 2_600_000;
/** Saves a page, a new one without `id`. The only way in for its photos, so that none is kept as it was sent. */
export async function savePage(request: Request, id?: string): Promise<Response> {
  if (id !== undefined && !isPageId(id)) return missing();
  if (!isSameOrigin(request.headers)) return refuse(403, "forbidden", "This request came from another site.");
  if (!(await getViewer())) return refuse(403, "forbidden", "Please sign in first.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return refuse(413, "invalid", "Those pictures are too large.");
  const sent = await request.text();
  if (sent.length > MAX_BODY) return refuse(413, "invalid", "Those pictures are too large.");
  let body;
  try { body = JSON.parse(sent); } catch { /* Refused below. */ }
  if (!body || !Array.isArray(body.items) || body.items.length > MOST_PHOTOS) return refuse(400, "invalid", "That could not be read.");
  const items = [];
  for (const item of body.items) { // One after the other: a photo takes a good part of the memory we have.
    const photo = typeof item?.photo === "string" ? await cleanPhoto(item.photo) : null;
    if (item?.photo && !photo) return refuse(422, "invalid", "One of the pictures could not be used. Try another one.");
    items.push({ id: item?.id ?? null, place: item?.place, caption: item?.caption ?? "", photo, keep: !photo && item?.keep === true });
  }
  return pass(await callApi(id ? `pages/${id}` : "pages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: body.title, called: body.called, when: body.when ?? null, km: body.km ?? null, items }) }));
}
/** A change to a page that carries nothing with it. */
export async function changePage(request: Request, id: string, path = ""): Promise<Response> {
  if (!isPageId(id)) return missing();
  if (!isSameOrigin(request.headers)) return refuse(403, "forbidden", "This request came from another site.");
  return pass(await callApi(`pages/${id}${path}`, { method: request.method }));
}
