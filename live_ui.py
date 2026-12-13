"""Live maps (MapLibre with 3D terrain; the Geoapify key never reaches the browser) and weather cards."""

from datetime import date
from html import escape
import json
from pathlib import Path

import streamlit as st

from live_data import GEOAPIFY_ATTRIBUTION, OPEN_METEO_ATTRIBUTION
from weather import describe

KIND_LABEL = {"fuel": "Fuel", "stay": "Stays", "food": "Food", "sight": "Sights", "nature": "Nature", "place": "Other"}
MAP_TEMPLATE = Path(__file__).with_name("live_map.html")


def _render(data, height):
    """MapLibre map in an iframe: 3D terrain, animated route, labelled pins. No API key reaches the page.

    Our own template; place names (OpenStreetMap data) enter only as escaped JSON and are shown with textContent.
    """
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    st.iframe(MAP_TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", payload), height=height)


def _pin(place, role, label=None):
    return {"lon": place["lon"], "lat": place["lat"], "role": role, "label": label or place["name"]}


def map_data(live):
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
    return data


def route_map(live, height=420, day_pins=()):
    if live.get("route") or live.get("points"):
        data = map_data(live)
        # Numbered pins for the places the itinerary's days are about (consecutive repeats merged).
        merged = []
        for number, place in day_pins:
            if merged and merged[-1][1]["name"] == place["name"]:
                merged[-1] = (merged[-1][0] + [number], place)
            else:
                merged.append(([number], place))
        for numbers, place in merged:
            span = str(numbers[0]) if len(numbers) == 1 else f"{numbers[0]}–{numbers[-1]}"
            data["pins"].append({**_pin(place, "day", f"Day {span} · {place['name']}"), "number": span})
        _render(data, height)


def location_map(live, height=320):
    """Chat map: the asked-about place first (pulsing), other named places, and its road head with a dashed leg."""
    points = list(live.get("points", []))
    primary = live.get("primary")
    points.sort(key=lambda p: p["name"] != primary)
    if points:
        _render(map_data({**live, "points": points, "route": None, "places_route": []}), height)


def _temp(value):
    return "–" if value is None else f"{round(value) + 0:.0f}°"  # + 0 turns -0 into 0.


def weather_card(w):
    if not w:
        return
    if w["kind"] == "normals":
        st.html(f'<div class="weather-card"><div class="weather-now"><span class="weather-icon">🗓️</span><div>'
                f'<strong>Typical {escape(w["month"])} near {escape(w["place"])}</strong>'
                f'<span>Daytime highs about {_temp(w["max"])}C · nights about {_temp(w["min"])}C</span><small>Model average of {escape(w["years"])}, not a forecast; mountain nights are often colder</small>'
                f'</div></div></div>')
        return
    c = w["current"]
    text, icon = describe(c["code"])
    days = "".join(
        f'<div class="weather-day"><span>{date.fromisoformat(d["date"]).strftime("%a")}</span>'
        f'<span class="weather-icon">{describe(d["code"])[1]}</span>'
        f'<span>{_temp(d["max"])} / {_temp(d["min"])}</span>'
        f'<small>{"" if d["rain_chance"] is None else str(d["rain_chance"]) + "%"}</small></div>' for d in w["days"])
    st.html(f'<div class="weather-card"><div class="weather-now"><span class="weather-icon">{icon}</span><div>'
            f'<strong>{_temp(c["temp"])}C · {escape(text)} near {escape(w["place"])}</strong>'
            f'<span>Feels like {_temp(c["feels"])}C · wind {c["wind"] or 0:.0f} km/h · sunrise {escape(w["sunrise"])}, '
            f'sunset {escape(w["sunset"])}</span><small>Forecast model at {escape(w["time"][-5:])} local time; '
            f'not a road or pass report</small></div></div><div class="weather-days">{days}</div></div>')


def plan_live(live, destination, day_pins=()):
    """Route, warnings, map (with numbered day pins), weather and listings for a trip plan."""
    import ui_parts
    route = live.get("route")
    if not (route or live.get("weather") or live.get("places_destination")):
        return
    if route:
        st.caption(f"OpenStreetMap {'motorcycle' if route['mode'] == 'motorcycle' else 'car'} routing estimate "
                   "without stops or traffic; mountain roads are often slower."
                   + (f" Mainly on {', '.join(route['roads'])}." if route["roads"] else ""))
        if route.get("offroad"):
            leg = route["offroad"]
            how = (f"follows a jeep track or trail mapped in OpenStreetMap (dashed, about {leg['trail_km']:.0f} km)"
                   if leg.get("mapped") else f"is off-road (dashed, ~{leg['km']:.0f} km straight line: jeep track or trail)")
            st.info(f"The road ends at {route['destination']['name']}. The last leg to {leg['destination']} {how} and "
                    "is not timed; see the plan and the guide for how that leg is done.", icon=":material/terrain:")
        if route.get("seasonal_alternative"):
            shortcut = route["seasonal_alternative"]
            st.caption(f"Grey line: a shorter seasonal road over {', '.join(shortcut['seasonal_passes'])}, about "
                       f"{shortcut['distance_km']} km and {shortcut['hours']:.1f} h. Use it only when the crossing is "
                       "confirmed open.")
        if route["seasonal_passes"]:
            st.warning(f"This route crosses {', '.join(route['seasonal_passes'])}, a seasonal crossing. "
                       "Check the guide's season and current access before relying on it.", icon=":material/ac_unit:")
        if not live.get("route_for_model"):
            st.warning("This road estimate uses a motorway or expressway section. Verify a motorbike-compatible "
                       "road before travelling; the itinerary does not rely on it.", icon=":material/two_wheeler:")
        elif route.get("bike_note"):
            st.info(route["bike_note"], icon=":material/two_wheeler:")
    route_map(live, day_pins=day_pins)
    weather_card(live.get("weather"))
    if live.get("places_route"):
        with st.expander("Stops along the route · OpenStreetMap listings"):
            st.caption("Names from OpenStreetMap near the route, not verified. Check opening, prices and availability locally.")
            ui_parts.place_cards(live["places_route"], limit=30)
    if live.get("places_destination"):
        with st.expander(f"Near {destination} · OpenStreetMap listings"):
            ui_parts.place_cards(live["places_destination"], limit=20)
    attribution(live)


def chat_live(live, key, *, show_map):
    """Right-hand column of a chat answer: facts, map, weather, listings, directions, credits."""
    import ui_parts
    if not live:
        return
    ui_parts.facts(live)
    if show_map or st.toggle("Show map", key=f"map_toggle_{key}"):
        if live.get("route"):
            route_map({**live, "points": [p for p in (live.get("origin"), *live.get("points", [])[:1]) if p],
                       "places_destination": []}, height=340)
            if not live.get("route_for_model"):
                st.warning("This road estimate uses a motorway or expressway section. Verify a motorbike-compatible "
                           "road before travelling.", icon=":material/two_wheeler:")
        else:
            location_map(live)
    weather_card(live.get("weather"))
    if live.get("places_destination"):
        with st.expander("Nearby · OpenStreetMap listings"):
            ui_parts.place_cards(live["places_destination"])
    ui_parts.directions_button(live, key)
    attribution(live)


def attribution(live):
    geoapify = live.get("route") or live.get("places_route") or live.get("places_destination") or any(
        p.get("source") == "geoapify" for p in live.get("points", []))
    parts = [GEOAPIFY_ATTRIBUTION if geoapify else "",
             OPEN_METEO_ATTRIBUTION if live.get("weather") else ""]
    st.caption(" · ".join(part for part in parts if part))
