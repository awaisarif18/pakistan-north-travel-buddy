// Shapes returned by the API (api/views.py). Texts are Markdown with citations as [^1] into `citations`.
export type Passage = { id: string; rank: number; label: string; cited: boolean; number: number | null; text: string };
export type Pin = { lon: number; lat: number; role: "origin" | "destination" | "roadhead" | "other" | "day"; label: string; number?: string };
export type Path = [number, number][];
export type MapData = {
  pins: Pin[];
  stops: { lon: number; lat: number; kind: string; label: string }[];
  route?: Path;
  shortcut?: Path;
  offroad?: { path: Path; mapped: boolean };
};
export type Weather =
  | { kind: "normals"; place: string; month: string; max: number; min: number; years: string }
  | {
      kind: "forecast"; place: string; time: string; sunrise: string; sunset: string;
      current: { temp: number; feels: number; wind: number | null; text: string; icon: string };
      days: { date: string; weekday: string; icon: string; max: number | null; min: number | null; rain_chance: number | null }[];
    };
export type Listing = { name: string; kind: string; km?: number; address?: string; url: string };
export type Live = {
  facts: { icon: string; text: string }[];
  notes: { tone: "caption" | "info" | "warning"; text: string }[];
  map: MapData | null;
  weather: Weather | null;
  listings: { route: Listing[]; destination: Listing[] };
  directions: { label: string; url: string } | null;
  credits: { geoapify: boolean; open_meteo: boolean };
};
export type Turn = {
  id: string; created_at: string; question: string;
  answer: { text: string; answerable: boolean; notes: string[]; citations: string[] };
  passages: Passage[]; live: Live | null; follow_ups: string[];
  feedback: { rating: "up" | "down"; reason: string } | null;
};
export type Preferences = {
  departure: string; destination: string; days: number; transport: string; budget: string; month: string; interests: string[];
};
export type Trip = {
  id: string; created_at: string; status: "complete" | "partial" | "unsupported"; preferences: Preferences; start_date: string | null;
  header: { badge: string; tone: "ok" | "warn" | "bad"; stats: string[]; metrics: { label: string; value: string }[] };
  overview: string;
  profile: { stops: { label: string; place: string; metres: number }[]; passes: { name: string; metres: number }[] } | null;
  days: { day: number; title: string; text: string; icon: string; kind: string; place: string | null; chips: string[] }[];
  options: { title: string; text: string }[]; transport_alternatives: string; guidance: { topic: string; text: string }[];
  limitations: string[]; checklist: string[]; suggestions: { label: string; changes: Partial<Preferences> }[];
  live: Live | null; route_url: string | null; notes: string[]; exports: ("md" | "html" | "ics")[];
  citations: string[]; passages: Passage[];
};
export type Config = {
  examples: { label: string; question: string }[]; max_question_chars: number;
  trip: { places: string[]; transport: string[]; budgets: string[]; months: string[]; interests: string[]; max_days: number };
  notices: { travel: string; alpha: string };
};
type Allowance = { limit: number; remaining: number; next_at: string | null };
export type Usage = { window_seconds: number; chat: Allowance; trip_plan: Allowance };
export type ConversationItem = { id: string; title: string; updated_at: string };
export type TripItem = { id: string; status: Trip["status"]; preferences: Preferences; start_date: string | null; created_at: string };
