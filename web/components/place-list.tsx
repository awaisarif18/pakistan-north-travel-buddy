"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MONTHS } from "@/lib/season";
import { pictured, Scene } from "./scene";

type Row = { slug: string; name: string; kind: string; region: string; height: number | null; months: number[]; view: boolean };
const plural = (kind: string) => (kind === "Pass" ? "Passes" : kind === "Valley" ? "Valleys" : `${kind}s`);

export function PlaceList({ places, regions }: { places: Row[]; regions: { slug: string; name: string }[] }) {
  const [words, setWords] = useState(""), [kind, setKind] = useState(""), [month, setMonth] = useState("");
  useEffect(() => { // From "See all for July" on the landing page. The page itself is the same for everyone.
    const asked = Number(new URLSearchParams(window.location.search).get("month"));
    if (asked >= 1 && asked <= 12) setMonth(String(asked - 1));
  }, []);
  const kinds = [...new Set(places.map((p) => p.kind))].sort();
  const found = places.filter((p) => (!words || p.name.toLowerCase().includes(words.trim().toLowerCase())) && (!kind || p.kind === kind) && (!month || p.months.includes(Number(month))));
  const filtered = !!(words || kind || month);
  return (
    <>
      <search className="sticky top-0 z-20 -mx-5 mt-8 flex flex-wrap items-center gap-2.5 bg-paper/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <input type="search" className="field min-w-44 flex-1 sm:max-w-xs" aria-label="Find a place" placeholder="Find a place" value={words} onChange={(e) => setWords(e.target.value)} />
        <select className="field w-auto flex-1 sm:flex-none" aria-label="Kind of place" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Any kind</option>{kinds.map((k) => <option key={k} value={k}>{plural(k)}</option>)}</select>
        <select className="field w-auto flex-1 sm:flex-none" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Any month</option>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
        {filtered && <button type="button" className="quiet-button" onClick={() => { setWords(""); setKind(""); setMonth(""); }}>Clear</button>}
        <p className="w-full text-[0.95rem] text-muted sm:ml-auto sm:w-auto" role="status">{filtered ? `${found.length} of ${places.length}` : `${places.length} places`}{month && ". Only places with a stated season are shown."}</p>
      </search>
      {found.length === 0 && <p className="mt-10 text-lg">Nothing matches that. <Link href="/ask" className="link">Ask about it instead</Link>, as the guide covers more than has a page here.</p>}
      {regions.map((region) => {
        const rows = found.filter((p) => p.region === region.slug);
        return rows.length > 0 && (
          <section key={region.slug} id={region.slug} className="scroll-mt-28 pt-12">
            <h2 className="display text-[clamp(1.6rem,3.2vw,2.4rem)]">{region.name}</h2>
            <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:grid-cols-4">
              {rows.map((p) => (
                <li key={p.slug} className="[contain-intrinsic-size:auto_15rem] [content-visibility:auto]">
                  <Link href={`/places/${p.slug}`} prefetch={false} className="group block">
                    {p.view || pictured(p.slug) ? <Scene slug={p.slug} small className="aspect-[3/2] rounded-xl" /> : <span className="block aspect-[3/2] rounded-xl bg-linear-to-b from-[#28476f] via-[#8d9bb8] to-[#fde0c2]" />}
                    <span className="mt-2.5 block text-lg font-bold leading-tight group-hover:underline">{p.name}</span>
                    <span className="text-[0.95rem] text-muted">{p.kind}{p.height ? `, ${p.height.toLocaleString("en")} m` : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
