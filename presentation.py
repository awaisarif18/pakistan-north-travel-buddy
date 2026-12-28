"""What an answer or trip outline shows, without any UI framework: citation numbers, facts, map data, day details,
checklist, follow-ups and exports. Streamlit (ui_parts, live_ui) and the API (api/views.py) both draw from this.

No network and no model calls: everything comes from the answer text, the stored live data and the gazetteer.
"""

from datetime import date, timedelta
from hashlib import sha1
from html import escape
import re
from urllib.parse import urlencode

import geo
from weather import describe

LABEL = r"(?:PDF pages? \d+(?:-\d+)?|Live · [^;\]]+|Field notes · [^;\]]+)"
CITATION_BLOCK = re.compile(rf"\s*\[({LABEL}(?:; {LABEL})*)\]")
KIND_LABEL = {"fuel": "Fuel", "stay": "Stays", "food": "Food", "sight": "Sights", "nature": "Nature", "place": "Other"}
STEP = {"prepare_question": "Searching the guide…", "rewrite_question": "Searching the guide…",
        "retrieve_evidence": "Checking live weather and maps…", "fetch_live_context": "Writing the answer…",
        "generate_grounded_answer": "Checking citations…", "recommend_destinations": "Checking citations…",
        "validate_citations": "Done"}
PLAN_STEP = {"validate_preferences": "Finding the route and reading the guide…",
             "prepare_information_needs": "Reading the guide…", "retrieve_trip_evidence": "Reading the guide…",
             "fetch_live_context": "Route and weather ready · writing your itinerary…",
             "generate_itinerary": "Checking the itinerary against the guide…", "validate_evidence": "Done"}


# ---------- citations ----------
def number_citations(text, order, mark=":gray-badge[{}]"):
    """Replace "[PDF pages 20-22; Live · route estimate]" blocks with numbered marks; order is shared and extended."""
    def replace(match):
        numbers = []
        for label in match.group(1).split("; "):
            if label not in order:
                order.append(label)
            numbers.append(order.index(label) + 1)
        return " " + " ".join(mark.format(n) for n in numbers)
    return CITATION_BLOCK.sub(replace, text or "")


def plain(text):
    """Text without citation blocks, for exports and calendar entries."""
    return CITATION_BLOCK.sub("", text or "").strip()


# ---------- facts ----------
def primary_place(live):
    points = live.get("points") or []
    primary = live.get("primary")
    chosen = [p for p in points if p["name"] == primary] or points[-1:]
    return chosen[0] if chosen else None


def fact_items(live):
    """(icon, text) chips built from live data only: distance and time, trail, altitude, weather, road head."""
    items = []
    route = live.get("route")
    if route:
        to = f" to {route['destination']['name']}" if route.get("offroad") else ""
        items.append(("🚗", f"{route['distance_km']} km · {route['hours']:.1f} h{to}"))
        leg = route.get("offroad")
        if leg:
            # OpenStreetMap's walking route may follow a jeep track, so it is not called a trail.
            items.append(("🥾", f"track or trail {leg['trail_km']:.0f} km" if leg.get("mapped") else f"~{leg['km']:.0f} km off-road"))
    elif live.get("road_head"):
        items.append(("🚙", f"road ends at {live['road_head']['name']}"))
    place = primary_place(live)
    weather = live.get("weather") or {}
    elevation = geo.PLACE_INFO.get(place["name"], {}).get("elevation") if place else None
    if elevation or weather.get("elevation"):
        items.append(("⛰️", f"{round(elevation or weather['elevation']):,} m"))
    if weather.get("kind") == "forecast":
        items.append((describe(weather["current"]["code"])[1], f"{round(weather['current']['temp']) + 0}°C now"))
    elif weather.get("kind") == "normals":
        items.append(("🗓️", f"{weather['month']}: {round(weather['max']) + 0}° / {round(weather['min']) + 0}°"))
    return items


