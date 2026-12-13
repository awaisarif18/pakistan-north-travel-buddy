"""Presentation helpers for answers and trip outlines. No network and no model calls: everything is built from
the answer text, the stored live data (route, weather, places) and the gazetteer."""

from datetime import date, timedelta
from hashlib import sha1
from html import escape
import re
from urllib.parse import urlencode

import streamlit as st

import geo
from weather import describe

LABEL = r"(?:PDF pages? \d+(?:-\d+)?|Live · [^;\]]+|Field notes · [^;\]]+)"
CITATION_BLOCK = re.compile(rf"\s*\[({LABEL}(?:; {LABEL})*)\]")
KIND_ICON = {"fuel": "⛽", "stay": "🛏️", "food": "🍽️", "sight": "🏛️", "nature": "🌲", "place": "📍"}
STEP = {"prepare_question": "Searching the guide…", "rewrite_question": "Searching the guide…",
        "retrieve_evidence": "Checking live weather and maps…", "fetch_live_context": "Writing the answer…",
        "generate_grounded_answer": "Checking citations…", "recommend_destinations": "Checking citations…",
        "validate_citations": "Done"}
PLAN_STEP = {"validate_preferences": "Finding the route and reading the guide…",
             "prepare_information_needs": "Reading the guide…", "retrieve_trip_evidence": "Reading the guide…",
             "fetch_live_context": "Route and weather ready · writing your itinerary…",
             "generate_itinerary": "Checking the itinerary against the guide…", "validate_evidence": "Done"}


# ---------- citations ----------
def number_citations(text, order):
    """Replace "[PDF pages 20-22; Live · route estimate]" blocks with numbered badges; order is shared and extended."""
    def replace(match):
        numbers = []
        for label in match.group(1).split("; "):
            if label not in order:
                order.append(label)
            numbers.append(order.index(label) + 1)
        return " " + " ".join(f":gray-badge[{n}]" for n in numbers)
    return CITATION_BLOCK.sub(replace, text or "")


def sources_legend(order):
    if order:
        st.caption("Sources: " + " · ".join(f"**{i}** {label}" for i, label in enumerate(order, 1)))


def plain(text):
    """Text without citation blocks, for exports and calendar entries."""
    return CITATION_BLOCK.sub("", text or "").strip()


# ---------- facts strip ----------
def _primary(live):
    points = live.get("points") or []
    primary = live.get("primary")
    chosen = [p for p in points if p["name"] == primary] or points[-1:]
    return chosen[0] if chosen else None


def facts(live):
    """Chips built from live data only: distance and time, trail, altitude, weather, road head."""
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
    place = _primary(live)
    weather = live.get("weather") or {}
    elevation = geo.PLACE_INFO.get(place["name"], {}).get("elevation") if place else None
    if elevation or weather.get("elevation"):
        items.append(("⛰️", f"{round(elevation or weather['elevation']):,} m"))
    if weather.get("kind") == "forecast":
        items.append((describe(weather["current"]["code"])[1], f"{round(weather['current']['temp']) + 0}°C now"))
    elif weather.get("kind") == "normals":
        items.append(("🗓️", f"{weather['month']}: {round(weather['max']) + 0}° / {round(weather['min']) + 0}°"))
    if items:
        st.html('<div class="fact-strip">' + "".join(f'<span class="fact"><b>{icon}</b>{escape(text)}</span>'
                                                      for icon, text in items) + "</div>")


# ---------- links and cards ----------
def directions_url(origin, destination, waypoints=()):
    params = {"api": 1, "destination": f"{destination['lat']},{destination['lon']}", "travelmode": "driving"}
    if origin:
        params["origin"] = f"{origin['lat']},{origin['lon']}"
    if waypoints:
        params["waypoints"] = "|".join(f"{p['lat']},{p['lon']}" for p in waypoints[:8])
    return "https://www.google.com/maps/dir/?" + urlencode(params)


def place_url(place):
    return "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": f"{place['lat']},{place['lon']}"})


def directions_button(live, key):
    route, place = live.get("route"), _primary(live)
    if route:
        url = directions_url(route["origin"], route["destination"])
        label = f"Directions to {route['destination']['name']} in Google Maps"
    elif place:
        target = live.get("road_head") or place
        url, label = place_url(target), f"Open {target['name']} in Google Maps"
    else:
        return
    st.link_button(label, url, icon=":material/directions:", width="content")


def place_cards(places, limit=12):
    cards = []
    for place in places[:limit]:
        where = f"km {place['km']}" if "km" in place else escape(place.get("address") or "")
        cards.append(f'<a class="place-card" href="{escape(place_url(place))}" target="_blank" rel="noopener">'
                     f'<span class="place-icon">{KIND_ICON.get(place.get("kind"), "📍")}</span>'
                     f'<span><b>{escape(place["name"])}</b><small>{where}</small></span></a>')
    if cards:
        st.html('<div class="place-grid">' + "".join(cards) + "</div>")


# ---------- follow-ups ----------
def follow_ups(question, live):
    place = _primary(live)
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
def day_places(plan):
    """The place each day is about (title first, then text), for numbered map pins and the timeline."""
    origin = plan["preferences"]["departure"].lower()
    result = []
    for day in plan.get("days", []):
        found = geo.find_places(day["title"], limit=4) or geo.find_places(plain(day["text"]), limit=4)
        chosen = [p for p in found if p["name"].lower() != origin] or found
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


