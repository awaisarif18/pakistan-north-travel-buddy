"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { forBoard } from "@/lib/lettering";
import { Painted, Roadside, TruckBack } from "./truck-back";

const LOAD = 2500, STAY = 2300, DRIVE = 1500; // The longest wait for the pictures, the time to read the name, and the drive itself.

export function Aboard({ name, next, urdu }: { name: string; next: string; urdu: string }) {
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
      <Roadside />
      <div className="truck-drive"><TruckBack urdu={urdu} plate="Welcome" name={step === "wait" ? "" : name}>{step !== "wait" && <Painted words={name} slowly />}</TruckBack></div>
      <Link href={next} replace className="absolute right-4 top-4 rounded-lg bg-night-deep/70 px-4 py-2 font-semibold text-white hover:bg-night-deep">Skip</Link>
    </main>
  );
}