def route_notes(live):
    """(tone, icon, text) lines about a route: how it was estimated, where the road ends, seasonal and bike warnings."""
    route = live.get("route")
    if not route:
        return []
    lines = [("caption", "", f"OpenStreetMap {'motorcycle' if route['mode'] == 'motorcycle' else 'car'} routing estimate "
              "without stops or traffic; mountain roads are often slower."
              + (f" Mainly on {', '.join(route['roads'])}." if route["roads"] else ""))]
    if route.get("offroad"):
        leg = route["offroad"]
        how = (f"follows a jeep track or trail mapped in OpenStreetMap (dashed, about {leg['trail_km']:.0f} km)"
               if leg.get("mapped") else f"is off-road (dashed, ~{leg['km']:.0f} km straight line: jeep track or trail)")
        lines.append(("info", "terrain", f"The road ends at {route['destination']['name']}. The last leg to "
                      f"{leg['destination']} {how} and is not timed; see the plan and the guide for how that leg is done."))
    if route.get("seasonal_alternative"):
        shortcut = route["seasonal_alternative"]
        lines.append(("caption", "", f"Grey line: a shorter seasonal road over {', '.join(shortcut['seasonal_passes'])}, "
                      f"about {shortcut['distance_km']} km and {shortcut['hours']:.1f} h. Use it only when the crossing is "
                      "confirmed open."))
    if route["seasonal_passes"]:
        lines.append(("warning", "ac_unit", f"This route crosses {', '.join(route['seasonal_passes'])}, a seasonal crossing. "
                      "Check the guide's season and current access before relying on it."))
    if not live.get("route_for_model"):
        lines.append(("warning", "two_wheeler", "This road estimate uses a motorway or expressway section. Verify a "
                      "motorbike-compatible road before travelling; the itinerary does not rely on it."))
    elif route.get("bike_note"):
        lines.append(("info", "two_wheeler", route["bike_note"]))
    return lines


# ---------- Google Maps links ----------
def directions_url(origin, destination, waypoints=()):
    params = {"api": 1, "destination": f"{destination['lat']},{destination['lon']}", "travelmode": "driving"}
    if origin:
        params["origin"] = f"{origin['lat']},{origin['lon']}"
    if waypoints:
        params["waypoints"] = "|".join(f"{p['lat']},{p['lon']}" for p in waypoints[:8])
    return "https://www.google.com/maps/dir/?" + urlencode(params)


def place_url(place):
    return "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": f"{place['lat']},{place['lon']}"})


def directions_link(live):
    """(label, url) for an answer's route or main place, or None."""
    route, place = live.get("route"), primary_place(live)
    if route:
        return (f"Directions to {route['destination']['name']} in Google Maps",
                directions_url(route["origin"], route["destination"]))
    if place:
        target = live.get("road_head") or place
        return f"Open {target['name']} in Google Maps", place_url(target)
    return None


def plan_route_url(plan):
    """The trip's drive with its road-reachable day places as waypoints, or None without a route."""
    route = (plan.get("live") or {}).get("route")
    if not route:
        return None
    # Trek destinations stay off the drive.
    stops = [p for p in day_places(plan) if p and geo.road_point(p) is p
             and p["name"] not in {route["origin"]["name"], route["destination"]["name"]}]
    return directions_url(route["origin"], route["destination"], list({p["name"]: p for p in stops}.values()))


# ---------- maps ----------
def _pin(place, role, label=None):
    return {"lon": place["lon"], "lat": place["lat"], "role": role, "label": label or place["name"]}


def map_data(live, day_pins=()):
    """Map payload for a plan or a chat route: road route, seasonal shortcut, off-road leg, pins and stops."""
    route, points = live.get("route"), [p for p in live.get("points", []) if p]
    pins = []
    if points:
        pins.append(_pin(points[0], "origin" if route and len(points) > 1 else "destination"))
        pins += [_pin(p, "destination") for p in points[1:2]] if route else [_pin(p, "other") for p in points[1:]]
    data = {"pins": pins, "stops": [
        {"lon": p["lon"], "lat": p["lat"], "kind": p["kind"],
         "label": f"{p['name']} · {KIND_LABEL.get(p['kind'], 'Other')}" + (f" · km {p['km']}" if "km" in p else "")}
        for p in [*live.get("places_route", []), *live.get("places_destination", [])]]}
    if route:
        data["route"] = route["path"]
        if route.get("seasonal_alternative"):
            data["shortcut"] = route["seasonal_alternative"]["path"]
        if route.get("offroad"):
            leg = route["offroad"]
            data["offroad"] = {"path": leg.get("path") or [leg["from"], leg["to"]], "mapped": bool(leg.get("mapped"))}
            pins.append(_pin(route["destination"], "roadhead", f"{route['destination']['name']} · road ends"))
    elif live.get("road_head") and points:
        head = live["road_head"]
        data["offroad"] = {"path": [[head["lon"], head["lat"]], [points[0]["lon"], points[0]["lat"]]], "mapped": False}
        pins.append(_pin(head, "roadhead", f"{head['name']} · road ends"))
    # One numbered pin per place for all of its days: on the way out and on the way back it is the same spot.
    stays = {}
    for number, place in day_pins:
        stays.setdefault(place["name"], (place, []))[1].append(number)
    for place, numbers in stays.values():
        spans = _spans(numbers)
        label = "Day" if len(numbers) == 1 else "Days"
        pins.append({**_pin(place, "day", f"{label} {' and '.join(spans)} · {place['name']}"), "number": ", ".join(spans)})
    return data


