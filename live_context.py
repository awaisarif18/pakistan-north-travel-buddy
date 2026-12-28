"""Turn live weather, route and place data into citable L-sources and UI data for plans and chat."""

import calendar
from concurrent.futures import ThreadPoolExecutor
import re

import geo
import live_data
import weather

LABELS = {"route": "Live · route estimate", "weather": "Live · Open-Meteo weather",
          "places": "Live · OpenStreetMap listings"}
WEATHER_QUESTION = re.compile(r"\b(?:weather|temperatures?|forecast|rain\w*|snow\w*|cold|hot|warm|climate|sunny)\b",
                              re.IGNORECASE)
LISTING_QUESTION = re.compile(r"\b(?:stay|hotels?|guest ?houses?|accommodation|lodg\w*|eat|food|restaurants?|"
                              r"fuel|petrol|things to do|sights?|attractions?)\b", re.IGNORECASE)
MONTH = re.compile(r"\b(" + "|".join(calendar.month_name[1:]) + r")\b", re.IGNORECASE)


def _run(pool, function, *args, **kwargs):
    return pool.submit(function, *args, **kwargs) if function else None


def _result(future):
    try:
        return future.result() if future else None
    except Exception:
        return None  # Live data is optional: any unexpected failure leaves the guide-only answer.


def _route_text(route, p):
    profile = "motorcycle" if route["mode"] == "motorcycle" else "car"
    text = (f"Road route {route['origin']['name']} to {route['destination']['name']} ({profile} routing on "
            f"OpenStreetMap data; an estimate without traffic, road works, closures or rest stops): about "
            f"{route['distance_km']} km and {route['hours']:.1f} hours of driving one way")
    if route["roads"]:
        text += ", mainly on " + ", ".join(route["roads"])
    if route["towns"]:
        text += ", passing " + ", ".join(route["towns"])
    text += "."
    if route.get("bike_note"):
        text += " " + route["bike_note"]
    if route["seasonal_passes"]:
        text += (f" This route crosses {', '.join(route['seasonal_passes'])}; that crossing is seasonal, so check the "
                 "guide's season and current access before relying on it.")
    offroad = route.get("offroad")
    if offroad:
        if offroad.get("mapped"):
            text += (f" Road routing ends at {route['destination']['name']}; the last leg to {offroad['destination']} "
                     f"follows a jeep track or trail mapped in OpenStreetMap, about {offroad['trail_km']:.0f} km, and "
                     "is not timed here; follow the guide for that leg.")
        else:
            text += (f" Road routing ends at {route['destination']['name']}; the remaining {offroad['km']:.0f} km "
                     f"(straight line) to {offroad['destination']} is off the road network (a jeep track or trail), "
                     "so it is not routed or timed here; follow the guide for that leg.")
    shortcut = route.get("seasonal_alternative")
    if shortcut:
        text += (f" A shorter seasonal road over {', '.join(shortcut['seasonal_passes'])} is about "
                 f"{shortcut['distance_km']} km and {shortcut['hours']:.1f} hours of driving; use it only if the guide's "
                 "season and current local information confirm the crossing is open.")
    if p and p.get("transport") == "Public Transport":
        text += " Road distance and driving time only, not a bus or jeep timetable."
    return text


def _places_text(places, where):
    groups = {}
    for place in places:
        label = f"km {place['km']} {place['name']}" if "km" in place else place["name"]
        groups.setdefault(place["kind"], []).append(label)
    listed = "; ".join(f"{kind}: {', '.join(names[:8])}" for kind, names in groups.items())
    return (f"Places listed in OpenStreetMap {where} (names only; not verified, with no prices, opening times, "
            f"quality or availability): {listed}.")


def _items(entries):
    items, sources = [], {}
    for index, (kind, text) in enumerate(entries, 1):
        items.append({"source_id": f"L{index}", "text": text})
        sources[f"L{index}"] = {"id": f"live:{kind}:{index}", "metadata": {"live_label": LABELS[kind], "source": LABELS[kind]}}
    return items, sources


