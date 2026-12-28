import { Header } from "@/components/header";
import Link from "next/link";
export default function NotFound() {
  return (
    <>
    <Header />
    <main id="main" className="mx-auto max-w-xl px-5 py-24">
      <h1 className="display text-4xl">Nothing at this address</h1>
      <p className="mt-3 text-muted">It may have been deleted, or it was saved in a different browser.</p>
      <p className="mt-6 flex flex-wrap gap-3"><Link href="/ask" className="solid-button">Ask a question</Link><Link href="/places" className="quiet-button">See all places</Link></p>
    </main>
    </>
  );
}