def _spans(numbers):
    """[2, 6] as "2", "6" and [3, 4, 7] as "3–4", "7"."""
    runs = []
    for number in numbers:
        if runs and runs[-1][1] == number - 1:
            runs[-1][1] = number
        else:
            runs.append([number, number])
    return [str(a) if a == b else f"{a}–{b}" for a, b in runs]


def chat_route_live(live):
    """A chat route's map: origin and destination only, without the destination's listings."""
    return {**live, "points": [p for p in (live.get("origin"), *live.get("points", [])[:1]) if p],
            "places_destination": []}


def location_live(live):
    """A chat location's map: the asked-about place first, then other named places; no route."""
    points = sorted(live.get("points", []), key=lambda p: p["name"] != live.get("primary"))
    return {**live, "points": points, "route": None, "places_route": []}


# ---------- follow-ups ----------
def follow_ups(question, live):
    place = primary_place(live)
    if not place:
        return []
    name, q = place["name"], (question or "").lower()
    options = []
    if not re.search(r"weather|temperature|forecast|snow|rain", q):
        options.append(f"What's the weather in {name} right now?")
    if not re.search(r"\bfrom\b|get to|route|reach|distance", q):
        options.append(f"How do I get to {name} from Islamabad?")
    if not re.search(r"stay|hotel|guest|eat|food", q):
        options.append(f"Where can I stay near {name}?")
    if not re.search(r"season|when|month|best time", q):
        options.append(f"When is the best season for {name}?")
    return options[:3]


# ---------- trip outline ----------
def place_options():
    """Known places and their common names for the pickers; any other text can still be typed."""
    names = set()
    for name, (_, _, aliases, _) in geo.PLACES.items():
        names.add(name)
        names.update(alias for alias in aliases if len(alias) > 3)
    return sorted(names)


def day_places(plan):
    """The place each day is about (title first, then text), for numbered map pins and the timeline."""
    origin = plan["preferences"]["departure"].lower()
    days, result = plan.get("days", []), []
    for index, day in enumerate(days):
        found = geo.find_places(day["title"], limit=4) or geo.find_places(plain(day["text"]), limit=4)
        chosen = [p for p in found if p["name"].lower() != origin] or found
        if index and index == len(days) - 1 and found and found[-1]["name"].lower() == origin:
            chosen = found[-1:]  # The last day is the way home: "Naran to Islamabad" is about Islamabad.
        result.append(chosen[-1] if chosen else None)
    return result


def day_kind(day):
    text = f"{day['title']} {plain(day['text'])}".lower()
    title = day["title"].lower()
    # A jeep day takes a jeep somewhere; a passing mention of "jeep hire" does not count.
    if (re.search(r"\bjeep\b", title) or re.search(
            r"\b(?:by|take|takes|taking|hire) (?:a |the )?(?:4x4 )?jeep\b(?! hire)|\bjeep (?:to|ride|transfer)\b", text)) \
            and not re.search(r"\btrek|hike\b", title):
        return "🚙", "Jeep day"
    if re.search(r"\btrek|hike|camp|base camp|glacier\b", title):
        return "🥾", "Trek day"
    if re.search(r"\bto\b|→|drive|ride|return|travel|outward", title):
        return "🚗", "Travel day"
    if re.search(r"\brest|relax|acclimati", text):
        return "🛌", "Easy day"
    return "📍", "Explore"


def plan_key(plan):
    return sha1(repr(sorted(plan["preferences"].items())).encode()).hexdigest()[:10]


