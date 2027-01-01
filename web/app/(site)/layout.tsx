import { AccountMenu } from "@/components/account-menu";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";

// These pages are the same for everyone: built once, no cookies, nothing about the visitor.
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header><AccountMenu /></Header>
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
