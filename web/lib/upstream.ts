// Server only. One call to the private API as a given subject. The key never reaches a browser.
export async function apiRequest(path: string, subject: string, init: RequestInit = {}): Promise<Response> {
  const { API_URL, INTERNAL_API_KEY } = process.env;
  if (!API_URL || !INTERNAL_API_KEY) return unavailable();
  try {
    return await fetch(`${API_URL}/v1/${path}`, {
      ...init, cache: "no-store", headers: { ...init.headers, "X-Internal-Key": INTERNAL_API_KEY, "X-Subject": subject },
    });
  } catch {
    return unavailable();
  }
}

export const unavailable = () =>
  Response.json({ error: { code: "unavailable", message: "The guide is offline right now. Please try again in a minute." } }, { status: 503 });
