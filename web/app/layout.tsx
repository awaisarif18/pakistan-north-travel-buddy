import type { Metadata, Viewport } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import "./globals.css";
import { Saved } from "@/components/saved";
import { headers } from "next/headers";
import { Rail } from "@/components/rail";
import { auth, getViewer } from "@/lib/auth";

const overpass = Overpass({ subsets: ["latin"], variable: "--font-overpass" });
const mono = Overpass_Mono({ subsets: ["latin"], variable: "--font-overpass-mono", preload: false });

export const metadata: Metadata = {
  title: { default: "North Tours: Pakistan's north, with sources", template: "%s · North Tours" },
  description: "Ask about roads, seasons, treks and stays in northern Pakistan, or plan a trip. Answers cite the guide.",
  robots: { index: false }, // Until launch.
};
export const viewport: Viewport = { themeColor: "#0b5a41" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await headers(); // Outside the catch: during a build this is how Next.js learns the page is live.
  const viewer = await getViewer().catch(() => null); // With the database down the page still shows its own message.
  return (
    <html lang="en" className={`${overpass.variable} ${mono.variable}`}>
      <body className="font-sans">
        <a href="#main" className="solid-button sr-only fixed left-3 top-3 z-50 focus:not-sr-only">Skip to the page</a>
        <Saved viewer={viewer && { name: viewer.name }} canSignIn={auth !== null}>
          <div className="lg:grid lg:min-h-dvh lg:grid-cols-[16.5rem_minmax(0,1fr)]">
            <Rail />
            <main id="main" className="min-w-0">{children}</main>
          </div>
        </Saved>
      </body>
    </html>
  );
}
