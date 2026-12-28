"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Painting } from "./truck";
import { forBoard, Painted, pictureOf, TruckBody } from "./truck-body";

const LOAD = 2500, STAY = 2300, DRIVE = 1500; // The longest wait for the pictures, the time to read the name, and the drive itself.

export function Aboard({ name, next, paintings, urdu }: { name: string; next: string; paintings: Painting[]; urdu: string }) {
  const scene = useRef<HTMLElement>(null), router = useRouter(), [step, setStep] = useState<"wait" | "paint" | "drive">("wait");
  useEffect(() => {
    let gone = false;
    const timers: ReturnType<typeof setTimeout>[] = [], later = (ms: number, act: () => void) => timers.push(setTimeout(() => !gone && act(), ms));
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = Promise.all([...scene.current!.querySelectorAll("img")].map((image) => image.decode().catch(() => {})));
    router.prefetch(next);
    void Promise.race([seen, new Promise((r) => timers.push(setTimeout(r, LOAD)))]).then(() => {
      if (gone) return;
      setStep("paint");
      if (!calm) later(STAY, () => setStep("drive"));
      later(calm ? STAY : STAY + DRIVE, () => router.replace(next));
    });
    return () => { gone = true; timers.forEach(clearTimeout); };
  }, [next, router]);
  return (
    <main id="main" ref={scene} className="aboard" data-step={step}>
      <h1 className="sr-only">{`Welcome, ${forBoard(name)}. You have joined North Tours.`}</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/photos/sost.webp" alt="" className="truck-road" />
      <div className="truck-drive" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <TruckBody paintings={paintings} urdu={urdu} picture={<img {...pictureOf(paintings[0]!)} alt="" className="absolute inset-0 size-full object-cover" />}>
          {step === "wait" ? null : <Painted words={name} slowly />}
          <p>Welcome aboard</p>
        </TruckBody>
      </div>
      <div className="truck-night" />
      <Link href={next} replace className="absolute right-4 top-4 rounded-lg bg-night-deep/70 px-4 py-2 font-semibold text-white hover:bg-night-deep">Skip</Link>
    </main>
  );
}
