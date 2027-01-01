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
| `RESEND_API_KEY`, `MAIL_FROM` | Optional: switches on email and password. The sender must be on a domain verified in Resend |

The API creates the account tables when it starts, so start it before the site.

## Pages

| Address | What it is |
|---|---|
| `/` | Landing page |
| `/places`, `/places/<name>` | All places, and one page for each |
| `/photos` | Photographers and licences |
| `/privacy` | What is kept, who processes it, how to delete it |
| `/ask`, `/ask/<id>` | Ask a question; a saved conversation |
| `/trips`, `/trips/<id>` | Plan a trip; a saved trip |
| `/signup`, `/signin` | Join or come back, with Google or an email address. Each letter of the name is painted on the truck beside the form as it is typed; until there is one, the start of the email address stands in. The daily numbers they promise are in `lib/allowance.ts` |
| `/welcome` | Brief stop after signing in that moves guest items into the account |
| `/aboard` | Once, for a new account: the truck with their name drives off to the page they came from. About four seconds, with Skip |
| `/safarnama` | The passport: a pencil map of the north that gets painted where someone has been, their rank, and every place to tick |
| `/safarnama/stamps` | The stamps as a booklet: cover, owner, and twelve stamps to a page. Tapping one writes its month on it |
| `/safarnama/badges` | 22 badges: earned, still to earn, and one for each whole region |
| `/p/<id>` | A passport someone has shared, and both maps painted together for a friend who has one. Never in search engines |
| `/safarnama/card` | A truck card with their photo, a painted traveler or the place |
| `/safarnama/crew`, `/safarnama/crew/<id>` | A truck for up to six friends: name the trip, send the link, and each takes a window. Never in search engines |
| `/safarnama/trip`, `/safarnama/trip/<id>` | A trip on one page: up to three photos with their places’ stamps. Its owner changes it at its id; friends see it at its link. Never in search engines |
| `/safarnama/2027` | Five places for the year; from February it is called "My 2027 list" |
| `/numbers` | Sign-ups, questions, trips and people per day, and how well each invitation to join works, for the addresses in `OWNER_EMAILS` only; 404 to anyone else |
| `/account` | Name, email, what is left this hour, sign out, delete |

`app/(passport)` holds the passport. It knows who is here but sets no cookie. `app/(site)` holds the public pages. They are built ahead, set no cookies and keep working when the API is down.
`app/(app)` holds the pages that need a visitor. After a build, `npm run test:site` opens every public page and link.

## Before launch

| Setting (needed when building and running) | Value |
|---|---|
| `SITE_URL` | The live address, for the sitemap and shared links |
| `SITE_LIVE=yes` | Lets search engines in; without it every page says `noindex` |

The live API runs with `LANGSMITH_TRACING=false` ([DEPLOY.md](DEPLOY.md)). The privacy page lists every service that sees a question, and
LangSmith is not one of them.

## Place pages

Text and pictures are made offline and committed, so the site needs no model to show them.

| Step | Command | Output |
|---|---|---|
| 1. Write | `python tools/build_place_pages.py write` | Drafts from the guide or field notes, about 5 places per model call |
| 2. Finish | `python tools/build_place_pages.py finish` | `web/content/places.json`, `names.json` |
| 3. Check | `python tools/build_place_pages.py check` | No calls; run it after any hand edit |
| 4. Heights | `python tools/build_views.py heights` | Once: public height tiles in `data/terrain` (about 200 MB, not committed) |
| 5. Views | `python tools/build_views.py views` | One picture per place that has a map point, and `views.json` |
| 6. Trucks | `python tools/build_truck.py`, and once `python tools/build_views.py road` | The painted trucks of the landing and sign-up pages, the name board, the picture frame and the roadside, with where every window, name and fringe is (`app/truck.css`); and the heights of the towns on the highway |
| 7. Photos | `python tools/get_photos.py find`, `sheets`, `keep` | `web/public/photos`, `photos.json` with credits |

**Photos** come from Wikimedia Commons, only under CC0, CC BY, CC BY-SA or public domain. Search results are often of a
neighbouring valley, so a person looks at the contact sheets and lists the right ones in `tools/photo_choices.json`.
Every photo shows its photographer and licence on the place page and on `/photos`. Wikimedia limits anonymous tools to
about one request every few seconds: search slowly, and ask for details fifty at a time. A place without a sure photo
keeps its drawn view.

- A page is kept only if every number, name and month in it is in that place's own passages, and a second reading finds
  nothing unsupported or about another place. Prices are left out because they go stale.
- `EDITS` in the script corrects mistakes in the guide itself, such as the Rupal Face being seen from Fairy Meadows.
  `LEFT_OUT` and `MIN_WORDS` drop places the guide says too little about.
- A peak's name is printed on a view only where the drawn surface really is that mountain.

