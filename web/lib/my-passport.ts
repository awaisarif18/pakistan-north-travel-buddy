// Server only. The passport of whoever is here: null for a guest, whose places are in their own browser.
import { callApi } from "./api";
import { auth, getViewer } from "./auth";
import type { Passport } from "./passport";

export async function myPassport() {
  const viewer = await getViewer(), canSignIn = auth !== null;
  if (!viewer) return { mine: null, name: null, canSignIn };
  const response = await callApi("passport");
  if (!response.ok) throw new Error(`API answered ${response.status}`);
  return { mine: (await response.json()) as Passport, name: viewer.name, canSignIn };
}
