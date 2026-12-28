// Server only. Accounts through Google, stored in the API's Postgres database (api/migrations/002_accounts.sql).
// Without the Google and database settings the site runs for guests only.
import { betterAuth } from "better-auth";
import { headers } from "next/headers";
import { cache } from "react";
import { Pool } from "pg";
import { apiRequest } from "./upstream";

const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;

function create() {
  const noTokens = async (account: object) => ({ data: { ...account, accessToken: null, refreshToken: null, idToken: null } });
  return betterAuth({
    appName: "North Tours",
    baseURL: BETTER_AUTH_URL,
    secret: BETTER_AUTH_SECRET,
    database: new Pool({ connectionString: DATABASE_URL, max: 4 }),
    telemetry: { enabled: false },
    advanced: { cookiePrefix: "north" },
    // Per internet address, which many phones on one mobile network share.
    rateLimit: { customRules: { "/sign-in/social": { window: 10, max: 20 } } },
    socialProviders: {
      google: { clientId: GOOGLE_CLIENT_ID!, clientSecret: GOOGLE_CLIENT_SECRET!, prompt: "select_account", mapProfileToUser: () => ({ image: undefined }) },
    },
    user: {
      modelName: "auth_users",
      deleteUser: {
        enabled: true,
        // The account goes only after its conversations and trips are gone.
        beforeDelete: async (user) => {
          const response = await apiRequest("me", `user:${user.id}`, { method: "DELETE" });
          if (!response.ok) throw new Error("The saved questions and trips could not be deleted.");
        },
      },
    },
    session: { modelName: "auth_sessions", expiresIn: 30 * 24 * 3600, freshAge: 0 },
    account: { modelName: "auth_accounts" },
    verification: { modelName: "auth_verifications" },
    // We only need to know who someone is, so Google's tokens, addresses and browser details are never stored.
    databaseHooks: {
      account: { create: { before: noTokens }, update: { before: noTokens } },
      session: { create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) } },
    },
  });
}

export const auth = DATABASE_URL && BETTER_AUTH_SECRET && BETTER_AUTH_URL && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET ? create() : null;

export type Viewer = { id: string; name: string; email: string };

/** Who is signed in, looked up once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const request = await headers(); // Always first: it keeps pages from being frozen by a build that has no sign-in settings.
  const session = await auth?.api.getSession({ headers: request });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
});