## How it fits together

- **Guests.** `proxy.ts` gives each browser that opens Ask or Plan a trip a random ID in an HTTP-only cookie. Clearing cookies loses the saved items.
  It does not give an unlimited allowance: the API also counts all guests at one internet address together.
- **Email and password** (`lib/mail.ts`, `components/email-form.tsx`). An account works only after its address is confirmed.
  Answers never say whether an address is registered. An unconfirmed registration gives way to the real owner, whether
  they come with Google or sign up again. At most 4 emails an hour to one person and 60 a day in all, because the blog's
  alerts use the same Resend account.
- **Counting.** The landing page shows usable answers and plans since the old app (`/api/stats`; its last totals are in
  `api/store.py`). Confirmed sign-ups are counted per day in `signups`, without who, so deleting an account changes nothing.
- **Who is here.** `components/account-menu.tsx` sits in every header with Sign out, or Sign in and Sign up. Pages built
  ahead ask `/api/viewer`, which answers with a name and nothing else.
- **Invitations to join** (`components/invite.tsx`, `lib/invite.ts`). A card opens once the end of an answer or trip has been
  reached (at least 8 seconds in) or after 20 seconds, and not again for 7 days. Someone who left sooner sees it back on a
  starting page. When the day's free questions or trips are used up a box opens instead: always when they try one more, and
  by itself at most once a day. The question that had to wait stays in the browser for a day and is asked once after joining
  (`?go=1`); a trip form comes back filled in. Each invitation counts how often it was shown, clicked and led to an account in
  `invites`, without who. `npm run test:invites` walks through all of it in a real browser without calling the AI.
- **Accounts.** `lib/auth.ts` sets up Better Auth with Google. It stores a name, an email address and the Google account
  number, and drops Google's tokens, the photo, and the address and browser of each session. Sessions last 30 days.
- **The visitor's address** comes from the last `X-Forwarded-For` entry, so the site must sit behind our own web server.
  Keep Caddy's default of replacing that header; sign-in limits need it to hold a single address.
- **`app/api/[...path]`** passes on only the calls listed in `lib/routes.ts`, and refuses changes sent from other sites.
- **`lib/stream.ts`** reads progress events. If the connection drops it resends the same request, which returns the
  saved answer without using another question.
- **`components/map-view.tsx`** is the map from `live_map.html`, repainted in the site's inks. `scripts/copy-map-worker.mjs` copies MapLibre's worker
  files into `public/maplibre/` before every dev run and build.

## The passport

- **Who keeps what.** A guest's places, list and chosen traveler stay in their browser (`lib/passport-store.ts`). The first page they
  open after joining sends them to the account and clears them. Ranks and progress are always worked out (`lib/passport.ts`), never stored.
- **The places** are `content/passport.json`, written by `tools/build_passport.py` from `places.json` and a list reviewed by hand: short
  name, plate code, one line, extra heights, and which mountains are only "seen". Places without a map point are left out.
- **The art** is made by `tools/build_safarnama.py` (`map`, `stamps`, `people`, `badges`, `print`, `link`): the same terrain in pencil and in paint, a stamp of every
  place's skyline, and twelve painted travelers. Take addresses from `content/safarnama.json`; they carry a mark of their content.
- **The map** (`components/north-map.tsx`, `lib/north-map.ts`) is painted by the browser: a brushy splash reveals the paint around a place.
  Finished places are kept in one picture, so a frame draws only what still spreads.
- **Cards** (`lib/cards`) are drawn on a canvas in the visitor's browser, 1080 x 1920 or 1080 x 1350. Nothing that matters may lie in the
  top 250 or bottom 340 pixels of a story. Each carries its owner's name. A photo never leaves the phone; while its owner joins, it waits in the browser's own storage.
- **Stamps and months** (`components/stamp.tsx`, `lib/stamps.ts`). The large stamp pictures leave their foot empty; the page writes the
  height and month there. March and April, October, and December to February have inks of their own.
- **Badges** (`lib/badges.ts`) are always worked out from places and months. Only "Alto Zindabad" is the owner's own word and stored.
  Nothing dangerous earns one: no winter badge for a pass, nothing for speed, height records or trekking alone. The far-off villages
  are a list made by hand in `tools/build_passport.py`. The pictures are in `tools/badge_art.py`.
- **The public page** exists while `passports.link` has an address; taking it back clears the address, and a new one is different. The
  server works out the badges and never sends the months (`lib/shared.ts`). Its chat picture is painted on the server
  (`lib/preview.ts`), with the letters' shapes from `content/letters.json` (`node tools/build_letters.mjs`), so no fonts are needed.
