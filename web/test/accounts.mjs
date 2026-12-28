// The whole sign-in flow against a production build, the real API and Postgres; only Google itself is a stand-in.
//   npm run build && npm run test:accounts     (API and database running, web/.env.local filled in)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const PORT = 3102, SITE = `http://localhost:${PORT}`;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const count = async (table, where, ...values) => Number((await db.query(`SELECT count(*) FROM ${table} WHERE ${where}`, values)).rows[0].count);
const people = [];

/** A browser: keeps cookies, does not follow redirects. */
class Browser {
  cookies = new Map();
  address = `198.51.100.${++Browser.count}`;
  static count = 0;
  async go(path, { method = "GET", body, headers = {} } = {}) {
    const response = await fetch(new URL(path, SITE), {
      method, redirect: "manual", body: body && JSON.stringify(body),
      headers: { "x-forwarded-for": this.address, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(method !== "GET" && { origin: SITE, "sec-fetch-site": "same-origin", "content-type": "application/json" }), ...headers },
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";"), at = pair.indexOf("="), name = pair.slice(0, at), value = pair.slice(at + 1);
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.cookies.delete(name); else this.cookies.set(name, value);
      this.lines = [...(this.lines ?? []), line];
    }
    return response;
  }
  get guest() { return this.cookies.get("north_guest"); }
  async start(next = "/ask") {
    const response = await this.go("/api/auth/sign-in/social", { method: "POST", body: { provider: "google", callbackURL: `/welcome?next=${encodeURIComponent(next)}`, errorCallbackURL: "/signin" } });
    assert.equal(response.status, 200, await response.clone().text());
    return new URL((await response.json()).url);
  }
  async signIn(person, next) {
    const google = await this.start(next);
    assert.equal(google.origin, "https://accounts.google.com");
    assert.equal(google.searchParams.get("redirect_uri"), `${SITE}/api/auth/callback/google`);
    assert.deepEqual(google.searchParams.get("scope").split(" ").sort(), ["email", "openid", "profile"]);
    const code = Buffer.from(JSON.stringify(person)).toString("base64url");
    const back = await this.go(`/api/auth/callback/google?code=${code}&state=${google.searchParams.get("state")}`);
    assert.equal(back.status, 302);
    return this.go(back.headers.get("location"));
  }
}
const person = (name) => {
  const it = { sub: randomBytes(8).toString("hex"), name, email: `${name.toLowerCase().replace(/\W/g, "")}-${randomBytes(4).toString("hex")}@example.test` };
  people.push(it.email);
  return it;
};
const guestSaves = async (browser) => {
  await browser.go("/ask");
  const id = randomUUID();
  await db.query("INSERT INTO conversations (id, subject, title) VALUES ($1, $2, 'Saved as a guest')", [id, `guest:${browser.guest}`]);
  return id;
};
const titles = async (browser) => (await (await browser.go("/api/conversations")).json()).conversations.map((c) => c.id);