def plan_summary(plan):
    p, live = plan["preferences"], plan.get("live") or {}
    route = live.get("route")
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
    elevations.append((live.get("weather") or {}).get("elevation"))  # The destination's height from the weather model.
    elevations += [geo.PASS_ELEVATION.get(name) for name in (route or {}).get("seasonal_passes", [])]  # Passes on the road.
    if any(elevations):
        metrics.append(("Highest point", f"{round(max(e for e in elevations if e)):,} m"))
    weather = live.get("weather") or {}
    if weather.get("kind") == "forecast":
        metrics.append(("Weather now", f"{round(weather['current']['temp']) + 0}°C"))
    elif weather.get("kind") == "normals":
        metrics.append((f"Typical {weather['month']}", f"{round(weather['max']) + 0}° / {round(weather['min']) + 0}°"))
    cells = "".join(f'<div><small>{escape(k)}</small><b>{escape(v)}</b></div>' for k, v in metrics)
    st.html(f'<section class="trip-summary"><div class="trip-head"><div><p class="eyebrow">Trip outline</p>'
            f'<h2>{escape(p["departure"])} → {escape(p["destination"])}</h2><p>{escape(" · ".join(stats))}</p></div>'
            f'<span class="status-badge {badge[1]}">{badge[0]}</span></div>'
            + (f'<div class="trip-metrics">{cells}</div>' if cells else "") + "</section>")


def timeline(plan, order, show_text):
    live = plan.get("live") or {}
    route, weather = live.get("route"), live.get("weather") or {}
    forecast = {d["date"]: d for d in weather.get("days", [])} if weather.get("kind") == "forecast" else {}
    start = date.fromisoformat(plan["start_date"]) if plan.get("start_date") else None
    places = day_places(plan)
    days = plan.get("days", [])
    for index, (day, place) in enumerate(zip(days, places)):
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
        with st.container(border=True, key=f"day_{day['day']}"):
            st.html(f'<div class="day-head"><span class="day-num">{day["day"]}</span><span class="day-icon">{icon}</span>'
                    f'<b>{escape(day["title"])}</b></div><div class="day-chips">'
                    + "".join(f"<span>{escape(c)}</span>" for c in chips) + "</div>")
            show_text(number_citations(day["text"], order))


def checklist(plan):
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
    items += ["Download offline maps for the whole route", "Check the forecast and road status the day before"]
    key = plan_key(plan)
    for i, item in enumerate(items):
        st.checkbox(item, key=f"check_{key}_{i}")


def alternatives(plan):
    """One-click form changes for partial plans whose reason is known; creating the outline again uses a plan."""
    p, notes = plan["preferences"], " ".join(plan.get("limitations", [])).lower()
    options = []
    if p["transport"] == "Motorbike" and "motorway" in notes:
        options.append(("Try Car instead", {"trip_transport": "Car"}))
    if "full itinerary" in notes and p["days"] < 10:
        options.append((f"Try {min(10, p['days'] + 2)} days", {"trip_days": min(10, p["days"] + 2)}))
    if p["month"] == "Not specified":
        options.append(("Pick a travel month", {}))
    if not options:
        return
    def apply(changes):
        st.session_state.update(changes)
        st.session_state.trip_form_note = "Form updated. Create the outline again when you're ready (uses one trip plan)."
    with st.container(horizontal=True):
        for label, changes in options:
            st.button(label, key=f"alt_{label}", on_click=apply, args=(changes,), icon=":material/tune:")


# ---------- exports ----------
def markdown_export(plan, order):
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
    for line in markdown_export(plan, []).split("\n"):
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


def exports(plan, order):
    key = plan_key(plan)
    name = re.sub(r"[^a-z0-9]+", "-", f"{plan['preferences']['departure']}-{plan['preferences']['destination']}".lower()).strip("-")
    with st.container(horizontal=True):
        st.download_button("Markdown", markdown_export(plan, order), f"{name}-trip.md", "text/markdown",
                           icon=":material/description:", key=f"dl_md_{key}")
        st.download_button("Print / PDF", html_export(plan), f"{name}-trip.html", "text/html",
                           icon=":material/print:", key=f"dl_html_{key}", help="Opens a print-ready page; choose Save as PDF.")
        if plan.get("start_date") and plan.get("days"):
            st.download_button("Calendar (.ics)", ics_export(plan), f"{name}-trip.ics", "text/calendar",
                               icon=":material/calendar_month:", key=f"dl_ics_{key}")
        live = plan.get("live") or {}
        route = live.get("route")
        if route:
            # Only road-reachable day places become Google Maps waypoints (trek destinations stay off the drive).
            stops = [p for p in day_places(plan) if p and geo.road_point(p) is p
                     and p["name"] not in {route["origin"]["name"], route["destination"]["name"]}]
            st.link_button("Route in Google Maps", directions_url(route["origin"], route["destination"],
                                                                  list({p["name"]: p for p in stops}.values())),
                           icon=":material/directions:")