- **Crew trucks** (`components/crew-page.tsx`, `lib/crew.ts`, `api/crews` routes). Whoever has the address sees the truck; only accounts
  sit in it. A photo for a window comes in by one door, `app/api/crews/[id]/seat`, which redraws it at 256 pixels (`lib/face.ts`), so
  nothing hidden in it is kept. Whoever looks after the truck can empty any window; when they leave or delete their account it passes to
  the friend who sat down first. An open page looks for new friends every 20 seconds. A group photo is only drawn on the card, in the
  browser. What a guest chose waits in their browser while they join, and signing in waits until a photo is stored (`lib/hold.ts`).
- **Trip pages** (`components/trip-maker.tsx`, `lib/trip-page.ts`, `api/pages` routes). `layOut()` says where photos and stamps lie, for
  the page on screen (`components/trip-sheet.tsx`) and the picture to share (`lib/cards/trip-card.ts`) alike. A frame without a photo
  shows our painting. A page has an id for its owner and, while they want one, a different address for friends. Photos come in by one
  door, `savePage()` in `lib/page-server.ts`, which redraws them at 1000 x 800; a new photo is a new row, so an address never changes
  its picture. A kept page saves its own changes, and sends a photo only once. Limits: 12 pages a person, 180 KB a photo, and no new
  photos once the table reaches 1.5 GB (they are also in 15 nightly backups).
- **Photos that wait** while someone joins (`lib/photo-keep.ts`) are removed only after they have been opened or kept, never before.
- **Type** (`components/passport-parts.tsx`): wide, heavy figures for what counts; narrow capitals for what a thing is, in English and
  Urdu; code lines (Azeret Mono) that only repeat the page; painted letters only for celebration.
- **Counts.** `passport_counts` holds how often a map was started and each picture shared or saved, without who.
- `npm run test:passport` walks through all of it in a real browser.

## Design

A print of the mountains in a few flat inks: night navy, glacier lilac, alpenglow apricot, valley green and snow, with
Mona Sans set wide for headings. The views are computed from terrain heights, not photos. Light always comes from where
the sun or moon can stand. Colours and shapes are defined in `app/globals.css`.

**The trucks** are drawn as shapes in `tools/build_truck.py` and then painted by `tools/paint_finish.py`: uneven lines, brush
marks, wood grain, pressed tin, road dust. Edit those, never the pictures or `app/truck.css`.
Browsers keep the pictures for a week, so each address carries a mark of its content: take it from `content/truck.json`. The one behind the sign-up form
(`components/truck-back.tsx`) stands at a painted roadside above Hunza; its milestone says 166 km to Khunjerab, from
`content/road.json`. It swings its beads and slides a sheen over its tin with the pointer and with each letter of the name, blinks
its lights when the name is done, and is otherwise still. With reduced motion nothing moves. Names are lettered in Shrikhand, and
in Noto Nastaliq Urdu when typed in Urdu (both SIL Open Font License; `lib/lettering.ts` makes them fit).

The landing page is one journey behind one pinned screen (`components/journey.tsx`). Scrolling is the only thing that moves it:

1. **The truck** (`components/truck.tsx`). A painted truck at dusk on the same road as the sign-up page; the pointer is your
   headlights. Its engine starts when the page opens and stops by itself. The painting changes every six seconds, which shows
   what the round windows are for, until someone picks one; not with reduced motion or data saving. A member is greeted by the
   name they go by (`lib/viewer.ts`), and the horn plays a short tune made in the browser (`lib/horn.ts`), only when pressed.
   On scrolling, the question box slides off the bumper first; then the brakes come off, dust rises, and everything on the
   truck leaves with it, towards 50% 54% of the painted road on any screen. There is one truck for wide screens and one for
   tall ones, with holes where the paintings show through: six places as truck art, each with its own star, drawn in
   `tools/truck_paintings.py`. There are no photos on it. Whoever has a passport sees their newest stamps on it as stickers.
2. **The climb.** The same truck becomes the marker on the height ruler, from Islamabad to Khunjerab Pass, where the road
   ends and a walker goes on to K2. Air and boiling point come from the standard atmosphere (`lib/height.ts`).
3. **The trip sentence** (`components/your-trip.tsx`, `lib/wishes.ts`) arrives over K2, then its own picture opens. It
   answers without a model call. Months come from each place's season in `places.json`; the number of days is our own
   estimate, set by hand in `app/(site)/page.tsx`.
4. **An answer with its source** (`components/example.tsx`). The trip's picture shrinks into a painted frame there.

There is one question box. It is painted on the bumper, then stays at the foot of the screen and suggests a question about
what is on it. Pressing Ask glides it into place on `/ask` (React's `ViewTransition`, name `question`). With reduced motion
each part switches instead of moving. To stay smooth on phones, a frame may only change `transform`, `opacity` and
`visibility` on single elements, and never measure or resize; `npm run test:phone` checks that nothing is wider than a phone. A thin strip of the truck's tape under the header is all the other pages have of it.
