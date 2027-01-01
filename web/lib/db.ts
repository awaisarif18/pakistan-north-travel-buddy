// Server only. The website's own connection to the API's database: accounts, and the counts it keeps for the owner.
import { Pool } from "pg";
import type { Moment, PassportEvent, Step } from "./invite";

export const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, max: 4 }) : null;
const TODAY = "(now() AT TIME ZONE 'Asia/Karachi')::date";

/** One more confirmed sign-up today, for the owner's numbers: a count, not who. Never a reason for a sign-up to fail. */
export const countSignUp = async (method: "google" | "email") => {
  await pool?.query(`INSERT INTO signups (day, method, people) VALUES (${TODAY}, $1, 1)
    ON CONFLICT (day, method) DO UPDATE SET people = signups.people + 1`, [method]).catch((error) => console.error("A sign-up was not counted:", error.message));
};

/** An invitation to join was shown, clicked, or led to an account. */
export const countInvite = async (moment: Moment, step: Step | "joined") => {
  await pool?.query(`INSERT INTO invites (day, moment, step, times) VALUES (${TODAY}, $1, $2, 1)
    ON CONFLICT (day, moment, step) DO UPDATE SET times = invites.times + 1`, [moment, step]).catch((error) => console.error("An invitation was not counted:", error.message));
};

/** A passport was started, or a picture of it shared or saved. */
export const countPassport = async (event: PassportEvent) => {
  await pool?.query(`INSERT INTO passport_counts (day, event, times) VALUES (${TODAY}, $1, 1)
    ON CONFLICT (day, event) DO UPDATE SET times = passport_counts.times + 1`, [event]).catch((error) => console.error("A passport event was not counted:", error.message));
};
