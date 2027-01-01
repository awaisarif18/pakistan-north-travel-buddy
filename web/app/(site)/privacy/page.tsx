import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy", description: "What North Tours keeps about you, who processes it, and how to delete it.", alternates: { canonical: "/privacy" } };
const H = ({ children }: { children: React.ReactNode }) => <h2 className="display pt-6 text-[1.6rem]">{children}</h2>;

export default function Page() {
  return (
    <div className="mx-auto max-w-[42rem] space-y-4 px-5 pb-24 pt-12 text-lg sm:pt-16">
      <h1 className="display text-[clamp(2.4rem,6vw,4rem)]">Privacy</h1>
      <p className="text-muted">Last changed 1 January 2027.</p>
      <p>We keep what the site needs to work and nothing for advertising. There are no advertising or analytics trackers.</p>
      <H>If you use the site as a guest</H>
      <p>When you open Ask or Plan a trip, your browser gets a cookie with a random number. Your questions, answers and trips are saved under that number so you can come back to them. The cookie lasts 180 days. Reading the home page and place pages sets no cookie. When an invitation to join is shown, your browser remembers it so it doesn’t ask again for a while. If you join to ask one more question, your browser keeps that question for up to a day until you’re back.</p>
      <p>To stop one person using up everyone’s share, we count requests from each internet address. We store a scrambled form of the address, not the address itself, and clear it after about a day.</p>
      <H>Your passport</H>
      <p>The places you tick, the months you write on your stamps, your list for the year, the badge you claim and the painted traveler you choose stay in your browser until you join. Once you have an account, we save them so they’re there on every device. Nobody else can see them unless you share a picture yourself.</p>
      <p>If you make a public page, anyone with its link can see the name you chose for it, your traveler, and your places, stamps and badges. It never shows your months, your list or your email, and search engines are asked to leave it out. Take the link back and the page is gone at once; a chat app may keep the picture it already showed. When you open a friend’s page, your browser remembers it so you can compare, and we aren’t told who looked.</p>
      <p>A photo you put on a truck card never reaches us. Your own phone paints the card. While you join to take one, your browser keeps the photo until you’re back, for a day at most.</p>
      <H>Crew trucks</H>
      <p>Anyone with a crew truck’s link can see the trip, and the name and face in each window. We also show how many places the crew has painted between them, without saying who painted which. Search engines are asked to leave these pages out.</p>
      <p>If you put your own photo in a window, we make it small, take out everything hidden in it, such as where and when it was taken, and keep only that small picture. You can change it or get off the truck at any time, and it’s deleted from our database at once. Whoever looks after the truck can empty any window. If they delete their account, the truck passes to the friend who sat down first. A group photo you add to a shared picture never leaves your phone.</p>
      <H>Trip pages</H>
      <p>A trip page you keep is saved with your account: its title, name, month, places, words and photos. Before we save a photo, your phone cuts it to the part that shows, and we draw it again, which takes out everything hidden in it, such as where and when it was taken. Nobody else can see the page or its photos unless you make a link. Anyone with the link can see all of it, search engines are asked to leave it out, and once you take the link back it shows nothing. A chat app may keep the picture it already showed.</p>
      <p>Taking a photo off the page, or deleting the page, deletes the photo from our database at once. If you only make the picture to share, your photos never reach us. While you join, your browser keeps them until you’re back, for a day at most.</p>
      <H>If you create an account</H>
      <p>We keep your name and email address, so your saved items follow you to other devices. With Google, we also keep your Google account number; we don’t keep your photo, and we never see your Google password, mail or contacts. With a password, we keep only a scrambled form that can’t be turned back into it. A cookie keeps you signed in for up to 30 days.</p>
      <H>Who else handles your questions</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>The text of your questions and trip choices goes to the AI services that find passages and write answers: Coral Bricks (running DeepSeek models) and Google Gemini. Your name and email are not sent. Please don’t put personal details in a question.</li>
        <li>If you use email and a password, Resend delivers our confirmation and password emails to your address. We send no newsletters.</li>
        <li>Place names and coordinates go to Geoapify for roads and to Open-Meteo for weather.</li>
        <li>Your browser loads maps from OpenFreeMap and terrain from Amazon Web Services, which see your internet address as any website does.</li>
      </ul>
      <H>Making the guide better</H>
      <p>We may read saved questions, answers and trips to find mistakes and gaps, and to test improvements. When we do, we look at them without names or email addresses. Deleting something removes it from this too.</p>
      <H>Deleting it</H>
      <p>You can delete any question or trip where you read it. If you have an account, <Link href="/account" className="link">your account page</Link> deletes your name, email, passport, trip pages and their photos, crew seats, questions and trips together. We keep a count of requests, of sign-ups, of how often an invitation to join was shown or used, and of how many maps were started and cards shared, without whose they were.</p>
      <p>The site and its database run on our server at Oracle Cloud. We back up the database every night and keep each backup for about two weeks, so something you delete is gone from the backups after that.</p>
    </div>
  );
}
