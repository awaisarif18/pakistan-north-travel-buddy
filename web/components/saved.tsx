"use client";
// Who is here, their saved questions and trips, and what is left of this hour, shared by the rail and both screens.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ConversationItem, TripItem, Usage } from "@/lib/types";

type Lists = { conversations: ConversationItem[] | null; trips: TripItem[] | null; usage: Usage | null };
type Visitor = { viewer: { name: string } | null; canSignIn: boolean };
type State = Lists & Visitor & { reload: () => void };
const Context = createContext<State>({ conversations: null, trips: null, usage: null, viewer: null, canSignIn: false, reload: () => {} });
export const useSaved = () => useContext(Context);

const get = (path: string) => fetch(`/api/${path}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(path))));

export function Saved({ children, viewer, canSignIn }: Visitor & { children: React.ReactNode }) {
  const [state, setState] = useState<Lists>({ conversations: null, trips: null, usage: null });
  const reload = useCallback(() => {
    Promise.all([get("conversations"), get("trips"), get("usage")])
      .then(([c, t, usage]) => setState({ conversations: c.conversations, trips: t.trips, usage }))
      .catch(() => {}); // The lists are a convenience; the screens show their own errors.
  }, []);
  useEffect(reload, [reload]);
  return <Context value={{ ...state, viewer, canSignIn, reload }}>{children}</Context>;
}

export async function remove(path: string): Promise<boolean> {
  return fetch(`/api/${path}`, { method: "DELETE" }).then((r) => r.ok || r.status === 404, () => false);
}