const checks = {
  async "a guest signs in and their conversation comes along"() {
    const browser = new Browser(), saved = await guestSaves(browser), guest = browser.guest, anna = person("Anna");
    assert.match(await (await browser.go("/ask")).text(), /You’re a guest/);
    assert.equal((await browser.go("/account")).headers.get("location"), "/signin?next=/account");
    const welcome = await browser.signIn(anna, "/trips?days=4");
    assert.deepEqual([welcome.status, welcome.headers.get("location")], [303, "/trips?days=4"]);
    assert.deepEqual(await titles(browser), [saved]);
    assert.equal(await count("conversations", "subject = $1", `guest:${guest}`), 0);
    assert.equal((await (await browser.go("/api/usage")).json()).chat.limit, 20);
    const page = await (await browser.go("/account")).text();
    assert.ok(page.includes(anna.email) && page.includes("Anna"));
    // Another browser, same person: same things. Someone else: nothing.
    const phone = new Browser(); await phone.go("/ask"); await phone.signIn(anna);
    assert.deepEqual(await titles(phone), [saved]);
    const stranger = new Browser(); await stranger.go("/ask"); await stranger.signIn(person("Ben"));
    assert.deepEqual(await titles(stranger), []);
    assert.equal((await stranger.go(`/api/conversations/${saved}`)).status, 404);
  },
  async "only a name and an email are stored, in protected cookies"() {
    const browser = new Browser(), cara = person("Cara");
    await browser.go("/ask"); await browser.signIn(cara);
    const { rows: [row] } = await db.query(`SELECT u.*, a."accessToken", a."refreshToken", a."idToken", s."ipAddress", s."userAgent" FROM auth_users u JOIN auth_accounts a ON a."userId" = u.id JOIN auth_sessions s ON s."userId" = u.id WHERE u.email = $1`, [cara.email]);
    assert.deepEqual([row.name, row.image, row.accessToken, row.refreshToken, row.idToken, row.ipAddress, row.userAgent], ["Cara", null, null, null, null, null, null]);
    const session = browser.lines.find((l) => l.includes("session_token="));
    assert.match(session, /HttpOnly/i); assert.match(session, /SameSite=Lax/i);
  },
  async "signing out ends the session and leaves a clean guest"() {
    const browser = new Browser(), saved = await guestSaves(browser), dan = person("Dan");
    await browser.signIn(dan);
    const stolen = new Map(browser.cookies);
    assert.equal((await browser.go("/api/auth/sign-out", { method: "POST", body: {} })).status, 200);
    await browser.go("/ask");
    assert.deepEqual(await titles(browser), []);
    const thief = new Browser(); thief.cookies = stolen;
    assert.equal((await thief.go("/account")).headers.get("location"), "/signin?next=/account"); // The old cookie is dead.
    await browser.signIn(dan);
    assert.deepEqual(await titles(browser), [saved]);
  },
  async "every page can say who is here and sign them out, and tells nobody more than a name"() {
    const browser = new Browser(), gita = person("Gita Rai");
    const guest = await browser.go("/api/viewer");
    assert.deepEqual([await guest.json(), guest.headers.getSetCookie().length], [{ name: null, canSignIn: true }, 0]);
    const page = await (await browser.go("/ask")).text();
    assert.ok(page.includes('href="/signup?next=%2Fask"') && page.includes('href="/signin?next=%2Fask"'));
    for (const [path, words] of [["/signup?next=/trips", "Create your free account"], ["/signin?next=/trips", "Welcome back"]]) {
      const html = await (await browser.go(path)).text();
      assert.ok(html.includes(words) && html.includes("Google") && html.includes("Continue as a guest") && html.includes("next=%2Ftrips"), path);
    }
    await browser.signIn(gita);
    assert.deepEqual(await (await browser.go("/api/viewer")).json(), { name: "Gita Rai", canSignIn: true });
    const mine = await (await browser.go("/ask")).text();
    assert.ok(mine.includes("Sign out") && mine.includes("Your account") && !mine.includes("/signup"));
    assert.equal((await browser.go("/signup?next=/trips")).headers.get("location"), "/trips"); // Already in.
    await browser.go("/api/auth/sign-out", { method: "POST", body: {} });
    assert.equal((await (await browser.go("/api/viewer")).json()).name, null);
  },
  async "deleting the account removes everything"() {
    const browser = new Browser(), saved = await guestSaves(browser), eve = person("Eve");
    await browser.signIn(eve);
    assert.equal((await browser.go("/api/auth/delete-user", { method: "POST", body: {} })).status, 200);
    assert.equal(await count("conversations", "id = $1", saved), 0);
    assert.equal(await count("auth_users", "email = $1", eve.email), 0);
    assert.equal((await browser.go("/account")).headers.get("location"), "/signin?next=/account");
  },
  async "sign-in attempts are limited per address, not for everyone"() {
    const busy = new Browser(), neighbour = new Browser(), statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await busy.go("/api/auth/sign-in/social", { method: "POST", body: { provider: "google", callbackURL: "/ask" } })).status);
    assert.deepEqual([statuses.slice(0, 20).every((s) => s === 200), statuses[20]], [true, 429]);
    await neighbour.start();
  },
  async "forged, cancelled and cross-site attempts get nowhere"() {
    const browser = new Browser(); await browser.go("/ask");
    const code = Buffer.from(JSON.stringify(person("Mallory"))).toString("base64url");
    const forged = await browser.go(`/api/auth/callback/google?code=${code}&state=made-up`);
    assert.match(forged.headers.get("location"), /error=/);
    const state = (await new Browser().start()).searchParams.get("state"); // A sign-in that someone else began.
    assert.match((await browser.go(`/api/auth/callback/google?code=${code}&state=${state}`)).headers.get("location"), /error/);
    const cancelled = await browser.start();
    const back = await browser.go(`/api/auth/callback/google?error=access_denied&state=${cancelled.searchParams.get("state")}`);
    assert.match(back.headers.get("location"), /\/signin\?error=/);
    assert.match(await (await browser.go("/signin?error=access_denied")).text(), /didn’t work/);
    assert.equal(await count("auth_users", "name = 'Mallory'"), 0);
    assert.equal((await browser.go("/welcome")).headers.get("location"), "/signin");
    const away = await browser.go("/api/auth/sign-in/social", { method: "POST", body: { provider: "google", callbackURL: "https://evil.test/" } });
    assert.equal(away.status, 403);
    await browser.signIn(person("Finn"));
    for (const path of ["sign-out", "delete-user"]) {
      const response = await browser.go(`/api/auth/${path}`, { method: "POST", body: {}, headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" } });
      assert.equal(response.status, 403, path);
    }
    assert.equal((await browser.go("/account")).status, 200); // Still signed in.
    assert.equal((await browser.go("/api/claim", { method: "POST", body: { guest_id: randomUUID() } })).status, 404);
    assert.equal((await browser.go("/api/me", { method: "DELETE" })).status, 404);
  },
};

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(PORT)], {
  stdio: ["ignore", "ignore", "pipe"],
  env: { ...process.env, NODE_OPTIONS: "--import ./test/stand-in-google.mjs", BETTER_AUTH_URL: SITE, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" },
});
let log = "";
server.stderr.on("data", (chunk) => (log += chunk));
let failed = 0;
try {
  for (let i = 0; i < 60 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  for (const [name, check] of Object.entries(checks)) {
    try { await check(); console.log("ok  ", name); } catch (error) { failed++; console.log("FAIL", name, "\n", error.message, error.stack?.split("\n").find((l) => l.includes("accounts.mjs:"))); }
  }
} finally {
  server.kill();
  await db.query(`DELETE FROM conversations WHERE subject IN (SELECT 'user:' || id FROM auth_users WHERE email = ANY($1)) OR title = 'Saved as a guest'`, [people]);
  await db.query("DELETE FROM auth_users WHERE email = ANY($1)", [people]);
  await db.end();
}
if (failed) { console.log(log.slice(-1500)); process.exit(1); }
console.log("Account checks passed.");
