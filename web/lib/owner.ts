// Server only. Who may see the site's numbers: the confirmed addresses in OWNER_EMAILS, separated by commas.
import type { Viewer } from "./auth";

const owners = (process.env.OWNER_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
export const isOwner = (viewer: Viewer | null) => !!viewer && owners.includes(viewer.email.toLowerCase());
