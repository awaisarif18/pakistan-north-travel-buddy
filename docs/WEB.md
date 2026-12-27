# Website

`web/` is a Next.js site over the [API](API.md). The browser talks only to Next.js, which adds the secret key and the
visitor's ID on the server.

## Run it locally

1. Start Postgres and the API ([API.md](API.md)).
2. In `web/.env.local` set `API_URL=http://127.0.0.1:8100` and the same `INTERNAL_API_KEY` the API uses.
3. `cd web`, `npm install`, `npm run dev`, then open http://localhost:3100.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Pages

| Address | What it is |
|---|---|
| `/ask`, `/ask/<id>` | Ask a question; a saved conversation |
| `/trips`, `/trips/<id>` | Plan a trip; a saved trip |

`/` goes to `/ask` until the landing page exists. Search engines are told not to index the site until launch
(`app/layout.tsx`).

## How it fits together

- **Visitors are guests for now.** `proxy.ts` gives each browser a random ID in an HTTP-only cookie. Clearing cookies
  loses the saved items and starts a new allowance; accounts come next.
- **`app/api/[...path]`** passes on only the calls listed in `lib/routes.ts`, and refuses changes sent from other sites.
- **`lib/stream.ts`** reads progress events. If the connection drops it resends the same request, which returns the
  saved answer without using another question.
- **`components/map-view.tsx`** is the map from `live_map.html`. `scripts/copy-map-worker.mjs` copies MapLibre's worker
  files into `public/maplibre/` before every dev run and build.

## Design

Karakoram Highway signs: green boards with a white inner rule, white kilometre stones with a yellow cap for days and
map stops, and Overpass, the open version of the road-sign alphabet. Colours and shapes are defined in
`app/globals.css`.
