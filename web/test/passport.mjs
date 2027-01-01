// The passport, as visitors meet it: in an installed Edge or Chrome, with a production build, the real API and Postgres. Google is a stand-in.
//   npm run build && npm run test:passport     (API and database running, web/.env.local filled in; SHOTS=folder also saves pictures; ONLY=words runs some)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import pg from "pg";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const SITE = "http://localhost:3110", PORT = 9479, { SHOTS, ONLY } = process.env;
const BROWSER = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
assert.ok(BROWSER, "No Edge or Chrome found; set BROWSER.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), db = new pg.Pool({ connectionString: process.env.DATABASE_URL }), folder = mkdtempSync(join(tmpdir(), "north-passport-")), people = [];
const someone = (name) => { const it = { name, email: `${name.split(" ")[0].toLowerCase()}-${randomBytes(4).toString("hex")}@example.test`, sub: randomBytes(8).toString("hex") }; people.push(it.email); return it; };
const counted = async (table, where, values) => Number((await db.query(`SELECT coalesce(sum(times), 0) n FROM ${table} WHERE ${where}`, values)).rows[0].n);
const crewsOf = async (person) => (await db.query("SELECT c.id FROM crews c WHERE c.subject = (SELECT 'user:' || id FROM auth_users WHERE email = $1)", [person.email])).rows.map((r) => r.id);
const pageOf = async (person) => (await db.query("SELECT link FROM passports WHERE subject = (SELECT 'user:' || id FROM auth_users WHERE email = $1)", [person.email])).rows[0]?.link ?? null;
const saved = async (person) => (await db.query(`SELECT place FROM visits WHERE subject = (SELECT 'user:' || id FROM auth_users WHERE email = $1) ORDER BY place`, [person.email])).rows.map((r) => r.place);

let socket, last = 0;
const answers = new Map(), pages = new Map();
const send = (method, params = {}, sessionId) => new Promise((done, fail) => { answers.set(++last, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result))); socket.send(JSON.stringify({ id: last, method, params, sessionId })); });
class Visitor {
  sent = []; errors = []; warnings = [];
  static async arrive({ width = 390, height = 844, google, calm = false } = {}) {
    const it = new Visitor(), phone = width < 700;
    Object.assign(it, { google, width, height });
    it.context = (await send("Target.createBrowserContext")).browserContextId;
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId: it.context });
    it.session = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    pages.set(it.session, it);
    await Promise.all([it.do("Page.enable"), it.do("Runtime.enable"), it.do("Network.enable"), it.do("DOM.enable"), it.do("Fetch.enable", { patterns: [{ urlPattern: "https://accounts.google.com/*" }] }), it.size(width, height, phone),
      it.do("Emulation.setFocusEmulationEnabled", { enabled: true }), calm && it.do("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] })]);
    return it;
  }
  size(width, height, phone = width < 700) { return this.do("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone }); }
  do(method, params) { return send(method, params, this.session); }
  paused({ requestId, request }) {
    const code = Buffer.from(JSON.stringify(this.google)).toString("base64url");
    return this.do("Fetch.fulfillRequest", { requestId, responseCode: 302, responseHeaders: [{ name: "Location", value: `${SITE}/api/auth/callback/google?code=${code}&state=${new URL(request.url).searchParams.get("state")}` }] });
  }
  go(path) { return this.do("Page.navigate", { url: SITE + path }); }
  async run(expression) {
    const { result, exceptionDetails } = await this.do("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async until(expression, ms = 12_000) {
    for (const end = Date.now() + ms; ;) {
      const value = await this.run(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`Waited for ${expression}; now ${await this.run("(localStorage.getItem('dbg') ?? '') + location.href + ' | ' + [...document.querySelectorAll('dialog, [role=status], [role=alert]')].map((e) => e.innerText).join(' | ') + ' | ' + document.body.innerText.slice(0, 200)")} ${[...this.errors, ...this.warnings].join("; ")}`);
      await sleep(80);
    }
  }
  click(words, within = "body") { return this.until(`(() => { const it = [...document.querySelectorAll("${within} button, ${within} a, ${within} label")].find((e) => (e.getAttribute("aria-label") ?? e.textContent).trim().startsWith(${JSON.stringify(words)}) && e.checkVisibility() && !e.disabled && Object.keys(e).some((k) => k.startsWith("__reactProps"))); it?.scrollIntoView({ block: "center" }); it?.click(); return !!it; })()`); }
  async picture(name, whole = false) {
    if (!SHOTS) return;
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from((await this.do("Page.captureScreenshot", { format: "png", captureBeyondViewport: whole })).data, "base64"));
  }
  /** The picture as it would be shared. */
  async card(name) {
    await this.until(`document.querySelector(".share-box img")?.complete && document.querySelector(".share-box img").naturalWidth`);
    const [w, h, data] = await this.run(`(async () => { const i = document.querySelector(".share-box img"), b = await (await fetch(i.src)).blob(); return [i.naturalWidth, i.naturalHeight, await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); })]; })()`);
    if (SHOTS) writeFileSync(join(SHOTS, `card-${name}.jpg`), Buffer.from(data.split(",")[1], "base64"));
    return [w, h];
  }
  cookies() { return this.do("Network.getCookies", { urls: [SITE] }).then((r) => r.cookies.map((c) => c.name)); }
}
const fits = `document.documentElement.scrollWidth <= innerWidth && ![...document.querySelectorAll("main *, nav *, header *")].some((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > innerWidth + 1 && e.checkVisibility() && !e.closest(".name-board, .north-map, .view, .book-pages, .print-rosette, .crew-scene, .memo-sheet, dialog"); })`;
/** How colourful the map is at a place: paint is, pencil on paper is not. */
const colour = (slug) => `(async () => { const c = document.querySelector(".north-map canvas"), [x, y] = ${JSON.stringify({ hunza: [0.5757, 0.2525], chitral: [0.1043, 0.3892] })}[${JSON.stringify(slug)}], d = c.getContext("2d").getImageData(c.width * x - 12, c.height * y + 8, 24, 24).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return sum / (d.length / 4); })()`;
/** A phone whose storage takes three seconds to open: longer than reaching for the button. */
const slowStorage = `{ const real = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { const late = {}; setTimeout(() => { const it = real.apply(this, a); it.onupgradeneeded = () => { late.result = it.result; late.onupgradeneeded?.(); }; it.onsuccess = () => { late.result = it.result; late.onsuccess?.(); }; it.onerror = () => late.onerror?.(); }, 3000); return late; }; }`;
const FIVE = ["Hunza", "Naran", "Skardu", "Attabad Lake", "Deosai"], SLUGS = ["attabad-lake", "deosai", "hunza-valley", "naran", "skardu"];

const checks = {
  async "five ticks on a phone are painted, kept through joining, and there on another device"() {
    const awais = someone("Muhammad Awais Arif"), v = await Visitor.arrive({ google: awais }), before = [await counted("passport_counts", "event = 'started'"), await counted("invites", "moment = 'passport' AND step = 'joined'")];
    await v.go("/safarnama");
    await v.until(`document.querySelectorAll(".passport-tile").length === 12 && document.querySelector(".north-map canvas").width > 400`);
    await sleep(900); await v.picture("phone-start");
    const pencil = await v.run(colour("hunza"));
    for (const [i, place] of FIVE.entries()) { await v.click(place, ".passport-tile, x"); if (!i) { await sleep(260); await v.picture("phone-thump"); } await sleep(350); }
    await v.until(`document.body.innerText.includes("5 of 159 painted")`);
    await sleep(1800); await v.picture("phone-five");
    assert.ok((await v.run(colour("hunza"))) > pencil + 40, "Hunza is painted");
    assert.ok((await v.run(colour("chitral"))) < pencil + 40, "Chitral is still in pencil");
    assert.ok((await v.run(`document.querySelector(".passport-map").getBoundingClientRect().top`)) === 0, "the map stays in sight");
    assert.deepEqual(await v.cookies(), []); // A guest's places are only in their browser.
    assert.ok(!v.sent.some((url) => url.includes("/api/passport")));
    await v.run("scrollTo(0, 0)"); await sleep(700); await v.picture("phone-owner");
    await v.click("Share my map");
    assert.deepEqual(await v.card("map-story"), [1080, 1920]);
    assert.match(await v.run(`document.querySelector(".share-box").innerText`), /Join free to take it[\s\S]*Continue with Google/);
    await sleep(300); await v.picture("phone-share-guest");
    await v.click("Post", ".share-box"); await sleep(600); assert.deepEqual(await v.card("map-post"), [1080, 1350]);
    await v.click("Continue with Google", ".share-box");
    await v.until(`location.pathname === "/aboard"`, 15_000);
    await v.until(`location.pathname === "/safarnama" && document.querySelector(".share-box")?.innerText.includes("Save picture")`, 20_000);
    await v.card("map-story-member"); await v.picture("phone-share-member");
    for (let i = 0; i < 40 && (await saved(awais)).length < 5; i++) await sleep(100);
    assert.deepEqual(await saved(awais), SLUGS);
    await v.until(`localStorage.getItem("north-passport") === null`);
    const after = [await counted("passport_counts", "event = 'started'"), await counted("invites", "moment = 'passport' AND step = 'joined'")];
    assert.ok(after[0] > before[0] && after[1] > before[1], `counted ${before} then ${after}`); // The other visitors here are counted too.
    await v.click("Close", ".share-box");
    await sleep(400); await v.picture("phone-member");
    // Another device, and a change made there.
    const other = await Visitor.arrive({ google: awais, width: 1280, height: 860 });
    await other.go("/signin?next=/safarnama"); await other.until(`!!document.querySelector("h1")`); await sleep(1200);
    await other.click("Sign in with Google");
    await other.until(`location.pathname === "/safarnama" && document.body.innerText.includes("5 of 159 painted")`, 20_000);
    await sleep(2200); await other.picture("desktop-member", true);
    await other.run(`document.querySelector('input[type="search"]').focus()`); await other.do("Input.insertText", { text: "khunj" });
    await other.click("Khunjerab Pass", "section"); await other.until(`document.body.innerText.includes("6 of 159 painted")`);
    await other.click("Hunza", ".passport-tile, x").catch(() => {});
    for (let i = 0; i < 40 && !(await saved(awais)).includes("khunjerab-pass"); i++) await sleep(100);
    assert.ok((await saved(awais)).includes("khunjerab-pass"));
  },
  async "a truck card with your own photo, which never leaves the phone and is still there after joining"() {
    const hina = someone("Hina Baig"), v = await Visitor.arrive({ google: hina });
    await v.go("/safarnama/card?place=ratti-gali-lake");
    await v.until(`document.querySelector("canvas")?.getContext("2d").getImageData(540, 1000, 1, 1).data[3]`, 20_000); // The moment it is painted.
    const beads = () => v.run(`Array.from(document.querySelector("canvas").getContext("2d").getImageData(300, 1470, 480, 40).data).reduce((a, b, i) => (a * 31 + b * (i % 7 + 1)) % 1e9)`);
    const first = await beads(); let swung = false; for (let i = 0; i < 20 && !swung; i++) { await sleep(70); swung = (await beads()) !== first; } assert.ok(swung, "the beads swing when the truck arrives"); await v.picture("phone-card-swing");
    let still = false; for (let i = 0; i < 40 && !still; i++) { const was = await beads(); await sleep(250); still = (await beads()) === was; } assert.ok(still, "and then hang still"); await v.picture("phone-card");
    await v.run(`(() => { const i = document.querySelector('input[autocomplete="given-name"]'); i.focus(); i.select(); })()`); await v.do("Input.insertText", { text: "Hina" });
    await v.click("My photo");
    const { root } = await v.do("DOM.getDocument"), { nodeId } = await v.do("DOM.querySelector", { nodeId: root.nodeId, selector: 'input[type="file"]' });
    await v.do("DOM.setFileInputFiles", { nodeId, files: [resolve("../data/safarnama/mine.jpg")].map((f) => (existsSync(f) ? f : resolve("public/photos/passu.webp"))) });
    await v.until(`document.body.innerText.includes("Drag to move")`);
    await sleep(900);
    const middle = () => v.run(`Array.from(document.querySelector("canvas").getContext("2d").getImageData(540, 700, 60, 60).data).reduce((a, b) => a + b)`), before = await middle();
    const box = await v.run(`(() => { document.querySelector("canvas").scrollIntoView({ block: "center" }); const b = document.querySelector("canvas").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * 0.36]; })()`);
    await v.do("Input.dispatchMouseEvent", { type: "mousePressed", x: box[0], y: box[1], button: "left", clickCount: 1 });
    for (let i = 1; i < 6; i++) await v.do("Input.dispatchMouseEvent", { type: "mouseMoved", x: box[0], y: box[1] + i * 7, button: "left" });
    await v.do("Input.dispatchMouseEvent", { type: "mouseReleased", x: box[0], y: box[1] + 35, button: "left", clickCount: 1 });
    await sleep(300); assert.notEqual(await middle(), before, "the photo moved");
    await v.picture("phone-card-photo");
    await v.run(slowStorage); // A slow phone: keeping the photo takes longer than reaching for the button.
    await v.click("My card is ready"); assert.deepEqual(await v.card("me-photo"), [1080, 1920]);
    await v.click("Continue with Google", ".share-box");
    await v.until(`location.pathname === "/safarnama/card" && document.querySelector(".share-box")?.innerText.includes("Save picture")`, 25_000);
    await v.card("me-photo-after");
    assert.equal(v.largest < 5000, true, `the largest thing sent was ${v.largest} bytes`);
    await v.click("Close", ".share-box");
    await v.click("Painted me"); await v.click("Dusk"); await sleep(900); await v.click("My card is ready"); await v.card("me-traveler-dusk"); await v.click("Post", ".share-box"); await sleep(900); await v.card("me-traveler-post"); await v.click("Close", ".share-box");
    await v.click("Just the place"); await sleep(900); await v.click("My card is ready"); await v.card("place"); await v.click("Close", ".share-box");
  },
  async "odd names and far-off places still look right on a truck"() {
    const v = await Visitor.arrive({ width: 1280, height: 900 });
    for (const [name, place, file] of [["Muhammad Shehryar Khan Yousafzai", "concordia-and-k2-base-camp", "long"], ["محمد بلال", "rakaposhi", "urdu"], ["", "herligkoffer-base-camp", "empty"]]) {
      await v.go(`/safarnama/card?place=${place}`);
      await v.until(`document.querySelector("canvas") && !document.body.innerText.includes("Painting your truck")`, 20_000);
      await v.run(`(() => { const i = document.querySelector('input[autocomplete="given-name"]'); i.focus(); i.select(); })()`); await v.do("Input.insertText", { text: name || " " });
      await sleep(900); await v.click("My card is ready"); await v.card(`name-${file}`); if (file === "long") await v.picture("desktop-card");
    }
  },
  async "2027 mein pakka: five places at most, and the list waits while someone joins"() {
    const sana = someone("Sana"), v = await Visitor.arrive({ google: sana });
    await v.go("/safarnama/2027");
    await v.until(`document.querySelectorAll(".passport-row").length > 8`);
    await sleep(700); await v.picture("phone-pakka-start");
    for (const place of ["Deosai", "Khaplu", "Naltar Valley", "Kumrat Valley", "Fairy Meadows"]) { await v.click(place, ".passport-row, x"); await sleep(120); }
    await v.until(`document.body.innerText.includes("That’s five. Bas!")`);
    assert.ok(await v.run(`[...document.querySelectorAll('.passport-row[aria-pressed="false"]')].every((b) => b.disabled)`));
    await v.run("scrollTo(0, 0)"); await sleep(600); await v.picture("phone-pakka", true);
    await v.click("Share my list"); assert.deepEqual(await v.card("pakka"), [1080, 1920]);
    await v.click("Continue with Google", ".share-box");
    await v.until(`location.pathname === "/safarnama/2027" && document.querySelector(".share-box")?.innerText.includes("Save picture")`, 25_000);
    await v.click("Post", ".share-box"); await sleep(600); await v.card("pakka-post"); await v.click("Close", ".share-box");
    for (let i = 0; i < 40 && (await db.query("SELECT 1 FROM wishes WHERE subject = (SELECT 'user:' || id FROM auth_users WHERE email = $1)", [sana.email])).rowCount < 5; i++) await sleep(100);
    assert.deepEqual((await db.query("SELECT place FROM wishes WHERE subject = (SELECT 'user:' || id FROM auth_users WHERE email = $1) ORDER BY position", [sana.email])).rows.map((r) => r.place), ["deosai", "khaplu", "naltar-valley", "kumrat-valley", "fairy-meadows"]);
    await v.click("I’ve been to Khaplu"); await sleep(700);
    for (let i = 0; i < 40 && !(await saved(sana)).length; i++) await sleep(100);
    assert.deepEqual(await saved(sana), ["khaplu"]);
    await v.run("scrollTo(0, 0)"); await v.picture("phone-pakka-done");
  },
  async "a place page paints the map, and public pages set no cookie"() {
    const v = await Visitor.arrive({ width: 1280, height: 860 });
    await v.go("/places/hunza-valley"); await v.click("I’ve been here"); await v.until(`document.body.innerText.includes("Painted on")`); await sleep(400);
    await v.run(`document.querySelector(".stamp").scrollIntoView({ block: "center" })`); await sleep(300); await v.picture("place-page");
    await v.go("/"); await v.until(`!!document.querySelector("#paint")`);
    await v.run(`document.querySelector("#paint").scrollIntoView({ block: "center", behavior: "instant" })`); await v.until(`document.querySelector("#paint").closest("section").innerText.includes("Your map has 1 place on it")`);
    for (const [w, h, shown] of [[1280, 860, 4], [390, 844, 2]]) { // The truck wears the newest stamps.
      await v.run(`localStorage.setItem("north-passport", JSON.stringify({ visits: { murree: null, passu: null, deosai: null, "attabad-lake": null, "hunza-valley": null }, wishes: {}, person: null }))`);
      await v.size(w, h); await v.go("/"); await v.until(`document.querySelectorAll(".truck-stickers .stamp").length === 4`); await sleep(1200);
      assert.equal(await v.run(`[...document.querySelectorAll(".truck-stickers > span")].filter((e) => e.checkVisibility()).length`), shown); await v.picture(`home-truck-${w}`);
    }
    await v.size(1280, 860);
    await v.run(`localStorage.clear()`); await v.do("Page.reload"); await sleep(600);
    await v.until(`!!document.querySelector("#paint")`); await v.run(`document.querySelector("#paint").scrollIntoView({ block: "center", behavior: "instant" })`); await sleep(7000); await v.picture("home-part");
    assert.deepEqual(await v.cookies(), []);
  },
  async "everything fits, at every width, and without motion"() {
    await Promise.all([320, 360, 390, 768, 1024, 1440].map(async (width) => {
      const v = await Visitor.arrive({ width, height: 800, calm: width === 360 });
      for (const path of ["/safarnama", "/safarnama/stamps", "/safarnama/badges", "/safarnama/crew", "/safarnama/trip", "/safarnama/trip?place=deosai", "/safarnama/card", "/safarnama/2027", "/places/passu"]) {
        await v.go(path); await v.until(`!!document.querySelector("h1")`); await sleep(900);
        if (path === "/safarnama") { await v.click("Hunza", ".passport-tile, x"); await v.click("Hunza and Nagar", "section"); await sleep(1000); await v.run("scrollTo(0, 0)"); await sleep(400); }
        assert.ok(await v.run(fits), `${path} at ${width}: ${await v.run(`[...document.querySelectorAll("main *, nav *, header *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".name-board, .north-map, .view, .book-pages, .print-rosette, .crew-scene, .memo-sheet, dialog")).slice(0, 3).map((e) => e.outerHTML.slice(0, 120)).join(" || ")`)}`);
        if (width === 320 || width === 768) await v.picture(`w${width}${path.replace(/[/?=]/g, "-")}`);
      }
      assert.deepEqual(v.errors, []);
    }));
  },
  async "a month goes on a stamp, badges follow, and both go along when someone joins"() {
    const zara = someone("Zara Khan"), v = await Visitor.arrive({ google: zara });
    await v.go("/safarnama/stamps");
    await v.until(`document.querySelectorAll(".book-page .book-stamp").length === 12`); await sleep(900); await v.picture("phone-book-empty");
    await v.click("Hunza Valley", ".book-pages"); await v.click("I’ve been here", "dialog");
    const pick = (label, value) => v.until(`(() => { const s = document.querySelector('dialog select[aria-label="${label}"]'); if (!s || s.disabled) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "${value}"); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    await pick("Year", "2024"); await pick("Month", "04");
    await v.until(`document.querySelector("dialog").innerText.includes("Blossom ink, for March and April")`);
    await v.until(`document.querySelector(".earned")?.innerText.includes("Blossom Season")`); await sleep(900); await v.picture("phone-stamp-month");
    await v.click("Done", "dialog");
    await v.until(`document.querySelector('.book-stamp[aria-label="Hunza Valley, Apr 2024"] svg').textContent === "APR 2024"`);
    await v.click("See it", ".earned"); await v.until(`location.pathname === "/safarnama/badges" && document.querySelector("dialog")?.innerText.includes("Earned: Hunza in blossom")`); await sleep(1100); await v.picture("phone-badge");
    await v.click("Close", "dialog"); await v.until(`!document.querySelector("dialog")`);
    await v.click("Alto Zindabad"); await v.click("Yes, I did", "dialog"); await v.until(`document.querySelector("dialog").innerText.includes("Share this badge")`);
    await v.click("Share this badge", "dialog"); assert.deepEqual(await v.card("badge"), [1080, 1920]);
    await v.click("Continue with Google", ".share-box");
    await v.until(`location.pathname === "/safarnama/badges" && document.querySelector(".share-box")?.innerText.includes("Save picture")`, 25_000);
    const subject = "(SELECT 'user:' || id FROM auth_users WHERE email = $1)";
    for (let i = 0; i < 40 && !(await db.query(`SELECT 1 FROM badge_claims WHERE subject = ${subject}`, [zara.email])).rowCount; i++) await sleep(100);
    assert.deepEqual((await db.query(`SELECT place, seen_on FROM visits WHERE subject = ${subject}`, [zara.email])).rows, [{ place: "hunza-valley", seen_on: "2024-04" }]);
    assert.deepEqual((await db.query(`SELECT badge FROM badge_claims WHERE subject = ${subject}`, [zara.email])).rows, [{ badge: "alto" }]);
    await v.click("Close", ".share-box"); await v.run("scrollTo(0, 0)"); await sleep(400); await v.picture("phone-badges", true);
    await v.click("Share my badges"); await v.card("badges"); await v.click("Close", ".share-box");
    // Taking a month off again.
    await v.go("/safarnama/stamps"); await v.click("Hunza Valley", ".book-pages"); await pick("Year", ""); await v.click("Done", "dialog");
    for (let i = 0; i < 40 && (await db.query(`SELECT seen_on FROM visits WHERE subject = ${subject}`, [zara.email])).rows[0].seen_on; i++) await sleep(100);
    assert.equal((await db.query(`SELECT seen_on FROM visits WHERE subject = ${subject}`, [zara.email])).rows[0].seen_on, null);
  },
  async "a public page shows what its owner said it would, compares with a friend, and is gone when taken back"() {
    const bilal = someone("Bilal Ahmed"), v = await Visitor.arrive({ google: bilal, width: 1280, height: 900 }), mine = { "hunza-valley": "2024-04", passu: "2023-10", skardu: null, deosai: "2022", naran: null, "khunjerab-pass": null, gilgit: null };
    await v.go("/icon.svg"); await v.run(`localStorage.setItem("north-passport", ${JSON.stringify(JSON.stringify({ visits: mine, wishes: { 2027: ["khaplu"] }, person: 3, claims: [], link: null }))})`);
    await v.go("/signin?next=/safarnama"); await v.click("Sign in with Google");
    await v.until(`location.pathname === "/safarnama" && document.body.innerText.includes("7 of 159 painted")`, 20_000);
    await v.click("Compare with friends"); await sleep(400); await v.picture("link-before");
    await v.click("Make my link", "dialog"); await v.until(`document.querySelector("dialog")?.innerText.includes("Your public page is on")`);
    const link = await pageOf(bilal); assert.match(link, /^[\w-]{12}$/);
    await v.until(`document.querySelector("dialog img").complete && document.querySelector("dialog img").naturalWidth === 1200`); await v.picture("link-after");
    const card = await fetch(`${SITE}/p/${link}/card.jpg`), bytes = Buffer.from(await card.arrayBuffer());
    assert.ok(card.headers.get("content-type") === "image/jpeg" && bytes.length < 300_000, `${bytes.length} bytes`); if (SHOTS) writeFileSync(join(SHOTS, "link-card.jpg"), bytes);
    // What a stranger, or a chat app, is given: the name and the places. No month, list, email or account.
    const html = await (await fetch(`${SITE}/p/${link}`)).text();
    assert.match(html, /<meta property="og:image" content="[^"]*\/p\/[\w-]{12}\/card\.jpg/); assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
    assert.match(html, /Bilal’s passport of the north/);
    for (const secret of ["2024-04", "2023-10", "khaplu", bilal.email, "Ahmed", "user:"]) assert.ok(!html.includes(secret), `the page gives away ${secret}`);
    // A friend without a map, then with one, on a phone.
    const friend = await Visitor.arrive();
    await friend.go(`/p/${link}`); await friend.until(`document.body.innerText.includes("How many do you share with Bilal?")`); await sleep(1700); await friend.picture("phone-shared", true);
    assert.ok(await friend.run(fits)); assert.deepEqual(await friend.cookies(), []);
    await friend.click("Start my map"); await friend.until(`location.pathname === "/safarnama" && document.querySelectorAll(".passport-tile").length === 12`);
    for (const place of ["Hunza", "Kalam", "Skardu"]) { await friend.click(place, ".passport-tile, x"); await sleep(150); }
    await friend.click("Compare now"); await friend.until(`location.pathname.startsWith("/p/") && document.body.innerText.toLowerCase().includes("painted together")`); await sleep(3400);
    assert.deepEqual(await friend.run(`[...document.querySelectorAll(".figure")].map((e) => Number(e.textContent))`), [8, 2, 5, 1]); await friend.picture("phone-compare", true);
    assert.ok(await friend.run(fits));
    await friend.click("Share it"); assert.deepEqual(await friend.card("together"), [1080, 1920]); await friend.click("Post", ".share-box"); await sleep(500); await friend.card("together-post"); await friend.click("Close", ".share-box");
    await friend.size(1366, 900, false); await friend.go(`/p/${link}`); await sleep(4200); await friend.picture("wide-compare", true);
    // Taken back: nothing is left at the address.
    await v.click("Take the link back", "dialog"); await v.click("Sure?", "dialog"); await v.until(`document.querySelector("dialog").innerText.includes("Taken back")`);
    assert.equal(await pageOf(bilal), null);
    for (const path of [`/p/${link}`, `/p/${link}/card.jpg`, "/p/nothing-here", "/p/aaaaaaaaaaaa"]) assert.equal((await fetch(SITE + path)).status, 404, path);
    assert.ok((await counted("passport_counts", "event = 'linked'")) > 0 && (await counted("passport_counts", "event = 'compared'")) > 0);
  },
  async "a crew: named as a guest, kept by joining, filled by friends, shared, and emptied again"() {
    const awais = someone("Muhammad Awais"), hina = someone("Hina Baig"), v = await Visitor.arrive({ google: awais });
    await v.go("/safarnama/crew"); await v.until(`!!document.querySelector(".crew-truck")`); await sleep(1200);
    await v.click("Bas 5 Minute Aur"); await v.run(`(() => { const i = document.querySelector('input[autocomplete="given-name"]'); i.focus(); i.select(); })()`); await v.do("Input.insertText", { text: "Awais" });
    await v.until(`document.querySelector(".crew-board").innerText.includes("Bas 5 Minute Aur") && document.querySelector(".crew-name").textContent === "Awais"`); // The truck is painted while it is named.
    await v.run("scrollTo(0, 0)"); await sleep(500); await v.picture("crew-start");
    assert.deepEqual(await v.cookies(), []);
    await v.click("Make our truck"); await v.until(`document.querySelector("dialog")?.innerText.includes("Your truck is ready")`); await sleep(400); await v.picture("crew-join");
    await v.click("Continue with Google", "dialog");
    await v.until(`/^\\/safarnama\\/crew\\/[\\w-]{12}$/.test(location.pathname)`, 25_000);
    const [truck] = await crewsOf(awais), path = `/safarnama/crew/${truck}`;
    await v.until(`document.body.innerText.includes("1 of 6 aboard")`);
    // A friend opens the link without an account, picks the fourth window and a photo that says where it was taken.
    const f = await Visitor.arrive({ google: hina });
    await f.go(path); await f.until(`document.body.innerText.includes("Take a seat")`); await sleep(900); await f.picture("crew-friend", true);
    assert.deepEqual(await f.cookies(), []);
    await f.click("Take window 4", ".crew-truck"); await f.until(`!!document.querySelector("dialog")`);
    await f.run(`(() => { const i = document.querySelector('dialog input[autocomplete="given-name"]'); i.focus(); i.select(); })()`); await f.do("Input.insertText", { text: "Hina" });
    const { root } = await f.do("DOM.getDocument"), { nodeId } = await f.do("DOM.querySelector", { nodeId: root.nodeId, selector: 'dialog input[type="file"]' });
    await f.do("DOM.setFileInputFiles", { nodeId, files: [withPlace] });
    await f.until(`!!document.querySelector("dialog canvas")`); await sleep(400); await f.picture("crew-seat-photo");
    await f.click("Take this seat", "dialog"); await f.until(`document.querySelector("dialog").innerText.includes("Your seat is waiting")`);
    await f.click("Continue with Google", "dialog");
    await f.until(`location.pathname === ${JSON.stringify(path)} && document.body.innerText.includes("2 of 6 aboard")`, 25_000);
    const seat = (await db.query("SELECT seat, name, face FROM crew_members WHERE crew = $1 AND seat = 4", [truck])).rows[0];
    assert.equal(seat.name, "Hina"); assert.ok(seat.face.length < 60_000 && seat.face.subarray(8, 12).toString() === "WEBP");
    for (const secret of ["Exif", "GPS", "SECRET-PLACE"]) assert.ok(!seat.face.includes(secret), `the kept photo still has ${secret}`); // Only the picture is left.
    // The first one sees it without reloading, and the rest of the crew arrives.
    for (const [n, name, person] of [[2, "Bilal", 3], [3, "Sana", 4], [5, "Omar", 5], [6, "Zara", 6]]) await db.query("INSERT INTO crew_members (crew, seat, subject, name, person) VALUES ($1, $2, $3, $4, $5)", [truck, n, `user:extra-${truck}-${n}`, name, person]);
    await v.run(`document.dispatchEvent(new Event("visibilitychange"))`); await v.until(`document.body.innerText.includes("6 of 6 aboard")`); await v.until(`[...document.querySelectorAll(".crew-ring img")].every((i) => i.complete && i.naturalWidth)`);
    await sleep(2200); await v.picture("crew-full", true); assert.ok(await v.run(fits));
    await v.click("Share our truck"); assert.deepEqual(await v.card("crew"), [1080, 1920]); await v.click("Post", ".share-box"); await sleep(700); await v.card("crew-post");
    const before = v.sent.length, { root: r2 } = await v.do("DOM.getDocument"), pick = await v.do("DOM.querySelector", { nodeId: r2.nodeId, selector: 'input[aria-label="Our group photo"]' });
    await v.do("DOM.setFileInputFiles", { nodeId: pick.nodeId, files: [withPlace] }); await v.until(`document.querySelector(".share-box").innerText.includes("Use another group photo")`); await sleep(1200); await v.card("crew-group");
    assert.ok(!v.sent.slice(before).some((url) => url.includes("/api/")), "the group photo stays on the phone"); await v.click("Close", ".share-box");
    // The chat picture, and what a stranger is told.
    const html = await (await fetch(SITE + path)).text(), card = await fetch(`${SITE}${path}/card.jpg`), bytes = Buffer.from(await card.arrayBuffer());
    assert.ok(card.ok && bytes.length < 300_000, `${bytes.length} bytes`); if (SHOTS) writeFileSync(join(SHOTS, "crew-link.jpg"), bytes);
    assert.match(html, /<meta name="robots" content="noindex, nofollow"/); assert.match(html, /Bas 5 Minute Aur: Hunza Valley/);
    for (const secret of [awais.email, hina.email, "user:", "Baig"]) assert.ok(!html.includes(secret), `the page gives away ${secret}`);
    // No way in for anything but a small picture, and none from another site.
    const sit = (body, headers = {}) => f.run(`fetch("/api/crews/${truck}/seat", { method: "POST", body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`);
    assert.equal(await sit({ called: "Hina", person: 2, face: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>").toString("base64") }), 422);
    assert.equal(await sit({ called: "Hina", person: 2, face: "A".repeat(230_000) }), 413); assert.equal(await sit({ called: "Hina", person: 2, seat: 2 }), 409);
    assert.equal((await fetch(`${SITE}/api/crews/${truck}/seat`, { method: "POST", headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" }, body: "{}" })).status, 403);
    assert.equal((await fetch(`${SITE}/api/crews/${truck}/faces/4`)).headers.get("content-type"), "image/webp");
    // Hina goes back to a painted traveler, and her photo is gone. Then the owner empties a window, and a friend gets off.
    await f.do("Page.reload"); await f.click("Change", ".crew-seat"); await f.click("Painted me", "dialog"); await f.click("Save", "dialog"); await f.until(`!document.querySelector("dialog")`);
    assert.equal((await db.query("SELECT face FROM crew_members WHERE crew = $1 AND seat = 4", [truck])).rows[0].face, null); assert.equal((await fetch(`${SITE}/api/crews/${truck}/faces/4`)).status, 404);
    await v.click("Remove Zara", ".crew-seat"); await v.click("Sure?", ".crew-seat"); await v.until(`document.body.innerText.includes("5 of 6 aboard")`);
    await f.click("Get off this truck"); await f.click("Sure? Get off"); await f.until(`document.body.innerText.includes("Take a seat")`);
    await v.go("/safarnama/crew"); await v.until(`document.body.innerText.includes("Your trucks")`); await sleep(700); await v.picture("crew-list");
    await v.click("Bas 5 Minute Aur", "main"); await v.until(`location.pathname === ${JSON.stringify(path)}`);
    await v.click("Delete the truck"); await v.click("Sure? It goes for everyone"); await v.until(`location.pathname === "/safarnama/crew"`);
    for (const gone of [path, `${path}/card.jpg`, `/api/crews/${truck}`, "/safarnama/crew/nothing-here"]) assert.equal((await fetch(SITE + gone)).status, 404, gone);
  },
  async "a trip page: photos chosen as a guest, kept by joining, shown to friends, and gone again"() {
    const omar = someone("Omar Khan"), v = await Visitor.arrive({ google: omar }), photos = ["attabad-lake", "passu", "khunjerab-pass"].map((n) => `public/photos/${n}.webp`).filter((f) => existsSync(f)).map((f) => resolve(f));
    const files = async (selector, list) => { const { root } = await v.do("DOM.getDocument"), { nodeId } = await v.do("DOM.querySelector", { nodeId: root.nodeId, selector }); await v.do("DOM.setFileInputFiles", { nodeId, files: list }); };
    const fill = async (selector, text) => { await v.run(`(() => { const i = document.querySelector('${selector}'); i.focus(); i.select(); })()`); await v.do("Input.insertText", { text }); };
    const select = (selector, value) => v.until(`(() => { const s = document.querySelector('${selector}'); if (!s || s.disabled) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "${value}"); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    await v.go("/safarnama/trip"); await v.until(`document.querySelectorAll(".memo-frame[data-free]").length === 3 && Object.keys(document.querySelector(".memo-frame")).some((k) => k.startsWith("__reactProps"))`); await sleep(1300); await v.picture("trip-empty", true);
    await files('input[aria-label="Your photos"]', [withPlace, ...photos.slice(1), photos[0]]); // One more than there is room for.
    await v.until(`document.querySelector("dialog")?.innerText.includes("Photo 1 of 3")`); await sleep(500); await v.picture("trip-photo");
    for (const [i, [place, words]] of [["attabad-lake", "Attabad, day 3"], ["passu", "The Cones at last"], ["khunjerab-pass", "4,706 m. Cold!"]].entries()) {
      await v.until(`document.querySelector("dialog")?.innerText.includes("Photo ${i + 1} of 3")`); await select("dialog select", place); await fill("dialog input.field", words); await v.click("Done", "dialog"); await sleep(250);
    }
    await v.until(`!document.querySelector("dialog")`); await fill('input[placeholder="Hunza in six days"]', "Hunza in six days"); await fill('input[placeholder^="Your name"]', "Omar"); await select('select[aria-label="Year"]', "2026"); await select('select[aria-label="Month"]', "06");
    await v.until(`document.querySelector(".memo-sheet").innerText.includes("Omar, June 2026")`);
    assert.match(await v.run(`document.querySelector(".memo-fact").textContent`), /^Up to 4,706 m at Khunjerab/);
    await sleep(1300); await v.run("scrollTo(0, 0)"); await sleep(300); await v.picture("trip-guest", true); assert.ok(await v.run(fits)); assert.deepEqual(await v.cookies(), []);
    // Only the picture: nothing leaves the phone, also through joining on a slow one.
    await v.click("Only make the picture"); assert.deepEqual(await v.card("trip-guest"), [1080, 1920]); await v.click("Close", ".share-box"); assert.ok(!v.sent.some((url) => url.includes("/api/pages")));
    await v.run(slowStorage);
    await v.click("Keep this page"); await v.until(`document.querySelector("dialog")?.innerText.includes("Your page is ready")`); await sleep(400); await v.picture("trip-join");
    await v.click("Continue with Google", "dialog");
    await v.until(`/^\\/safarnama\\/trip\\/[\\w-]{12}$/.test(location.pathname) && document.body.innerText.includes("Share the picture")`, 30_000);
    const subject = (await db.query("SELECT 'user:' || id s FROM auth_users WHERE email = $1", [omar.email])).rows[0].s, rows = async () => (await db.query("SELECT t.id, t.place, t.caption, t.photo FROM trip_photos t JOIN trip_pages p ON p.id = t.page WHERE p.subject = $1 ORDER BY t.position", [subject])).rows;
    const first = await rows(), [{ id }] = (await db.query("SELECT id FROM trip_pages WHERE subject = $1", [subject])).rows;
    assert.deepEqual(first.map((r) => [r.place, r.caption, r.photo?.subarray(8, 12).toString()]), [["attabad-lake", "Attabad, day 3", "WEBP"], ["passu", "The Cones at last", "WEBP"], ["khunjerab-pass", "4,706 m. Cold!", "WEBP"]]);
    for (const r of first) for (const secret of ["Exif", "GPS", "SECRET-PLACE"]) assert.ok(!r.photo.includes(secret) && r.photo.length <= 180_000, `a kept photo has ${secret} or is too large`);
    await v.until(`[...document.querySelectorAll(".memo-photo img")].every((i) => i.complete && i.naturalWidth === 1000)`); await sleep(1500); await v.picture("trip-kept", true);
    await v.click("Share the picture"); assert.deepEqual(await v.card("trip"), [1080, 1920]); await v.click("Post", ".share-box"); await sleep(700); assert.deepEqual(await v.card("trip-post"), [1080, 1350]); await v.click("Close", ".share-box");
    // A change saves itself and sends no photo again; the other photos stay the same rows.
    const big = v.largest; v.largest = 0; await v.click("Change photo 2", ".memo-sheet"); await fill("dialog input.field", "Passu Cones"); await v.click("Done", "dialog");
    for (let i = 0; i < 50 && (await rows())[1].caption !== "Passu Cones"; i++) await sleep(100);
    const second = await rows(); assert.equal(second[1].caption, "Passu Cones"); assert.deepEqual(second.map((r) => r.id), first.map((r) => r.id)); assert.ok(v.largest < 3000 && big > v.largest, `a small change sent ${v.largest} bytes`);
    await v.click("Paint them", "main"); for (let i = 0; i < 40 && (await saved(omar)).length < 3; i++) await sleep(100); assert.deepEqual(await saved(omar), ["attabad-lake", "khunjerab-pass", "passu"]);
    // Nobody else sees it until there is a link.
    for (const path of [`/safarnama/trip/${id}`, `/safarnama/trip/${id}/card.jpg`, `/api/pages/${id}/photos/${first[0].id}`]) assert.equal((await fetch(SITE + path)).status, 404, path);
    await v.click("Make a link"); await v.until(`document.body.innerText.includes("Your link is on")`); const [{ link }] = (await db.query("SELECT link FROM trip_pages WHERE id = $1", [id])).rows; assert.ok(link && link !== id);
    const html = await (await fetch(`${SITE}/safarnama/trip/${link}`)).text(), card = await fetch(`${SITE}/safarnama/trip/${link}/card.jpg`), bytes = Buffer.from(await card.arrayBuffer());
    assert.ok(card.ok && bytes.length < 300_000, `${bytes.length} bytes`); if (SHOTS) writeFileSync(join(SHOTS, "trip-link.jpg"), bytes);
    assert.match(html, /<meta name="robots" content="noindex, nofollow"/); assert.match(html, /<meta property="og:image" content="[^"]*\/trip\/[\w-]{12}\/card\.jpg/); for (const secret of [omar.email, "user:", "Khan", id]) assert.ok(!html.includes(secret), `the page gives away ${secret}`);
    const f = await Visitor.arrive({ width: 1280, height: 860 }); await f.go(`/safarnama/trip/${link}`); await f.until(`document.body.innerText.includes("Where they were")`); await sleep(1900); await f.picture("trip-friend-wide"); assert.ok(await f.run(fits)); assert.deepEqual(await f.cookies(), []);
    await f.size(390, 844); await f.go(`/safarnama/trip/${link}`); await sleep(2200); await f.picture("trip-friend", true); assert.ok(await f.run(fits)); assert.deepEqual(f.errors, []);
    // No way in for anything but a picture, and none from another site or without an account.
    const post = (who_, item) => who_.run(`fetch("/api/pages/${id}", { method: "POST", body: ${JSON.stringify(JSON.stringify({ title: "x", called: "x", items: [{ place: "passu", ...item }] }))} }).then((r) => r.status)`);
    assert.equal(await post(v, { photo: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64") }), 422); assert.equal(await post(v, { photo: "A".repeat(2_700_000) }), 413); assert.equal(await post(f, {}), 403);
    assert.equal((await fetch(`${SITE}/api/pages`, { method: "POST", headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" }, body: "{}" })).status, 403);
    await v.click("Take the link back"); await v.click("Sure?"); await v.until(`document.body.innerText.includes("Taken back")`);
    for (const path of [`/safarnama/trip/${link}`, `/safarnama/trip/${link}/card.jpg`, `/api/pages/${link}/photos/${first[0].id}`]) assert.equal((await fetch(SITE + path)).status, 404, path);
    await v.go("/safarnama/trip"); await v.until(`document.body.innerText.includes("Your trip pages")`); await sleep(600); await v.picture("trip-list");
    // One that starts from a trip planned here brings its title, place and road along.
    const plan = (await db.query("INSERT INTO trips (id, subject, plan) SELECT gen_random_uuid(), $1, plan FROM trips WHERE plan->'live'->'route'->>'distance_km' IS NOT NULL LIMIT 1 RETURNING id, plan->'preferences'->>'destination' AS place, plan->'live'->'route'->>'distance_km' AS km", [subject])).rows[0];
    if (!plan) console.log("     (no planned trip in the local database, so starting from one was not looked at)");
    else { await v.go(`/trips/${plan.id}`); await v.click("Make a trip page"); await v.until(`location.pathname === "/safarnama/trip" && document.querySelector(".memo-title")?.textContent.startsWith(${JSON.stringify(`${plan.place} in `)})`); assert.ok((await v.run(`document.querySelector(".memo-fact").textContent`)).startsWith(`${Number(plan.km).toLocaleString("en")} km by road`)); await sleep(1200); await v.picture("trip-planned"); await db.query("DELETE FROM trips WHERE id = $1", [plan.id]); }
    await v.go(`/safarnama/trip/${id}`); await v.click("Delete this page"); await v.click("Sure?"); await v.until(`location.pathname === "/safarnama/trip"`); assert.deepEqual(await rows(), []); assert.deepEqual(v.errors, []);
  },
  async "odd trips still look right on a page: one photo, two, long words and Urdu"() {
    const v = await Visitor.arrive(), art = (place, caption = "") => ({ place, caption, photo: false });
    for (const [file, title, called, items, fact] of [["one", "Fairy Meadows at last", "Sana", [art("fairy-meadows", "Nanga Parbat said salam")], ""], ["two", "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW", "Muhammad Shehryar Khan Yousafzai", [art("deosai", "WWWWWWWWWWWWWWWWWWWWWWWWWWWW"), art("rakaposhi", "Bas 5 minute aur")], "Up to 3,895 m at Deosai"], ["urdu", "ہنزہ میں چھ دن", "بلال", [art("hunza-valley", "چائے کا وقت"), art("passu", "سردی بہت تھی"), art("attabad-lake")], null]]) {
      await v.go("/icon.svg"); await v.run(`localStorage.setItem("north-trip", ${JSON.stringify(JSON.stringify({ title, called, year: "2026", month: "10", km: null, items }))})`);
      await v.go("/safarnama/trip"); await v.until(`document.querySelectorAll(".memo-frame:not([data-free])").length === ${items.length}`); await sleep(1500); await v.picture(`trip-odd-${file}`); assert.ok(await v.run(fits), file);
      assert.ok(await v.run(`[...document.querySelectorAll(".memo-title, .memo-words")].every((e) => e.scrollWidth <= e.clientWidth + 2)`), `${file}: words too wide: ${await v.run(`[...document.querySelectorAll(".memo-title, .memo-words")].map((e) => e.scrollWidth + " in " + e.clientWidth).join()`)}`); if (fact !== null) assert.equal((await v.run(`document.querySelector(".memo-fact").textContent`)).trim(), fact);
      await v.click("Only make the picture"); await v.card(`trip-${file}`); await v.click("Post", ".share-box"); await sleep(700); await v.card(`trip-${file}-post`); await v.click("Close", ".share-box");
    }
  },
  async "nobody can read or fake a passport from outside"() {
    assert.equal((await fetch(`${SITE}/api/public/aaaaaaaaaaaa`)).status, 404); // The website never passes that call on.
    const v = await Visitor.arrive();
    await v.go("/safarnama"); await v.until(`!!document.querySelector("h1")`);
    assert.ok([403, 503].includes(await v.run(`fetch("/api/passport").then((r) => r.status)`)));
    for (const body of [{ event: "shared-everything" }, { event: "started; DROP" }, {}]) assert.equal(await v.run(`fetch("/api/invite", { method: "POST", body: '${JSON.stringify(body)}' }).then((r) => r.status)`), 400);
    assert.equal((await fetch(`${SITE}/api/passport`, { method: "POST", headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" }, body: JSON.stringify({ add: { passu: null } }) })).status, 403);
    for (const [path, status] of [["/safarnama/2026", 404], ["/safarnama/2031", 404], ["/safarnama/abc", 404], ["/safarnama/2027", 200]]) assert.equal((await fetch(SITE + path)).status, status, path);
  },
};

// A photo that says where it was taken, as phones write it.
const withPlace = join(folder, "with-place.jpg");
writeFileSync(withPlace, await (await import("sharp")).default(existsSync("../data/safarnama/mine.jpg") ? "../data/safarnama/mine.jpg" : "public/photos/passu.webp").resize(900).withExif({ IFD0: { ImageDescription: "SECRET-PLACE" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "34/1 49/1 46/1" } }).jpeg().toBuffer());
assert.ok(readFileSync(withPlace).includes("SECRET-PLACE"));

const counts = Object.fromEntries(await Promise.all(["invites", "signups", "passport_counts"].map(async (t) => [t, (await db.query(`SELECT *, day::text AS day FROM ${t}`)).rows])));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3110"], { stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, NODE_OPTIONS: "--import ./test/stand-in-google.mjs", BETTER_AUTH_URL: SITE, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", RESEND_API_KEY: "test", MAIL_FROM: "North Tours <north@example.test>", TEST_MAILBOX: join(folder, "mail.jsonl") } });
const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(folder, "browser")}`, "about:blank"], { stdio: "ignore" });
let failed = 0;
try {
  let address;
  for (let i = 0; i < 80 && !address; i++, await sleep(200)) address = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).then((v) => v.webSocketDebuggerUrl, () => null);
  for (let i = 0; i < 80 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await sleep(250);
  socket = new WebSocket(address);
  await new Promise((r) => { socket.onopen = r; });
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data), v = pages.get(m.sessionId);
    if (m.id) { answers.get(m.id)?.(m); answers.delete(m.id); }
    else if (m.method === "Fetch.requestPaused") v.paused(m.params).catch((error) => console.log("  ", error.message));
    else if (m.method === "Network.requestWillBeSent") { v.sent.push(m.params.request.url); v.largest = Math.max(v.largest ?? 0, m.params.request.postData?.length ?? 0, Number(m.params.request.headers["Content-Length"] ?? 0)); }
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "warning") v.warnings.push(m.params.args.map((a) => a.value).join(" "));
    else if (m.method === "Runtime.exceptionThrown") v.errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300) ?? m.params.exceptionDetails.text);
  };
  const wanted = Object.entries(checks).filter(([name]) => !ONLY || name.includes(ONLY));
  assert.ok(wanted.length, `no check has "${ONLY}" in its name`);
  const next = wanted.values(); // Six at a time: more than that and the computer itself is the slow phone.
  await Promise.all(Array.from({ length: 6 }, async () => { for (const [name, check] of next) try { await check(); console.log("ok  ", name); } catch (error) { failed++; console.log("FAIL", name, "\n", error.message, error.stack?.split("\n").find((l) => l.includes("passport.mjs:"))); } }));
} finally {
  server.kill(); browser.kill();
  const subjects = (await db.query("SELECT 'user:' || id s FROM auth_users WHERE email = ANY($1)", [people])).rows.map((r) => r.s);
  for (const table of ["visits", "wishes", "passports", "badge_claims", "crews", "crew_members", "trip_pages", "requests"]) await db.query(`DELETE FROM ${table} WHERE subject = ANY($1)`, [subjects]);
  await db.query("DELETE FROM auth_users WHERE email = ANY($1)", [people]);
  for (const [table, rows] of Object.entries(counts)) { await db.query(`DELETE FROM ${table}`); for (const r of rows) await db.query(`INSERT INTO ${table} (${Object.keys(r)}) VALUES (${Object.keys(r).map((_, i) => `$${i + 1}`)})`, Object.values(r)); } // The local counts from before go back.
  await db.end();
}
if (failed) process.exit(1);
console.log("Passport checks passed.");
process.exit(0);