def trip_context(p):
    """Locate both ends, then route + weather, then places; every step is best-effort."""
    if not live_data.enabled():
        return {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        origin_job = _run(pool, geo.locate, p["departure"])
        destination_job = _run(pool, geo.locate, p["destination"], region=geo.NORTH)
        origin, destination = _result(origin_job), _result(destination_job)
        if not destination:
            return {}  # Outside the guide's region: no live data, so it cannot make a trip look supported.
        route_job = _run(pool, geo.route, origin, destination, p["transport"], month=p.get("month")) if origin else None
        weather_job = _run(pool, weather.for_month, geo.weather_point(destination), p["month"])
        route, forecast = _result(route_job), _result(weather_job)
        # A motorbike estimate that uses a motorway is shown with a warning but never given to the model.
        usable_route = route if route and not (p["transport"] == "Motorbike" and route["motorway"]) else None
        along_job = _run(pool, geo.places_along, usable_route) if usable_route else None
        near_job = _run(pool, geo.places_near, destination, p["interests"])
        along, near = _result(along_job), _result(near_job)
    if not (route or forecast or along or near):
        return {}  # Every service failed: the plan is exactly the guide-only plan.
    entries = []
    if usable_route:
        entries.append(("route", _route_text(usable_route, p)))
    if forecast:
        entries.append(("weather", weather.summary(forecast)))
    if along:
        entries.append(("places", _places_text(along[:30], "within 2 km of this route, by distance from the start")))
    if near:
        entries.append(("places", _places_text(near[:20], f"within 15 km of {destination['name']}")))
    items, sources = _items(entries)
    return {"items": items, "sources": sources,
            "ui": {"points": [point for point in (origin, destination) if point], "route": route,
                   "route_for_model": bool(usable_route), "places_route": along or [],
                   "places_destination": near or [], "weather": forecast}}


# Towns only one of the two roads between Mansehra and Chilas passes through.
ON_HIGHWAY = re.compile(r"\b(?:Battagram|Thakot|Besham|Pattan|Dasu|Kohistan)\b", re.IGNORECASE)
ON_BABUSAR = re.compile(r"\b(?:Balakot|Kaghan|Naran|Babusar|Lulusar)\b", re.IGNORECASE)


def follow_days(plan):
    """The trip's live data with the road its days really take.

    The road is chosen before the days are written. In summer that is the one over Babusar Pass, but the days may well
    go through Besham: then the line, its distance, the stops along it and the highest point belong to the other road.
    """
    live = plan.get("live") or {}
    route, points = live.get("route"), live.get("points") or []
    if not route or len(points) < 2:
        return live
    days = " ".join(f"{day['title']} {day['text']}" for day in plan.get("days", []))
    highway, babusar = bool(ON_HIGHWAY.search(days)), bool(ON_BABUSAR.search(days))
    p, other = plan["preferences"], route.get("seasonal_alternative") or {}
    try:
        if highway and "Babusar Pass" in route["seasonal_passes"]:
            better = geo.route(points[0], points[1], p["transport"], month="January")  # The year-round road, Babusar in grey.
            if not better or "Babusar Pass" in better["seasonal_passes"]:
                return live
        elif babusar and not highway and "Babusar Pass" in other.get("seasonal_passes", []):
            better = {**{k: v for k, v in route.items() if k not in {"seasonal_alternative", "bike_note"}}, **other}
        else:
            return live
        usable = not (p["transport"] == "Motorbike" and better["motorway"])
        return {**live, "route": better, "route_for_model": usable, "places_route": (geo.places_along(better) if usable else None) or []}
    except Exception:
        return live  # Live data is optional: the first road is better than no trip.


ROUTE_QUESTION = re.compile(
    r"\bfrom\s+(?P<a>[\w'’ -]{3,40}?)\s+to\s+(?P<b>[\w'’ -]{3,40}?)(?=\s*[?.,!]|\s+(?:by|on|in|with|via|and|for)\b|\s*$)"
    r"|\b(?:get|go|reach|travel|drive|ride|route|road|distance|way|directions?)\s+to\s+(?P<c>[\w'’ -]{3,40}?)"
    r"(?:\s+from\s+(?P<d>[\w'’ -]{3,40}?))?(?=\s*[?.,!]|\s+(?:by|on|in|with|via|and|for)\b|\s*$)", re.IGNORECASE)
BIKE = re.compile(r"\b(?:bike|motorbike|motorcycle|biker|riding)\b", re.IGNORECASE)
NAME = re.compile(r"\b[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2}\b")
NOT_NAMES = set("what what's which where when who why how is are was were do does did can could should would will may "
                "might the and also any tell suggest recommend show give list compare please plan i i'm i'd we my our "
                "if in on for from to with best near about is it pakistan islamabad".split()) | {
                    m.lower() for m in calendar.month_name[1:]}


def _route_request(text):
    match = ROUTE_QUESTION.search(text or "")
    if not match:
        return None
    origin, destination = (match.group("a"), match.group("b")) if match.group("a") else (match.group("d"), match.group("c"))
    return {"origin": origin.strip() if origin else None, "destination": destination.strip(),
            "transport": "Motorbike" if BIKE.search(text) else "Car"}


def _main_name(question):
    """The longest capitalized phrase that is not a sentence word: the place an unknown-place lookup tries."""
    names = [n for n in NAME.findall(question or "") if n.split()[0].lower() not in NOT_NAMES]
    return max(names, key=len) if names else None


def chat_context(question, retrieval_query):
    """Pins for the asked-about place (and its road head); a route for "from X to Y" questions; weather; listings.

    Network: weather (keyless) for the main place; Geoapify only for route questions (1-3 credits), a lookup of an
    unknown place name (1 credit, cached) and stay/food/sights questions (1 credit).
    """
    if not live_data.enabled():
        return {}
    request = _route_request(question) or _route_request(retrieval_query)
    places = geo.find_places(f"{retrieval_query} | {question}", limit=3)
    route = origin = None
    if request:
        destination = geo.locate(request["destination"], region=geo.NORTH)
        origin = geo.locate(request["origin"]) if request["origin"] else None
        if destination:
            places = [destination, *[p for p in places if p["name"] != destination["name"]]]
            if origin and origin["name"] != destination["name"]:
                month_named = MONTH.search(question)
                route = _result_of(geo.route, origin, destination, request["transport"],
                                   month=month_named.group(1).title() if month_named else None)
    if not places:
        name = _main_name(question)
        found = geo.locate(name, region=geo.NORTH) if name else None
        places = [found] if found else []
    if not places:
        return {}
    month = MONTH.search(question)
    place = places[0]
    with ThreadPoolExecutor(max_workers=2) as pool:
        weather_job = _run(pool, weather.for_month, geo.weather_point(place),
                           month.group(1).title() if month else "Not specified")
        listing_job = (_run(pool, geo.places_near, place, limit=20)
                       if LISTING_QUESTION.search(question) or LISTING_QUESTION.search(retrieval_query) else None)
        forecast, near = _result(weather_job), _result(listing_job)
    usable_route = route if route and not (request["transport"] == "Motorbike" and route["motorway"]) else None
    entries = []
    if usable_route:
        entries.append(("route", _route_text(usable_route, {"transport": request["transport"]})))
    if forecast and (WEATHER_QUESTION.search(question) or WEATHER_QUESTION.search(retrieval_query)):
        entries.append(("weather", weather.summary(forecast)))
    if near:
        entries.append(("places", _places_text(near[:20], f"within 15 km of {place['name']}")))
    items, sources = _items(entries)
    head = geo.road_point(place)
    ui = {"points": places, "primary": place["name"], "weather": forecast, "places_destination": near or []}
    if head is not place:
        ui["road_head"] = head  # Nearest place reachable by car or bike; drawn with a dashed off-road leg.
    if route:
        ui.update(route=route, route_for_model=bool(usable_route), origin=origin)
    return {"items": items, "sources": sources, "ui": ui}


def _result_of(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except Exception:
        return None


def split_cited(cited_ids):
    """PDF passage ids stay in cited_ids; live ids are reported separately."""
    pdf = [cid for cid in cited_ids if not str(cid).startswith("live:")]
    return pdf, [cid for cid in cited_ids if str(cid).startswith("live:")]
