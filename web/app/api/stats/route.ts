import { apiRequest } from "@/lib/upstream";

type Totals = { questions: number; trips: number; signups: number; since: string };
let kept: { at: number; totals: Totals } | null = null;

/** The public totals. Read from the API at most once a minute, however many people open the page. */
export async function GET() {
  if (!kept || Date.now() - kept.at > 60_000) {
    const response = await apiRequest("stats", "guest:site");
    if (response.ok) kept = { at: Date.now(), totals: await response.json() };
  }
  return kept ? Response.json(kept.totals, { headers: { "Cache-Control": "public, max-age=60" } }) : Response.json(null, { status: 503 });
}
