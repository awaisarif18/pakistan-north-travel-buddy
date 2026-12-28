// Nothing may be wider than a phone: opens pages at three phone widths in an installed Edge or Chrome and scrolls the landing page through.
//   npm run build && npm run test:phone        (BROWSER=path to use another Chromium)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = "http://localhost:3108", PORT = 9477;
const BROWSER = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
assert.ok(BROWSER, "No Edge or Chrome found; set BROWSER.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3108"], { stdio: "ignore", env: { ...process.env, API_URL: "" } });
const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "north-phone-"))}`, "about:blank"], { stdio: "ignore" });
try {
  let tab;
  for (let i = 0; i < 80 && !tab; i++, await sleep(200)) tab = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === "page"), () => null);
  for (let i = 0; i < 80 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await sleep(250);
  const socket = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { socket.onopen = r; });
  socket.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
  let id = 0;
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const problems = [];
  // The body clips what sticks out, so measure the elements themselves, except inside boxes that hide or scroll their own content.
  const wide = `(() => { const own = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return true; return false; };
    return [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > document.documentElement.clientWidth + 1 && getComputedStyle(e).visibility === "visible" && !own(e); }).slice(0, 3).map((e) => e.tagName + "." + String(e.className?.baseVal ?? e.className).slice(0, 50)).join(", "); })()`;
  for (const width of [390, 360, 320]) {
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
  }
  assert.deepEqual(problems, []);
  console.log("Phone checks passed.");
} finally { server.kill(); browser.kill(); }
