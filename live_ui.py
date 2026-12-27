"""Live maps (MapLibre with 3D terrain; the Geoapify key never reaches the browser) and weather cards."""

from datetime import date
from html import escape
import json
from pathlib import Path

import streamlit as st

from live_data import GEOAPIFY_ATTRIBUTION, OPEN_METEO_ATTRIBUTION
from presentation import chat_route_live, location_live, map_data, route_notes
from weather import describe

MAP_TEMPLATE = Path(__file__).with_name("live_map.html")


def _render(data, height):
    """MapLibre map in an iframe: 3D terrain, animated route, labelled pins. No API key reaches the page.

    Our own template; place names (OpenStreetMap data) enter only as escaped JSON and are shown with textContent.
    """
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    st.iframe(MAP_TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", payload), height=height)


def route_map(live, height=420, day_pins=()):
    if live.get("route") or live.get("points"):
        _render(map_data(live, day_pins), height)


def location_map(live, height=320):
    """Chat map: the asked-about place first (pulsing), other named places, and its road head with a dashed leg."""
    if live.get("points"):
        _render(map_data(location_live(live)), height)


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
    for tone, icon, text in route_notes(live):
        if tone == "caption":
            st.caption(text)
        else:
            {"info": st.info, "warning": st.warning}[tone](text, icon=f":material/{icon}:")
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
            route_map(chat_route_live(live), height=340)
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
