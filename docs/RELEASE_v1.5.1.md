# v1.5.1 - Guide places, routes as far as the road goes, animated 3D maps

## Every guide place on the map
- **Place list:** the app now knows 101 more places from the guide, in `places.json`: lakes, meadows, passes, peaks,
  base camps, valleys and road-head villages. They come on top of the ~55 curated towns. Each has a checked point
  (lake, meadow, village or summit as named), an elevation, a kind, the guide's spelling variants and, where the guide
  states one, its road head. Examples:
  - Rush Lake via Hopar;
  - Laila Peak, Charakusa and Masherbrum via Hushe;
  - Snow Lake via Askole;
  - Kandol and Spin Khwar via Utror;
  - Karambar Lake via Chatorkhand.
- **How the points were chosen:** geocoding inside the guide's region, plus GeoNames and OSM/Wikipedia entries where
  geocoding returned roads, wrong same-name places or places across the border. Each point is flagged when far from
  its guide chapter's area. Sources are listed in [PLACES.md](PLACES.md); the owner supplied Kandol Lake's Google Maps
  place.
- **Names left out:** 22 names have no reliable point. They are never looked up at runtime either, so the app shows
  no pin rather than a wrong one.
- **Close spellings** ("Harmosh", "Skardo", "Kundol") match offline. Only the distinctive part of a name counts, and it
  must start with the same letter, so "Sheesha Lake" doesn't become "Sheosar Lake".

## Routes as far as possible, then the trail
- **Road leg:** the car or motorbike route goes to the road head; if a place is too far from any road, it goes to the
  nearest known town (e.g. Saiful Muluk via Naran).
- **Last leg:** this uses the real jeep track or trail when OpenStreetMap maps it (Geoapify hike profile, 1 credit).
  Otherwise it's a straight line. Either way it's drawn dashed and described to the model as not timed.
- **Weather** for summits and high passes is taken at the road head.

Live check (Geoapify, no model calls):

| Destination | Road to | Last leg |
|---|---|---|
| Rush Lake | Hopar 110 km | mapped trail 19 km |
| Kandol Lake | Utror 17 km | mapped trail 10 km |
| Satrangi Lake | Naltar Bala 44 km | mapped trail 11 km |
| Herligkoffer BC | Tarashing 34 km | mapped trail 11 km |
| Saiful Muluk | Naran 247 km | mapped trail 9 km |
| Laila Peak | Hushe 135 km | 16 km straight |
| Snow Lake | Askole 121 km | 46 km straight |
| Karambar Lake | Chatorkhand 94 km | 60 km straight |
| Attabad, Borith Lake, Shandur | road reaches it | none |

## Chat maps
- **Pins:** only the place you asked about is pinned, as a large pulsing pin with its name. Its road head is also
  pinned, with the dashed leg between them. Places the answer names are pinned only when the question names none
  (e.g. recommendations).
- **Route questions:** "From X to Y" and "how do I get to Y from X" questions get the road route as a citable live
  source and a route map.
- **Unknown places:** a place name the app doesn't know gets one cached lookup inside the guide's region.

## Animated 3D maps
- **What changed:** pydeck is replaced by MapLibre. It shows OpenFreeMap (OpenStreetMap) tiles, 3D terrain and hill
  shading from AWS Terrain Tiles, and needs no API key.
- **Animation:** the map flies in and tilts, the route draws itself, then a traveller dot loops along it. The trail
  dashes march, and the destination pulses.
- **Controls:** labels and click popups, a legend, and full-screen. Zoom is two-finger, or Ctrl+scroll, so the page
  still scrolls. Phones get a gentler tilt.
- **Reduced motion:** animations switch off for users who set "reduce motion".
- **Streamlit workaround:** Streamlit embeds HTML in a `srcdoc` iframe whose `location.origin` is `"null"`. MapLibre
  drops worker messages from a different origin, so tiles never loaded. The template now runs MapLibre's CSP worker
  build from its own blob, with the page's origin.

## Answer and trip outline UI
- **Chat answers:**
  - Live progress ("Searching the guide…", "Checking live weather and maps…", "Writing the answer…") replaces the
    spinner.
  - A facts strip (distance and drive time, trail, altitude, weather now) built from live data.
  - Numbered citation badges, with a numbered source list that matches the evidence cards.
  - A two-column layout on desktop (answer | facts, map, weather, listings), stacked on phones.
  - Follow-up chips under the latest answer, place cards with map links, and a Google Maps directions button.
  - The alpha notice shows once per conversation.
- **Trip outline:**
  - Pick-from-list departure and destination fields (any place can still be typed), and an optional start date.
  - The route map and facts appear while the itinerary is still being written.
  - A summary card: route, status badge, road distance, drive time, highest point, weather.
  - Tabs: Overview & map · Day by day · Practical · Sources & export.
  - A day timeline: day kind (travel, trek, jeep, easy), the place each day is about, drive estimates on travel days,
    and per-day weather when the start date is within the forecast week. Days are also numbered pins on the map.
  - A before-you-go checklist built from the plan (ID, permits, fuel stops, jeep at the road head, seasonal
    passes, cash).
  - One-click form changes for partial plans whose reason is known (e.g. "Try Car instead").
  - Exports: Markdown, a print-ready page (Save as PDF), a calendar file when a start date is set, and the route in
    Google Maps.

## Limits
- Straight off-road legs are drawn as straight lines, not trails; their length is straight-line distance.
- OpenStreetMap trail coverage varies, and mapped trails are not timed.
- Maps need the CDN (unpkg), OpenFreeMap and AWS Terrain Tiles to be reachable from the viewer's browser.
