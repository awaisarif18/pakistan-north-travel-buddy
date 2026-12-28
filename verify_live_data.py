"""Live weather, route, places and map checks with faked HTTP: no real Geoapify, Open-Meteo or model calls."""

import os
os.environ["LIVE_DATA"] = "on"
os.environ["GEOAPIFY_API_KEY"] = "test-key"
from copy import deepcopy
import json
from pathlib import Path
import tempfile
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, unquote, urlparse
from uuid import uuid4

from langchain_core.documents import Document
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langgraph.checkpoint.memory import InMemorySaver
from streamlit.testing.v1 import AppTest

import geo
import live_context
import live_data
import rag
import usage_stats
import weather
from planner import TOPICS, build_planner, plan_schema, run_trip
from usage_limits import Policy, ProcessLimiter
from workflow import build_workflow, run_question

live_data.CACHE_PATH = Path(tempfile.mkdtemp()) / "live_cache.sqlite3"
CALLS = []
FORECAST = {"elevation": 2277.0, "current": {"time": "2026-12-08T17:30", "temperature_2m": -8.5, "apparent_temperature": -12.5,
            "weather_code": 0, "wind_speed_10m": 2.3, "precipitation": 0.0},
            "daily": {"time": [f"2026-12-{d:02d}" for d in range(8, 15)], "weather_code": [2, 71, 86, 86, 85, 85, 2],
                      "temperature_2m_max": [-2.6, -1.4, 2.9, 1.7, -0.4, -1.8, None],
                      "temperature_2m_min": [-14.6, -11.8, -7.6, -6.8, -10.2, -13.5, -15.2],
                      "precipitation_probability_max": [0, 69, 100, 100, 98, 67, None],
                      "sunrise": ["2026-12-08T07:00"] * 7, "sunset": ["2026-12-08T16:46"] * 7}}
# Gilgit -> Karimabad along the KKH, passing Jaglot-free Nomal; 600 points to exercise simplification.
PATH = [[74.3124 + 0.35 * i / 599, 35.9187 + 0.41 * i / 599] for i in range(600)]
ROUTE = {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": [PATH]},
         "properties": {"distance": 98000, "time": 7800, "legs": [{"steps": [
             {"distance": 90000, "instruction": {"text": "Turn left onto N-35.", "streets": ["N-35"]}},
             {"distance": 8000, "instruction": {"text": "Turn right onto Karimabad Road."}}]}]}}]}


def place(name, lat, lon, category):
    return {"type": "Feature", "properties": {"name": name, "lat": lat, "lon": lon, "categories": [category],
                                              "address_line2": "Gilgit-Baltistan"}}


URDU = place("پاکستان اسٹیٹ آئل", 36.1, 74.5, "service.vehicle.fuel")
URDU["properties"]["name_international"] = {"en": "Pakistan State Oil", "ur": "پاکستان اسٹیٹ آئل"}
ALONG = {"features": [place(f"Fuel {i}", PATH[i * 20][1], PATH[i * 20][0], "service.vehicle.fuel") for i in range(10)]
         + [place("Eagle's Nest", 36.32, 74.66, "accommodation.hotel"), place("", 36.0, 74.4, "tourism.sights"),
            URDU, place("قلعہ", 36.2, 74.6, "tourism.sights"), place("Petrol Station", 36.25, 74.6, "service.vehicle.fuel")]}
NEAR = {"features": [place("Baltit Fort", 36.3283, 74.6633, "tourism.sights"),
                     place("Cafe de Hunza", 36.3240, 74.6610, "catering.restaurant")]}
GEOCODE = {"Kathmandu": {"results": []},
           "Okara": {"results": [{"lat": 30.8138, "lon": 73.4534, "rank": {"confidence": 0.9}}]},
           "Somewhere": {"results": [{"lat": 34.0, "lon": 73.0, "rank": {"confidence": 0.2}}]}}


def fake_open(request, timeout):
    url = urlparse(request.full_url)
    query = {k: v[0] for k, v in parse_qs(url.query).items()}
    CALLS.append((url.hostname + url.path, query, json.loads(request.data) if request.data else None))
    if url.path == "/v1/forecast":
        return deepcopy(FORECAST)
    if url.hostname == "archive-api.open-meteo.com":
        return {"daily": {"temperature_2m_max": [20.0, 22.0], "temperature_2m_min": [8.0, None]}}
    if url.path == "/v1/geocode/search":
        return GEOCODE.get(query["text"], {"results": []})
    if url.path == "/v1/routing":
        return deepcopy(ROUTE)
    if url.path == "/v2/places":
        return deepcopy(ALONG if request.data else NEAR)
    raise AssertionError(url)


