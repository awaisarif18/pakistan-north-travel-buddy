# Website

`web/` is a Next.js site over the [API](API.md). The browser talks only to Next.js, which adds the secret key and the
visitor's ID on the server.

## Run it locally

1. Start Postgres and the API ([API.md](API.md)).
2. In `web/.env.local` set `API_URL=http://127.0.0.1:8100` and the same `INTERNAL_API_KEY` the API uses.
3. `cd web`, `npm install`, `npm run dev`, then open http://localhost:3100.

Without the sign-in settings below, everyone is a guest and the site says accounts are not switched on.

Checks: `npm test`, `npm run typecheck`, `npm run build`. After a build, with Postgres and the API running,
`npm run test:accounts` runs the whole sign-in flow against a stand-in for Google.

## Switch on sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project, then open **Google Auth Platform**.
   Set the app name, support email and audience **External**. The only scopes needed are `openid`, `email` and `profile`.
2. Under **Clients**, create an OAuth client of type **Web application** with these authorised redirect addresses:
   - `http://localhost:3100/api/auth/callback/google` for local use
   - `https://<the live address>/api/auth/callback/google` at launch
3. While the app is in testing, only the test users you list can sign in. **Publish** it at launch.
4. Set these in `web/.env.local` (never commit them) and restart the site:

| Setting | Value |
|---|---|
| `DATABASE_URL` | The API's database |
| `BETTER_AUTH_URL` | The site's address, `http://localhost:3100` locally |
| `BETTER_AUTH_SECRET` | 32+ random characters; changing it signs everyone out |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 2 |

The API creates the account tables when it starts, so start it before the site.

## Pages

| Address | What it is |
|---|---|
| `/ask`, `/ask/<id>` | Ask a question; a saved conversation |
| `/trips`, `/trips/<id>` | Plan a trip; a saved trip |
| `/signin` | Continue with Google |
| `/welcome` | Brief stop after signing in that moves guest items into the account |
| `/account` | Name, email, what is left this hour, sign out, delete |

`/` goes to `/ask` until the landing page exists. Search engines are told not to index the site until launch
(`app/layout.tsx`).

## How it fits together

- **Guests.** `proxy.ts` gives each browser a random ID in an HTTP-only cookie. Clearing cookies loses the saved items.
  It does not give an unlimited allowance: the API also counts all guests at one internet address together.
- **Accounts.** `lib/auth.ts` sets up Better Auth with Google. It stores a name, an email address and the Google account
  number, and drops Google's tokens, the photo, and the address and browser of each session. Sessions last 30 days.
- **The visitor's address** comes from the last `X-Forwarded-For` entry, so the site must sit behind our own web server.
  Keep Caddy's default of replacing that header; sign-in limits need it to hold a single address.
- **`app/api/[...path]`** passes on only the calls listed in `lib/routes.ts`, and refuses changes sent from other sites.
- **`lib/stream.ts`** reads progress events. If the connection drops it resends the same request, which returns the
  saved answer without using another question.
- **`components/map-view.tsx`** is the map from `live_map.html`. `scripts/copy-map-worker.mjs` copies MapLibre's worker
  files into `public/maplibre/` before every dev run and build.

## Design

Karakoram Highway signs: green boards with a white inner rule, white kilometre stones with a yellow cap for days and
map stops, and Overpass, the open version of the road-sign alphabet. Colours and shapes are defined in
`app/globals.css`.
