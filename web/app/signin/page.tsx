import { redirect } from "next/navigation";
import { SignIn } from "@/components/sign-in";
import { Notice } from "@/components/ui";
import { auth, getViewer } from "@/lib/auth";
import { safeNext } from "@/lib/routes";

export const metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  if (await getViewer()) redirect(safeNext(next));
  return (
    <div className="mx-auto max-w-[38rem] px-4 py-10 sm:px-7 lg:py-16">
      <h1 className="text-[clamp(2.2rem,5vw,3.1rem)] font-black leading-none tracking-[-0.02em]">Sign in</h1>
      <p className="mt-4 text-lg">Your questions and trips follow you to any phone or computer, and you can ask more each hour. What you’ve saved in this browser comes along.</p>
      {error && <div className="mt-6"><Notice tone="error">Signing in didn’t work. Nothing was changed, so you can try again.</Notice></div>}
      <div className="mt-7">{auth ? <SignIn next={safeNext(next)} /> : <Notice>Accounts aren’t switched on yet. You can use everything as a guest.</Notice>}</div>
      <p className="mt-7 text-muted">We keep your name and email address from Google, and the questions and trips you save. We can’t see your Google password, mail or contacts. You can delete it all from your account page.</p>
    </div>
  );
}
