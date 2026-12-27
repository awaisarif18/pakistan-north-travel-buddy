import { callApi } from "@/lib/api";
import { isAllowed, isSameOrigin } from "@/lib/routes";

const MAX_BODY = 20_000;
const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!isAllowed(request.method, path)) return refuse(404, "not_found", "Not found.");
  let body: string | undefined;
  if (request.method !== "GET") {
    if (!isSameOrigin(request.headers)) return refuse(403, "forbidden", "This request came from another site.");
    body = await request.text();
    if (body.length > MAX_BODY) return refuse(413, "invalid", "That is too long.");
  }
  const upstream = await callApi(path, { method: request.method, body: body || undefined, headers: { "Content-Type": "application/json" } });
  const headers = new Headers({ "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" }); // no-transform: never hold back a stream to compress it.
  for (const name of ["content-type", "content-disposition"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
export { forward as DELETE, forward as GET, forward as POST };
