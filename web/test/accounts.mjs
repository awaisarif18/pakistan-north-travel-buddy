// The whole sign-in flow against a production build, the real API and Postgres; only Google itself is a stand-in.
//   npm run build && npm run test:accounts     (API and database running, web/.env.local filled in)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const PORT = 3102, SITE = `http://localhost:${PORT}`;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const count = async (table, where, ...values) => Number((await db.query(`SELECT count(*) FROM ${table} WHERE ${where}`, values)).rows[0].count);
const people = [];
const MAILBOX = join(mkdtempSync(join(tmpdir(), "north-")), "mail.jsonl");
writeFileSync(MAILBOX, "");
const mails = (to) => readFileSync(MAILBOX, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.to[0] === to);
const linkIn = (mail) => { const url = new URL(/https?:\/\/\S+/.exec(mail.text)[0]); return url.pathname + url.search; };
const OWNER = `owner-${randomBytes(4).toString("hex")}@example.test`;
const PASSWORD = "four quiet yaks walking";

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
    const response = await this.go("/api/auth/sign-in/social", { method: "POST", body: { provider: "google", callbackURL: `/welcome?next=${encodeURIComponent(next)}`, newUserCallbackURL: `/welcome?new=1&next=${encodeURIComponent(next)}`, errorCallbackURL: "/signin" } });
    assert.equal(response.status, 200, await response.clone().text());
    return new URL((await response.json()).url);
  }
  post(path, body) { return this.go(`/api/auth/${path}`, { method: "POST", body }); }
  signUp({ email, name }, password = PASSWORD, next = "/ask") { return this.post("sign-up/email", { name, email, password, callbackURL: `/welcome?new=1&next=${encodeURIComponent(next)}` }); }
  enter({ email }, password = PASSWORD) { return this.post("sign-in/email", { email, password, callbackURL: "/welcome" }); }
  async who() { return (await (await this.go("/api/viewer")).json()).name; }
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
    assert.deepEqual([welcome.status, welcome.headers.get("location")], [303, "/aboard?next=%2Ftrips%3Fdays%3D4"]); // Someone new rides along once.
    assert.ok((await (await browser.go(welcome.headers.get("location"))).text()).includes("Welcome, Anna"));
    assert.equal((await new Browser().go(welcome.headers.get("location"))).headers.get("location"), "/trips?days=4"); // Nobody without an account does.
    assert.deepEqual(await titles(browser), [saved]);
    assert.equal(await count("conversations", "subject = $1", `guest:${guest}`), 0);
    assert.equal((await (await browser.go("/api/usage")).json()).chat.limit, 10);
    const page = await (await browser.go("/account")).text();
    assert.ok(page.includes(anna.email) && page.includes("Anna"));
    // Another browser, same person: same things. Someone else: nothing.
    const phone = new Browser(); await phone.go("/ask");
    assert.equal((await phone.signIn(anna, "/trips")).headers.get("location"), "/trips"); // Coming back goes straight there.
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
  async "an email account works only after its address is confirmed"() {
    const browser = new Browser(), saved = await guestSaves(browser), hina = person("Hina");
    assert.equal((await browser.signUp(hina, "short12")).status, 400);
    const answer = await browser.signUp(hina, PASSWORD, "/trips?days=4");
    assert.deepEqual([answer.status, (await answer.json()).token, await browser.who()], [200, null, null]);
    assert.deepEqual([(await browser.enter(hina)).status, await browser.who()], [403, null]); // The right password is not enough yet.
    const [first, second] = mails(hina.email);
    assert.ok(first.subject === "Confirm your email address" && second.subject === first.subject); // Trying to sign in sends a new link.
    assert.ok(!JSON.stringify(first).includes("Hina"), "an email carries something a visitor typed");
    const confirmed = await browser.go(linkIn(first));
    assert.equal(confirmed.status, 302);
    const welcome = await browser.go(confirmed.headers.get("location"));
    assert.deepEqual([welcome.headers.get("location"), await browser.who(), await titles(browser)], ["/aboard?next=%2Ftrips%3Fdays%3D4", "Hina", [saved]]);
    const phone = new Browser(); await phone.go("/ask");
    assert.deepEqual([(await phone.enter(hina, "wrong password")).status, await phone.who()], [401, null]);
    assert.deepEqual([(await phone.enter({ email: hina.email.toUpperCase() })).status, await phone.who()], [200, "Hina"]);
    const { rows: [row] } = await db.query(`SELECT a.password FROM auth_accounts a JOIN auth_users u ON u.id = a."userId" WHERE u.email = $1`, [hina.email]);
    assert.ok(row.password.length > 100 && !row.password.includes(PASSWORD));
  },
  async "nobody can learn who has an account, or change it by signing up again"() {
    const owner = new Browser(), ivan = person("Ivan"), other = person("Jana"), stranger = new Browser();
    await owner.go("/ask"); await owner.signIn(ivan);
    const [taken, free] = [await stranger.signUp({ ...ivan, name: "X" }), await stranger.signUp({ ...other, name: "X" })];
    const shape = async (r) => { const b = await r.json(); return [r.status, b.token, Object.keys(b.user).sort().join(), b.user.name]; };
    assert.deepEqual(await shape(taken), await shape(free));
    assert.equal(mails(ivan.email)[0].subject, "You already have an account");
    assert.equal((await stranger.enter(ivan)).status, 401); // The stranger's password was not added.
    const bodies = [];
    for (const email of [ivan.email, "nobody@example.test"]) bodies.push(await (await stranger.post("request-password-reset", { email, redirectTo: "/reset" })).text());
    assert.equal(bodies[0], bodies[1]);
    assert.equal(mails("nobody@example.test").length, 0);
  },
  async "registering someone else's address does not get in their way"() {
    const squatter = new Browser(), kiran = person("Kiran"), lena = person("Lena");
    await squatter.signUp(kiran, "squatters password"); await squatter.signUp(lena, "squatters password");
    const viaGoogle = new Browser(); await viaGoogle.go("/ask"); await viaGoogle.signIn(kiran);
    assert.equal(await viaGoogle.who(), "Kiran");
    assert.equal((await squatter.enter(kiran, "squatters password")).status, 401);
    assert.match((await squatter.go(linkIn(mails(kiran.email)[0]))).headers.get("location"), /error=/); // The old link is dead too.
    const viaEmail = new Browser(); await viaEmail.signUp(lena);
    await viaEmail.go(linkIn(mails(lena.email).at(-1)));
    assert.equal(await viaEmail.who(), "Lena");
    assert.equal((await squatter.enter(lena, "squatters password")).status, 401);
  },
  async "a forgotten password is replaced once, and everyone is signed out"() {
    const browser = new Browser(), mona = person("Mona");
    await browser.go("/ask"); await browser.signIn(mona); // Joined with Google, now wants a password as well.
    await browser.post("request-password-reset", { email: mona.email, redirectTo: "/reset" });
    const page = await browser.go(linkIn(mails(mona.email)[0])), to = new URL(page.headers.get("location"), SITE), token = to.searchParams.get("token");
    assert.equal(to.pathname, "/reset");
    assert.equal((await browser.post("reset-password", { token, newPassword: PASSWORD })).status, 200);
    assert.equal(await browser.who(), null);
    assert.equal((await browser.post("reset-password", { token, newPassword: "a second try here" })).status, 400);
    assert.deepEqual([(await browser.enter(mona)).status, await browser.who()], [200, "Mona"]);
    const again = new Browser(); await again.go("/ask"); await again.signIn(mona);
    assert.equal(await again.who(), "Mona"); // Google still works.
    const away = await browser.post("request-password-reset", { email: mona.email, redirectTo: "https://evil.test/" });
    assert.equal(away.status, 403);
  },
  async "nobody's inbox can be flooded, and passwords cannot be guessed at speed"() {
    const omar = person("Omar");
    for (let i = 0; i < 7; i++) await new Browser().signUp(omar);
    assert.equal(mails(omar.email).length, 4);
    const guesser = new Browser(), answers = [];
    for (let i = 0; i < 16; i++) answers.push((await guesser.enter(omar, `guess number ${i}`)).status);
    assert.deepEqual([answers[0], answers[15]], [401, 429]);
  },
  async "each confirmed sign-up is counted once, and only the owner sees the numbers"() {
    const count = async () => Object.fromEntries((await db.query("SELECT method, sum(people)::int n FROM signups GROUP BY method")).rows.map((r) => [r.method, r.n]));
    const before = { google: 0, email: 0, ...(await count()) }, after = async (google, email) => assert.deepEqual({ google: 0, email: 0, ...(await count()) }, { google: before.google + google, email: before.email + email });
    const owner = new Browser(), quinn = person("Quinn"), rida = person("Rida"), visitor = new Browser();
    await owner.go("/ask"); await owner.signIn({ ...quinn, email: OWNER }); people.push(OWNER);
    await after(1, 0);
    await owner.signIn({ ...quinn, email: OWNER }); // Coming back is not a new sign-up.
    await visitor.signUp(rida); await after(1, 0); // Not confirmed yet.
    const link = linkIn(mails(rida.email)[0]);
    await visitor.go(link); await after(1, 1);
    await visitor.go(link); await after(1, 1);
    assert.equal((await owner.go("/numbers")).status, 200);
    const page = await (await owner.go("/numbers")).text();
    assert.ok(page.includes("Sign-ups") && !page.includes(rida.email) && !page.includes("Rida"));
    assert.ok((await (await owner.go("/account")).text()).includes('href="/numbers"'));
    for (const other of [visitor, new Browser()]) assert.equal((await other.go("/numbers")).status, 404);
    for (const path of ["/api/numbers", "/api/v1/numbers"]) assert.equal((await owner.go(path)).status, 404);
    const stats = await new Browser().go("/api/stats"), totals = await stats.json();
    assert.ok(stats.headers.getSetCookie().length === 0 && totals.questions >= 120 && totals.trips >= 28 && totals.signups >= 2 && totals.since === "2026-10-18");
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
  env: { ...process.env, NODE_OPTIONS: "--import ./test/stand-in-google.mjs", BETTER_AUTH_URL: SITE, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", RESEND_API_KEY: "test", MAIL_FROM: "North Tours <north@example.test>", TEST_MAILBOX: MAILBOX, OWNER_EMAILS: ` ${OWNER.toUpperCase()}, someone@example.test` },
});
let log = "";
server.stderr.on("data", (chunk) => (log += chunk));
const signedUpBefore = (await db.query("SELECT method, sum(people)::int n FROM signups GROUP BY method")).rows.map((r) => [r.method, r.n]);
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
  await db.query("DELETE FROM signups"); // This database is for local tests.
  for (const [method, n] of signedUpBefore) await db.query("INSERT INTO signups VALUES ((now() AT TIME ZONE 'Asia/Karachi')::date, $1, $2)", [method, n]);
  await db.end();
}
if (failed) { console.log(log.slice(-1500)); process.exit(1); }
console.log("Account checks passed.");
