// The crew truck: what its page knows, and the words that follow from it. Nothing here says whose accounts sit in it.
import { MONTHS } from "./season.ts";
import { spotOf, spots, type Spot } from "./passport.ts";

export const SEATS = 6, NAME_ROOM = 28;
export type Seat = { seat: number; name: string; person: number; /** A mark of their photo, when they chose one. */ face: string | null };
export type Crew = { id: string; name: string; place: string; when: string | null; night: boolean; owner: boolean; mine: number | null; /** Places the crew knows between them. */ painted: number; seats: Seat[] };
export type CrewItem = { id: string; name: string; place: string; when: string | null; owner: boolean; seats: number };
export const isCrewId = (id: string) => /^[A-Za-z0-9_-]{12}$/.test(id);

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
/** "Four friends, one truck". Alone is not a crew yet. */
export const friends = (n: number) => (n < 2 ? "Six seats, one truck" : `${COUNT[n]} friends, one truck`);
/** "Hunza Valley, June 2026". */
export const tripOf = (spot: Spot, when: string | null) => [spot.short, when && (when.length > 4 ? `${MONTHS[Number(when.slice(5)) - 1]} ${when.slice(0, 4)}` : when)].filter(Boolean).join(", ");
export const plateOf = (spot: Spot, when: string | null) => [spot.code, when?.slice(0, 4)].filter(Boolean).join(" · ");
/** The line under the name on the board: always something true about this crew or this place. */
export const underOf = (crew: Pick<Crew, "painted" | "place">) => { const spot = spotOf(crew.place)!; return crew.painted > 1 ? `Between us, ${crew.painted} of ${spots.length} places painted` : spot.height ? `${spot.name}, ${spot.height.toLocaleString("en")} m` : spot.line; };
export const faceOf = (crew: string, seat: Seat) => (seat.face ? `/api/crews/${crew}/faces/${seat.seat}?v=${seat.face}` : null);
/** What goes with the link into a chat. */
export const invitation = (crew: Crew) => { const left = SEATS - crew.seats.length; return left ? `${crew.name}: ${left} ${left === 1 ? "seat" : "seats"} left on our truck. Take yours!` : `${crew.name}: our truck is full. Have a look!`; };