def plan_header(plan):
    """Badge, one-line trip settings and headline figures of an outline."""
    p, live = plan["preferences"], plan.get("live") or {}
    route, weather = live.get("route"), live.get("weather") or {}
    badge = {"complete": ("Complete plan", "ok"), "partial": ("Partial plan", "warn"),
             "unsupported": ("Not in the guide", "bad")}[plan["status"]]
    stats = [f"{p['days']} days", p["transport"], p["budget"]]
    if p.get("month") and p["month"] != "Not specified":
        stats.append(p["month"])
    if plan.get("start_date"):
        stats.append("from " + date.fromisoformat(plan["start_date"]).strftime("%d %b %Y"))
    metrics = []
    if route:
        metrics.append(("Road, one way", f"{route['distance_km']} km"))
        metrics.append(("Driving, est.", f"{route['hours']:.1f} h"))
    elevations = [geo.PLACE_INFO.get(place["name"], {}).get("elevation") for place in [*day_places(plan), *live.get("points", [])] if place]
    elevations.append(weather.get("elevation"))  # The destination's height from the weather model.
    elevations += [geo.PASS_ELEVATION.get(name) for name in (route or {}).get("seasonal_passes", [])]  # Passes on the road.
    if any(elevations):
        metrics.append(("Highest point", f"{round(max(e for e in elevations if e)):,} m"))
    if weather.get("kind") == "forecast":
        metrics.append(("Weather now", f"{round(weather['current']['temp']) + 0}°C"))
    elif weather.get("kind") == "normals":
        metrics.append((f"Typical {weather['month']}", f"{round(weather['max']) + 0}° / {round(weather['min']) + 0}°"))
    return {"badge": badge[0], "tone": badge[1], "stats": stats, "metrics": metrics}


def day_details(plan):
    """One entry per day: its icon, place and chips (kind, place, share of the drive, date and forecast)."""
    live = plan.get("live") or {}
    route, weather = live.get("route"), live.get("weather") or {}
    forecast = {d["date"]: d for d in weather.get("days", [])} if weather.get("kind") == "forecast" else {}
    start = date.fromisoformat(plan["start_date"]) if plan.get("start_date") else None
    days, result = plan.get("days", []), []
    for index, (day, place) in enumerate(zip(days, day_places(plan))):
        icon, kind = day_kind(day)
        chips = [kind]
        if place:
            chips.append(f"📍 {place['name']}")
        if route and kind == "Travel day" and index in (0, len(days) - 1):
            # The route is the whole one-way drive: only a day that covers all of it gets the full figure.
            neighbour = days[1] if index == 0 and len(days) > 1 else days[index - 1] if index else None
            split = neighbour is not None and day_kind(neighbour)[1] == "Travel day"  # Drive spread over two days.
            whole = not split and bool(place) and place["name"] in {
                route["destination"]["name"], route["origin"]["name"],
                (plan.get("preferences") or {}).get("destination"), (plan.get("preferences") or {}).get("departure")}
            chips.append(f"≈ {route['distance_km']} km · {route['hours']:.1f} h driving (estimate)" if whole
                         else f"part of the ≈ {route['distance_km']} km one-way drive")
        if start:
            day_date = start + timedelta(days=index)
            chips.append(day_date.strftime("%a %d %b"))
            f = forecast.get(day_date.isoformat())
            if f:
                chips.append(f"{describe(f['code'])[1]} {round(f['max']) + 0}° / {round(f['min']) + 0}°")
        result.append({"day": day["day"], "title": day["title"], "text": day["text"], "icon": icon, "kind": kind,
                       "place": place, "chips": chips})
    return result


def height_profile(plan):
    """The highest place each day names and its approximate height, from the departure on, plus passes on the road.

    Heights must never be understated: with any height unknown there is no profile.
    """
    departure = geo.find_places(plan["preferences"]["departure"], limit=1)
    stops = [("Start", departure)]
    for day, place in zip(plan.get("days", []), day_places(plan)):
        named = [p for p in geo.find_places(day["title"], limit=8) if p["name"] not in {d["name"] for d in departure}]
        home = bool(place and departure and place["name"] == departure[0]["name"])
        stops.append((f"Day {day['day']}", [place] if home or not named else named))
    if len(stops) < 3 or any(not places or not all(p and geo.height(p["name"]) for p in places) for _, places in stops):
        return None
    top = [(label, max(places, key=lambda p: geo.height(p["name"]))) for label, places in stops]
    passes = ((plan.get("live") or {}).get("route") or {}).get("seasonal_passes", [])
    return {"stops": [{"label": label, "place": p["name"], "metres": round(geo.height(p["name"]), -1)} for label, p in top],
            "passes": [{"name": name, "metres": round(geo.PASS_ELEVATION[name], -1)} for name in passes if name in geo.PASS_ELEVATION]}


