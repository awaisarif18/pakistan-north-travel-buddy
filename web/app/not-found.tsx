import Link from "next/link";
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-20">
      <h1 className="text-3xl font-extrabold">Nothing at this address</h1>
      <p className="mt-3 text-muted">It may have been deleted, or it was saved in a different browser.</p>
      <Link href="/ask" className="solid-button mt-6">Ask a question</Link>
    </div>
  );
}
