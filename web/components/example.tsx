import Link from "next/link";
import { Counter } from "./counter";

const Cite = ({ n }: { n: number }) => <span className="mx-0.5 inline-grid h-6 min-w-6 -translate-y-0.5 place-items-center rounded-full bg-glow-soft px-1.5 text-[0.82rem] font-bold leading-none text-ember">{n}</span>;

/** A real question and the start of its real answer (28 December 2026), beside the guide passage it rests on. */
export function Example() {
  return (
    <section className="mx-auto grid max-w-[80rem] gap-x-16 gap-y-10 px-5 pb-16 pt-16 sm:px-8 sm:pt-24 lg:grid-cols-[1.15fr_1fr]">
      <div className="flex flex-col justify-between gap-8">
        <h2 className="display max-w-[12ch] text-[clamp(2rem,4.6vw,3.5rem)]">Answers you can check</h2>
        <Counter />
      </div>
      <div data-frame className="trip-frame max-lg:order-first">{/* The picture from the trip sentence lands here (components/your-trip.tsx). */}</div>
      <div className="self-start">
        <p className="ml-auto w-fit max-w-[27rem] rounded-2xl rounded-br-md bg-night px-5 py-3.5 text-lg font-semibold text-white">When is Babusar Pass open, and how do I reach Hunza when it is closed?</p>
        <p className="mt-4 max-w-[36rem] text-lg">Babusar Pass is a seasonal route: the guide lists the Naran–Babusar road as May–October only, says the pass closes with the first snow, and gives a reopening of around May. <Cite n={1} /></p>
      </div>
      <figure className="card self-start p-6 sm:p-8">
        <figcaption className="flex items-center gap-2 font-bold"><Cite n={1} />The guide, pages 18 to 20</figcaption>
        <blockquote className="mt-4 border-t border-line pt-4 text-[1.02rem]">
          Naran–Babusar route (<mark className="rounded bg-glow-soft px-1 font-semibold text-ink">May–Oct only</mark>): Islamabad → Mansehra → Balakot → Naran → Babusar Top (4,173m) → Chilas → Gilgit → Hunza. Shorter and far more scenic, but <mark className="rounded bg-glow-soft px-1 font-semibold text-ink">Babusar closes with the first snow</mark>…
        </blockquote>
        <p className="mt-5 text-muted">Every answer shows the passage behind it. If the guide doesn’t cover something, you’re told so. <Link href="/places/babusar-pass" className="link text-ink">More about Babusar Pass</Link></p>
      </figure>
    </section>
  );
}
