import Link from "next/link";
import { Counter } from "./counter";

const Cite = ({ n }: { n: number }) => <span className="mx-0.5 inline-grid h-6 min-w-6 -translate-y-0.5 place-items-center rounded-full bg-glow-soft px-1.5 text-[0.82rem] font-bold leading-none text-ember">{n}</span>;

/** A real question and the start of its real answer (28 December 2026), beside the guide passage it rests on. */
export function Example() {
  return (
    <section className="mx-auto grid max-w-[80rem] items-start gap-x-16 gap-y-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.15fr_1fr]">
      <div>
        <h2 className="display max-w-[12ch] text-[clamp(2rem,4.6vw,3.5rem)]">Answers you can check</h2>
        <p className="mt-5 max-w-[33em] text-lg text-muted">Each answer comes from our guide to the north and shows the passage behind it. If the guide doesn’t cover something, you’re told so.</p>
        <div className="mt-8"><Counter /></div>
        <p className="mt-10 ml-auto w-fit max-w-[27rem] rounded-2xl rounded-br-md bg-night px-5 py-3.5 text-lg font-semibold text-white">When is Babusar Pass open, and how do I reach Hunza when it is closed?</p>
        <div className="mt-4 max-w-[36rem] space-y-3.5 text-lg">
          <p>Babusar Pass is a seasonal route: the guide lists the Naran–Babusar road as May–October only, says the pass closes with the first snow, and gives a reopening of around May. The guide also notes the pass is a serious high-altitude crossing at 4,173 m, best done in daylight. <Cite n={1} /><Cite n={2} /></p>
          <p>When Babusar is closed, the guide’s year-round alternative is the Karakoram Highway route: Islamabad → Hazara Motorway → Mansehra → Besham → Dasu → Chilas → Gilgit → Hunza. <Cite n={1} /></p>
        </div>
      </div>
      <figure className="card p-6 sm:p-8 lg:mt-32">
        <figcaption className="flex items-center gap-2 font-bold"><Cite n={1} />The guide, pages 18 to 20</figcaption>
        <blockquote className="mt-4 space-y-3 border-t border-line pt-4 text-[1.02rem]">
          <p>Year-round route: Islamabad → Hazara Motorway → Mansehra → Besham → Dasu (Kohistan) → Chilas → Gilgit → Hunza. This is the only option outside summer.</p>
          <p>Naran–Babusar route (<mark className="rounded bg-glow-soft px-1 font-semibold text-ink">May–Oct only</mark>): Islamabad → Mansehra → Balakot → Naran → Babusar Top (4,173m) → Chilas → Gilgit → Hunza. Shorter and far more scenic, but <mark className="rounded bg-glow-soft px-1 font-semibold text-ink">Babusar closes with the first snow</mark>…</p>
        </blockquote>
        <p className="mt-5"><Link href="/places/babusar-pass" className="link">More about Babusar Pass</Link></p>
      </figure>
    </section>
  );
}
