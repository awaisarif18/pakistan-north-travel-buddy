import { NextResponse, type NextRequest } from "next/server";
import { GUEST_COOKIE, isGuestId } from "./lib/guest";

// Gives a new visitor their guest ID before the page renders, so the first page load already has one.
export function proxy(request: NextRequest) {
  if (isGuestId(request.cookies.get(GUEST_COOKIE)?.value)) return NextResponse.next();
  const id = crypto.randomUUID();
  request.cookies.set(GUEST_COOKIE, id);
  const response = NextResponse.next({ request: { headers: new Headers(request.headers) } });
  response.cookies.set(GUEST_COOKIE, id, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 180 * 24 * 3600,
  });
  return response;
}

export const config = { matcher: ["/((?!_next/|maplibre/|icon|favicon).*)"] };
