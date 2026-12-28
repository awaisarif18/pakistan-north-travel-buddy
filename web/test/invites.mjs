// The invitations to join, as visitors meet them: in an installed Edge or Chrome, with a production build, the real API and Postgres.
// Google and the mail service are stand-ins, and no question reaches the AI.
//   npm run build && npm run test:invites     (API and database running, web/.env.local filled in; SHOTS=folder also saves pictures)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const SITE = "http://localhost:3109", PORT = 9478, { SHOTS } = process.env;
const BROWSER = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
assert.ok(BROWSER, "No Edge or Chrome found; set BROWSER.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const folder = mkdtempSync(join(tmpdir(), "north-invites-")), MAILBOX = join(folder, "mail.jsonl");
writeFileSync(MAILBOX, "");
const guests = [], people = [], OWNER = `owner-${randomBytes(4).toString("hex")}@example.test`;
people.push(OWNER);
const email = (name) => { const it = `${name}-${randomBytes(4).toString("hex")}@example.test`; people.push(it); return it; };

/** A guest with one answer and one trip, who has used some of today's allowance. */
async function guest({ questions = 1, trips = 1 } = {}) {
  const id = randomUUID(), subject = `guest:${id}`, talk = randomUUID(), trip = randomUUID();
  guests.push(id);
  await db.query("INSERT INTO conversations (id, subject, title) VALUES ($1, $2, 'When does Babusar Pass open?')", [talk, subject]);
  await db.query("INSERT INTO turns (id, conversation_id, position, turn) VALUES ($1, $2, 1, $3)", [randomUUID(), talk, { question: "When does Babusar Pass open?", answer: { text: "Babusar Pass is usually open from **May to October**. Snow closes it for the rest of the year, and the Karakoram Highway is then the way north.", answerable: true, app_notes: [], cited_ids: [] }, matches: [], live: null }]);
  await db.query("INSERT INTO trips (id, subject, plan) VALUES ($1, $2, $3)", [trip, subject, { status: "complete", overview: "Six days on the Karakoram Highway.", guidance: {}, limitations: [], matches: [], cited_ids: [], days: [], preferences: { departure: "Islamabad", destination: "Hunza", days: 6, transport: "Car", budget: "Mid-range", month: "June", interests: ["Nature"] } }]);
  for (const [action, n] of [["chat", questions], ["trip_plan", trips]]) for (let i = 0; i < n; i++) await db.query("INSERT INTO requests (id, subject, action, created_at, outcome) VALUES ($1, $2, $3, now() - interval '1 hour', 'ok')", [randomUUID(), subject, action]);
  return { id, talk, trip };
}
const counted = async (moment, step) => Number((await db.query("SELECT coalesce(sum(times), 0) n FROM invites WHERE moment = $1 AND step = $2", [moment, step])).rows[0].n);

let socket, last = 0;
const answers = new Map(), pages = new Map();
const send = (method, params = {}, sessionId) => new Promise((done, fail) => { answers.set(++last, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result))); socket.send(JSON.stringify({ id: last, method, params, sessionId })); });

