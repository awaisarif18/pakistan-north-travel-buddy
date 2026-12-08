"""Maps (pydeck, no token: the Geoapify key never reaches the browser) and weather cards for live data."""

from datetime import date
from html import escape
from math import cos, log2, radians

import pydeck as pdk
import streamlit as st

from live_data import GEOAPIFY_ATTRIBUTION, OPEN_METEO_ATTRIBUTION
from weather import describe

COLORS = {"fuel": [230, 126, 34], "stay": [52, 120, 246], "food": [155, 89, 182], "sight": [39, 174, 96],
          "nature": [22, 160, 133], "place": [120, 120, 120]}
KIND_LABEL = {"fuel": "Fuel", "stay": "Stays", "food": "Food", "sight": "Sights", "nature": "Nature", "place": "Other"}
ENDPOINT = [200, 40, 40]


def _view(coordinates):
    lons, lats = [c[0] for c in coordinates], [c[1] for c in coordinates]
    lat, lon = (min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2
    # A single place opens at valley scale (span floor 0.4 degrees), not street level.
    span = max(max(lats) - min(lats), (max(lons) - min(lons)) * cos(radians(lat)), 0.4)
    return pdk.ViewState(latitude=lat, longitude=lon, zoom=max(4.5, min(11.0, log2(360 / span) - 1.6)))


def _deck(layers, coordinates):
    # scrollZoom off: the page keeps scrolling past the map; drag/pinch and the zoom buttons still work.
    # Light Carto basemap to match the app's light theme (no token needed).
    return pdk.Deck(layers=layers, initial_view_state=_view(coordinates), tooltip={"text": "{label}"},
                    map_provider="carto", map_style="light",
                    views=[pdk.View(type="MapView", controller={"scrollZoom": False, "dragRotate": False})])


def _markers(places, color=None, radius=5):
    data = [{"position": [p["lon"], p["lat"]], "label": p.get("label") or p["name"],
             "color": color or COLORS.get(p.get("kind"), COLORS["place"])} for p in places]
    return pdk.Layer("ScatterplotLayer", data=data, get_position="position", get_fill_color="color",
                     get_line_color=[255, 255, 255], stroked=True, line_width_min_pixels=1,
                     radius_min_pixels=radius, radius_max_pixels=radius + 4, pickable=True)


def route_map(live, key):
    route, points = live.get("route"), live.get("points", [])
    stops = [{**p, "label": f"{p['name']} · {KIND_LABEL.get(p['kind'], 'Other')}" + (f" · km {p['km']}" if "km" in p else "")}
             for p in [*live.get("places_route", []), *live.get("places_destination", [])]]
    layers, coordinates = [], [[p["lon"], p["lat"]] for p in points]
    if route and route.get("seasonal_alternative"):
        shortcut = route["seasonal_alternative"]
        layers.append(pdk.Layer("PathLayer", data=[{"path": shortcut["path"], "label": "Seasonal shortcut over "
                                                    + ", ".join(shortcut["seasonal_passes"])}],
                                get_path="path", get_color=[140, 140, 140, 170], width_min_pixels=3, pickable=True))
        coordinates += shortcut["path"]
    if route:
        layers.append(pdk.Layer("PathLayer", data=[{"path": route["path"], "label": "Route estimate"}],
                                get_path="path", get_color=[214, 69, 65], width_min_pixels=4, pickable=True))
        coordinates += route["path"]
    if route and route.get("offroad"):
        leg = route["offroad"]
        layers.append(pdk.Layer("PathLayer", data=[{"path": [leg["from"], leg["to"]],
                                                    "label": f"Off-road to {leg['destination']} (jeep track or trail), not routed"}],
                                get_path="path", get_color=[150, 95, 40], width_min_pixels=3, pickable=True))
        coordinates.append(leg["to"])
    if stops:
        layers.append(_markers(stops))
    layers.append(_markers(points, ENDPOINT, radius=8))
    if coordinates:
        st.pydeck_chart(_deck(layers, coordinates), height=340, key=key)


def location_map(points, key):
    if points:
        st.pydeck_chart(_deck([_markers(points, ENDPOINT, radius=8)], [[p["lon"], p["lat"]] for p in points]),
                        height=300, key=key)


def _temp(value):
    return "–" if value is None else f"{value:.0f}°"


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


def _stop_lines(places):
    groups = {}
    for place in places:
        where = f"km {place['km']} · " if "km" in place else ""
        groups.setdefault(place["kind"], []).append(f"{where}{place['name']}")
    for kind, names in groups.items():
        st.markdown(f"**{KIND_LABEL.get(kind, 'Other')}:** " + ", ".join(escape(n) for n in names))


def plan_live(live, destination):
    """Route & weather block for a trip plan."""
    route = live.get("route")
    if not (route or live.get("weather") or live.get("places_destination")):
        return
    st.markdown("#### Route & weather")
    if route:
        left, right = st.columns(2)
        road_end = f" to {route['destination']['name']}" if route.get("offroad") else ""
        left.metric(f"Road distance{road_end}, one way", f"{route['distance_km']} km")
        right.metric("Driving time, estimated", f"{route['hours']:.1f} h")
        st.caption(f"OpenStreetMap {'motorcycle' if route['mode'] == 'motorcycle' else 'car'} routing estimate "
                   "without stops or traffic; mountain roads are often slower."
                   + (f" Mainly on {', '.join(route['roads'])}." if route["roads"] else ""))
        if route.get("offroad"):
            leg = route["offroad"]
            st.info(f"The road ends at {route['destination']['name']}. The last ~{leg['km']:.0f} km to "
                    f"{leg['destination']} is off-road (brown line: jeep track or trail) and is not routed or timed; "
                    "see the plan and the guide for how that leg is done.", icon=":material/terrain:")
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
    route_map(live, key="plan_route_map")
    weather_card(live.get("weather"))
    if live.get("places_route"):
        with st.expander("Stops along the route · OpenStreetMap listings"):
            st.caption("Names from OpenStreetMap near the route, not verified. Check opening, prices and availability locally.")
            _stop_lines(live["places_route"])
    if live.get("places_destination"):
        with st.expander(f"Near {destination} · OpenStreetMap listings"):
            _stop_lines(live["places_destination"])
    attribution(live)


def chat_live(live, key, *, show_map):
    if not live:
        return
    if show_map or st.toggle("Show map", key=f"map_toggle_{key}"):
        location_map(live.get("points", []), key=f"chat_map_{key}")
    weather_card(live.get("weather"))
    if live.get("places_destination"):
        with st.expander("Nearby · OpenStreetMap listings"):
            _stop_lines(live["places_destination"])
    attribution(live)


def attribution(live):
    geoapify = live.get("route") or live.get("places_route") or live.get("places_destination") or any(
        p.get("source") == "geoapify" for p in live.get("points", []))
    parts = [GEOAPIFY_ATTRIBUTION if geoapify else "",
             OPEN_METEO_ATTRIBUTION if live.get("weather") else ""]
    st.caption(" · ".join(part for part in parts if part))
