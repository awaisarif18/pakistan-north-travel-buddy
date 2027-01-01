"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ALLOWANCE } from "@/lib/allowance";
import { hasUsed } from "@/lib/handoff";
import { count, mayOpen, opened, signUpLink, type Moment } from "@/lib/invite";
import { SignIn } from "./sign-in";
import { NameBoard, Painted } from "./truck-back";

const { guest, member } = ALLOWANCE;
const START = /^\/(?:$|ask$|trips$|places)/; // Where someone starts.
const SETTLE = 8000, READ = 20_000; // Never sooner than this after an answer; and this is long enough even if its end was not reached.

/** What both invitations have in common: the painted board, the reason, and the ways to join. */
export function Offer({ moment, board, title, text, next, close, id }: { moment: Moment; board: string; title: string; text: React.ReactNode; next: string; close: () => void; id: string }) {
  const clicked = useRef(false);
  useEffect(() => count(moment, "shown"), [moment]);
  const click = () => { if (!clicked.current) { clicked.current = true; count(moment, "clicked"); } };
  return (
    <>
      <NameBoard><Painted words={board} plain={moment !== "trip"} /></NameBoard>
      <div className="p-5 pt-4 sm:p-6 sm:pt-5">
        <h2 id={id} className="display text-[1.45rem]">{title}</h2>
        <div className="mt-2 leading-snug">{text}</div>
        <div className="mt-4" onClickCapture={click}><SignIn next={next} from={moment} wide /></div>
        <div className="-mb-1.5 mt-2 flex justify-between gap-3">
          <Link href={signUpLink(next, moment, true)} onClick={click} className="link py-1.5">Use email instead</Link>
          <button type="button" onClick={close} className="rounded-lg py-1.5 font-semibold text-muted hover:text-ink">Not now</button>
        </div>
      </div>
    </>
  );
}

/** A card that asks a guest to join, beside what they are reading and never in its way. `end` is the last thing to read. */
function Card(props: { moment: Moment; board: string; title: string; text: string; next: string; close: () => void }) {
  const { close } = props;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [close]);
  return <aside aria-labelledby="invite-title" className="invite-card"><Offer {...props} id="invite-title" /></aside>;
}

/** The free questions or trips of the day are used up. `kept` is the question that waits, or true for a filled-in trip. */
export function Limit({ moment, kept, wait, next, close }: { moment: "questions" | "trips"; kept?: string | true; wait: string; next: string; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), questions = moment === "questions";
  useEffect(() => { box.current?.showModal(); box.current?.focus(); opened("limit"); opened("card"); }, []);
  const gain = questions ? `${member.questions} questions a day instead of ${guest.questions}` : `${member.trips} trips a day instead of ${guest.trips}`;
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="limit-title" className="invite-dialog" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <Offer id="limit-title" moment={moment} next={next} close={() => box.current?.close()} board={questions ? `${member.questions} a day` : `${member.trips} trips a day`}
        title={kept ? (questions ? "You’ve used today’s free questions" : `You’ve used today’s free ${guest.trips === 1 ? "trip" : "trips"}`) : "That was your last free question today"}
        text={<>
          {typeof kept === "string" && <p className="mb-2.5 line-clamp-3 rounded-xl bg-ice px-3.5 py-2.5 font-semibold">{kept}</p>}
          <p>{typeof kept === "string" ? `Join free and we’ll ask it for you straight away. You get ${gain}.` : kept ? `Join free and get ${gain}. We’ll keep what you filled in.` : `Join free and get ${gain}.`} Or come back {wait}.</p>
        </>} />
    </dialog>
  );
}

/** After an answer or a trip: once its end has been reached, or after a while. With no questions left, it says so instead. */
export function AfterReading({ moment, ready, end, board, next, out }: { moment: "answer" | "trip"; ready: boolean; end: RefObject<HTMLElement | null>; board: string; next: string; out?: string | null }) {
  const [open, setOpen] = useState<"card" | "limit" | null>(null);
  useEffect(() => {
    if (!ready || open || !end.current) return;
    const kind = out && mayOpen("limit") ? "limit" : mayOpen("card") ? "card" : null;
    if (!kind) return;
    let settled = false, reached = false;
    const show = () => { opened(kind); setOpen(kind); };
    const watch = new IntersectionObserver(([entry]) => { reached = entry!.isIntersecting; if (reached && settled) show(); });
    watch.observe(end.current);
    const soon = setTimeout(() => { settled = true; if (reached) show(); }, SETTLE), late = setTimeout(show, READ);
    return () => { watch.disconnect(); clearTimeout(soon); clearTimeout(late); };
  }, [ready, open, end, out]);
  const [close] = useState(() => () => setOpen(null));
  if (open === "limit") return <Limit moment="questions" wait={out ?? "tomorrow"} next={next} close={close} />;
  if (open !== "card") return null;
  return moment === "trip"
    ? <Card moment="trip" board={board} title="Keep this trip" text={`Join free and open it on any device. You also get ${member.trips} trips a day instead of ${guest.trips}.`} next={next} close={close} />
    : <Card moment="answer" board={board} title="Keep this answer" text={`Join free to open it on any device, and ask ${member.questions} questions a day instead of ${guest.questions}.`} next={next} close={close} />;
}

/** For someone who left before being asked and is back on a starting page. Rendered by the header, on every page. */
export function BackAgain() {
  const path = usePathname(), here = START.test(path), [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
    if (!here || !hasUsed() || !mayOpen("card")) return;
    const timer = setTimeout(() => { opened("card"); setOpen(true); }, 1800);
    return () => clearTimeout(timer);
  }, [here]);
  const [close] = useState(() => () => setOpen(false));
  return open && here ? <Card moment="start" board="Follow me north" title="Take the north with you" text={`Join free to keep your questions and trips on every device, and ask ${member.questions} questions a day instead of ${guest.questions}.`} next={path} close={close} /> : null;
}
