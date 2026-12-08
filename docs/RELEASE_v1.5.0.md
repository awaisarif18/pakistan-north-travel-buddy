# v1.5.0 - Live weather, routes, places and maps

Plans and chat answers can now use live data next to the guide:
- weather from Open-Meteo;
- road routes, distance, driving time and places from Geoapify (OpenStreetMap data).

The model gets this data as citable sources, labelled `[Live · route estimate]`, `[Live · Open-Meteo weather]` and
`[Live · OpenStreetMap listings]`. The UI draws maps and weather cards from the same data. The guide stays the
authority on access, seasons, permits, safety and the motorway rule. If any live service fails, the answer is the
same guide-only answer as before.

## What users see
- **Trip plans:**
  - A route map with distance and estimated driving time.
  - Fuel, stays and sights along the whole route (at most 2 per type per 60 km), and places near the destination.
  - A weather card: a 7-day forecast when the trip month is unset or the current month, otherwise typical highs and
    lows for that month.
- **Chat:**
  - A location map and weather card for places named in the question, plus pins for places the answer names.
  - "What's the weather in Hunza now?" is now answered.
  - Stay, food or sights questions also get nearby OpenStreetMap listings.
- **Attribution** for Geoapify, OpenStreetMap and Open-Meteo appears wherever their data is shown.

## Routing rules
- **Modes:** a motorbike uses Geoapify's `motorcycle` mode; car, public transport and anything else use `drive`.
  No paid `avoid` options are used.
- **Motorbike routes on a motorway** (M-1, M-15, M-16, expressways) are shown with a warning. They are never given to
  the model, so the existing motorway rule still applies.
- **Babusar Pass stays on the main route** (owner's choice) and is flagged as seasonal.
- **Deosai:** when the shortest road crosses Deosai, the main route goes through Dambudas (Rondu) on the Gilgit–Skardu
  road. The Deosai shortcut is drawn in grey and described as seasonal.

## Places beyond the road network
Some destinations are reached by road to a road head, then by 4x4 jeep and/or on foot. Examples:
- Ratti Gali via Dowarian, past Keran on the Neelum road;
- Fairy Meadows via Raikot Bridge;
- Haramosh/Kutwal Lake via Sassi.

For these, the route is driven only to the road head. The remaining straight-line distance is drawn as a separate
brown "off-road (jeep track or trail), not routed" line. The model is told that leg is not routed or timed, so it
follows the guide for the jeep and trek details. The same check applies to any geocoded place where the road stops
more than 1.5 km short.

Live check:
- **Islamabad → Ratti Gali:** 222 km / 3.4 h by road to Dowarian, then 12.4 km off-road. The plan schedules a "jeep to
  base camp (PKR 5,000–7,000), then 40 min–2 h hike" day from the guide.
- **Islamabad → Harmosh** (typo): matched to Haramosh. Road to Sassi, then 14.5 km off-road. Two runs: complete 7/7.

Other fixes from this check:
- **Close spellings** ("Harmosh", "Skardo", "Hunzza") resolve to gazetteer places offline. Words under 5 letters and
  non-matches (Kathmandu, Multan) still go to geocoding.
- **Summits are skipped for weather.** A forecast point above 5,000 m returns no weather. Geocoding "Haramosh" returns
  the 7,338 m summit, which produced a −48 °C forecast. With that forecast in context, the model looped until it hit
  the output cap, at both 5,000 and 8,000 tokens. Haramosh now uses Kutwal Lake (3,321 m). The planner cap is raised
  to 8,000 as headroom (owner's choice); the largest plans measured (7 and 10 days, all interests) used 2,630–3,237
  output tokens.

## Live verification (DeepSeek via Coral Bricks, 5 s between model calls, every output read by hand)

| Case | Result |
|---|---|
| Gilgit → Hunza, car, 5 days | complete 5/5; route 98 km / 1.5 h cited on travel days; Rakaposhi trek kept unscheduled (not compressed) |
| Islamabad → Skardu, car, 6 days | complete 6/6; guide's 2-day road plan, route estimate (672 km / 9.4 h via Babusar) and the 598 km Deosai shortcut both labelled seasonal |
| Islamabad → Swat, motorbike | still partial with days withheld: Geoapify's motorcycle route uses M-1/M-16, so it is not given to the model (same as v1.4.4) |
| Muzaffarabad → Taobat, motorbike, 7 days | complete 7/7 with riding-time estimates, fuel points and a Taobat listing marked unverified |
| Gilgit → Rakaposhi Base Camp | complete; 2 days up, 1 down kept |
| Islamabad → Fairy Meadows, car, July | complete; July averages used in Season guidance |
| Kathmandu | unsupported, no map or live data |
| Chat: weather in Hunza now | answered from the live forecast, cited |
| Chat: where to stay in Skardu | guide prices plus 7 OpenStreetMap names, labelled unverified |
| Chat: weather at Fairy Meadows in July (follow-up) | rewritten to Fairy Meadows; July averages cited |

Geoapify use was about 8 credits per plan (route + places), 0–1 per chat question, and about 30 for the whole run.

## Known limits
- **Route times** are routing estimates without stops or traffic. Taobat's 4.1 h is optimistic for the Neelum jeep
  track; the plan and the map caption both say so.
- **Monthly averages show highs and lows only.** Reanalysis rain is unreliable here: ERA5 gave Hunza 115 mm for July
  2025, while the station climate is roughly 10 mm. Night temperatures in valleys and meadows run warm in grid models
  (Fairy Meadows, July: about 12 °C), so the app says nights are often colder.
- **Listings** are OpenStreetMap names (English where available) and are not verified.
- **Open-Meteo** is free for non-commercial use only.
