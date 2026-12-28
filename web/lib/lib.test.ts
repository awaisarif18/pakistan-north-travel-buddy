import assert from "node:assert/strict";
import { test } from "node:test";
import { citationLinks, opensAt } from "./text.ts";
import { existsSync } from "node:fs";
import content from "../content/places.json" with { type: "json" };
import photos from "../content/photos.json" with { type: "json" };
import names from "../content/names.json" with { type: "json" };
import { monthsIn } from "./season.ts";
import { airAt, boilsAt } from "./height.ts";
import { find, spans } from "./wishes.ts";
import { forBoard, isLatin, rowsOf, widthOf } from "./lettering.ts";
import { calledBy } from "./viewer.ts";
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
  for (const bad of [undefined, null, "", "ask", "//evil.test", "/\\evil.test", "https://evil.test", "/a b", "/a\nSet-Cookie:x", `/${"a".repeat(700)}`]) assert.equal(safeNext(bad), "/ask");
});

test("seasons in words become months", () => {
  assert.deepEqual(monthsIn("June to September"), [5, 6, 7, 8]);
  assert.deepEqual(monthsIn("December to February for the ice caves"), [0, 1, 11]);
  assert.deepEqual(monthsIn("Mid-June to mid-September"), [5, 6, 7, 8]);
  assert.deepEqual(monthsIn("July and August"), [6, 7]);
  for (const none of [null, "Summer only", "Spring, summer or autumn"]) assert.deepEqual(monthsIn(none), []);
});

test("the climb's air and boiling points match the standard atmosphere", () => {
  assert.equal(Math.round(airAt(0) * 100), 100);
  assert.ok(Math.abs(airAt(5000) - 0.533) < 0.002 && Math.abs(airAt(8611) - 0.325) < 0.004);
  assert.ok(Math.abs(boilsAt(0) - 100) < 0.01 && Math.abs(boilsAt(3000) - 90) < 0.6);
});

test("the trip sentence finds places in season, says when more days are needed, and offers something else out of season", () => {
  const place = (slug: string, days: number, months: number[]) => ({ slug, name: slug, to: slug, days, months, words: "", picture: "", focus: 50, credit: null });
  const wishes = { "a lake": [place("near", 3, [5, 6, 7]), place("far", 10, [4, 5, 6])], "a glacier": [place("ice", 7, [0, 1, 11])] };
  const names = (f: ReturnType<typeof find>) => (f.kind === "yes" ? f.places.map((p) => p.slug) : f.kind);
  assert.deepEqual(names(find(wishes, "a lake", 5, 10)), ["near", "far"]);
  assert.deepEqual(names(find(wishes, "a lake", 5, 5)), ["near"]);
  const short = find(wishes, "a lake", 4, 5), winter = find(wishes, "a lake", 0, 5);
  assert.ok(short.kind === "days" && short.place.slug === "far");
  assert.ok(winter.kind === "month" && winter.instead[0]!.place.slug === "ice" && spans(winter.months) === "May to August");
  assert.equal(spans([0, 1, 4, 11]), "May, December to February");
});

test("every place page has its text, a known region, and a picture when it is on the map", () => {
  const slugs = new Set(content.places.map((p) => p.slug)), regions = new Set(content.regions.map((r) => r.slug));
  assert.equal(slugs.size, content.places.length);
  for (const p of content.places) {
    assert.ok(p.lead.length > 40 && regions.has(p.region), p.slug);
    if (p.pin) for (const size of ["", "-small"]) assert.ok(existsSync(new URL(`../public/views/${p.slug}${size}.webp`, import.meta.url)), `${p.slug}${size}`);
    assert.doesNotMatch([p.lead, p.getting_there, p.visit, p.stay, p.tips].join(" "), /PKR|\$\d|https?:|\bthe guide\b|your list/i, p.slug);
  }
  for (const slug of Object.values(names)) assert.ok(slugs.has(slug), slug);
});

test("every photo is there, credited, and under a licence that allows reuse", () => {
  const slugs = new Set(content.places.map((p) => p.slug)), rows = Object.entries(photos as Record<string, { file: string; artist: string; licence: string; page: string; alt: string }[]>);
  assert.ok(rows.length > 20);
  for (const [slug, list] of rows) for (const p of list) {
    for (const size of ["", "-small"]) assert.ok(existsSync(new URL(`../public/photos/${p.file}${size}.webp`, import.meta.url)), p.file);
    assert.match(p.licence, /^(CC0|CC BY(-SA)? \d|Public domain)/, p.file);
    assert.ok(p.artist.length > 1 && !/[<>]/.test(p.artist) && p.alt.length > 2 && p.page.startsWith("https://commons.wikimedia.org/wiki/File:"), p.file);
    assert.ok(slugs.has(slug) || slug === "islamabad", slug);
  }
});

test("someone who ran out is told when to come back", () => {
  const now = new Date(2026, 5, 1, 15, 0);
  assert.equal(opensAt(new Date(2026, 5, 1, 16, 15).toISOString(), now), "at 4:15 pm");
  assert.equal(opensAt(new Date(2026, 5, 2, 9, 5).toISOString(), now), "tomorrow at 9:05 am");
  assert.equal(opensAt(null, now), "within a day");
});

test("citations become links; other brackets and prices stay text", () => {
  assert.equal(citationLinks("Go. [^1] [^12] Costs $15 [sic]."), "Go. [1](#cite-1)[12](#cite-12) Costs $15 [sic].");
});

test("a name is laid out for the truck", () => {
  assert.equal(forBoard("  muhammad   awais "), "Muhammad Awais");
  assert.equal(forBoard("McGregor de Souza"), "McGregor De Souza");
  assert.equal(forBoard("Bartholomew Featherstonehaugh"), "Bartholomew"); // Too long to read at that size.
  assert.equal(forBoard("x".repeat(60)).length, 22);
  assert.deepEqual(rowsOf("Muhammad Awais Arif"), ["Muhammad", "Awais Arif"]);
  assert.deepEqual([rowsOf("محمد اویس"), isLatin("محمد"), isLatin("Zoë O’Neil-Khan")], [["محمد اویس"], false, true]); // Joined letters stay together.
  assert.ok(widthOf("Muhammad") > widthOf("Lilli") && widthOf("A") >= 2);
});

test("people are greeted by the name they go by", () => {
  for (const [full, short] of [["Muhammad Awais Arif", "Awais"], ["Mohammed Ali", "Ali"], ["Muhammad", "Muhammad"], ["Syed Hamza Shah", "Hamza"], ["Dr. Ayesha Khan", "Ayesha"], ["Hina Baig", "Hina"], ["محمد اویس", "اویس"], ["Dr", "Dr"], ["  ", ""]]) assert.equal(calledBy(full!), short);
});
