/** Where a guest's passport waits in their browser until they join. */
export const KEPT = "north-passport";
export const isKept = () => { try { return localStorage.getItem(KEPT) !== null; } catch { return false; } };
