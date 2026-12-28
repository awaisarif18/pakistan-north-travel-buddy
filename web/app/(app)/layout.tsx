import { headers } from "next/headers";
import { AccountMenu } from "@/components/account-menu";
import { Header } from "@/components/header";
import { History } from "@/components/history";
import { Saved } from "@/components/saved";
import { auth, getViewer } from "@/lib/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await headers(); // Outside the catch: during a build this is how Next.js learns the page is live.
  const viewer = await getViewer().catch(() => null); // With the database down the page still shows its own message.
  return (
    <Saved viewer={viewer && { name: viewer.name }} canSignIn={auth !== null}>
      <Header><History /><AccountMenu known={{ name: viewer?.name ?? null, canSignIn: auth !== null }} compact /></Header>
      <main id="main" className="min-w-0">{children}</main>
    </Saved>
  );
}
