import Link from "next/link";
import { ResetForm } from "@/components/email-form";
import { Notice } from "@/components/ui";

export const metadata = { title: "New password", referrer: "no-referrer" as const }; // The address holds a one-time key.
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto max-w-[30rem] px-5 py-14 lg:py-24">
      <h1 className="display mb-7 text-[clamp(2.2rem,5vw,3.1rem)]">Choose a new password</h1>
      {token ? <ResetForm token={token} /> : <Notice tone="error">This link is too old or was already used. <Link href="/forgot" className="link">Get a new link</Link></Notice>}
    </div>
  );
}
