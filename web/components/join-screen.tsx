"use client";
import Link from "next/link";
import { useState } from "react";
import type { Moment } from "@/lib/invite";
import { EmailForm } from "./email-form";
import { SignIn } from "./sign-in";
import type { Painting } from "./truck";
import { NameBoard, Painted, pictureOf, TruckBody } from "./truck-body";

type Props = {
  mode: "up" | "in"; next: string; from?: Moment; title: string; words: string; other: string; guest: string; notice: React.ReactNode;
  google: boolean; email: boolean; startWithEmail: boolean; paintings: Painting[]; urdu: string;
};

/** Joining and coming back. The truck is parked beside the form, and the name someone types is painted on its board. */
export function JoinScreen({ mode, next, from, title, words, other, guest, notice, google, email, startWithEmail, paintings, urdu }: Props) {
  const up = mode === "up", [byEmail, setByEmail] = useState(email && startWithEmail), [name, setName] = useState({ text: "", writing: false });
  const board = !up ? <Painted key="in" words="Follow me north" /> : name.text.trim() ? <Painted key="name" words={name.text} brush={name.writing} /> : <Painted key="empty" words="Your name" outline brush={name.writing} />;
  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,46%)]">
      <NameBoard className="board-top lg:hidden">{board}</NameBoard>
      <div className="mx-auto flex w-full max-w-[32rem] flex-col justify-center px-5 pb-10 pt-6 sm:px-8 sm:pt-10 lg:py-6">
        <h1 className="display break-words text-[clamp(1.9rem,4vw,3rem)]">{title}</h1>
        <p className="mt-3 text-muted">{words}</p>
        {notice && <div className="mt-5">{notice}</div>}
        {google && (
          <div className="mt-6">
            {byEmail ? <EmailForm mode={mode} next={next} from={from} onName={(text, writing) => setName({ text, writing })} /> : <SignIn next={next} from={from} label={up ? "Sign up with Google" : "Sign in with Google"} wide />}
            {email && <button type="button" className="quiet-button mt-3 min-h-[3.2rem] w-full justify-center text-lg" onClick={() => { setByEmail(!byEmail); setName({ text: "", writing: false }); }}>{byEmail ? "Use Google instead" : "Use email instead"}</button>}
          </div>
        )}
        <p className="mt-5 flex flex-wrap justify-between gap-x-6 gap-y-1"><span>{up ? "Have an account?" : "New here?"} <Link href={other} className="link">{up ? "Sign in" : "Create an account"}</Link></span><Link href={guest} className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">Continue as a guest</Link></p>
        <p className="mt-5 border-t border-line pt-4 text-[0.92rem] leading-snug text-muted">We keep your name, email address and what you save, and you can delete it all at any time. With Google, we never see your password, mail or contacts. <Link href="/privacy" className="link">Privacy</Link></p>
      </div>
      <div className="truck-tall truck-parked max-lg:hidden">
        {/* eslint-disable @next/next/no-img-element */}
        <img src="/photos/sost.webp" alt="" loading="lazy" className="truck-road" />
        <div aria-hidden><TruckBody tall lazy paintings={paintings} urdu={urdu} picture={<img {...pictureOf(paintings[0]!)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}>{board}</TruckBody></div>
        {/* eslint-enable @next/next/no-img-element */}
        <div className="truck-night" />
      </div>
    </div>
  );
}
