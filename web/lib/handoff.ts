// Where a question waits while the page changes to /ask.
export const HANDOFF = "north-question";

// Remembers that this browser has had an answer or a trip, so an invitation to join comes only after the app has been useful.
const USED = "north-used";
export const markUsed = () => { try { localStorage.setItem(USED, "1"); } catch { /* No invitation, then. */ } };
export const hasUsed = () => { try { return localStorage.getItem(USED) === "1"; } catch { return false; } };