def reset():
    CALLS.clear()
    live_data.GUARD.__init__()
    if live_data.CACHE_PATH.exists():
        live_data.CACHE_PATH.unlink()


def gazetteer_checks():
    names = [p["name"] for p in geo.find_places("Compare Hunza, Arang Kel and Swat; then Fairy Meadows.", limit=5)]
    assert names == ["Karimabad", "Arang Kel", "Mingora", "Fairy Meadows"], names
    assert geo.find_places("What is the weather like in April?") == []
    assert geo.road_point(geo.point("Fairy Meadows"))["name"] == "Raikot Bridge"
    assert geo.road_point(geo.point("Ratti Gali"))["name"] == "Dowarian"  # Jeep road head, not Sharda.
    assert geo.road_point(geo.point("Haramosh"))["name"] == "Sassi"
    assert [p["name"] for p in geo.find_places("Harmosh and Kutwal Lake")] == ["Haramosh"]
    # Close spellings resolve offline; short or unrelated words do not.
    assert geo.close_match("Skardo")["name"] == "Skardu" and geo.close_match("Haramoosh")["name"] == "Haramosh"
    assert geo.close_match("Kel") is None and geo.close_match("Kathmandu") is None
    assert geo.close_match("Testabad Lake") is None  # Not "Attabad Lake": the first letter must match.
    # Guide places from places.json: points, road heads and no-lookup names.
    assert geo.locate("Kundol Lake")["name"] == "Kandol Lake" and geo.road_point(geo.point("Kandol Lake"))["name"] == "Utror"
    assert geo.road_point(geo.point("Rush Lake"))["name"] == "Hopar" and geo.weather_point(geo.point("Laila Peak"))["name"] == "Hushe"
    assert geo.locate("Monday Lake") is None  # Known name without a reliable point: no lookup, no wrong pin.
    assert geo.locate("Sheesha Lake")["name"] == "Sheesha Lake"  # Owner-supplied point (v1.6), not Sheosar Lake.
    with patch("live_data._open", side_effect=fake_open):
        reset()
        assert geo.locate("Hunza")["name"] == "Karimabad" and not CALLS  # Gazetteer: no network.
        assert geo.locate("Hunzza")["name"] == "Karimabad" and not CALLS  # Close spelling: no network.
        okara = geo.locate("Okara")
        assert okara["source"] == "geoapify" and CALLS[0][1]["filter"] == "countrycode:pk"
        assert "apiKey" in CALLS[0][1]
        assert geo.locate("Kathmandu") is None and geo.locate("Somewhere") is None  # No result / low confidence.
        assert geo.locate("Okara", region=geo.NORTH) is None  # Outside the guide's region (cached, no new call).
        with patch.dict(os.environ, {"GEOAPIFY_API_KEY": ""}):
            reset()
            assert geo.locate("Okara") is None and not CALLS


