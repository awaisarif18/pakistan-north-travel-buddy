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
    if route["seasonal_passes"]:
        text += (f" This route crosses {', '.join(route['seasonal_passes'])}; that crossing is seasonal, so check the "
                 "guide's season and current access before relying on it.")
    offroad = route.get("offroad")
    if offroad:
        text += (f" Road routing ends at {route['destination']['name']}; the remaining {offroad['km']:.0f} km "
                 f"(straight line) to {offroad['destination']} is off the road network (a jeep track or trail), so "
                 "it is not routed or timed here; follow the guide for that leg.")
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
        route_job = _run(pool, geo.route, origin, destination, p["transport"]) if origin else None
        weather_job = _run(pool, weather.for_month, destination, p["month"])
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


def chat_context(question, retrieval_query):
    """Weather for the first named place; listings only when the question asks for stays, food or sights."""
    if not live_data.enabled():
        return {}
    places = geo.find_places(f"{retrieval_query}\n{question}", limit=3)
    if not places:
        return {}
    month = MONTH.search(question)
    place = places[0]
    with ThreadPoolExecutor(max_workers=2) as pool:
        weather_job = _run(pool, weather.for_month, place, month.group(1).title() if month else "Not specified")
        listing_job = (_run(pool, geo.places_near, place, limit=20)
                       if LISTING_QUESTION.search(question) or LISTING_QUESTION.search(retrieval_query) else None)
        forecast, near = _result(weather_job), _result(listing_job)
    entries = []
    if forecast and (WEATHER_QUESTION.search(question) or WEATHER_QUESTION.search(retrieval_query)):
        entries.append(("weather", weather.summary(forecast)))
    if near:
        entries.append(("places", _places_text(near[:20], f"within 15 km of {place['name']}")))
    items, sources = _items(entries)
    return {"items": items, "sources": sources,
            "ui": {"points": places, "weather": forecast, "places_destination": near or []}}


def split_cited(cited_ids):
    """PDF passage ids stay in cited_ids; live ids are reported separately."""
    pdf = [cid for cid in cited_ids if not str(cid).startswith("live:")]
    return pdf, [cid for cid in cited_ids if str(cid).startswith("live:")]
