# Changelog

## Unreleased - The new website and its API

- A new landing page, one journey from top to bottom: a painted truck drives off into the night, climbs from Islamabad to
  Khunjerab as you scroll, and leaves you to walk to K2; then one sentence tells you where to go. One question box stays with
  you all the way and glides into the Ask page. It replaces the mountain with the movable sun, the highway carousel, the region cards
  and the month picker.
- Fix place pages and the header being wider than a phone, and make the landing page scroll smoothly on phones.
- Ask guests to join when it helps them: a card after they have read an answer or trip, and a box when the day's free questions
  or trips are used up. A question that met the limit is asked for them once they have joined.
- New sign-up and sign-in pages: each letter of the name is painted, as it is typed, on the back of a truck by the roadside above
  Hunza, in the lettering of truck painters or in Nastaliq. Its beads swing, its tail lights blink when the name is done, and it
  drives off with the name when they join. Google comes first, the email form opens on request, and the page says what they are
  joining for.
- Repaint the landing page: a tall hand-painted truck at dusk above Hunza, beside a lit tea stall. It starts its engine, shows six
  places in its round windows, each as an original truck painting (an eagle, a trout, a boat, sheep, an ibex, a bear), greets members by name, has a horn that works, and pulls away in a puff of dust.
- Fix trip maps that showed another road than the days take: when they go through Besham in summer, the line, distance, stops and
  highest point now follow the Karakoram Highway. A place visited on two days has one pin with both numbers, and pins never cover
  each other.
- Fix the rings and the caption staying behind when the landing page's truck drives off.
- The numbers page shows how often each invitation was shown, clicked and led to an account.
- The footer says who made the site, with links. The public count on the landing page also shows how many people signed up.
- Bring back the public count of questions answered and trips planned, carrying on from the old app, and a numbers page only the
  owner can open.
- Limits now count a rolling day: 3 questions and 1 trip for guests, 10 and 3 with an account. Someone who runs out is told
  when they can ask again.
- Only the home, Ask and trip pages are offered to search engines; the place pages say `noindex`.
- Add sign-up with an email address and password, with confirmation and password reset by email.
- Add sign-up and sign-in pages, an account menu with Sign out on every page, and an invitation to join for new visitors.
- Add the deployment for north.awaisarif.tech (`deploy/`): releases that roll back by themselves, nightly backups with a
  monthly test restore, and an email when the site stops answering. See [the operating guide](docs/DEPLOY.md).
- Add a private HTTP API (`api/`) over the existing chat and trip graphs: streamed progress, saved conversations and
  trips, feedback, exports, and per-person limits in Postgres. The daily paid-call allowance now survives restarts.
- Move what an answer or trip shows (citation numbers, facts, map data, day details, checklist, exports) out of the
  Streamlit files into `presentation.py`, shared by Streamlit and the API. Streamlit looks and behaves as before.
  See [the API guide](docs/API.md).
- Add the website (`web/`, Next.js): asking questions and planning trips with a live 3D map beside the text, sources
  that open from each citation, saved questions and trips, and phone layouts. See [the website guide](docs/WEB.md).
- Add a landing page, 193 place pages and a privacy page, built ahead so they load at once and work when the assistant is
  down. Texts come only from the guide and field notes and are checked against them. Each place on the map has its own
  skyline drawn from measured terrain heights, with the peaks named.
- Real photos from Wikimedia Commons on place pages, lists, answers and trip days, each checked by eye and credited, and a
  drive up the Karakoram Highway on the landing page: swipe the photos and a jeep climbs the road's real heights.
- Redesign the whole website around those views: a new header and saved drawer, a trip form that reads as one sentence,
  trip pages with a picture for each day, and a map in the site's colours.
- Add accounts: sign in with Google, keep questions and trips on every device, a higher hourly allowance, and an account
  page that can delete everything. What a guest saved moves into the account on sign-in.
- Guests at one internet address share an hourly cap, so clearing cookies does not give an unlimited allowance.
- Trips show an altitude chart: the highest place each day names, any pass on the road, and the 3,000 m line. There is
  no chart when a height is unknown.