def checklist_items(plan):
    p, live = plan["preferences"], plan.get("live") or {}
    texts = " ".join([plan.get("overview", ""), *[d["text"] for d in plan.get("days", [])],
                      *plan.get("guidance", {}).values()]).lower()
    route = live.get("route") or {}
    items = []
    if "cnic" in texts or "id card" in texts or "passport" in texts:
        items.append("Carry your CNIC or passport for checkpoints")
    if "permit" in texts or "noc" in texts:
        items.append("Arrange the permit or NOC the guide mentions")
    fuel = [s["name"] for s in live.get("places_route", []) if s.get("kind") == "fuel"][:3]
    if "fuel" in texts or fuel:
        items.append("Plan fuel stops" + (f" (listed on the route: {', '.join(fuel)})" if fuel else ""))
    if route.get("offroad"):
        items.append(f"Arrange the jeep or porters for the last leg from {route['destination']['name']}")
    for crossing in route.get("seasonal_passes", []):
        items.append(f"Check that {crossing} is open before you set off")
    if "cash" in texts or "atm" in texts:
        items.append("Carry enough cash; ATMs are scarce beyond the main towns")
    if p["transport"] == "Motorbike":
        items.append("Confirm a motorbike-compatible road for every leg")
    return items + ["Download offline maps for the whole route", "Check the forecast and road status the day before"]


def alternative_changes(plan):
    """(label, preference changes) for partial plans whose reason is known."""
    p, notes = plan["preferences"], " ".join(plan.get("limitations", [])).lower()
    options = []
    if p["transport"] == "Motorbike" and "motorway" in notes:
        options.append(("Try Car instead", {"transport": "Car"}))
    if "full itinerary" in notes and p["days"] < 10:
        options.append((f"Try {min(10, p['days'] + 2)} days", {"days": min(10, p["days"] + 2)}))
    if p["month"] == "Not specified":
        options.append(("Pick a travel month", {}))
    return options


# ---------- exports ----------
def export_name(plan):
    p = plan["preferences"]
    return re.sub(r"[^a-z0-9]+", "-", f"{p['departure']}-{p['destination']}".lower()).strip("-") + "-trip"


def markdown_export(plan):
    p = plan["preferences"]
    lines = [f"# {p['departure']} → {p['destination']} · {p['days']} days", "",
             f"{p['transport']} · {p['budget']} · {', '.join(p['interests'])} · {p['month']}", "", f"Status: {plan['status']}", ""]
    if plan.get("overview"):
        lines += ["## Overview", "", plain(plan["overview"]), ""]
    for day in plan.get("days", []):
        lines += [f"## Day {day['day']} · {day['title']}", "", plain(day["text"]), ""]
    for option in plan.get("destination_options", []):
        lines += [f"## Option · {option['title']}", "", plain(option["text"]), ""]
    for topic, text in plan.get("guidance", {}).items():
        lines += [f"## {topic}", "", plain(text), ""]
    if plan.get("limitations"):
        lines += ["## Before you make arrangements", "", *[f"- {line}" for line in plan["limitations"]], ""]
    lines += ["---", "Sources: Pakistan North Tours guide (PDF); live data from Geoapify/OpenStreetMap and Open-Meteo.",
              "Alpha: verify routes, access, prices and safety before travelling."]
    return "\n".join(lines)


def html_export(plan):
    body = []
    for line in markdown_export(plan).split("\n"):
        if line.startswith("# "):
            body.append(f"<h1>{escape(line[2:])}</h1>")
        elif line.startswith("## "):
            body.append(f"<h2>{escape(line[3:])}</h2>")
        elif line.startswith("- "):
            body.append(f"<li>{escape(line[2:])}</li>")
        elif line.strip() and line != "---":
            body.append(f"<p>{escape(line)}</p>")
    return ('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Trip outline</title><style>'
            'body{font-family:Georgia,serif;max-width:720px;margin:2rem auto;color:#20372c;line-height:1.55}'
            'h1{font-size:1.6rem}h2{font-size:1.1rem;margin-top:1.4rem;border-bottom:1px solid #dce5de}'
            '@media print{body{margin:0}}</style></head><body>' + "".join(body)
            + "<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>")


def ics_export(plan):
    start = date.fromisoformat(plan["start_date"])
    stamp = date.today().strftime("%Y%m%d") + "T000000Z"

    def esc(text):
        return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
    events = []
    for index, day in enumerate(plan.get("days", [])):
        d = start + timedelta(days=index)
        events += ["BEGIN:VEVENT", f"UID:{plan_key(plan)}-{day['day']}@north-tours-ai", f"DTSTAMP:{stamp}",
                   f"DTSTART;VALUE=DATE:{d:%Y%m%d}", f"DTEND;VALUE=DATE:{d + timedelta(days=1):%Y%m%d}",
                   f"SUMMARY:{esc('Day ' + str(day['day']) + ' · ' + day['title'])}",
                   f"DESCRIPTION:{esc(plain(day['text'])[:900])}", "END:VEVENT"]
    return "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//North Tours AI//Trip outline//EN", *events,
                        "END:VCALENDAR"]) + "\r\n"
