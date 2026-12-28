import { countInvite } from "@/lib/db";
import { isMoment } from "@/lib/invite";
import { clientAddress, isSameOrigin } from "@/lib/routes";

const LIMIT = 30; // Per internet address and minute. The counts are only for the owner, but anyone can send one.
let minute = 0, seen = new Map<string, number>();

/** Counts that an invitation to join was shown or clicked. Nothing about who saw it is kept. */
export async function POST(request: Request) {
  const { moment, step } = (await request.json().catch(() => null)) ?? {};
  if (!isSameOrigin(request.headers) || !isMoment(moment) || (step !== "shown" && step !== "clicked")) return new Response(null, { status: 400 });
  const now = Math.floor(Date.now() / 60_000), address = clientAddress(request.headers.get("x-forwarded-for")) ?? "";
  if (now !== minute) { minute = now; seen = new Map(); }
  const times = (seen.get(address) ?? 0) + 1;
  seen.set(address, times);
  if (times <= LIMIT) await countInvite(moment, step);
  return new Response(null, { status: 204 });
}