- The last day of a trip is pinned at the departure city when its title says so ("Naran to Islamabad").

## v1.7.0 - Moved to north.awaisarif.tech

- The Streamlit address now shows one page that leads to the new website. Set `OLD_APP=1` to run the old app.

## v1.6.3 - Motorbike plans no longer come back empty

- One sentence about the guide's motorway, or even "motorway-grade road", removed a whole motorbike plan. With a checked
  road off the motorways only those sentences are dropped; without one the plan is still withheld.
- The Hazara and Swat expressways now count as motorways in plans too.

## v1.6.2 - Motorbike roads, place names, Deosai chip

- Motorbike routes avoid motorways: when a bike route uses one, it is requested again through the towns of the old road
  beside it (N-35 Haripur-Abbottabad-Mansehra-Battagram-Thakot instead of M-15; N-5 and N-45/N-95 via Attock, Mardan,
  Malakand and Mingora instead of M-1 and the Swat Expressway; GT Road instead of M-2). A stretch of up to 20 km that
  OpenStreetMap only has as motorway is kept with a note to ride the old road there. Islamabad-Naran by motorbike in
  July is now 268 km on the N-35, so bike plans to Kaghan and Swat can be scheduled.
- City expressways (Margalla, Islamabad Expressway) no longer count as motorways; Hazara and Swat expressways still do.
- New pins answer to their field-notes names ("Thagas death track", Sarfa Lam, Gitidas, Kinichish, Chukail Meadows).
- No "0 km" route when the nearest town to a place is the start itself (Skardu-Deosai); an OpenStreetMap walking leg
  is labelled "track or trail".

## v1.6.1 - Fixes from the live v1.6 test

- Maps: day pins and other markers are drawn at their real coordinates. A `position: relative` on the marker style
  stacked each marker below the previous one, so pins drifted when the map moved (e.g. Hunza day stops near Srinagar).
