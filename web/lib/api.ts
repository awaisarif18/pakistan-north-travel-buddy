// Server only: calls the private API as the current visitor. The key and the subject never reach a browser.
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { GUEST_COOKIE, isGuestId } from "./guest";

export async function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  const guest = (await cookies()).get(GUEST_COOKIE)?.value;
  const { API_URL, INTERNAL_API_KEY } = process.env;
  if (!API_URL || !INTERNAL_API_KEY || !isGuestId(guest)) return unavailable();
  try {
    return await fetch(`${API_URL}/v1/${path}`, {
      ...init,
      cache: "no-store",
      headers: { ...init.headers, "X-Internal-Key": INTERNAL_API_KEY, "X-Subject": `guest:${guest}` },
    });
  } catch {
    return unavailable();
  }
}

const unavailable = () =>
  Response.json({ error: { code: "unavailable", message: "The guide is offline right now. Please try again in a minute." } }, { status: 503 });

export async function load<T>(path: string): Promise<T> {
  const response = await callApi(path);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API answered ${response.status}`);
  return response.json() as Promise<T>;
}
