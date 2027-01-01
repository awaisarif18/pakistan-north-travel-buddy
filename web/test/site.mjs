// Visits every public page of a production build and follows every link. No API, database or model calls.
//   npm run build && npm run test:site
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SITE = "http://localhost:3106";
// Publishing puts the public folder beside the built server. If the build already made one there, every picture ends up one folder too deep.
assert.ok(!existsSync(".next/standalone/public"), "the build copied a part of public into .next/standalone");
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3106"], { stdio: "ignore", env: { ...process.env, API_URL: "" } });
try {
  for (let i = 0; i < 80 && !(await fetch(`${SITE}/icon.svg`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const listed = [...(await (await fetch(`${SITE}/sitemap.xml`)).text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.deepEqual(listed, ["/", "/ask", "/trips", "/safarnama"]); // The place pages stay out of search.
  const pages = ["/", "/places", "/photos", "/privacy", ...JSON.parse(readFileSync("content/places.json", "utf8")).places.map((p) => `/places/${p.slug}`)];
  const links = new Set(), titles = new Map(), ids = new Map(), problems = [];
  let heaviest = [0, ""];
  const visit = async (path) => {
    const response = await fetch(SITE + path), html = await response.text();
    const say = (text) => problems.push(`${path}: ${text}`);
    if (response.status !== 200) say(`answered ${response.status}`);
    if (response.headers.get("set-cookie")) say("sets a cookie");
    if (!/s-maxage/.test(response.headers.get("cache-control") ?? "")) say(`is not a prebuilt page (${response.headers.get("cache-control")})`);
    if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) say("does not have exactly one main heading");
    if (!/<meta name="robots" content="noindex/.test(html)) say("could be indexed before launch");
    const title = /<title>(.*?)<\/title>/.exec(html)?.[1], description = /<meta name="description" content="(.*?)"/.exec(html)?.[1] ?? "";
    if (titles.has(title)) say(`same title as ${titles.get(title)}`);
    titles.set(title, path);
    if (description.length < 50 || description.length > 200) say(`description is ${description.length} characters`);
    if (/<img(?![^>]*\balt=)/.test(html)) say("has a picture without alt text");
    if (/>(?:undefined|null|NaN)</.test(html)) say("shows an empty value");
    ids.set(path, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
    for (const [, href] of html.replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/(?:href|src)="(\/[^"]*)"/g)) if (!href.startsWith("/_next/")) links.add(href.replaceAll("&amp;", "&"));
    if (html.length > heaviest[0]) heaviest = [html.length, path];
  };
  for (let i = 0; i < pages.length; i += 12) await Promise.all(pages.slice(i, i + 12).map(visit));
  const signedOut = /^\/(?:ask|trips|account|signin|signup|safarnama)(?:$|[?/])/; // These need the API; the sign-in tests and the browser cover them.
  await Promise.all([...links].filter((l) => !signedOut.test(l)).map(async (link) => {
    const [path, id] = link.split("#"), response = await fetch(SITE + path);
    if (response.status !== 200) problems.push(`link ${link} answers ${response.status}`);
    if (id && !ids.get(path)?.has(id)) problems.push(`link ${link} points at nothing`);
  }));
  for (const [path, status] of [["/places/not-a-place", 404], ["/nothing", 404], ["/robots.txt", 200]]) if ((await fetch(SITE + path)).status !== status) problems.push(`${path} should answer ${status}`);
  console.log(`${pages.length} pages, ${links.size} links and pictures; heaviest page ${Math.round(heaviest[0] / 1024)} KB (${heaviest[1]})`);
  assert.deepEqual(problems, []);
  console.log("Site checks passed.");
} finally {
  server.kill();
}