- Seasonal routing: from November to April the main route takes the year-round Karakoram Highway via Besham, and the
  Babusar road is shown as the grey seasonal alternative (May-October keeps the owner's Babusar choice). The trip's
  month is used, or the current month when none is chosen.
- Trip outline: "Highest point" includes the seasonal pass the route crosses and is rounded; a travel day shows the
  full one-way distance only when it covers the whole drive, otherwise "part of the ... one-way drive".
- Peaks: weather comes from the road head, or the nearest town when no road head is known, never the summit. New pins
  get their road heads (Rush Peak - Hopar, Concordia/K2 - Askole, Gondogoro La - Hushe, Thagas Track - Khaplu and
  others), and Rush Peak's height is the guide's 5,098 m.
- Field notes: owner-confirmed corrections override the PDF. Chukail Banda is added as a correction (Mankial Valley,
  not Lower Swat near Gabin Jabba); its chunks start with "Field notes (correction)" and both prompts let it replace
  the PDF on that point. Other field notes still defer to the PDF.
- Trip plans use field notes for the chosen destination: every note under the named area qualifies for the planner's
  3 field-note slots (chat keeps its strict limit). Guide rankings are unchanged on all 75 eval questions.
- Planner: a plan is complete only if the traveller is back at the departure city by the last day; otherwise the stay
  is shortened or the plan is partial.

## v1.6.0 - Field notes: verified knowledge beside the guide

- Add field notes for 11 places the guide covers thinly or not at all (Rush Peak, Rainbow Bridge, Thagas Track,
  Marsour Rock, Maheen Lake, Gittidas Meadows, Ladai Peak, Beshai Meadow, Zamalo Lake, Three Junction Point,
  Kini Chiish). Answers cite them as "Field notes · <place>"; no web links appear in the app.
- Keep the guide's retrieval unchanged:
  - field notes use their own index and are added after the guide passages (chat: at most 2; planner: 3 slots after
    the 12 guide passages);
  - a field note is added only when the question names its place or area, or is a very close match.
- Area tree: a question about Hunza can reach places in both Central Hunza and Gojal.
- Pipeline and gates: research check (`tools/verify_research.py`), coverage audit (`tools/coverage_audit.py`), grounded
  passage writing (`tools/build_field_notes.py`) and a retrieval regression gate (`tools/retrieval_regression.py`).
  See [field notes](docs/FIELD_NOTES.md).
- Map pins for 49 more places (150 in `places.json`), each either supplied by the owner (Google Maps links, plus codes,
  coordinates) or agreed by two sources (Wikipedia, OpenStreetMap/Geoapify, research quotes). Every point is checked
  against its region and the terrain height (Open-Meteo); points that fail are held back, and Kund Bangla's old point is
  corrected. Other spellings (Hareen/Hiraan Bhaag, Paloga, Gujjar Sar, Zain Pass) reach the same pin.
- Coverage audit: regions corrected for places described in another chapter (Askole, Arandu, Concordia, Dasu,
  Lohigal and Thallo passes, Gujjar Sar Pass and others); Jag Banda merged into Jahaz Banda; Neel Fairy Lake (Haveli)
  kept apart from Fairy Meadows.
- Research tooling for the next batch: `tools/place_coords.py`, `tools/owner_coords.py`, `tools/merge_coords.py`,
  `tools/coords_todo.py`; research briefs now ask for trek waypoints with coordinates and approved-operator packages
  (Apricot Tours). Lists for review: [coordinates](docs/PLACE_COORDINATES.md),
  [coordinates still needed](docs/COORDINATES_TODO.md), [Pakistan Traveler articles](docs/PAKISTANTRAVELER_ARTICLES.md).

## v1.5.1 - Guide places, routes to the road head and trail, animated 3D maps

- Add 101 guide places (`places.json`, built by `tools/build_places.py`): checked points, elevations, spelling
  variants and the guide's road heads. Names with no reliable point get no pin rather than a wrong one.
- Route as far as roads go (road head, or the nearest town), then draw the jeep track or trail when OpenStreetMap maps
  it, otherwise a straight dashed leg. Summit and high-pass weather comes from the road head.
- Chat: pin only the asked-about place and its road head, give "from X to Y" questions a road route and map, and look
  up unknown place names once.
- Replace pydeck with an animated MapLibre map: 3D terrain, a self-drawing route, a moving traveller dot, marching
  trail dashes, labelled pins, a legend, and gesture zoom.
- Answer UI: live progress, a facts strip, numbered citations, a two-column layout, follow-up chips, place cards
  and directions.
- Trip UI: map-first loading, place pickers, a start date, a summary card, tabs, a day timeline with day pins
  and per-day weather, a checklist, one-click alternatives, and exports (Markdown, print/PDF, .ics, Google Maps).
  See [release notes](docs/RELEASE_v1.5.1.md).

## v1.5.0 - Live weather, routes, places and maps

- Add live weather from Open-Meteo (keyless): current conditions and a 7-day forecast, or typical highs and lows for
  a future trip month.
- Add Geoapify routing, geocoding and places (`GEOAPIFY_API_KEY`):
  - road distance and driving-time estimates;
  - fuel, stays and sights along the route, and places near the destination.
- Give live data to the planner and chat as citable `L` sources. The guide stays the authority on access, seasons
  and the motorway rule; failures fall back to guide-only answers.
- Add embedded route maps to plans and location maps to chat answers (pydeck, no browser-side key), with weather
  cards and attribution.
- Routing rules:
  - motorbike uses motorcycle mode, everything else drive, with no paid avoid options;
  - motorbike routes on motorways are shown with a warning but not used by the model;
  - Babusar is flagged as seasonal;
  - Skardu routes keep to the Gilgit–Skardu road, with the Deosai shortcut shown as an alternative.
- Route only to the road head for places reached by 4x4 jeep or on foot (Ratti Gali via Dowarian, Fairy Meadows via
  Raikot Bridge, Haramosh via Sassi). The last leg is shown as off-road and is not routed or timed.
- Match close spellings to known places offline ("Harmosh" → Haramosh), and skip weather for summit points above
  5,000 m.
- Raise the planner output cap from 5,000 to 8,000 tokens (`PLANNER_MAX_OUTPUT_TOKENS`) as headroom for long plans.
- Cache live responses (SQLite) and cap Geoapify at 2,500 credits/day. See [release notes](docs/RELEASE_v1.5.0.md).

## v1.4.4 - Planner output limit and regrouped planner prompt

- Raise the planner's output cap from 2,400 to 5,000 tokens (`PLANNER_MAX_OUTPUT_TOKENS`). With DeepSeek,
  2,400 cut off 8 of 31 planner attempts; 5,000 cut off none of 24.
- Replace the single-paragraph planner prompt with the same rules grouped into sections, status rules in one
  place, a trek-duration rule inside the "complete" definition and a rule to keep the guide's qualifiers. Chosen
  by a live A/B; see [release notes](docs/RELEASE_v1.4.4.md).
- A chat-prompt qualifier rule was tested and not adopted: no measurable difference.

## v1.4.0 - Answer feedback, production metrics and audit fixes

- Add thumbs up/down under each chat answer, with an optional fixed reason. Upstash stores a random
  message ID, rating, reason code and content-free answer flags, never question or answer text.
- Add content-free daily production metrics: outcomes, `NOT_FOUND`, `source_fallback`, rewrite and
  rewrite-fallback rates and per-node latency. Read them with `python metrics.py report --days 7`.
- Fix six audit findings (B1–B6): motorway warnings no longer withhold motorbike plans, recommendation
  searches no longer embed whole previous answers, the unused clarification path is removed, follow-ups
  that name no place are rewritten, the query-embedding cache moves to SQLite, and topic gaps no longer
  downgrade a full plan. The planner prompt no longer forces "partial" for missing details.
- Add a Hunza budget-guesthouse fact and new Chapursan and Shigar profiles (14 profiles, index unchanged).
- Refresh cached v1.3 modules once during a Streamlit hot update, without resetting quotas.

See [release notes](docs/RELEASE_v1.4.0.md) and the [audit](docs/AUDIT_2026-12-07.md).

## Post-v1.3.0 startup fix

Refresh cached pre-v1.3 module APIs before loading recommendation imports during
Streamlit hot updates. Replace old compiled chat graphs without resetting session
usage allowances. Normal reruns leave quota state and cached resources intact.

## v1.3.0 - Destination recommendation BETA

- Add intent-aware destination discovery, comparisons and preference refinement to Chat.
- Reuse bounded LangGraph memory, dense retrieval, reviewed non-exclusive profiles and original PDF citations.
- Separate recommendation information requests from final answers; deduplicate source quotations and preserve source-only fallbacks.
- Enable the owner-approved beta by default, with `ENABLE_RECOMMENDATIONS` retained as an explicit override.
- Add a visible beta caution and a frozen, curated development baseline for future model comparisons.
- Keep the models, 49-vector index, planner, historical benchmarks, quotas and production tracing settings unchanged.

The original recommendation gate was not met: 3/6 overall passes, 4/6 fully useful
and aligned, 2/2 factual controls passed. Known effort/access errors are accepted
beta limitations, not fixed defects. See [release notes](docs/RELEASE_v1.3.0.md).

## v1.2.0 - Answer quality and planner usability

Useful partial plans, more flexible citations, bounded evidence selection,
graceful failures and the interface-owned alpha notice.
[Published release](https://github.com/awaisarif18/pakistan-north-travel-buddy/releases/tag/v1.2.0).

## v1.1.0 - Conversational RAG and trip planning

LangChain/LangGraph, session memory, retrieval comparisons, development LangSmith,
Flash Lite generation, quota safeguards, feedback and personalized trip planning.
[Release notes](docs/RELEASE_v1.1.0.md).

## v1.0.0 - Initial RAG MVP

PDF extraction, prebuilt Chroma, source-cited chat, reviewed retrieval evaluation
and public Streamlit deployment. Historical scores remain unchanged.
