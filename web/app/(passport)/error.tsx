"use client";
import { useRouter } from "next/navigation";
import { startTransition } from "react";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-xl px-5 py-24">
      <h1 className="display text-4xl">Your passport could not be opened</h1>
      <p className="mt-3 text-muted">Everything you saved is safe. Please try again in a minute.</p>
      <button className="solid-button mt-6" onClick={() => startTransition(() => { router.refresh(); reset(); })}>Try again</button>
    </div>
  );
}
