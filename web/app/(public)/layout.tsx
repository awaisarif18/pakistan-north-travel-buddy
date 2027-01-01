import { headers } from "next/headers";
import { AccountMenu } from "@/components/account-menu";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { auth, getViewer } from "@/lib/auth";

/** A passport that someone has shared. It sets no cookie, and a friend's own map stays in their browser until they join. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await headers();
  const viewer = await getViewer().catch(() => null);
  return <><Header><AccountMenu known={{ name: viewer?.name ?? null, canSignIn: auth !== null }} /></Header><main id="main" className="min-w-0">{children}</main><Footer /></>;
}
