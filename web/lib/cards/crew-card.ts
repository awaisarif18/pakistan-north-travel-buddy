"use client";
import truck from "@/content/truck.json";
import { faceOf, friends, plateOf, tripOf, underOf, type Crew } from "../crew";
import { load, personOf } from "../north-map";
import { spotOf } from "../passport";
import { sheet, type Size } from "./kit";
import { artOf, paintTruck } from "./truck-card";

const art = truck as Record<string, string>, SPARE = ["ratti-gali", "attabad", "passu", "fairy-meadows", "deosai", "mahodand"];
/** The finished crew truck. A group photo fills the big window if someone adds one; it is only drawn here, in their own browser. */
export async function crewCard({ crew, photo, y, urdu }: { crew: Crew; photo: HTMLCanvasElement | null; y: number; urdu: string }, size: Size) {
  const spot = spotOf(crew.place)!, [c, g] = sheet(size);
  const windows = await Promise.all(SPARE.map(async (spare, i) => { // An empty window keeps the painting that trucks have there.
    const seat = crew.seats.find((s) => s.seat === i + 1), photo_ = seat && faceOf(crew.id, seat);
    return { name: seat?.name.split(" ")[0] ?? "", image: seat ? await (photo_ ? load(photo_).catch(() => load(personOf(seat.person))) : load(personOf(seat.person))) : await load(art[`art-${spare}-small`]!) };
  }));
  const paint = await paintTruck({ windows, board: crew.name, boardSize: [66, 545], under: underOf(crew), plate: plateOf(spot, crew.when), small: friends(crew.seats.length), large: tripOf(spot, crew.when), night: crew.night, urdu },
    photo ? { kind: "photo", image: photo, x: 0.5, y, zoom: 1 } : { kind: "place", src: artOf(spot.slug) }, size);
  paint(g);
  return c;
}
