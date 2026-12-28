import Link from "next/link";
import { redirect } from "next/navigation";
import { ALLOWANCE } from "@/lib/allowance";
import { auth, getViewer } from "@/lib/auth";
import { safeNext } from "@/lib/routes";
import { canMail } from "@/lib/mail";
import { EmailForm } from "./email-form";
import { SignIn } from "./sign-in";
import { Notice } from "./ui";

const Tick = () => <svg viewBox="0 0 24 24" className="mt-0.5 size-6 shrink-0 text-ember" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4 13 5 5L20 7" /></svg>;

/** Sign up and sign in: the same Google button, with the words each visitor is looking for. */
export async function Join({ mode, query }: { mode: "up" | "in"; query: Promise<{ next?: string; error?: string; done?: string }> }) {
  const { next, error, done } = await query, after = safeNext(next), up = mode === "up";
  if (await getViewer()) redirect(after);
  const other = `/sign${up ? "in" : "up"}${after === "/ask" ? "" : `?next=${encodeURIComponent(after)}`}`;
  const { guest, member } = ALLOWANCE;
  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,46%)]">
      <div className="mx-auto flex w-full max-w-[34rem] flex-col justify-center px-5 py-12 sm:px-8 lg:py-16">
        <h1 className="display text-[clamp(2.3rem,4.6vw,3.4rem)]">{up ? "Create your free account" : "Welcome back"}</h1>
        <p className="mt-4 text-lg text-muted">{up ? canMail ? "Use Google, or your email address and a password." : "One click with Google. No new password, no forms." : "Sign in to pick up your questions and trips."}</p>
        {up && (
          <ul className="mt-7 space-y-3 text-lg">
            {[`${member.questions} questions and ${member.trips} trips an hour, instead of ${guest.questions} and ${guest.trips}`, "Your questions and trips on every phone and computer", "What you’ve already saved in this browser comes along"].map((line) => <li key={line} className="flex gap-3"><Tick />{line}</li>)}
          </ul>
        )}
        {error && <div className="mt-6"><Notice tone="error">{error === "link" ? "That link is too old or was already used. Sign in, and we’ll send a new one if you need it." : `Signing ${mode} didn’t work. Nothing was changed, so you can try again.`}</Notice></div>}
        {done === "password" && <div className="mt-6"><Notice>Your new password is saved. Sign in with it.</Notice></div>}
        <div className="mt-8">{auth ? <SignIn next={after} label={up ? "Sign up with Google" : "Sign in with Google"} wide /> : <Notice>Accounts aren’t switched on yet. You can use everything as a guest.</Notice>}</div>
        {auth && canMail && (
          <>
            <p className="my-5 flex items-center gap-4 text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or with your email</p>
            <EmailForm mode={mode} next={after} />
          </>
        )}
        <p className="mt-5 text-center text-lg">{up ? "Already have an account?" : "New here?"} <Link href={other} className="link">{up ? "Sign in" : "Create an account"}</Link></p>
        <p className="mt-2 text-center"><Link href={after.startsWith("/account") ? "/ask" : after} className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">Continue as a guest</Link></p>
        <p className="mt-9 border-t border-line pt-5 text-[0.95rem] text-muted">We keep your name and email address, and what you save. We never see your Google password, mail or contacts. You can delete everything at any time. <Link href="/privacy" className="link">Privacy</Link></p>
      </div>
      <div className="relative hidden overflow-hidden bg-night lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/photos/${up ? "attabad-lake" : "naltar-valley"}.webp`} alt="" className="absolute inset-0 size-full object-cover" />
        <p className="absolute bottom-4 right-5 rounded-md bg-night-deep/60 px-2.5 py-1 text-[0.85rem] font-medium text-white">{up ? "Attabad Lake" : "Naltar"}, <Link href="/photos" className="underline">photo credits</Link></p>
      </div>
    </div>
  );
}
