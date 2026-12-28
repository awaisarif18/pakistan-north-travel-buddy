// Nothing may be wider than a phone, and the landing page's truck must behave: opens pages in an installed Edge or Chrome.
//   npm run build && npm run test:phone        (BROWSER=path to use another Chromium)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = "http://localhost:3108", PORT = 9477;
const BROWSER = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
assert.ok(BROWSER, "No Edge or Chrome found; set BROWSER.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3108"], { stdio: "ignore", env: { ...process.env, API_URL: "" } });
const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "north-phone-"))}`, "about:blank"], { stdio: "ignore" });
try {
  for (let i = 0; i < 80 && !(await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok, () => false)); i++) await sleep(200);
  for (let i = 0; i < 80 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await sleep(250);
  /** A tab of its own, so that the parts can run side by side. */
  const open = async () => {
    const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()), socket = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
    await new Promise((r) => { socket.onopen = r; });
    socket.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
    let id = 0;
    const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
    const run = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true })).result?.value;
    await Promise.all([send("Page.enable"), send("Emulation.setFocusEmulationEnabled", { enabled: true })]);
    return { send, run };
  };
  const problems = [];
  // The body clips what sticks out, so measure the elements themselves, except inside boxes that hide or scroll their own content.
  const wide = `(() => { const own = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return true; return false; };
    return [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > document.documentElement.clientWidth + 1 && getComputedStyle(e).visibility === "visible" && !own(e); }).slice(0, 3).map((e) => e.tagName + "." + String(e.className?.baseVal ?? e.className).slice(0, 50)).join(", "); })()`;
  const parts = [390, 360, 320].map(async (width) => {
    const { send, run } = await open();
    await send("Emulation.setDeviceMetricsOverride", { width, height: 700, deviceScaleFactor: 1, mobile: true });
    for (const path of ["/", "/places", "/places/ratti-gali-lake", "/places/hunza-valley", "/photos", "/privacy"]) {
      await send("Page.navigate", { url: SITE + path });
      await sleep(900);
      const stops = path === "/" ? 24 : 1;
      for (let i = 0; i < stops; i++) {
        const found = await run(`(async () => { scrollTo({ top: document.documentElement.scrollHeight * ${i / stops}, behavior: "instant" }); await new Promise((r) => setTimeout(r, ${stops > 1 ? 120 : 0})); return ${wide}; })()`);
        if (found) { problems.push(`${path} at ${width} px: ${found}`); break; }
      }
    }
  });
  // While the truck drives off, everything on it goes with it: a ring stays on its window, and the question box has left the bumper before the truck shrinks.
  parts.push(...[[973, 788], [1366, 700], [390, 780]].map(async ([width, height]) => {
    const { send, run } = await open();
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await send("Page.navigate", { url: `${SITE}/` });
    await sleep(1500);
    for (const share of [0, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.3, 0.1, 0]) {
      const seen = JSON.parse(await run(`(async () => { scrollTo({ top: innerHeight * ${share}, behavior: "instant" }); await new Promise((r) => setTimeout(r, 450));
        const at = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
        return JSON.stringify({ window: at(".truck-drive .truck-window-0"), ring: at(".truck-hands .truck-window-0"), plate: at(".truck-plate"), box: at(".journey-bar"), whole: document.querySelector(".truck-drive .truck").offsetWidth, truck: at(".truck-drive .truck")[2] }); })()`));
      if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `drive-${width}-${share}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      if (seen.ring.some((v, i) => Math.abs(v - seen.window[i]) > 1.5)) problems.push(`the ring is off its window at ${width} px, ${share} of a screen down: ${seen.ring.map(Math.round)} and ${seen.window.map(Math.round)}`);
      if (seen.truck < seen.whole * 0.97 && seen.box[1] < seen.plate[1] + seen.plate[3] - 1) problems.push(`the question box is still on the plate at ${width} px, ${share} of a screen down`);
    }
  }));
  parts.push((async () => {
  const { send, run } = await open();
  for (const [width, height] of [[1254, 573], [1200, 630], [1366, 700], [1920, 960], [973, 788], [390, 780], [360, 640]]) { // The words on the boards end above the question box.
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await send("Page.navigate", { url: `${SITE}/` });
    await sleep(1200);
    const over = await run(`Math.round(document.querySelector(".truck-board p").getBoundingClientRect().bottom - document.querySelector(".journey-bar").getBoundingClientRect().top)`);
    if (over > 0) problems.push(`the words run ${over} px under the question box at ${width} by ${height}`);
    if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `rest-${width}x${height}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  }
  // Standing there: the painting changes by itself until someone picks a window, the horn answers, and a member is greeted by name.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `{ const real = fetch; window.fetch = (url, options) => (String(url).endsWith("/api/viewer") ? Promise.resolve(Response.json({ name: "Muhammad Awais", canSignIn: true })) : real(url, options)); }` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 700, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${SITE}/` });
  await sleep(2500);
  const on = () => run(`document.querySelector(".truck-pick[aria-pressed=true]").title`);
  assert.equal(await run(`document.querySelector("h1").innerText.replace(/\\s+/g, " ")`), "Welcome back, Awais");
  assert.equal(await on(), "Ratti Gali Lake");
  assert.equal(await run(`document.querySelector(".truck-scene").hasAttribute("data-running")`), true); // The engine starts.
  await sleep(5500);
  assert.equal(await on(), "Mahodand Lake");
  assert.equal(await run(`document.querySelector(".truck-scene").hasAttribute("data-running")`), false); // And does not run for ever.
  await run(`document.querySelector('.truck-pick[title="Passu"]').click()`);
  await sleep(7500);
  assert.equal(await on(), "Passu");
  await run(`document.querySelector(".truck-horn").click()`);
  await sleep(200);
  assert.equal(await run(`!!document.querySelector(".truck-honk") && document.querySelector(".truck-scene").hasAttribute("data-running")`), true);
  })());
  await Promise.all(parts);
  assert.deepEqual(problems, []);
  console.log("Phone checks passed.");
} finally { server.kill(); browser.kill(); }
