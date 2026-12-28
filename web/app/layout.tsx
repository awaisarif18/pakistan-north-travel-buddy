import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import { painter } from "./fonts/painter";
import "./globals.css";

const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3100"),
  title: { default: "North Tours: ask about Pakistan’s north, or plan a trip", template: "%s · North Tours" },
  description: "Ask about roads, seasons, treks and stays in northern Pakistan, or get a day-by-day trip with the road, the weather and what to check first.",
  openGraph: { siteName: "North Tours", type: "website", images: ["/views/share.jpg"] },
  twitter: { card: "summary_large_image" },
  ...(process.env.SITE_LIVE !== "yes" && { robots: { index: false } }), // Hidden from search engines until launch.
};
export const viewport: Viewport = { themeColor: "#14284a" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${mona.variable} ${painter}`}>
      <body className="font-sans">
        <a href="#main" className="solid-button sr-only fixed left-3 top-3 z-50 focus:not-sr-only">Skip to the page</a>
        {children}
      </body>
    </html>
  );
}
