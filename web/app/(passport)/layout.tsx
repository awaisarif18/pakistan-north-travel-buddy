import { headers } from "next/headers";
import { AccountMenu } from "@/components/account-menu";
import { Earned } from "@/components/earned";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { PassportTabs } from "@/components/passport-tabs";
import { auth, getViewer } from "@/lib/auth";

/** The passport: its pages need to know who is here, but set no guest cookie. A guest's places stay in their browser. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await headers(); // Outside the catch: during a build this is how Next.js learns the page is live.
  const viewer = await getViewer().catch(() => null);
  return (
    <>
      <Header><AccountMenu known={{ name: viewer?.name ?? null, canSignIn: auth !== null }} /></Header>
      <PassportTabs />
      <Earned />
      <main id="main" className="min-w-0">{children}</main>
      <Footer />
    </>
  );
}
