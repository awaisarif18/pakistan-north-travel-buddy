// Server only: calls the private API as the current visitor, signed in or guest.
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getViewer } from "./auth";
import { GUEST_COOKIE, isGuestId } from "./guest";
import { clientAddress } from "./routes";
import { apiRequest, unavailable } from "./upstream";

export async function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  const request = await headers(); // Outside the try: during a build this is how Next.js learns the page is live.
  let viewer;
  try {
    viewer = await getViewer();
  } catch {
    return unavailable(); // Never fall back to a guest: a signed-in person would seem to have lost everything.
  }
  if (viewer) return apiRequest(path, `user:${viewer.id}`, init);
  const guest = (await cookies()).get(GUEST_COOKIE)?.value;
  if (!isGuestId(guest)) return unavailable();
  const address = clientAddress(request.get("x-forwarded-for"));
  return apiRequest(path, `guest:${guest}`, { ...init, headers: { ...init.headers, ...(address && { "X-Client-Ip": address }) } });
}

export async function load<T>(path: string): Promise<T> {
  const response = await callApi(path);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API answered ${response.status}`);
  return response.json() as Promise<T>;
}
