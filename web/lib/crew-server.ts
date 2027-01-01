// Server only. A crew truck as whoever asks may see it: a member with their own seat marked, and anyone else with the address.
import { cache } from "react";
import { getViewer } from "./auth";
import { isCrewId, type Crew } from "./crew";
import { apiRequest } from "./upstream";

export const askCrew = async (id: string) => { const viewer = await getViewer(); return apiRequest(`crews/${id}`, viewer ? `user:${viewer.id}` : "guest:public"); };
export const crewOf = cache(async (id: string): Promise<Crew | null> => {
  if (!isCrewId(id)) return null;
  const answer = await askCrew(id);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`API answered ${answer.status}`);
  return answer.json() as Promise<Crew>;
});
