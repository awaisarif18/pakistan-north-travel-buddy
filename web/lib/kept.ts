/** Where a guest's passport waits in their browser until they join. */
export const KEPT = "north-passport";
export const isKept = () => { try { return localStorage.getItem(KEPT) !== null; } catch { return false; } };

/** What someone is making on the card page, and the name they wrote there: a guest has no other. */
export const CARD = "north-card";
export const cardName = (): string => { try { const name = JSON.parse(localStorage.getItem(CARD) ?? "{}")?.name; return typeof name === "string" ? name.trim().slice(0, 40) : ""; } catch { return ""; } };
