// MapLibre loads its worker from a URL, so its two worker files are served from public/ next to the app.
import { cpSync, mkdirSync } from "node:fs";

const to = new URL("../public/maplibre/", import.meta.url);
mkdirSync(to, { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  cpSync(new URL(`../node_modules/maplibre-gl/dist/${file}`, import.meta.url), new URL(file, to));