/** One visitor with their own cookies and storage. */
class Visitor {
  asked = []; path = [];
  static async arrive({ guest, width = 1280, height = 800, google }) {
    const it = new Visitor(), phone = width < 700;
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    it.session = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    it.google = google;
    pages.set(it.session, it);
    await Promise.all([it.do("Page.enable"), it.do("Runtime.enable"), it.do("Fetch.enable", { patterns: [{ urlPattern: "https://accounts.google.com/*" }, { urlPattern: "*/api/chat" }] }),
      it.do("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone }), it.do("Emulation.setFocusEmulationEnabled", { enabled: true })]);
    if (guest) await it.do("Network.setCookie", { name: "north_guest", value: guest.id, url: SITE });
    return it;
  }
  do(method, params) { return send(method, params, this.session); }
  /** Google sends them straight back; the AI gives a fixed answer. */
  async paused({ requestId, request }) {
    if (request.url.startsWith("https://accounts.google.com")) {
      const code = Buffer.from(JSON.stringify({ sub: randomBytes(8).toString("hex"), ...this.google })).toString("base64url");
      return this.do("Fetch.fulfillRequest", { requestId, responseCode: 302, responseHeaders: [{ name: "Location", value: `${SITE}/api/auth/callback/google?code=${code}&state=${new URL(request.url).searchParams.get("state")}` }] });
    }
    const body = JSON.parse(request.postData);
    this.asked.push(body);
    const turn = { id: randomUUID(), created_at: new Date().toISOString(), question: body.question, answer: { text: "Yes, by jeep.", answerable: true, notes: [], citations: [] }, passages: [], live: null, follow_ups: [], feedback: null };
    return this.do("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/event-stream" }], body: Buffer.from(`event: answer\ndata: ${JSON.stringify({ conversation_id: body.conversation_id ?? randomUUID(), turn })}\n\n`).toString("base64") });
  }
  go(path) { return this.do("Page.navigate", { url: SITE + path }); }
  async run(expression) {
    const { result, exceptionDetails } = await this.do("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async until(expression, ms = 10_000) {
    const end = Date.now() + ms;
    for (; ;) {
      const value = await this.run(expression).catch(() => null); // A page that is just being left.
      if (value) return value;
      if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${expression} after ${this.path.join(" > ")}; now ${await this.run("location.href + ' | ' + document.body.innerText.slice(0, 200)")}`);
      await sleep(100);
    }
  }
  async click(words, within = "body") { await this.until(`(() => { const it = [...document.querySelectorAll("${within} button, ${within} a")].find((e) => e.textContent.trim() === ${JSON.stringify(words)} && e.checkVisibility() && !e.disabled); it?.click(); return !!it; })()`); }
  async type(selector, text) { await this.until(`(() => { const it = document.querySelector('${selector}'); it?.focus(); it?.select?.(); return !!it; })()`); await this.do("Input.insertText", { text }); }
  /** One key at a time, as a person does. After each, the truck must already show what is in the box. */
  async spell(selector, text, board) {
    await this.until(`(() => { const it = document.querySelector('${selector}'); it?.focus(); return !!it; })()`);
    for (let i = 1; i <= text.length; i++) {
      await this.do("Input.dispatchKeyEvent", { type: "keyDown", text: text[i - 1], key: text[i - 1] }); await this.do("Input.dispatchKeyEvent", { type: "keyUp", key: text[i - 1] });
      const shown = await this.run(`new Promise((r) => requestAnimationFrame(() => r(document.querySelector("${board} .painted-words").textContent)))`);
      assert.equal(shown.replace(/\s/g, "").toLowerCase(), text.slice(0, i).replace(/\s/g, "").toLowerCase(), `after "${text.slice(0, i)}"`);
    }
  }
  async picture(name) { if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), Buffer.from((await this.do("Page.captureScreenshot", { format: "png" })).data, "base64")); }
}
const CARD = `document.querySelector(".invite-card")?.innerText`, BOX = `document.querySelector("dialog.invite-dialog[open]")?.innerText`;
/** Nothing wider than the screen, and the ways to join can be reached. */
const fits = `document.documentElement.scrollWidth <= innerWidth && ![...document.querySelectorAll("main *")].some((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > innerWidth + 1 && !e.closest(".name-board, .truck-parked"); })`;

const { ONLY } = process.env;
const checks = {
  async "after an answer, a card, once, and never at once"() {
    const g = await guest(), v = await Visitor.arrive({ guest: g }), before = await counted("answer", "shown");
    await v.go(`/ask/${g.talk}`);
    await v.until(`document.body.innerText.includes("May to October")`);
    await sleep(6000);
    assert.equal(await v.run(`!!${CARD}`), false);
    assert.match(await v.until(CARD, 6000), /Keep this answer[\s\S]*Continue with Google[\s\S]*Not now/);
    await sleep(700); await v.picture("card-answer");
    await v.click("Not now", ".invite-card");
    assert.equal(await v.run(`!!${CARD}`), false);
    assert.equal(await counted("answer", "shown"), before + 1);
    await v.go("/places");
    await sleep(3000);
    assert.equal(await v.run(`!!${CARD}`), false); // Closed for a week, everywhere.
  },
  async "a trip is kept: by email, on a phone, with the name on the truck"() {
    const g = await guest(), v = await Visitor.arrive({ guest: g, width: 390, height: 780 }), hina = email("hina"), before = await counted("trip", "joined");
    await v.go(`/trips/${g.trip}`);
    await v.until(`document.body.innerText.includes("Before you go")`);
    await sleep(1500); // A new page starts at its top once it has woken up.
    await v.run(`scrollTo({ top: 1e6, behavior: "instant" })`);
    assert.match(await v.until(CARD, 12_000), /Keep this trip/);
    await sleep(700); await v.picture("card-trip-phone");
    await v.click("Use email instead", ".invite-card");
    await v.until(`document.querySelector("h1")?.innerText === "Join to keep your Hunza trip"`);
    assert.ok(await v.run(fits));
    await v.picture("signup-phone-empty");
    await v.spell('input[name="name"]', "Hina Baig", ".name-board");
    await v.type('input[name="email"]', hina);
    await v.type('input[name="password"]', "four quiet yaks walking");
    await sleep(400); await v.picture("signup-phone-name");
    await v.click("Create account");
    await v.until(`document.body.innerText.includes("Check your email")`);
    await v.picture("signup-phone-mail");
    const mail = readFileSync(MAILBOX, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.to[0] === hina), link = new URL(/https?:\/\/\S+/.exec(mail.text)[0]);
    await v.go(link.pathname + link.search);
    await v.until(`location.pathname === "/aboard" && document.querySelector(".aboard").dataset.step === "paint"`);
    await sleep(1500); await v.picture("aboard-phone");
    await v.until(`location.pathname === "/trips/${g.trip}" && document.body.innerText.includes("Before you go")`, 12_000);
    assert.equal(await v.run(`fetch("/api/viewer").then((r) => r.json()).then((r) => r.name)`), "Hina Baig");
    assert.equal(await counted("trip", "joined"), before + 1);
  },
  async "out of questions: the one that had to wait is asked after joining"() {
    const g = await guest({ questions: 3 }), wish = "Can I drive to Fairy Meadows myself?";
    const v = await Visitor.arrive({ guest: g, google: { name: "Bilal Khan", email: email("bilal") } }), before = [await counted("questions", "clicked"), await counted("questions", "joined")];
    await v.go(`/ask/${g.talk}`);
    await v.until(`document.body.innerText.includes("No questions left today")`);
    await v.type("textarea", wish);
    await v.click("Ask", "form");
    assert.ok((await v.until(BOX)).includes(wish));
    await sleep(500); await v.picture("limit-question");
    await v.click("Not now", ".invite-dialog");
    await v.until(`!document.querySelector("dialog.invite-dialog")`); // It says that it closed a moment later.
    assert.equal(await v.run(`document.querySelector("textarea").value`), wish); // Still there for whoever stays a guest.
    await v.click("Ask", "form"); await v.until(BOX);
    assert.equal(v.asked.length, 0);
    await v.click("Continue with Google", ".invite-dialog");
    await v.until(`location.pathname === "/aboard" && document.querySelector(".aboard").dataset.step === "paint"`, 15_000);
    await sleep(1700); await v.picture("aboard-desktop");
    await sleep(1300); await v.picture("aboard-driving");
    await v.until(`document.body.innerText.includes("Yes, by jeep.")`, 15_000);
    assert.deepEqual(v.asked.map((a) => [a.question, a.conversation_id]), [[wish, g.talk]]);
    assert.equal(await v.run("location.pathname + location.search"), `/ask/${g.talk}`);
    assert.deepEqual([await counted("questions", "clicked"), await counted("questions", "joined")], [before[0] + 1, before[1] + 1]);
    await v.do("Page.reload"); await sleep(2500);
    assert.equal(v.asked.length, 1); // Asked once, not again on every visit.
  },
  async "the last free question says so"() {
    const g = await guest({ questions: 3 }), v = await Visitor.arrive({ guest: g, width: 390, height: 780 });
    await v.go(`/ask/${g.talk}`);
    assert.match(await v.until(BOX, 14_000), /That was your last free question today/);
    await sleep(500); await v.picture("limit-last-phone");
    await v.click("Not now", ".invite-dialog");
    await v.do("Page.reload"); await sleep(9500);
    assert.equal(await v.run(`!!${BOX} || !!${CARD}`), false); // Not again today.
  },
  async "out of trips: the filled-in trip is still there"() {
    const g = await guest(), v = await Visitor.arrive({ guest: g, width: 1280, height: 720 });
    await v.go("/trips?destination=Skardu&days=8&budget=Budget");
    await v.until(`document.body.innerText.includes("No trips left today")`);
    await v.click("Plan this trip");
    assert.match(await v.until(BOX), /today’s free trip[\s\S]*keep what you filled in/);
    await sleep(500); await v.picture("limit-trip");
    await v.click("Use email instead", ".invite-dialog");
    await v.until(`document.querySelector("h1")?.innerText === "Join to plan this trip"`);
    await v.spell('input[name="email"]', "Muhammad Awais", ".truck-parked"); // The first thing written goes on the truck, whichever box it is in.
    await v.run(`document.querySelector('input[name="email"]').select()`);
    await v.do("Input.insertText", { text: "gulmina.shah7@example.test" });
    assert.match(await v.until(`document.querySelector(".truck-parked .painted-words").textContent`), /^Gulmina\s?Shah$/);
    await v.spell('input[name="name"]', "Gulmina Shah", ".truck-parked");
    await sleep(600); await v.picture("signup-desktop-name");
    assert.ok(await v.run(fits));
    const low = await v.run(`Math.round(Math.max(...[...document.querySelectorAll("main button, main a")].filter((e) => e.checkVisibility() && e.textContent !== "Privacy").map((e) => e.getBoundingClientRect().bottom)))`);
    assert.ok(low <= 740, `the last way on is at ${low} px`);
    await v.click("Continue as a guest");
    await v.until(`document.querySelector('input[name="destination"]')?.value === "Skardu" && document.querySelector('select[name="days"]').value === "8" && document.querySelector('select[name="budget"]').value === "Budget"`);
  },
  async "the owner sees how each one does"() {
    const v = await Visitor.arrive({ google: { name: "Owner", email: OWNER }, height: 2200 });
    await v.go("/signin?next=/numbers");
    await v.until(`!!document.querySelector("h1")`); await sleep(1500);
    await v.click("Sign in with Google");
    await v.until(`location.pathname === "/numbers" && document.body.innerText.includes("Out of free questions")`, 20_000);
    await v.picture("numbers");
  },
  async "the pages fit, and a stranger’s page says nothing"() {
    const v = await Visitor.arrive({ width: 1280, height: 720 });
    for (const [path, name] of [["/signup", "signup-desktop"], ["/signin", "signin-desktop"]]) { await v.go(path); await v.until(`!!document.querySelector("h1")`); await sleep(1500); await v.picture(name); assert.ok(await v.run(`document.documentElement.scrollHeight <= innerHeight + 1 && ${fits}`), path); }
    await v.go(`/signup?next=/trips/${(await guest()).trip}`);
    await v.until(`document.querySelector("h1")?.innerText === "Join to keep your trip"`); // Not where someone else is going.
    for (const width of [390, 320]) {
      await v.do("Emulation.setDeviceMetricsOverride", { width, height: 740, deviceScaleFactor: 1, mobile: true });
      for (const path of ["/signup", "/signin", "/signup?way=email"]) { await v.go(path); await v.until(`!!document.querySelector("h1")`); await sleep(500); await v.picture(`${path.replace(/\W/g, "")}-${width}`); assert.ok(await v.run(fits), `${path} at ${width}`); }
    }
    for (const body of [{ moment: "x", step: "shown" }, { moment: "trip", step: "joined" }]) assert.equal(await v.run(`fetch("/api/invite", { method: "POST", body: '${JSON.stringify(body)}' }).then((r) => r.status)`), 400);
    assert.equal((await fetch(`${SITE}/api/invite`, { method: "POST", headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" }, body: JSON.stringify({ moment: "trip", step: "shown" }) })).status, 400);
  },
};

const before = (await db.query("SELECT day::text, moment, step, times FROM invites")).rows, signups = (await db.query("SELECT day::text, method, people FROM signups")).rows;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3109"], { stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, NODE_OPTIONS: "--import ./test/stand-in-google.mjs", BETTER_AUTH_URL: SITE, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", RESEND_API_KEY: "test", MAIL_FROM: "North Tours <north@example.test>", TEST_MAILBOX: MAILBOX, OWNER_EMAILS: OWNER } });
const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(folder, "browser")}`, "about:blank"], { stdio: "ignore" });
let failed = 0;
try {
  let address;
  for (let i = 0; i < 80 && !address; i++, await sleep(200)) address = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).then((v) => v.webSocketDebuggerUrl, () => null);
  for (let i = 0; i < 80 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await sleep(250);
  socket = new WebSocket(address);
  await new Promise((r) => { socket.onopen = r; });
  socket.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { answers.get(m.id)?.(m); answers.delete(m.id); } else if (m.method === "Page.frameNavigated" && !m.params.frame.parentId) pages.get(m.sessionId).path.push(m.params.frame.url.slice(SITE.length)); else if (m.method === "Fetch.requestPaused") pages.get(m.sessionId).paused(m.params).catch((error) => console.log("  ", error.message)); };
  await Promise.all(Object.entries(checks).filter(([name]) => !ONLY || name.includes(ONLY)).map(async ([name, check]) => { try { await check(); console.log("ok  ", name); } catch (error) { failed++; console.log("FAIL", name, "\n", error.message, error.stack?.split("\n").find((l) => l.includes("invites.mjs:"))); } }));
} finally {
  server.kill(); browser.kill();
  const subjects = [...guests.map((g) => `guest:${g}`), ...(await db.query("SELECT 'user:' || id s FROM auth_users WHERE email = ANY($1)", [people])).rows.map((r) => r.s)];
  for (const table of ["conversations", "trips", "requests"]) await db.query(`DELETE FROM ${table} WHERE subject = ANY($1)`, [subjects]);
  await db.query("DELETE FROM auth_users WHERE email = ANY($1)", [people]);
  await db.query("DELETE FROM invites"); await db.query("DELETE FROM signups"); // This database is for local tests; the counts from before go back.
  for (const r of before) await db.query("INSERT INTO invites VALUES ($1, $2, $3, $4)", [r.day, r.moment, r.step, r.times]);
  for (const r of signups) await db.query("INSERT INTO signups VALUES ($1, $2, $3)", [r.day, r.method, r.people]);
  await db.end();
}
if (failed) process.exit(1);
console.log("Invitation checks passed.");
process.exit(0);