def route_checks():
    with patch("live_data._open", side_effect=fake_open):
        reset()
        route = geo.route(geo.point("Gilgit"), geo.point("Karimabad"), "Motorbike")
        sent = CALLS[0][1]
        assert sent["mode"] == "motorcycle" and "avoid" not in sent  # No paid avoid option.
        assert sent["waypoints"] == "35.9187,74.3124|36.3269,74.6614"  # Routing waypoints are lat,lon.
        assert route["distance_km"] == 98 and route["hours"] == 2.2 and route["roads"][0] == "N-35"
        assert len(route["path"]) <= 501 and route["path"][-1] == PATH[-1] and not route["motorway"]
        for transport in ["Car", "Public Transport"]:
            reset()
            geo.route(geo.point("Gilgit"), geo.point("Karimabad"), transport)
            assert CALLS[0][1]["mode"] == "drive"
        assert geo.route(geo.point("Gilgit"), geo.point("Gilgit"), "Car") is None
        motorway = deepcopy(ROUTE)
        motorway["features"][0]["properties"]["legs"][0]["steps"][0]["instruction"]["streets"] = ["M-1"]
        motorway["features"][0]["geometry"]["coordinates"] = [[[73.04, 33.72], [72.36, 34.78]]]  # Ends at Mingora.
        babusar = deepcopy(ROUTE)
        babusar["features"][0]["geometry"]["coordinates"] = [[[73.05, 33.72], [74.043, 35.153], [74.31, 35.92]]]
        deosai = deepcopy(ROUTE)
        deosai["features"][0]["geometry"]["coordinates"] = [[[73.05, 33.72], [74.043, 35.153], [75.40, 35.03], [75.63, 35.30]]]
        road = deepcopy(ROUTE)
        road["features"][0]["geometry"]["coordinates"] = [[[73.05, 33.72], [74.043, 35.153], [75.22, 35.60], [75.63, 35.30]]]
        with patch("live_data._open", side_effect=[motorway, babusar]):
            reset()
            assert geo.route(geo.point("Islamabad"), geo.point("Mingora"), "Motorbike")["motorway"]
            over = geo.route(geo.point("Islamabad"), geo.point("Gilgit"), "Car")
            assert over["seasonal_passes"] == ["Babusar Pass"] and "seasonal_alternative" not in over  # Babusar allowed.
        with patch("live_data._open", side_effect=lambda request, timeout: (CALLS.append(request.full_url),
                   deepcopy(road if "35.5976" in request.full_url else deosai))[1]):
            reset()
            skardu = geo.route(geo.point("Islamabad"), geo.point("Skardu"), "Car")
            assert "35.5976,75.2249" in unquote(CALLS[-1])  # Second request goes through Dambudas on the Skardu road.
            assert skardu["seasonal_passes"] == ["Babusar Pass"]
            assert skardu["seasonal_alternative"]["seasonal_passes"] == ["Babusar Pass", "Deosai Plains"]
            assert "shorter seasonal road over Babusar Pass, Deosai Plains" in live_context._route_text(skardu, {})
        assert "offroad" not in route  # The road reaches Karimabad.
        dowarian = deepcopy(ROUTE)
        dowarian["features"][0]["geometry"]["coordinates"] = [[[73.47, 34.37], [73.95, 34.65], [74.0068, 34.7278]]]
        with patch("live_data._open", side_effect=lambda request, timeout: (CALLS.append(unquote(request.full_url)),
                   deepcopy(dowarian))[1]):
            reset()
            ratti = geo.route(geo.point("Muzaffarabad"), geo.point("Ratti Gali"), "Car")
            assert "34.7278,74.0068" in CALLS[-1]  # Routed to the jeep road head.
            assert ratti["offroad"]["destination"] == "Ratti Gali" and 10 < ratti["offroad"]["km"] < 13
            text = live_context._route_text(ratti, {})
            assert "Road routing ends at Dowarian" in text and "not routed or timed" in text
        reset()
        stops = geo.places_along(route)
        url, query, body = CALLS[-1]
        assert url.endswith("/v2/places") and set(query) == {"apiKey"}
        assert body["filter"]["type"] == "polyline" and body["filter"]["buffer"] == 2000
        assert body["filter"]["geometry"]["type"] == "LineString" and len(body["filter"]["geometry"]["coordinates"]) <= 501
        assert "service.vehicle.fuel" in body["categories"] and body["limit"] == 80
        fuel = [s for s in stops if s["kind"] == "fuel"]
        buckets = {}
        for stop in fuel:
            buckets[stop["km"] // 60] = buckets.get(stop["km"] // 60, 0) + 1
        assert max(buckets.values()) <= 2 and len(fuel) < 10  # Spread along the route, not clustered.
        assert [s["km"] for s in stops] == sorted(s["km"] for s in stops)
        names = {s["name"] for s in stops}
        assert all(names) and "Petrol Station" not in names  # Unnamed and generic listings are dropped.
        assert all(geo.latin(n) for n in names)  # English name used; Urdu-only names skipped.
        assert "Pakistan State Oil" in {p["name"] for p in geo._places(ALONG["features"])}


def budget_and_cache_checks():
    with patch("live_data._open", side_effect=fake_open):
        reset()
        weather.forecast(geo.point("Karimabad"))
        weather.forecast(geo.point("Karimabad"))
        assert len(CALLS) == 1  # Second call is served from the cache.
        with patch("live_data.time.time", return_value=live_data.time.time() + 16 * 60):
            weather.forecast(geo.point("Karimabad"))
        assert len(CALLS) == 2  # 15-minute weather TTL expired.
        with patch.dict(os.environ, {"GEOAPIFY_CREDITS_PER_DAY": "5"}):
            reset()
            assert geo.places_near(geo.point("Karimabad"), limit=60) is not None  # 3 credits.
            assert geo.places_near(geo.point("Skardu"), limit=60) is None and len(CALLS) == 1  # Would exceed 5.
        guard = live_data.CreditGuard(clock=lambda: 100.0)
        assert all(guard.take(1) for _ in range(4)) and not guard.take(1)  # At most 4 requests per second.
    with patch("live_data._open", side_effect=TimeoutError):
        reset()
        assert weather.forecast(geo.point("Karimabad")) is None
        assert live_context.trip_context({"departure": "Gilgit", "destination": "Hunza", "transport": "Car",
                                          "month": "Not specified", "interests": ["Nature"]}) == {}
    with patch("live_data._open", side_effect=AssertionError("network")), patch.dict(os.environ, {"LIVE_DATA": "off"}):
        assert live_context.trip_context({"departure": "Gilgit", "destination": "Hunza"}) == {}
        assert live_context.chat_context("Weather in Hunza?", "Weather in Hunza?") == {}


def weather_checks():
    with patch("live_data._open", side_effect=fake_open):
        reset()
        forecast = weather.for_month(geo.point("Karimabad"), "Not specified")
        text = weather.summary(forecast)
        assert forecast["kind"] == "forecast" and "-8°C" in text and "unknown" in text  # None max is not a crash.
        normals = weather.for_month(geo.point("Skardu"), "July", today=weather.date(2026, 12, 8))
        assert normals["kind"] == "normals" and normals["max"] == 21.0 and normals["min"] == 8.0
        archive = [c for c in CALLS if "archive" in c[0]]
        assert len(archive) == 5 and archive[0][1]["start_date"] == "2022-07-01"
        assert "precipitation" not in archive[0][1]["daily"]  # Reanalysis rain is not shown.
        assert weather.for_month(geo.point("Skardu"), "December", today=weather.date(2026, 12, 8))["kind"] == "forecast"
    summit = {**deepcopy(FORECAST), "elevation": 7338.0}
    with patch("live_data._open", return_value=summit):
        reset()
        assert weather.forecast({"name": "Haramosh peak", "lat": 35.84, "lon": 74.90}) is None  # No -48 °C forecasts.


def trip_context_checks():
    prefs = {"departure": "Gilgit", "destination": "Hunza", "transport": "Car", "month": "Not specified",
             "interests": ["Nature", "Culture"]}
    with patch("live_data._open", side_effect=fake_open):
        reset()
        live = live_context.trip_context(prefs)
        kinds = [s["metadata"]["live_label"] for s in live["sources"].values()]
        assert kinds == ["Live · route estimate", "Live · Open-Meteo weather",
                         "Live · OpenStreetMap listings", "Live · OpenStreetMap listings"], kinds
        assert "about 98 km and 2.2 hours" in live["items"][0]["text"]
        assert live["ui"]["route_for_model"] and live["ui"]["points"][1]["name"] == "Karimabad"
        assert live_context.trip_context({**prefs, "destination": "Kathmandu"}) == {}
        motorway = deepcopy(ROUTE)
        motorway["features"][0]["properties"]["legs"][0]["steps"][0]["instruction"]["streets"] = ["Swat Expressway"]
        reset()
        with patch("live_data._open", side_effect=lambda request, timeout: deepcopy(motorway)
                   if "/v1/routing" in request.full_url else fake_open(request, timeout)):
            bike = live_context.trip_context({**prefs, "transport": "Motorbike"})
        assert bike["ui"]["route"]["motorway"] and not bike["ui"]["route_for_model"]
        assert not any("route" in s["metadata"]["live_label"] for s in bike["sources"].values())


def planner_fixture():
    seen = []
    documents = [Document(id="fixture-hunza", page_content="Controlled Hunza evidence.",
                          metadata={"source": "synthetic.pdf", "page_start": 20, "page_end": 22})]

    def structured(schema, **options):
        def envelope(prompt):
            context = json.loads(prompt.messages[-1].content)
            seen.append((schema, context))
            ids = schema["properties"]["overview"]["items"]["properties"]["sources"]["items"]["enum"]
            p = context["preferences"]
            unsupported = p["destination"] == "Moon"
            route = [{"text": "Drive about 98 km to Karimabad.", "sources": ["L1"]}] if "L1" in ids else []
            guide = {"text": "Controlled Hunza evidence.", "sources": ["S1"]}
            payload = {"status": "unsupported" if unsupported else "complete",
                       "overview": [] if unsupported else [guide, *route],
                       "days": [] if unsupported else [{"day": i, "title": "Day", "activities": [deepcopy(guide)]}
                                                       for i in range(1, p["days"] + 1)],
                       "guidance": [] if unsupported else [{"topic": t, "paragraphs": [deepcopy(guide)]} for t in TOPICS],
                       "limitations": [], "destination_options": [], "transport_alternatives": []}
            return {"raw": AIMessage(content="", response_metadata={"finish_reason": "STOP"}), "parsed": payload,
                    "parsing_error": None}
        return RunnableLambda(envelope)

    model = Mock()
    model.with_structured_output.side_effect = structured
    return build_planner(RunnableLambda(lambda q: documents), model), seen


def planner_checks():
    graph, seen = planner_fixture()
    prefs = {"departure": "Gilgit", "destination": "Hunza", "days": 3, "transport": "Car", "budget": "Budget",
             "interests": ["Nature"], "month": "Not specified"}
    with patch("live_data._open", side_effect=fake_open):
        reset()
        plan = run_trip(graph, prefs)["plan"]
        schema, context = seen[-1]
        assert [item["source_id"] for item in context["live_data"]] == ["L1", "L2", "L3", "L4"]
        assert "[Live · route estimate]" in plan["overview"] and "[PDF pages 20-22]" in plan["overview"]
        assert plan["cited_ids"] == ["fixture-hunza"] and plan["live_cited"] == ["live:route:1"]
        assert plan["live"]["route"]["distance_km"] == 98 and plan["status"] == "complete"
        assert usage_stats.usable_plan(plan)
        unsupported = run_trip(graph, {**prefs, "destination": "Moon"})["plan"]
        assert unsupported["status"] == "unsupported" and "live" not in unsupported
    with patch("live_data._open", side_effect=TimeoutError):
        reset()
        plan = run_trip(graph, prefs)["plan"]
        assert "live_data" not in seen[-1][1] and "Live ·" not in plan["overview"] and "live" not in plan
    assert "L1" in json.dumps(plan_schema(["S1", "L1"]))


def chat_fixture():
    generations = []

    def structured(schema, **options):
        def envelope(prompt):
            context = json.loads(prompt.messages[-1].content)
            generations.append(context)
            live = context.get("live_data", [])
            paragraphs = ([{"text": "It is clear and about -8°C now.", "sources": [live[0]["source_id"]]}] if live
                          else [{"text": "Controlled Hunza evidence.", "sources": ["S1"]}])
            return {"raw": AIMessage(content="", response_metadata={"finish_reason": "STOP"}),
                    "parsed": {"answerable": True, "paragraphs": paragraphs}, "parsing_error": None}
        return RunnableLambda(envelope)

    chat = Mock()
    chat.with_structured_output.side_effect = structured
    retriever = RunnableLambda(lambda q: [Document(id="fixture-hunza", page_content="Controlled Hunza evidence.",
                                                   metadata={"source": "synthetic.pdf", "page_start": 20, "page_end": 22})])
    return retriever, chat, generations


def chat_checks():
    retriever, chat, generations = chat_fixture()
    graph = build_workflow(retriever, chat, chat, checkpointer=InMemorySaver())
    assert "fetch_live_context" in graph.nodes
    with patch("live_data._open", side_effect=fake_open):
        reset()
        result = run_question(graph, "What's the weather in Hunza right now?", thread_id=str(uuid4()))
        answer, turn = result["answer"], result["turns"][-1]
        assert generations[-1]["live_data"][0]["source_id"] == "L1"
        assert "[Live · Open-Meteo weather]" in answer["text"]
        assert answer["cited_ids"] == [] and answer["live_cited"] == ["live:weather:1"] and usage_stats.usable_chat(result)
        assert turn["live"]["points"][0]["name"] == "Karimabad" and turn["live"]["weather"]["kind"] == "forecast"
        assert not any("v2/places" in c[0] for c in CALLS)  # Not a stay/food question: no listing credits.
        reset()
        result = run_question(graph, "Tell me about Hunza.", thread_id=str(uuid4()))
        assert "live_data" not in generations[-1]  # Weather shown in the UI only, not given to the model.
        assert result["turns"][-1]["live"]["weather"] and "PDF pages 20-22" in result["answer"]["text"]
        reset()
        run_question(graph, "Where can I stay in Hunza?", thread_id=str(uuid4()))
        assert any("v2/places" in c[0] for c in CALLS) and "OpenStreetMap" in generations[-1]["live_data"][0]["text"]
        reset()
        result = run_question(graph, "Which treks need a guide?", thread_id=str(uuid4()))
        # No place in the question: nothing fetched; the answer's named place is still pinned (no network).
        assert not CALLS and result["turns"][-1]["live"] == {"points": [geo.point("Karimabad")]}
        reset()
        result = run_question(graph, "Tell me about Hunza and Skardu.", thread_id=str(uuid4()))
        live = result["turns"][-1]["live"]
        assert live["primary"] == "Karimabad" and [p["name"] for p in live["points"]] == ["Karimabad", "Skardu"]
        reset()
        result = run_question(graph, "Tell me about Fairy Meadows.", thread_id=str(uuid4()))
        assert result["turns"][-1]["live"]["road_head"]["name"] == "Raikot Bridge"  # Pinned with a dashed leg.
        # A "from X to Y" question gets a road route as a citable live source and a route map.
        dowarian = deepcopy(ROUTE)
        dowarian["features"][0]["geometry"]["coordinates"] = [[[73.47, 34.37], [73.95, 34.65], [74.0068, 34.7278]]]
        with patch("live_data._open", side_effect=lambda request, timeout: deepcopy(dowarian)
                   if "/v1/routing" in request.full_url else fake_open(request, timeout)):
            reset()
            result = run_question(graph, "How do I get to Ratti Gali from Muzaffarabad by bike?", thread_id=str(uuid4()))
        live = result["turns"][-1]["live"]
        assert live["route"]["mode"] == "motorcycle" and live["route"]["destination"]["name"] == "Dowarian"
        assert live["origin"]["name"] == "Muzaffarabad" and live["route_for_model"]
        assert "Road routing ends at Dowarian" in generations[-1]["live_data"][0]["text"]
        # An unknown place name gets one lookup inside the guide's region.
        GEOCODE["Testabad Lake"] = {"results": [{"lat": 36.2, "lon": 74.4, "rank": {"confidence": 0.9}}]}
        reset()
        result = run_question(graph, "Tell me about Testabad Lake", thread_id=str(uuid4()))
        assert result["turns"][-1]["live"]["points"][0]["source"] == "geoapify"
        assert sum("/v1/geocode/search" in c[0] for c in CALLS) == 1


def check_road_follows_days():
    """The map shows the road the days take, not only the one chosen before they were written."""
    summer = {"seasonal_passes": ["Babusar Pass"], "distance_km": 567, "motorway": False, "bike_note": "x"}
    winter = {"seasonal_passes": [], "distance_km": 610, "motorway": False, "seasonal_alternative": {**summer, "path": []}}
    ends = [geo.point("Islamabad"), geo.point("Karimabad")]

    def after(route, *titles, transport="Car", found=winter):
        plan = {"preferences": {"transport": transport}, "days": [{"title": t, "text": ""} for t in titles],
                "live": {"route": route, "points": ends, "route_for_model": True, "places_route": ["old"]}}
        with patch("geo.route", return_value=found) as asked, patch("geo.places_along", return_value=["new"]):
            return live_context.follow_days(plan), asked
    live, asked = after(summer, "Islamabad to Besham", "Besham to Gilgit")
    assert live["route"] is winter and live["places_route"] == ["new"] and asked.call_args.kwargs == {"month": "January"}
    live, asked = after(summer, "Islamabad to Naran", "Naran to Gilgit")
    assert live["route"] is summer and live["places_route"] == ["old"] and not asked.called
    live, asked = after(winter, "Islamabad to Naran", "Over Babusar to Chilas")
    assert live["route"]["distance_km"] == 567 and "seasonal_alternative" not in live["route"] and not asked.called
    assert after(winter, "Islamabad to Besham")[0]["route"] is winter
    assert after(summer, "Islamabad to Besham", found=None)[0]["route"] is summer  # No other road found: keep what there is.
    live, _ = after(summer, "Islamabad to Besham", transport="Motorbike", found={**winter, "motorway": True})
    assert live["places_route"] == [] and live["route_for_model"] is False
    assert live_context.follow_days({"preferences": {}, "days": []}) == {}


def trail_and_map_checks():
    trail = deepcopy(ROUTE)
    trail["features"][0]["geometry"]["coordinates"] = [[[74.0068, 34.7278], [74.03, 34.78], [74.0615, 34.8290]]]
    trail["features"][0]["properties"]["distance"] = 14000
    road = deepcopy(ROUTE)
    road["features"][0]["geometry"]["coordinates"] = [[[73.47, 34.37], [73.95, 34.65], [74.0068, 34.7278]]]
    with patch("live_data._open", side_effect=lambda request, timeout: (CALLS.append(unquote(request.full_url)),
               deepcopy(trail if "mode=hike" in request.full_url else road))[1]):
        reset()
        ratti = geo.route(geo.point("Muzaffarabad"), geo.point("Ratti Gali"), "Car")
    leg = ratti["offroad"]
    assert leg["mapped"] and leg["trail_km"] == 14 and leg["path"][-1] == [74.0615, 34.829]
    assert "follows a jeep track or trail mapped in OpenStreetMap, about 14 km" in live_context._route_text(ratti, {})
    with patch("live_data._open", side_effect=lambda request, timeout: deepcopy(road)):  # Trail not mapped.
        reset()
        straight = geo.route(geo.point("Muzaffarabad"), geo.point("Ratti Gali"), "Car")["offroad"]
    assert not straight["mapped"] and straight["path"] == [straight["from"], straight["to"]]
    import live_ui
    data = live_ui.map_data({"route": ratti, "points": [geo.point("Muzaffarabad"), geo.point("Ratti Gali")]})
    assert [p["role"] for p in data["pins"]] == ["origin", "destination", "roadhead"]
    assert data["offroad"]["mapped"] and data["route"] == ratti["path"]
    # One pin per place for all its days, so the way back never covers the way out.
    trip = [(1, "Besham"), (2, "Gilgit"), (3, "Karimabad"), (4, "Karimabad"), (5, "Aliabad"), (6, "Gilgit"), (7, "Islamabad")]
    days = [p for p in live_ui.map_data({"route": None, "points": [geo.point("Karimabad")]}, [(n, geo.point(name)) for n, name in trip])["pins"] if p["role"] == "day"]
    assert [(p["number"], p["label"]) for p in days] == [("1", "Day 1 · Besham"), ("2, 6", "Days 2 and 6 · Gilgit"), ("3–4", "Days 3–4 · Karimabad"),
                                                         ("5", "Day 5 · Aliabad"), ("7", "Day 7 · Islamabad")]
    check_road_follows_days()
    chat = live_ui.map_data({"points": [geo.point("Fairy Meadows")], "road_head": geo.point("Raikot Bridge")})
    assert [p["role"] for p in chat["pins"]] == ["destination", "roadhead"] and "route" not in chat
    template = live_ui.MAP_TEMPLATE.read_text(encoding="utf-8")
    assert "__DATA__" in template and "cooperativeGestures: true" in template and "setTerrain" in template
    # A destination too far from any road: route to the nearest known town, the rest is the off-road leg.
    naran = deepcopy(ROUTE)
    naran["features"][0]["geometry"]["coordinates"] = [[[73.05, 33.72], [73.6486, 34.9053]]]
    def unroutable(request, timeout):
        url = unquote(request.full_url)
        CALLS.append(url)
        if "mode=hike" in url:
            return {"features": []}
        return deepcopy(naran) if "34.9053,73.6486" in url else {"features": []}
    with patch("live_data._open", side_effect=unroutable):
        reset()
        lake = geo.route(geo.point("Islamabad"), geo.point("Saiful Muluk"), "Car")
    assert lake["destination"]["name"] == "Naran" and lake["offroad"]["destination"] == "Saiful Muluk"
    assert not lake["offroad"]["mapped"] and 3 < lake["offroad"]["km"] < 8
    # Summits and high passes take their weather at the road head.
    geo.PLACE_INFO["Test Peak"] = {"kind": "peak", "elevation": 6000}
    geo.PLACES["Test Peak"] = (35.0, 75.0, (), "Skardu")
    assert geo.weather_point(geo.point("Test Peak"))["name"] == "Skardu"
    assert geo.weather_point(geo.point("Karimabad"))["name"] == "Karimabad"
    del geo.PLACE_INFO["Test Peak"], geo.PLACES["Test Peak"]


def ui_checks():
    graph, _ = planner_fixture()
    retriever, chat, _ = chat_fixture()
    clock = [10000.0]
    limiter = ProcessLimiter(Policy(), clock=lambda: clock[0])
    with patch("live_data._open", side_effect=fake_open), patch("usage_stats._command", return_value=None), \
            patch("workflow.open_retriever", return_value=retriever), patch("workflow.chat_model", return_value=chat), \
            patch("usage_limits.ProcessLimiter", return_value=limiter), patch("planner_ui.planner_resources", return_value=graph), \
            patch.dict(os.environ, {"ENABLE_RECOMMENDATIONS": "false"}):
        reset()
        app = AppTest.from_file(str(rag.ROOT / "app.py"), default_timeout=30).run()
        app.chat_input[0].set_value("What's the weather in Hunza right now?").run()
        assert not app.exception, app.exception
        assert len(app.get("iframe")) == 1  # The MapLibre map component.
        assert any("Open-Meteo" in c.value for c in app.caption)
        assert any(":gray-badge[1]" in m.value for m in app.markdown)  # Numbered citation badge.
        assert any(c.value.startswith("Sources:") and "Live · Open-Meteo weather" in c.value for c in app.caption)
        assert any(b.label.startswith("How do I get to Karimabad") for b in app.button)  # Follow-up chip.
        assert any("Karimabad in Google Maps" in b.label for b in app.get("link_button")) or app.get("link_button")
        clock[0] += 12  # Submission cooldown.
        app.radio(key="app_view").set_value("Plan a Trip").run()
        next(b for b in app.button if b.label == "Create my trip outline").click().run()
        assert not app.exception, app.exception
        assert len(app.get("iframe")) == 1  # The plan's map (the chat view is not shown).
        assert any("Geoapify" in c.value and "OpenStreetMap" in c.value for c in app.caption)
        assert any(e.label.startswith("Stops along the route") for e in app.expander)
        assert [t.label for t in app.tabs] == ["Overview & map", "Day by day", "Practical", "Sources & export"]
        summary = [h.proto.body for h in app.get("html") if "trip-summary" in getattr(h.proto, "body", "")]
        assert summary and "Complete plan" in summary[0] and "Road, one way" in summary[0] and "98 km" in summary[0]
        labels = [b.label for b in app.get("download_button")]
        assert "Markdown" in labels and "Print / PDF" in labels
        assert len(app.checkbox) >= 2  # Before-you-go checklist.


def v161_checks():
    """Babusar only in season, peak weather off the summit, and live-map markers left to MapLibre's positioning."""
    import geo
    from unittest.mock import patch
    calls = []

    def fake(points, mode, exclude):
        calls.append([pt.get("name") for pt in points])
        via_besham = any(pt.get("name") == "Besham" for pt in points)
        end = points[-1]
        return {"path": [[points[0]["lon"], points[0]["lat"]], [end["lon"], end["lat"]]],
                "distance_km": 700 if via_besham else 650,
                "hours": 14.0 if via_besham else 11.0, "roads": [], "towns": [],
                "seasonal_passes": [] if via_besham else ["Babusar Pass"], "motorway": False}
    with patch.object(geo, "_request_route", fake):
        winter = geo.route(geo.point("Islamabad"), geo.point("Karimabad"), "Car", month="December")
        assert winter["seasonal_passes"] == [] and winter["distance_km"] == 700, "winter main route avoids Babusar"
        assert winter["seasonal_alternative"]["seasonal_passes"] == ["Babusar Pass"], "Babusar kept as the grey line"
        summer = geo.route(geo.point("Islamabad"), geo.point("Karimabad"), "Car", month="July")
        assert summer["seasonal_passes"] == ["Babusar Pass"] and "seasonal_alternative" not in summer
    assert geo.trip_month("July") == "July" and geo.trip_month("Not specified") in __import__("calendar").month_name
    assert geo.weather_point(geo.point("Rush Peak"))["name"] == "Hopar", "peak weather comes from its road head"
    assert geo.PASS_ELEVATION["Babusar Pass"] > 4000
    # Motorways only: city expressways are open to motorbikes.
    assert geo.MOTORWAY.search("M-15") and geo.MOTORWAY.search("Hazara Expressway") and geo.MOTORWAY.search("Swat Motorway")
    assert not geo.MOTORWAY.search("Margalla Expressway") and not geo.MOTORWAY.search("Islamabad Expressway")
    # New pins answer to their field-notes names; the start is never its own road-head fallback (no "0 km" route).
    assert geo.find_places("Is the Thagas death track safe?")[0]["name"] == "Thagas Track"
    assert geo.find_places("sarfa lam")[0]["name"] == "Thagas Track"

    def zero(points, mode, exclude):
        return {"path": [[points[0]["lon"], points[0]["lat"]]] * 2, "distance_km": 0, "hours": 0.0, "roads": [],
                "towns": [], "seasonal_passes": [], "motorway": False, "motorway_km": 0, "motorway_roads": []}
    with patch.object(geo, "_request_route", zero):
        assert geo.route(geo.point("Skardu"), {"name": "Deosai", "lat": 35.03, "lon": 75.4}, "Car") is None

    def bike(points, mode, exclude):  # Motorway on the direct request, 17 km left on the old-road request.
        direct = len(points) == 2
        return {"path": [[73.05, 33.72], [73.15, 34.05], [73.65, 34.9]], "distance_km": 250, "hours": 3.5,
                "roads": ["M-15"] if direct else ["N-35"], "towns": [], "seasonal_passes": [], "motorway": True,
                "motorway_km": 60.0 if direct else 17.0, "motorway_roads": ["M-15"]}
    with patch.object(geo, "_request_route", bike):
        r = geo.route(geo.point("Islamabad"), geo.point("Naran"), "Motorbike", month="July")
        assert not r["motorway"] and "17 km" in r["bike_note"], "a short motorway stretch is noted, not fatal"
    html = (Path(__file__).with_name("live_map.html")).read_text(encoding="utf-8")
    pin_rule = next(line for line in html.splitlines() if line.strip().startswith(".pin {"))
    assert "position" not in pin_rule, "markers must keep MapLibre's absolute position"


def main():
    for check in [gazetteer_checks, route_checks, budget_and_cache_checks, weather_checks, trip_context_checks,
                  planner_checks, chat_checks, trail_and_map_checks, ui_checks, v161_checks]:
        check()
        print(f"{check.__name__}: pass")


if __name__ == "__main__":
    main()
