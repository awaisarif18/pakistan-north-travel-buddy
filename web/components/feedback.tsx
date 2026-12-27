"use client";
import { useState } from "react";
import type { Turn } from "@/lib/types";

const REASONS = { incorrect: "Wrong or not in the guide", missing: "Missing information", irrelevant: "Didn’t answer my question", citations: "Sources don’t match", other: "Other" };

export function Feedback({ turn }: { turn: Turn }) {
  const [value, setValue] = useState<{ rating: string; reason: string }>(turn.feedback ?? { rating: "", reason: "" });
  const [failed, setFailed] = useState(false);
  const send = async (rating: string, reason = "") => {
    const before = value;
    setValue({ rating, reason });
    const ok = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turn_id: turn.id, rating, reason }) }).then((r) => r.ok, () => false);
    setFailed(!ok);
    if (!ok) setValue(before);
  };
  const vote = (rating: "up" | "down", label: string) => (
    <button type="button" aria-pressed={value.rating === rating} onClick={() => send(value.rating === rating ? "" : rating)}
      className={`rounded-md border-[1.5px] px-3 pb-0.5 pt-1.5 text-[0.95rem] font-semibold ${value.rating === rating ? "border-sign bg-sign text-white" : "border-line bg-white hover:border-sign"}`}>{label}</button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="pt-1 text-[0.97rem] text-muted">Was this right?</span>
      {vote("up", "Yes")}{vote("down", "No")}
      {value.rating === "down" && (
        <label className="flex items-center gap-2 text-[0.95rem]"><span className="sr-only">What went wrong?</span>
          <select className="field min-h-0 w-auto py-1 pr-7" value={value.reason} onChange={(e) => send("down", e.target.value)}>
            <option value="">What went wrong?</option>
            {Object.entries(REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
      )}
      {failed && <span role="alert" className="text-[0.95rem] text-route">Couldn’t save that. Try again.</span>}
    </div>
  );
}
