import assert from "node:assert/strict";
import { test } from "node:test";
import { citationLinks } from "./text.ts";
import { clientAddress, isAllowed, isSameOrigin, safeNext } from "./routes.ts";
import { Problem, run, takeEvents } from "./stream.ts";

const id = "7f7dc4a4-2f6f-4b57-9f0b-0a1b2c3d4e5f";
const sse = (...parts: string[]) => new Response(new ReadableStream({
  start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); },
}));
const step = 'event: step\ndata: {"label":"a"}\n\n';
const answer = 'event: answer\ndata: {"ok":"é"}\n\n';
const refusal = (status: number, code: string) => Response.json({ error: { code, message: code } }, { status });

/** Plays back responses (or network failures) and counts requests. */
function server(...replies: (Response | Error)[]) {
  const bodies: string[] = [];
  const fetcher = (async (_: unknown, init: RequestInit) => {
    bodies.push(String(init.body));
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected request");
    if (reply instanceof Error) throw reply;
    return reply;
  }) as typeof fetch;
  return { bodies, go: (seen: string[] = []) => run<{ ok: string }>("/api/chat", { request_id: id }, (e) => seen.push(e.name), { fetcher, wait: async () => {} }) };
}

test("events split anywhere are put back together, heartbeats ignored", async () => {
  const text = step + ": waiting\n\n" + answer;
  for (let cut = 1; cut < text.length; cut++) {
    const seen: string[] = [];
    assert.deepEqual(await server(sse(text.slice(0, cut), text.slice(cut))).go(seen), { ok: "é" });
    assert.deepEqual(seen, ["step"]);
  }
  assert.deepEqual(takeEvents("event: st"), { events: [], rest: "event: st" });
});

test("a dropped stream resends the same request until the saved answer is there", async () => {
  const s = server(sse(step), refusal(409, "duplicate"), refusal(409, "duplicate"), sse(answer));
  assert.deepEqual(await s.go(), { ok: "é" });
  assert.equal(s.bodies.length, 4);
  assert.equal(new Set(s.bodies).size, 1);
});

test("refusals and failures are final; an outage gives up", async () => {
  for (const [reply, code] of [[refusal(429, "quota"), "quota"], [refusal(409, "duplicate"), "duplicate"], [refusal(503, "unavailable"), "unavailable"],
                               [sse(step, 'event: error\ndata: {"code":"failed","message":"x"}\n\n'), "failed"]] as const) {
    const s = server(reply);
    await assert.rejects(s.go(), (e) => e instanceof Problem && e.code === code);
    assert.equal(s.bodies.length, 1);
  }
  const down = server(...Array.from({ length: 5 }, () => new TypeError("offline")));
  await assert.rejects(down.go(), (e) => e instanceof Problem && e.code === "offline");
});

test("a quick follow-up waits out the pause between questions, but not forever", async () => {
  assert.deepEqual(await server(refusal(429, "cooldown"), refusal(429, "cooldown"), sse(answer)).go(), { ok: "é" });
  await assert.rejects(server(...Array.from({ length: 6 }, () => refusal(429, "cooldown"))).go(), (e) => e instanceof Problem && e.code === "cooldown");
});

test("only the listed API calls pass, and only from this site", () => {
  for (const [method, path] of [["GET", "config"], ["POST", "chat"], ["DELETE", `trips/${id}`], ["GET", `trips/${id}/export/ics`]] as const) assert.ok(isAllowed(method, path), path);
  for (const [method, path] of [["DELETE", "me"], ["POST", "claim"], ["GET", "../health"], ["POST", `trips/${id}`], ["GET", `trips/${id}/../../health`], ["GET", `trips/${id}/export/exe`], ["GET", "config/x"], ["GET", ""]] as const) assert.ok(!isAllowed(method, path), path);
  assert.ok(isSameOrigin(new Headers({ "sec-fetch-site": "same-origin" })));
  assert.ok(isSameOrigin(new Headers({ origin: "https://a.test", host: "a.test" })));
  for (const h of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://b.test", host: "a.test" }, { origin: "null", host: "a.test" }, {}]) assert.ok(!isSameOrigin(new Headers(h as Record<string, string>)));
});

test("the visitor's address is the one our web server saw", () => {
  assert.equal(clientAddress("1.2.3.4, 203.0.113.9"), "203.0.113.9"); // The first part can be invented by the visitor.
  assert.equal(clientAddress("::ffff:203.0.113.9"), "203.0.113.9");
  for (const local of [null, "", "::1", "127.0.0.1", "::ffff:127.0.0.1"]) assert.equal(clientAddress(local), null);
});

test("signing in only ever returns to this site", () => {
  for (const ok of ["/ask", "/trips?days=4&to=Naran", "/trips/7f7d"]) assert.equal(safeNext(ok), ok);
  for (const bad of [undefined, null, "", "ask", "//evil.test", "/\\evil.test", "https://evil.test", "/a b", "/a\nSet-Cookie:x", `/${"a".repeat(400)}`]) assert.equal(safeNext(bad), "/ask");
});

test("citations become links; other brackets and prices stay text", () => {
  assert.equal(citationLinks("Go. [^1] [^12] Costs $15 [sic]."), "Go. [1](#cite-1)[12](#cite-12) Costs $15 [sic].");
});
