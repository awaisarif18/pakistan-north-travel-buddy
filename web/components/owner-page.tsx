import { personOf } from "@/lib/north-map";
import { highest, placesOf, progress, rankOf, regions, spots } from "@/lib/passport";
import { codeLines } from "@/lib/stamps";
import { CodeLines, Label, Paper } from "./passport-parts";

/** The page with the owner on it, set like the first page of a real passport. `since` is the year of their oldest stamp, if they said. */
export function OwnerPage({ name, person, slugs, badges, since }: { name: string; person: number; slugs: string[]; badges: number; since?: string }) {
  const visits = Object.fromEntries(slugs.map((s) => [s, null])), places = placesOf(slugs), { rank } = rankOf(places.length), top = highest(visits), done = progress(visits).filter((r) => r.done).length;
  const field = (label: string, urdu: string, value: React.ReactNode, wide = false, large = false) => <div className={wide ? "col-span-2" : ""}><dt><Label urdu={urdu} className="text-[2.9cqw] text-[#7d0c13]">{label}</Label></dt><dd className={`mt-[0.5cqw] border-t border-[#7d0c13]/40 pt-[1.3cqw] font-black leading-[1] tracking-[-0.03em] [font-stretch:122%] ${large ? "text-[7.6cqw]" : "text-[5.9cqw]"}`}>{value}</dd></div>, of = (words: string) => <span className="text-[3.5cqw] font-bold tracking-normal [font-stretch:100%]">{words}</span>;
  return (
    <Paper rosette className="book-page">
      <div className="flex h-full flex-col px-[7cqw] pb-[5.5cqw] pt-[6.5cqw]">
        <div className="flex items-end justify-between border-b-2 border-[#7d0c13] pb-[2cqw] text-[#7d0c13]"><span className="text-[7.4cqw] font-black leading-none tracking-[-0.04em] [font-stretch:125%]">Passport</span><span lang="ur" dir="rtl" className="urdu text-[5.2cqw] leading-none">شمال کا پاسپورٹ</span></div>
        <div className="mt-[5cqw] flex gap-[5cqw]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={personOf(person)} alt="" className="w-[37cqw] shrink-0 self-start rounded-[2cqw] border-[1.1cqw] border-white shadow-[0_0.8cqw_2.4cqw_rgb(60_38_8/0.35)]" />
          <dl className="grid min-w-0 flex-1 content-start gap-[3.4cqw]">{field("Name", "نام", <span className="break-words">{name || "A traveler"}</span>, false, [...name].length < 9)}{field("Rank", "درجہ", rank?.name ?? "Not yet")}{since && field("Since", "تاریخ", since)}</dl>
        </div>
        <dl className="mt-[5.5cqw] grid grid-cols-2 gap-x-[6cqw] gap-y-[3.6cqw]">{field("Stamps", "مہریں", <>{places.length} {of(`of ${spots.length}`)}</>, false, true)}{field("Badges", "تمغے", <>{badges} {of("earned")}</>, false, true)}{field("Regions", "علاقے", <>{done} {of(`of ${regions.length}`)}</>)}{field("Highest reached", "بلندی", top ? <>{top.height!.toLocaleString("en")} {of("m")}</> : "—")}</dl>
        <CodeLines lines={codeLines(name, rank?.name ?? "", places.length, spots.length, [...places].reverse().map((s) => s.code))} className="mt-auto text-[3.45cqw]" />
      </div>
    </Paper>
  );
}
