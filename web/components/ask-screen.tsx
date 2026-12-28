"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { problemFrom, Problem, run } from "@/lib/stream";
import type { Config, Turn } from "@/lib/types";
import { CitedText, Sources } from "./cited-text";
import { Feedback } from "./feedback";
import { LiveDetails, MapView } from "./live-panel";
import { remove, useSaved } from "./saved";
import { Arrow, DeleteButton, Notice, SignInLink, useWide, Working } from "./ui";

type Conversation = { id: string | null; turns: Turn[] };
const EMPTY: Conversation = { id: null, turns: [] };

export function AskScreen({ config, initial = EMPTY }: { config: Config; initial?: Conversation }) {
  const path = usePathname(), router = useRouter(), wide = useWide();
  const { usage, reload, viewer, canSignIn } = useSaved();
  const [conversation, setConversation] = useState(initial);
  const [pending, setPending] = useState<{ question: string; step: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null); // The answer whose map is open; the latest one by default.
  const latest = useRef<HTMLDivElement>(null);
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
    setProblem(null);
    setPending({ question, step: "Sending your question…" });
    requestAnimationFrame(() => latest.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    const asked = current.current;
    try {
      const answer = await run<{ conversation_id: string; turn: Turn }>("/api/chat",
        { question, conversation_id: asked, request_id: crypto.randomUUID() },
        (event) => setPending({ question, step: event.data.label }));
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
  }, [pending, reload]);

  const withMap = turns.filter((t) => t.live);
  const active = withMap.find((t) => t.id === shown) ?? withMap.at(-1) ?? null;
  const left = usage?.chat.remaining, fresh = !turns.length && !pending && !wanted;

  return (
    <div className="min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
      <div className="flex min-h-[calc(100dvh-4rem)] flex-col lg:min-h-dvh">
        <div className="mx-auto w-full max-w-[46rem] flex-1 px-4 pb-8 pt-7 sm:px-7">
          {fresh && (
            <>
              <h1 className="arrive max-w-[14ch] text-[clamp(2.4rem,6vw,3.6rem)] font-black leading-[0.98] tracking-[-0.02em]">Which way north?</h1>
              <p className="arrive mt-4 max-w-[34em] text-lg text-muted [animation-delay:60ms]">Ask about roads, seasons, treks and stays in Pakistan’s north. Every answer shows its sources.</p>
              <div className="board arrive mt-8 [animation-delay:140ms]">
                <ul className="divide-y divide-white/30">
                  {config.examples.map((e) => (
                    <li key={e.label}>
                      <button type="button" onClick={() => send(e.question)} className="group flex w-full items-center gap-4 px-5 pb-2.5 pt-3.5 text-left text-xl font-bold leading-tight hover:bg-white/10 sm:text-2xl">
                        <span className="flex-1">{e.label}</span><Arrow className="mb-1 size-7 shrink-0 transition-transform group-hover:translate-x-1" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
          {!fresh && <h1 className="sr-only">Your conversation</h1>}
          {turns.map((turn, i) => (
            <article key={turn.id} ref={i === turns.length - 1 && !pending ? latest : undefined} className="scroll-mt-20 border-line pb-9 [&+&]:border-t-2 [&+&]:pt-8 lg:scroll-mt-6">
              <h2 className="mb-4 text-[1.65rem] font-extrabold tracking-[-0.01em]">{turn.question}</h2>
              <CitedText text={turn.answer.text} citations={turn.answer.citations} sourcesId={`s-${turn.id}`} />
              {turn.answer.notes.map((n) => <p key={n} className="mt-3 text-[0.97rem] text-muted">{n}</p>)}
              {turn.live && wide === false && (
                <div className="mt-6 space-y-4">
                  {turn.live.map && (active?.id === turn.id
                    ? <MapView inline data={turn.live.map} className="h-80 overflow-hidden rounded-xl" />
                    : <button type="button" className="quiet-button" onClick={() => setShown(turn.id)}>Show the map</button>)}
                  <LiveDetails live={turn.live} />
                </div>
              )}
              {turn.live && wide && active?.id !== turn.id && <button type="button" className="quiet-button mt-5" onClick={() => setShown(turn.id)}>Show this on the map</button>}
              <div className="mt-6 space-y-5">
                <Sources id={`s-${turn.id}`} citations={turn.answer.citations} passages={turn.passages} />
                <Feedback turn={turn} />
              </div>
              {i === turns.length - 1 && !pending && turn.follow_ups.length > 0 && (
                <ul className="mt-7 border-t border-line">
                  {turn.follow_ups.map((q) => (
                    <li key={q} className="border-b border-line">
                      <button type="button" onClick={() => send(q)} className="group flex w-full items-center gap-3 pb-2 pt-3 text-left font-semibold hover:text-sign"><span className="flex-1">{q}</span><Arrow className="mb-0.5 size-5 text-sign transition-transform group-hover:translate-x-1" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
          {pending && (
            <div ref={latest} className="min-h-[50dvh] scroll-mt-20 border-line [article+&]:border-t-2 [article+&]:pt-8 lg:scroll-mt-6">
              <h2 className="mb-3 text-[1.65rem] font-extrabold tracking-[-0.01em]">{pending.question}</h2>
              <Working label={pending.step} />
            </div>
          )}
        </div>
        <form className="sticky bottom-0 border-t border-line bg-ground/95 px-4 pb-3 pt-3 backdrop-blur sm:px-7" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <div className="mx-auto max-w-[42.5rem] space-y-2">
            {problem && <Notice tone="error">{problem}</Notice>}
            <div className="flex items-end gap-2">
              <label className="flex-1"><span className="sr-only">Your question</span>
                <textarea rows={1} value={draft} maxLength={config.max_question_chars} disabled={!!pending} placeholder={turns.length ? "Ask a follow-up" : "Ask about a place, road or trek"}
                  className="field block max-h-40 resize-none [field-sizing:content]" onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
              </label>
              <button className="solid-button min-h-[2.9rem]" disabled={!!pending || !draft.trim()}>Ask</button>
            </div>
            <div className="flex items-baseline justify-between gap-4 text-[0.9rem] leading-snug text-muted">
              <p>{left === 0 && canSignIn && !viewer ? <>No questions left this hour. <SignInLink className="font-bold text-ink underline underline-offset-4">Sign in to ask more</SignInLink>, or wait a little.</> : left === 0 ? "No questions left this hour. More open up as the hour passes." : left === undefined ? "" : `${left} ${left === 1 ? "question" : "questions"} left this hour. `}{left !== 0 && "Check road and weather locally before you go."}</p>
              {id && !pending && <DeleteButton label="Delete this conversation" className="shrink-0 underline underline-offset-4 hover:text-ink"
                onDelete={async () => { if (await remove(`conversations/${id}`)) { reload(); router.push("/ask"); } else setProblem("It could not be deleted. Please try again."); }} />}
            </div>
          </div>
        </form>
      </div>
      {wide && (
        <aside aria-label="Map and conditions" className="sticky top-0 flex h-dvh flex-col border-l border-line bg-sheet">
          <MapView data={active?.live?.map ?? null} className={active?.live ? "h-[52%] shrink-0" : "flex-1"} />
          {active?.live && <div key={active.id} className="flex-1 overflow-y-auto p-6"><LiveDetails live={active.live} /></div>}
        </aside>
      )}
    </div>
  );
}
