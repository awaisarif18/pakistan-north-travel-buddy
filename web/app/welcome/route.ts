import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth";
import { GUEST_COOKIE, isGuestId } from "@/lib/guest";
import { safeNext } from "@/lib/routes";
import { apiRequest } from "@/lib/upstream";

/** First stop after signing in: moves what this browser saved as a guest into the account. */
export async function GET(request: Request) {
  const next = safeNext(new URL(request.url).searchParams.get("next")), store = await cookies(), viewer = await getViewer();
  const failed = new URL(request.url).searchParams.has("error"); // A confirmation link that is old or was already used.
  if (!viewer) return new Response(null, { status: 303, headers: { Location: failed ? "/signin?error=link" : "/signin" } });
  const guest = store.get(GUEST_COOKIE)?.value;
  if (isGuestId(guest)) {
    const claimed = await apiRequest("claim", `user:${viewer.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guest_id: guest }) });
    if (claimed.ok) store.delete(GUEST_COOKIE); // Otherwise it stays, and the next sign-in tries again.
  }
  return new Response(null, { status: 303, headers: { Location: next } });
}
