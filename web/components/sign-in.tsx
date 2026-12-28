"use client";
import { useState } from "react";
import { DeleteButton, Notice } from "./ui";

const post = (path: string, body: object = {}) =>
  fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function SignIn({ next }: { next: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const start = async () => {
    setState("busy");
    const response = await post("sign-in/social", { provider: "google", callbackURL: `/welcome?next=${encodeURIComponent(next)}`, errorCallbackURL: "/signin" }).catch(() => null);
    const url = response?.ok ? (await response.json()).url : null;
    if (url) window.location.assign(url);
    else setState("failed");
  };
  return (
    <>
      {state === "failed" && <div className="mb-4"><Notice tone="error">Google sign-in could not be reached. Please try again.</Notice></div>}
      <button type="button" className="quiet-button min-h-[3.2rem] px-5 text-lg" disabled={state === "busy"} onClick={start}>
        <svg viewBox="0 0 48 48" className="mb-1 size-6" aria-hidden><path fill="#4285F4" d="M47 24.500c0-1.600-.1-3.200-.4-4.700H24v9h12.900a11 11 0 0 1-4.800 7.200v6h7.700c4.500-4.100 7.200-10.200 7.200-17.500z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6a14.500 14.500 0 0 1-21.600-7.600h-8v6.200A24 24 0 0 0 24 48z" /><path fill="#FBBC05" d="M10.500 28.600a14.400 14.400 0 0 1 0-9.200v-6.200h-8a24 24 0 0 0 0 21.600z" /><path fill="#EA4335" d="M24 9.500c3.500 0 6.700 1.200 9.200 3.600l6.800-6.800A24 24 0 0 0 2.600 13.200l8 6.200A14.300 14.300 0 0 1 24 9.500z" /></svg>
        {state === "busy" ? "Opening Google…" : "Continue with Google"}
      </button>
    </>
  );
}

export function AccountActions() {
  const [problem, setProblem] = useState<string | null>(null);
  const act = async (path: string, message: string) => {
    setProblem(null);
    const response = await post(path).catch(() => null);
    if (response?.ok) window.location.assign("/ask"); // A full load, so nothing of the account stays on screen.
    else setProblem(message);
  };
  return (
    <div className="space-y-10">
      <button type="button" className="quiet-button" onClick={() => act("sign-out", "Signing out didn’t work. Please try again.")}>Sign out</button>
      <section>
        <h2 className="text-[1.65rem] font-extrabold tracking-[-0.01em]">Delete your account</h2>
        <p className="mb-4 mt-2">Removes your name, email, questions and trips. This can’t be undone.</p>
        <DeleteButton label="Delete my account and everything in it" onDelete={() => act("delete-user", "Your account could not be deleted. Nothing was lost; please try again.")} />
      </section>
      {problem && <Notice tone="error">{problem}</Notice>}
    </div>
  );
}
