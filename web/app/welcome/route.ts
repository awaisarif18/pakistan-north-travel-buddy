import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth";
import { countInvite } from "@/lib/db";
import { isMoment } from "@/lib/invite";
import { GUEST_COOKIE, isGuestId } from "@/lib/guest";
import { safeNext } from "@/lib/routes";
import { apiRequest } from "@/lib/upstream";

/** First stop after signing in: moves what this browser saved as a guest into the account. Someone new then rides along (app/aboard). */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams, next = safeNext(query.get("next")), store = await cookies(), viewer = await getViewer();
  const failed = query.has("error"); // A confirmation link that is old or was already used.
  if (!viewer) return new Response(null, { status: 303, headers: { Location: failed ? "/signin?error=link" : "/signin" } });
  const guest = store.get(GUEST_COOKIE)?.value;
  if (isGuestId(guest)) {
    const claimed = await apiRequest("claim", `user:${viewer.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guest_id: guest }) });
    if (claimed.ok) store.delete(GUEST_COOKIE); // Otherwise it stays, and the next sign-in tries again.
  }
  if (!query.has("new")) return new Response(null, { status: 303, headers: { Location: next } });
  const from = query.get("from");
  if (isMoment(from)) await countInvite(from, "joined");
  return new Response(null, { status: 303, headers: { Location: `/aboard?${new URLSearchParams({ next })}` } });
}
