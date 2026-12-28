"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, ViewTransition } from "react";
import { problemFrom, Problem, run } from "@/lib/stream";
import type { Config, Turn } from "@/lib/types";
import { CitedText, Sources } from "./cited-text";
import { Feedback } from "./feedback";
import { HANDOFF, markUsed } from "@/lib/handoff";
import { keepQuestion, takeQuestion } from "@/lib/invite";
import { lookUp } from "@/lib/lookup";
import { opensAt } from "@/lib/text";
import { AfterReading, Limit } from "./invite";
import { LiveDetails, MapView } from "./live-panel";
import { PlaceBanner } from "./place-banner";
import { remove, useSaved } from "./saved";
import { Scene } from "./scene";
import { View } from "./view";
import { Arrow, DeleteButton, Notice, SignInLink, useWide, Working } from "./ui";

type Conversation = { id: string | null; turns: Turn[] };
const EMPTY: Conversation = { id: null, turns: [] };
// The place pictured on each example. The examples themselves come from the API.
const PICTURE: [RegExp, string][] = [[/khunjerab/i, "khunjerab-pass"], [/rakaposhi/i, "rakaposhi"], [/skardu/i, "skardu"], [/hunza/i, "passu"], [/kalash/i, "rumbur"], [/babusar/i, "babusar-pass"]];
const about = (turn: Turn) => turn.live?.map?.pins.find((p) => p.role === "destination")?.label;

