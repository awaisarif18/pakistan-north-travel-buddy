"use client";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { useSaved } from "@/components/saved";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter(), { reload } = useSaved();
  const again = () => startTransition(() => { router.refresh(); reload(); reset(); }); // Ask the server again, then redraw.
  return (
    <div className="mx-auto max-w-xl px-5 py-24">
      <h1 className="display text-4xl">This page could not be loaded</h1>
      <p className="mt-3 text-muted">The guide may be offline for a moment. Your saved questions and trips are safe.</p>
      <button className="solid-button mt-6" onClick={again}>Try again</button>
    </div>
  );
}
