// Server only. Accounts through Google, or email and password, stored in the API's Postgres database (api/migrations/002_accounts.sql).
// Without the Google and database settings the site runs for guests only.
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { headers } from "next/headers";
import { cache } from "react";
import { Pool } from "pg";
import { canMail, mail } from "./mail";
import { apiRequest } from "./upstream";

const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;

function create() {
  const noTokens = async (account: object) => ({ data: { ...account, accessToken: null, refreshToken: null, idToken: null } });
  const pool = new Pool({ connectionString: DATABASE_URL, max: 4 });
  /** A registration nobody confirmed has never been signed in to, so nothing is lost with it. It must not stand in the owner's way. */
  const dropUnconfirmed = (email: string) => pool.query(`DELETE FROM auth_users WHERE NOT "emailVerified" AND (email = $1 OR "createdAt" < now() - interval '7 days')`, [email.toLowerCase()]);
  /** One more confirmed sign-up today, for the owner's numbers: a count, not who. Never a reason for a sign-up to fail. */
  const countSignUp = async (method: "google" | "email") => {
    await pool.query(`INSERT INTO signups (day, method, people) VALUES ((now() AT TIME ZONE 'Asia/Karachi')::date, $1, 1)
      ON CONFLICT (day, method) DO UPDATE SET people = signups.people + 1`, [method]).catch((error) => console.error("A sign-up was not counted:", error.message));
  };
  return betterAuth({
    appName: "North Tours",
    baseURL: BETTER_AUTH_URL,
    secret: BETTER_AUTH_SECRET,
    database: pool,
    telemetry: { enabled: false },
    advanced: { cookiePrefix: "north" },
    // Per internet address, which many phones on one mobile network share.
    rateLimit: { customRules: {
      "/sign-in/social": { window: 10, max: 20 }, "/sign-in/email": { window: 60, max: 15 }, "/sign-up/email": { window: 60, max: 8 },
      "/request-password-reset": { window: 60, max: 5 }, "/send-verification-email": { window: 60, max: 5 },
    } },
    emailAndPassword: {
      enabled: canMail,
      requireEmailVerification: true, // Also makes the answer the same whether or not an address is registered.
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => mail(user.email, {
        subject: "Choose a new password", lines: ["Someone, hopefully you, asked for a new password for your North Tours account."], button: "Choose a new password", url,
        foot: "The link works for one hour. If you didn’t ask, ignore this email: your password stays as it is.",
      }),
      // The link in the email proves the address, just as the confirmation does.
      onPasswordReset: async ({ user }) => {
        const { rowCount } = await pool.query(`UPDATE auth_users SET "emailVerified" = true WHERE id = $1 AND NOT "emailVerified"`, [user.id]);
        if (rowCount) await countSignUp("email");
      },
      onExistingUserSignUp: ({ user }) => mail(user.email, {
        subject: "You already have an account", lines: ["Someone, hopefully you, tried to sign up to North Tours with this address. You already have an account, so nothing was changed.", "Sign in with Google or your password. If you don’t have a password yet, or forgot it, you can choose one from the sign-in page."],
        button: "Sign in", url: `${BETTER_AUTH_URL}/signin`, foot: "If this wasn’t you, ignore this email. Your account is safe.",
      }),
    },
    emailVerification: {
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      afterEmailVerification: () => countSignUp("email"),
      expiresIn: 24 * 3600,
      sendVerificationEmail: ({ user, url }) => mail(user.email, {
        subject: "Confirm your email address", lines: ["Confirm this address to finish creating your North Tours account."], button: "Confirm my address", url,
        foot: "The link works for one day. If you didn’t sign up, do not click it: without it, no account is created for you.",
      }),
    },
    hooks: { before: createAuthMiddleware(async (ctx) => { if (ctx.path === "/sign-up/email" && typeof ctx.body?.email === "string") await dropUnconfirmed(ctx.body.email); }) },
    socialProviders: {
      google: { clientId: GOOGLE_CLIENT_ID!, clientSecret: GOOGLE_CLIENT_SECRET!, prompt: "select_account", 
        // Google has confirmed who owns the address.
        mapProfileToUser: async (profile) => { if (profile.email_verified) await dropUnconfirmed(profile.email); return { image: undefined }; } },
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
      user: { create: { after: async (user) => { if (user.emailVerified) await countSignUp("google"); } } }, // An email sign-up counts once it is confirmed.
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