export function AskScreen({ config, initial = EMPTY }: { config: Config; initial?: Conversation }) {
  const path = usePathname(), router = useRouter(), wide = useWide();
  const { usage, reload, viewer, canSignIn } = useSaved();
  const [conversation, setConversation] = useState(initial);
  const [pending, setPending] = useState<{ question: string; step: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null); // The answer whose map is open; the latest one by default.
  const latest = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null);
  const [stopped, setStopped] = useState<string | null>(null); // A question that met the daily limit.
  const left = usage?.chat.remaining, mayJoin = canSignIn && !viewer, next = `/ask${conversation.id ? `/${conversation.id}` : ""}`;
  const { id, turns } = conversation;

  // The first answer gives this page its own address without a reload, so the address decides what is open:
  // "New question" clears the page, and Back to a conversation loads it.
  const wanted = path.split("/")[2] ?? null;
  const current = useRef<string | null | undefined>(id); // Undefined: whatever is open must be loaded again.
  useEffect(() => {
    if (wanted === current.current) return;
    current.current = wanted;
    setProblem(null);
    setShown(null);
    setConversation({ id: wanted, turns: [] });
    if (!wanted) return;
    let stale = false, done = false;
    fetch(`/api/conversations/${wanted}`).then(async (r) => {
      if (!r.ok) throw await problemFrom(r);
      const saved = await r.json();
      if (!stale) setConversation({ id: wanted, turns: saved.turns });
      done = true;
    }).catch((e) => !stale && setProblem(e instanceof Problem ? e.message : "This conversation could not be loaded."));
    return () => { stale = true; if (!done) current.current = undefined; };
  }, [wanted]);

  const send = useCallback(async (text: string) => {
    const question = text.trim();
    if (!question || pending) return;
    if (left === 0 && mayJoin) { setDraft(question); keepQuestion(question); return setStopped(question); }
    setProblem(null);
    setPending({ question, step: "Sending your question…" });
    requestAnimationFrame(() => latest.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    const asked = current.current;
    try {
      const answer = await run<{ conversation_id: string; turn: Turn }>("/api/chat",
        { question, conversation_id: asked, request_id: crypto.randomUUID() },
        (event) => setPending({ question, step: event.data.label }));
      markUsed();
      if (current.current === asked) { // Still on the same conversation; otherwise it is in the saved list.
        current.current = answer.conversation_id;
        setConversation((c) => ({ id: answer.conversation_id, turns: [...c.turns, answer.turn] }));
        setShown(null);
        setDraft("");
        if (!asked) window.history.replaceState(null, "", `/ask/${answer.conversation_id}`);
      }
    } catch (error) {
      setDraft(question); // Keep what was typed.
      setProblem(error instanceof Problem ? error.message : "Something went wrong. Please try again.");
    } finally {
      setPending(null);
      reload();
    }
  }, [pending, reload, left, mayJoin]);

  // A question typed on another page arrives in this tab's storage and is asked once.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (new URLSearchParams(window.location.search).has("go")) { // Back from joining, with the question that had to wait.
      window.history.replaceState(null, "", window.location.pathname);
      const kept = takeQuestion();
      if (kept) return viewer ? void send(kept) : setDraft(kept);
    }
    let question: string | null = null;
    try { question = sessionStorage.getItem(HANDOFF); sessionStorage.removeItem(HANDOFF); } catch { /* No storage: the address carries it. */ }
    if (question && !wanted) void send(question);
    else { const typed = new URLSearchParams(window.location.search).get("q"); if (typed) setDraft(typed.slice(0, config.max_question_chars)); }
  }, [send, wanted, viewer, config.max_question_chars]);

  const withMap = turns.filter((t) => t.live);
  const active = withMap.find((t) => t.id === shown) ?? withMap.at(-1) ?? null;
  const fresh = !turns.length && !pending && !wanted;

  const composer = (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
      {problem && <Notice tone="error">{problem}</Notice>}
      <ViewTransition name="question" share="glide" default="none">
      <div className="flex items-end gap-2 rounded-2xl bg-white p-2 shadow-lift focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-glow">
        <label className="flex-1"><span className="sr-only">Your question</span>
          <textarea rows={1} value={draft} maxLength={config.max_question_chars} disabled={!!pending} placeholder={turns.length ? "Ask a follow-up" : "Ask about a place, road or trek"}
            className="block max-h-40 min-h-12 w-full resize-none rounded-lg px-3 py-2.5 text-lg text-ink outline-none [field-sizing:content] placeholder:text-muted" onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
        </label>
        <button className="solid-button px-6 text-lg" disabled={!!pending || !draft.trim()}>Ask</button>
      </div>
      </ViewTransition>
      <div className={`flex items-baseline justify-between gap-4 px-2 text-[0.92rem] leading-snug ${fresh ? "text-white" : "text-muted"}`}>
        <p>{left === 0 && canSignIn && !viewer ? <>No questions left today. <SignInLink className="link">Sign up to ask more</SignInLink>, or come back {opensAt(usage!.chat.next_at)}.</> : left === 0 ? `No questions left today. You can ask again ${opensAt(usage!.chat.next_at)}.` : left === undefined ? "" : `${left} ${left === 1 ? "question" : "questions"} left today. `}{left !== 0 && "Check road and weather locally before you go."}</p>
        {id && !pending && <DeleteButton label="Delete this conversation" className="shrink-0 underline underline-offset-4 hover:text-ink"
          onDelete={async () => { if (await remove(`conversations/${id}`)) { reload(); router.push("/ask"); } else setProblem("It could not be deleted. Please try again."); }} />}
      </div>
    </form>
  );

  const limit = stopped !== null && <Limit moment="questions" kept={stopped} wait={opensAt(usage!.chat.next_at)} next={`${next}?go=1`} close={() => setStopped(null)} />;
  if (fresh)
    return (
      <div data-sky className="relative isolate min-h-dvh overflow-hidden bg-[#fbcb98]">
        <View slug="fairy-meadows" peaks={lookUp("Fairy Meadows")?.drawn?.peaks} sky="dusk" eager focus={0.6} className="peak-quiet absolute! inset-0 -z-10 h-full" />
        <div className="mx-auto flex min-h-dvh max-w-[80rem] flex-col px-5 pb-8 pt-[clamp(6rem,15svh,10rem)] sm:px-8">
          <h1 className="display arrive max-w-[12ch] text-[clamp(2.7rem,7.4vw,5.6rem)] text-white">Which way north?</h1>
          <div className="arrive mt-8 max-w-[44rem] [animation-delay:90ms]">{composer}</div>
          <div className="arrive mt-auto pt-14 [animation-delay:180ms]">
            <h2 className="text-lg font-bold text-white [text-shadow:0_1px_12px_rgb(12_26_51/0.7)]">Or start with one of these</h2>
            <ul className="-mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-6 lg:px-0">
              {config.examples.map((e) => (
                <li key={e.label} className="w-44 shrink-0 snap-start lg:w-auto">
                  <button type="button" onClick={() => send(e.question)} title={e.question} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white text-left shadow-lift">
                    <Scene slug={PICTURE.find(([about]) => about.test(e.label))?.[1] ?? "gilgit"} small className="h-24 w-full shrink-0" />
                    <span className="block px-4 py-3 font-bold leading-snug group-hover:underline">{e.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {limit}
      </div>
    );

  return (
    <div className="mx-auto max-w-[100rem] min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,44%)]">
      <div className="flex min-h-[calc(100dvh-4rem)] flex-col">
        <div className="mx-auto w-full max-w-[46rem] flex-1 px-5 pb-8 pt-9 sm:px-8">
          <h1 className="sr-only">Your conversation</h1>
          {turns.map((turn, i) => (
            <article key={turn.id} ref={i === turns.length - 1 && !pending ? latest : undefined} className="scroll-mt-6 pb-12 [&+&]:pt-4">
              <h2 className="display mb-6 text-[clamp(1.6rem,3vw,2.2rem)] leading-[1.08]!">{turn.question}</h2>
              <div className="mb-6 empty:hidden"><PlaceBanner name={about(turn)} /></div>
              <div className="text-[1.1rem]"><CitedText text={turn.answer.text} citations={turn.answer.citations} sourcesId={`s-${turn.id}`} /></div>
              {turn.answer.notes.map((n) => <p key={n} className="mt-3 text-[0.97rem] text-muted">{n}</p>)}
              {turn.live && wide === false && (
                <div className="mt-6 space-y-4">
                  {turn.live.map && (active?.id === turn.id
                    ? <MapView inline data={turn.live.map} className="h-80 overflow-hidden rounded-2xl" />
                    : <button type="button" className="quiet-button" onClick={() => setShown(turn.id)}>Show the map</button>)}
                  <LiveDetails live={turn.live} />
                </div>
              )}
              {turn.live && wide && active?.id !== turn.id && <button type="button" className="quiet-button mt-5" onClick={() => setShown(turn.id)}>Show this on the map</button>}
              <div className="mt-7 space-y-5">
                <Sources id={`s-${turn.id}`} citations={turn.answer.citations} passages={turn.passages} />
                <Feedback turn={turn} />
              </div>
              {i === turns.length - 1 && !pending && turn.follow_ups.length > 0 && (
                <div className="mt-9">
                  <h3 className="font-bold">Ask next</h3>
                  <ul className="mt-2.5 space-y-2">
                    {turn.follow_ups.map((q) => (
                      <li key={q}><button type="button" onClick={() => send(q)} className="group flex w-full items-center gap-3 rounded-xl bg-ice px-4 py-3 text-left font-semibold hover:bg-glow-soft"><span className="flex-1">{q}</span><Arrow className="size-5 shrink-0 text-ember transition-transform group-hover:translate-x-1" /></button></li>
                    ))}
                  </ul>
                </div>
              )}
              {i === turns.length - 1 && <div ref={end} />}
            </article>
          ))}
          {pending && (
            <div ref={latest} className="min-h-[55dvh] scroll-mt-6">
              <h2 className="display mb-5 text-[clamp(1.6rem,3vw,2.2rem)] leading-[1.08]!">{pending.question}</h2>
              <Working label={pending.step} />
            </div>
          )}
          {problem && !turns.length && !pending && <p className="text-lg text-muted">Nothing to show here yet.</p>}
        </div>
        <div className="sticky bottom-0 z-10 bg-linear-to-t from-paper from-70% to-transparent px-5 pb-4 pt-8 sm:px-8"><div className="mx-auto max-w-[42rem]">{composer}</div></div>
      </div>
      {wide && (
        <aside aria-label="Map and conditions" className="sticky top-0 h-dvh p-4 pl-0">
          <div className="card flex h-full flex-col overflow-hidden">
            <MapView data={active?.live?.map ?? null} className={active?.live ? "h-[54%] shrink-0" : "flex-1"} />
            {active?.live && <div key={active.id} className="arrive flex-1 overflow-y-auto p-6"><LiveDetails live={active.live} /></div>}
          </div>
        </aside>
      )}
      {limit || (mayJoin && <AfterReading key={id} moment="answer" ready={!!turns.length && !pending && !draft} end={end} board="Follow me north" next={next} out={left === 0 ? opensAt(usage!.chat.next_at) : null} />)}
    </div>
  );
}
