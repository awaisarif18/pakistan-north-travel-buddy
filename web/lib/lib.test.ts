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
import { highest, kmBetween, merge, progress, rankOf, soClose, spotOf, spots, tidy, isSeason, pakkaYears, FIRST } from "./passport.ts";
import { badgesOf, nearly, needs } from "./badges.ts";
import { codeLines, dateOf, footOf, inkOf, INKS, seasonOf } from "./stamps.ts";
import { friends, invitation, isCrewId, plateOf, tripOf, underOf } from "./crew.ts";
import { byLine, factOf, FRAME, inviteTo, isPageId, layOut, titleFor, TITLE_ROOM, trail } from "./trip-page.ts";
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

const visit = (...slugs: string[]) => Object.fromEntries(slugs.map((s) => [s, null]));

test("every place on the map has a page, a code of its own, a stamp and a spot on the map", () => {
  const pages = new Map(content.places.map((p) => [p.slug, p]));
  assert.equal(spots.length, content.places.filter((p) => p.pin).length);
  assert.equal(new Set(spots.map((s) => s.code)).size, spots.length);
  for (const s of spots) {
    assert.ok(pages.has(s.slug) && s.line && s.x > 0 && s.x < 1 && s.y > 0 && s.y < 1, s.slug);
    for (const file of [`stamps/${s.slug}.webp`, `stamps/${s.slug}-small.webp`]) assert.ok(existsSync(new URL(`../public/passport/${file}`, import.meta.url)), file);
  }
  assert.ok(FIRST.length === 12 && FIRST.every(spotOf));
});

test("ranks begin at 1, 10, 25, 50 and 100 places", () => {
  assert.deepEqual([0, 1, 9, 10, 24, 25, 50, 99, 100, 159].map((n) => rankOf(n).number), [0, 1, 1, 2, 2, 3, 4, 4, 5, 5]);
  assert.deepEqual([rankOf(16).missing, rankOf(16).next!.name, rankOf(159).next, rankOf(0).rank], [9, "Koh Paima", null, null]);
});

test("so close: the last places of a region first, else the nearest one not yet painted", () => {
  const near = soClose(visit("murree", "nathiagali"));
  assert.ok(near?.kind === "region" && near.region === "Galliyat" && near.missing.length === 2);
  const next = soClose(visit("passu"));
  assert.ok(next?.kind === "next" && !next.to.seen && next.km < 8 && kmBetween(next.from, next.to) === next.km);
  assert.equal(soClose({}), null);
  assert.equal(soClose(visit(...spots.map((s) => s.slug))), null);
  assert.equal(progress(visit(...spots.map((s) => s.slug))).every((r) => r.part === 1), true);
});

test("a mountain someone only saw is not the highest place they reached", () => {
  assert.equal(highest(visit("rakaposhi", "khunjerab-pass", "gilgit"))!.slug, "khunjerab-pass");
});

test("joining brings everything a browser kept, and overwrites nothing", () => {
  const mine = { visits: { passu: "2024-07" }, wishes: { 2027: ["khaplu"] }, person: null, claims: [], link: null };
  assert.deepEqual(merge({ ...mine, visits: { passu: null, deosai: null }, wishes: { 2027: ["hushe", "khaplu"] }, person: 3, claims: ["alto"] }, mine), { add: { deosai: null }, wishes: { 2027: ["khaplu", "hushe"] }, person: 3, claims: { alto: true } });
  assert.equal(merge({ visits: { passu: null }, wishes: {}, person: null, claims: [], link: null }, mine), null);
  assert.deepEqual(tidy({ visits: { passu: "x", nowhere: null, deosai: "2025" }, wishes: { 2027: ["passu", "passu", "nowhere"], soon: ["passu"] }, person: "3", claims: ["alto", "king"] }), { visits: { passu: null, deosai: "2025" }, wishes: { 2027: ["passu"] }, person: null, claims: ["alto"], link: null });
  assert.deepEqual(tidy("broken"), { visits: {}, wishes: {}, person: null, claims: [], link: null });
});

test("the year's list is a promise in December and January", () => {
  assert.deepEqual([new Date(2027, 0, 31), new Date(2027, 1, 1), new Date(2026, 11, 5)].map((d) => isSeason(2027, d)), [true, false, true]);
  assert.deepEqual(pakkaYears(new Date(2027, 11, 1)), [2027, 2028]);
});

const earned = (visits: Record<string, string | null>, claims: string[] = []) => badgesOf({ visits, claims }).filter((b) => b.got).map((b) => b.id);

test("badges are worked out from places, months and one claim", () => {
  assert.equal(badgesOf({ visits: {}, claims: [] }).length, 22);
  assert.deepEqual(earned({}), []);
  assert.deepEqual(earned(visit("gilgit")), ["first"]);
  assert.deepEqual(earned(visit("gilgit"), ["alto"]), ["first", "alto"]);
  assert.deepEqual(earned(visit("sheosar-lake")), ["first", "chai", "bears"]);
  assert.deepEqual(earned(visit("rakaposhi")), ["first"]); // Seen from the road: no height reached, no trek.
  assert.deepEqual(earned(visit("rakaposhi", "fairy-meadows", "concordia-and-k2-base-camp")), ["first", "chai", "trek", "giants", "fairy"]);
  assert.deepEqual(earned({ passu: "2024-04" }), ["first", "blossom"]);
  assert.deepEqual(earned({ skardu: "2024-04", "babusar-pass": "2024-01" }), ["first", "chai"]); // Not Hunza; and nobody should be on a closed pass.
  assert.deepEqual(earned({ naltar: "2024-01", "naltar-valley": "2024-01" }), ["first", "snow"]);
  assert.ok(earned(visit("murree", "nathiagali", "miranjani", "dagri-bangla")).includes("galliyat"));
  const close = nearly(badgesOf({ visits: visit("fairy-meadows", "minapin"), claims: [] }));
  assert.equal(close && needs(close), "Three Giants needs one more: K2.");
  assert.equal(earned(visit(...spots.map((s) => s.slug)), ["alto"]).length, 20); // All but the two that need a month.
  for (const b of badgesOf({ visits: {}, claims: [] })) for (const end of ["", "-off"]) assert.ok(existsSync(new URL(`../public/passport/badges/${b.id}${end}.webp`, import.meta.url)), b.id + end);
});

