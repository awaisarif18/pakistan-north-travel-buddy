"use client";
import { useState } from "react";
import Markdown from "react-markdown";
import { citationLinks } from "@/lib/text";
import type { Passage } from "@/lib/types";

/** Guide text whose [^1] marks open the matching source below it. The model's own links are never clickable. */
export function CitedText({ text, citations, sourcesId }: { text: string; citations: string[]; sourcesId: string }) {
  const show = (n: number) => {
    const item = document.getElementById(`${sourcesId}-${n}`);
    if (item instanceof HTMLDetailsElement) item.open = true;
    item?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    item?.querySelector("summary")?.focus({ preventScroll: true });
  };
  return (
    <div className="prose-guide">
      <Markdown disallowedElements={["img"]} components={{
        a: ({ href, children }) => {
          const n = Number(/^#cite-(\d+)$/.exec(href ?? "")?.[1]);
          if (!n) return <>{children}</>;
          return (
            <button type="button" onClick={() => show(n)} title={citations[n - 1]} aria-label={`Source ${n}: ${citations[n - 1]}`}
              className="mx-0.5 inline-grid h-[1.35em] min-w-[1.35em] -translate-y-[0.12em] place-items-center rounded-full bg-glow-soft px-[0.35em] align-middle text-[0.76em] font-bold leading-none text-ember hover:bg-glow hover:text-night-deep">{children}</button>
          );
        },
      }}>{citationLinks(text)}</Markdown>
    </div>
  );
}

export function Sources({ id, citations, passages }: { id: string; citations: string[]; passages: Passage[] }) {
  const [rest, setRest] = useState(false);
  const uncited = passages.filter((p) => !p.number);
  const passage = (p: Passage) => <blockquote key={p.id} className="mt-2 whitespace-pre-line rounded-xl bg-ice px-4 py-3 text-[0.97rem] leading-relaxed text-muted">{p.text}</blockquote>;
  if (!citations.length && !passages.length) return null;
  return (
    <section aria-label="Sources" className="border-t border-line pt-3">
      <h3 className="font-bold">Sources</h3>
      <ol className="mt-1">
        {citations.map((label, i) => {
          const own = passages.filter((p) => p.number === i + 1);
          return (
            <li key={label}>
              <details id={`${id}-${i + 1}`} className="py-1">
                <summary className="inline-flex items-baseline gap-2.5 rounded hover:text-ember">
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-glow-soft px-1.5 text-[0.82rem] font-bold leading-none text-ember">{i + 1}</span>
                  <span className="underline decoration-line underline-offset-4">{label.replace("Live · ", "Live: ").replace("Field notes · ", "Field notes: ")}</span>
                </summary>
                {own.length ? own.map(passage) : <p className="mt-2 text-[0.97rem] text-muted">From live map or weather data, shown with this answer.</p>}
              </details>
            </li>
          );
        })}
      </ol>
      {uncited.length > 0 && (
        <button type="button" aria-expanded={rest} className="mt-1 text-[0.97rem] text-muted underline underline-offset-4 hover:text-ink" onClick={() => setRest(!rest)}>
          {rest ? "Hide" : "Show"} {uncited.length} more {uncited.length === 1 ? "passage" : "passages"} read but not cited
        </button>
      )}
      {rest && uncited.map((p) => <div key={p.id} className="mt-3"><p className="font-semibold">{p.label}</p>{passage(p)}</div>)}
    </section>
  );
}
