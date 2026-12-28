import { auth, getViewer } from "@/lib/auth";

/** Who is signed in, for the header of pages that are built ahead. Only a name: never an email or a token. */
export async function GET() {
  const viewer = await getViewer().catch(() => null);
  return Response.json({ name: viewer?.name ?? null, canSignIn: auth !== null }, { headers: { "Cache-Control": "private, no-store" } });
}