test("a stamp says how high and when, and some months have their own ink", () => {
  const passu = spotOf("passu")!, hunza = spotOf("hunza-valley")!;
  assert.deepEqual([footOf(passu, "2024-06"), footOf(passu, null), footOf(hunza, "2023"), footOf(hunza)], ["2,487 M · JUN 2024", "2,487 M", "2023", "VALLEY"]);
  assert.deepEqual(["2024-03", "2024-04", "2024-05", "2024-10", "2024-12", "2024-02", "2024", null].map(seasonOf), ["blossom", "blossom", null, "gold", "frost", "frost", null, null]);
  assert.deepEqual([inkOf(passu, "2024-04"), inkOf(passu, "2024-07"), dateOf("2024-12")], [INKS.blossom, INKS.red, "Dec 2024"]);
  const lines = codeLines("Zoë Khan", "Koh Paima", 26, 159, ["PSU", "DSI"]);
  assert.deepEqual(lines.map((l) => l.length), [36, 36]);
  assert.ok(lines[0].startsWith("P<NORTH<<ZOE<KHAN<<KOH<PAIMA<") && lines[1].startsWith("026OF159<<PSU<DSI<"));
  assert.ok(codeLines("محمد", "Ustad", 50, 159, [])[0].startsWith("P<NORTH<<TRAVELER<<USTAD"));
});

test("a crew truck says only what is true", () => {
  const seat = (n: number) => ({ seat: n, name: "A", person: 1, face: null }), crew = { id: "x", name: "Chalo", place: "passu", when: "2026-06", night: true, owner: true, mine: 1, painted: 0, seats: [seat(1)] };
  assert.deepEqual([1, 2, 6].map(friends), ["Six seats, one truck", "Two friends, one truck", "Six friends, one truck"]);
  assert.deepEqual([tripOf(spotOf("passu")!, "2026-06"), tripOf(spotOf("passu")!, "2026"), tripOf(spotOf("passu")!, null)], ["Passu, June 2026", "Passu, 2026", "Passu"]);
  assert.equal(plateOf(spotOf("passu")!, "2026-06"), "PSU · 2026");
  assert.deepEqual([underOf(crew), underOf({ ...crew, painted: 31 }), underOf({ ...crew, place: "hunza-valley" })], ["Passu, 2,487 m", "Between us, 31 of 159 places painted", "Old forts above the highway"]);
  assert.equal(invitation(crew), "Chalo: 5 seats left on our truck. Take yours!");
  assert.equal(invitation({ ...crew, seats: [1, 2, 3, 4, 5].map(seat) }), "Chalo: 1 seat left on our truck. Take yours!");
  assert.ok(isCrewId("abcDEF123_-x") && !isCrewId("abc") && !isCrewId("../../secrets"));
});

test("a trip page says only what is known, and everything lies on the sheet", () => {
  const items = ["attabad-lake", "khunjerab-pass", "rakaposhi"].map((place) => ({ id: "x", place, caption: "", photo: false }));
  assert.deepEqual([titleFor("Hunza", 6), titleFor("Hunza", 14), titleFor("Concordia and K2 Base Camp", 10)], ["Hunza in six days", "Hunza in 14 days", "Concordia and K2 Base Camp"]);
  assert.ok(titleFor("A very long name for a place in the north", 6).length <= TITLE_ROOM);
  assert.deepEqual([byLine({ called: " Awais ", when: "2026-06" }), byLine({ called: "", when: "2026" }), byLine({ called: "Awais", when: null })], ["Awais, June 2026", "2026", "Awais"]);
  assert.equal(factOf({ km: null, items }), "Up to 4,706 m at Khunjerab"); // Rakaposhi is only seen.
  assert.equal(factOf({ km: 1240, items }), "1,240 km by road, up to 4,706 m at Khunjerab");
  assert.deepEqual([factOf({ km: null, items: items.slice(0, 1) }), factOf({ km: 620, items: items.slice(0, 1) })], ["", "620 km by road"]);
  assert.equal(inviteTo({ title: "Hunza", items }), "Hunza: Attabad Lake, Khunjerab, Rakaposhi");
  for (const high of [1100, 1020]) for (const n of [1, 2, 3]) {
    const lays = layOut(n, high);
    assert.equal(lays.length, n); assert.ok(!trail(n, high).includes("NaN"));
    for (const l of lays) assert.ok(l.x >= 0 && l.x + l.w <= 1080 && l.y >= 0 && l.y + l.w * FRAME.high <= high + 1 && l.sx - l.ss / 2 >= 0 && l.sx + l.ss / 2 <= 1080 && l.sy + l.ss / 2 <= high + 20, `${n} at ${high}: ${JSON.stringify(l)}`);
  }
  assert.ok(isPageId("abcDEF123_-x") && !isPageId("../../secrets"));
});
