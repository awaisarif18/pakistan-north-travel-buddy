import { redirect } from "next/navigation";
import { nastaliq } from "@/app/fonts/nastaliq";
import { ALLOWANCE } from "@/lib/allowance";
import { callApi } from "@/lib/api";
import { auth, getViewer } from "@/lib/auth";
import { isMoment, type Moment } from "@/lib/invite";
import { canMail } from "@/lib/mail";
import { safeNext } from "@/lib/routes";
import type { Trip } from "@/lib/types";
import { JoinScreen } from "./join-screen";
import { Notice } from "./ui";

export type JoinQuery = Promise<{ next?: string; from?: string; way?: string; error?: string; done?: string }>;

/** Why this person is joining, from the page they came from. */
async function reason(next: string, from?: Moment): Promise<string> {
  if (/^\/ask.*[?&]go=1$/.test(next)) return "Join, and we’ll ask your question";
  if (/^\/safarnama\/crew\/[\w-]{12}/.test(next)) return "Join to take your seat";
  if (/^\/safarnama\/crew/.test(next)) return "Join to start your truck";
  if (/^\/safarnama\/trip/.test(next)) return "Join to keep your trip page";
  if (/^\/safarnama\/card/.test(next)) return "Join to take your truck card";
  if (/^\/safarnama/.test(next)) return "Join to keep your passport";
  if (from === "trips") return "Join to plan this trip";
  if (/^\/ask\/./.test(next)) return "Join to keep your answers";
  if (!/^\/trips\/[0-9a-f-]{36}$/.test(next)) return "Create your free account";
  const response = await callApi(next.slice(1)).catch(() => null); // Only their own trip is found here.
  const to = response?.ok ? ((await response.json()) as Trip).preferences.destination : "";
  return to && to.length <= 24 ? `Join to keep your ${to} trip` : "Join to keep your trip";
}

/** Sign up and sign in: the same two ways, with the words each visitor is looking for. */
export async function Join({ mode, query }: { mode: "up" | "in"; query: JoinQuery }) {
  const q = await query, next = safeNext(q.next), up = mode === "up", from = isMoment(q.from) ? q.from : undefined;
  if (await getViewer()) redirect(next);
  const { member } = ALLOWANCE;
  const other = new URLSearchParams({ ...(next !== "/ask" && { next }), ...(from && { from }) }).toString();
  const notice = !auth ? <Notice>Accounts aren’t switched on yet. You can use everything as a guest.</Notice>
    : q.error ? <Notice tone="error">{q.error === "link" ? "That link is too old or was already used. Sign in, and we’ll send a new one if you need it." : `Signing ${mode} didn’t work. Nothing was changed, so you can try again.`}</Notice>
    : q.done === "password" ? <Notice>Your new password is saved. Sign in with it.</Notice> : null;
  return <JoinScreen mode={mode} next={next} from={from} notice={notice} google={!!auth} email={canMail} startWithEmail={q.way === "email" || q.error === "link" || q.done === "password"} urdu={nastaliq.className}
    title={up ? await reason(next, from) : "Welcome back"}
    words={up ? /^\/safarnama/.test(next) ? "It’s free, and everything you made comes with you." : `Free: ${member.questions} questions and ${member.trips} trips a day, on every device.` : "Sign in to pick up your passport, questions and trips."}
    other={`/sign${up ? "in" : "up"}${other && `?${other}`}`} guest={next.startsWith("/account") ? "/ask" : next.replace(/\?(?:go|share|back|sit|make|keep)=1$/, "")} />;
}
