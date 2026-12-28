"use client";
import { useRouter } from "next/navigation";
import { ViewTransition } from "react";
import { HANDOFF } from "@/lib/handoff";

/** Starts a question from any page. It travels in this tab's storage, so a link on another site cannot spend someone's questions. */
export function AskBox({ placeholder, about }: { placeholder: string; about?: string }) {
  const router = useRouter();
  return (
    <ViewTransition name="question" share="glide" default="none">{/* The box itself moves to its place on the Ask page. */}
    <form action="/ask" className="flex gap-2 rounded-2xl bg-white p-2 shadow-lift focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-glow"
      onSubmit={(e) => {
        e.preventDefault();
        const typed = String(new FormData(e.currentTarget).get("q") ?? "").trim();
        const question = typed && about && !typed.toLowerCase().includes(about.toLowerCase()) ? `${about}: ${typed}` : typed; // On a place page "it" is that place.
        try { if (question) sessionStorage.setItem(HANDOFF, question); router.push("/ask"); }
        catch { router.push(`/ask?q=${encodeURIComponent(question)}`); }
      }}>
      <input name="q" maxLength={500} autoComplete="off" aria-label="Your question" placeholder={placeholder} className="min-w-0 flex-1 rounded-lg px-3 text-lg text-ink outline-none placeholder:text-muted" />
      <button className="solid-button px-6 text-lg">Ask</button>
    </form>
    </ViewTransition>
  );
}
