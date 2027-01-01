// The shapes of the painter's letters, so that the server can write a name on the picture of a shared link without any font on it.
//   node tools/build_letters.mjs     (after the site has been built once; writes web/content/letters.json)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const need = createRequire(new URL("../web/package.json", import.meta.url)), fontkit = need("next/dist/compiled/@next/font/dist/fontkit").default;
const built = new URL("../web/.next/static/", import.meta.url), css = readdirSync(built, { recursive: true }).filter((f) => f.endsWith(".css")).map((f) => readFileSync(new URL(f.replaceAll("\\", "/"), built), "utf8")).join("");
const files = [...css.matchAll(/@font-face\{[^}]*\}/g)].map((m) => m[0]).filter((rule) => /font-family:Shrikhand;/.test(rule)).map((rule) => /url\([^)]*\/([^/)]+\.woff2)\)/.exec(rule)?.[1]).filter(Boolean);
const glyphs = {}; let unit = 1000;
for (const file of new Set(files)) {
  const font = fontkit(readFileSync(new URL(`media/${file}`, built)));
  unit = font.unitsPerEm;
  for (const code of font.characterSet) {
    const letter = String.fromCodePoint(code);
    if (!/[\p{Script=Latin}\p{N}\p{P} ]/u.test(letter) || glyphs[letter]) continue;
    const glyph = font.glyphForCodePoint(code);
    glyphs[letter] = [Math.round(glyph.advanceWidth), glyph.path.toSVG().replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n))))];
  }
}
writeFileSync(new URL("../web/content/letters.json", import.meta.url), JSON.stringify({ unit, glyphs }) + "\n");
console.log(Object.keys(glyphs).length, "letters,", Math.round(JSON.stringify(glyphs).length / 1024), "KB");
