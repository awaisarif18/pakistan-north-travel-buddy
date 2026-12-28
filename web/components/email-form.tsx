"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { landing, type Moment } from "@/lib/invite";
import { post } from "./sign-in";
import { Notice } from "./ui";

const TOO_MANY = "Too many tries. Please wait a minute and try again.", OFFLINE = "That didn’t go through. Please check your connection and try again.";
const Field = ({ label, note, ...input }: { label: string; note?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block"><span className="mb-1 block font-semibold">{label}</span><input className="field" required {...input} />{note && <span className="mt-1 block text-[0.92rem] text-muted">{note}</span>}</label>
);

function Password({ label, fresh }: { label: string; fresh: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Field label={label} name="password" type={shown ? "text" : "password"} minLength={fresh ? 8 : 1} maxLength={128} autoComplete={fresh ? "new-password" : "current-password"} note={fresh ? "At least 8 characters. A few words in a row work well." : undefined} />
      <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute right-2 top-[2.15rem] rounded-lg px-2.5 py-1.5 text-[0.95rem] font-semibold text-muted hover:text-ink">{shown ? "Hide" : "Show"}</button>
    </div>
  );
}

/** Sign up or sign in with an email address. The answer never says whether an address has an account. */
export function EmailForm({ mode, next, from, onWrite }: { mode: "up" | "in"; next: string; from?: Moment; onWrite?: (name: string, writing: boolean) => void }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [waiting, setWaiting] = useState<string | null>(null);
  const up = mode === "up", callbackURL = landing(next, { fresh: up, from });
  const submit = async (form: FormData) => {
    const email = String(form.get("email")).trim(), password = String(form.get("password"));
    setBusy(true); setProblem(null);
    const response = await post(up ? "sign-up/email" : "sign-in/email", up ? { name: String(form.get("name")).trim(), email, password, callbackURL } : { email, password, callbackURL }).catch(() => null);
    const code = response?.ok ? null : (await response?.json().catch(() => null))?.code;
    if (response?.ok) { if (up) setWaiting(email); else return window.location.assign(callbackURL); }
    else if (code === "EMAIL_NOT_VERIFIED") setWaiting(email);
    else setProblem(!response ? OFFLINE : response.status === 429 ? TOO_MANY : code === "INVALID_EMAIL_OR_PASSWORD" ? "That email and password don’t match an account." : code === "INVALID_EMAIL" ? "That doesn’t look like an email address." : OFFLINE);
    setBusy(false);
  };
  // Each letter goes on the truck as it is typed. Until there is a name, the start of the email address stands in for it.
  const form = useRef<HTMLFormElement>(null);
  const write = () => {
    if (!up || !form.current) return;
    const at = (field: string) => (form.current!.elements.namedItem(field) as HTMLInputElement).value.trim(), name = at("name"), focus = (document.activeElement as HTMLInputElement | null)?.name;
    onWrite?.(name || at("email").split("@")[0]!.replace(/[._+\-\d]+/g, " ").trim(), focus === "name" || (!name && focus === "email"));
  };
  useEffect(write, []); // eslint-disable-line react-hooks/exhaustive-deps -- What the browser had already filled in.
  if (waiting) return <CheckMail email={waiting} callbackURL={callbackURL} back={() => setWaiting(null)} />;
  return (
    <form ref={form} className="space-y-3" onInput={write} onFocus={write} onBlur={() => requestAnimationFrame(write)} onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
      {up && <Field label="Your name" name="name" autoComplete="name" maxLength={60} autoFocus />}
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={200} />
      <Password label="Password" fresh={up} />
      {problem && <Notice tone="error">{problem}</Notice>}
      <button className="solid-button w-full text-lg" disabled={busy}>{busy ? "One moment…" : up ? "Create account" : "Sign in"}</button>
      {!up && <p className="text-center"><Link href="/forgot" className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">Forgot your password?</Link></p>}
    </form>
  );
}

function CheckMail({ email, callbackURL, back }: { email: string; callbackURL: string; back: () => void }) {
  const [again, setAgain] = useState<"" | "busy" | "sent" | "failed">("");
  const resend = async () => { setAgain("busy"); const r = await post("send-verification-email", { email, callbackURL }).catch(() => null); setAgain(r?.ok ? "sent" : "failed"); };
  return (
    <div role="status" className="card p-6">
      <h2 className="display text-[1.4rem]">Check your email</h2>
      <p className="mt-2.5">We’ve sent a message to <strong className="break-words">{email}</strong>. Click the button in it to finish. It can take a minute, and it may land in spam.</p>
      <p className="mt-4 flex flex-wrap gap-2.5"><button type="button" className="quiet-button" disabled={again === "busy" || again === "sent"} onClick={resend}>{again === "sent" ? "Sent again" : "Send it again"}</button><button type="button" className="quiet-button" onClick={back}>Use another address</button></p>
      {again === "failed" && <p role="alert" className="mt-3 text-ember">{TOO_MANY}</p>}
    </div>
  );
}

const askReset = (email: string) => post("request-password-reset", { email, redirectTo: "/reset" }).catch(() => null);

export function ForgotForm() {
  const [state, setState] = useState<"" | "busy" | "sent">(""), [problem, setProblem] = useState<string | null>(null);
  if (state === "sent") return <div role="status"><Notice>If that address has an account, a link to choose a new password is on its way. It works for one hour. Check spam if you don’t see it.</Notice></div>;
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const email = String(new FormData(e.currentTarget).get("email")).trim(); setState("busy"); setProblem(null); const r = await askReset(email); if (r?.ok) setState("sent"); else { setState(""); setProblem(r?.status === 429 ? TOO_MANY : OFFLINE); } }}>
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={200} />
      {problem && <Notice tone="error">{problem}</Notice>}
      <button className="solid-button w-full text-lg" disabled={state === "busy"}>Send me a link</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const newPassword = String(new FormData(e.currentTarget).get("password")); setBusy(true); setProblem(null); const r = await post("reset-password", { token, newPassword }).catch(() => null); if (r?.ok) return window.location.assign("/signin?done=password"); setBusy(false); setProblem(!r ? OFFLINE : r.status === 429 ? TOO_MANY : "This link is too old or was already used. Ask for a new one."); }}>
      <Password label="New password" fresh />
      {problem && <Notice tone="error">{problem} <Link href="/forgot" className="link">Get a new link</Link></Notice>}
      <button className="solid-button w-full text-lg" disabled={busy}>Save my new password</button>
    </form>
  );
}

export function ChangePassword({ email }: { email: string }) {
  const [state, setState] = useState<"" | "busy" | "sent" | "failed">("");
  return (
    <div className="mb-3">
      <button type="button" className="quiet-button" disabled={state === "busy" || state === "sent"} onClick={async () => { setState("busy"); setState((await askReset(email))?.ok ? "sent" : "failed"); }}>Set or change password</button>
      {state === "sent" && <p role="status" className="mt-2 text-muted">We’ve emailed you a link. Saving a new password signs you out everywhere.</p>}
      {state === "failed" && <p role="alert" className="mt-2 text-ember">{TOO_MANY}</p>}
    </div>
  );
}
