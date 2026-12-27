"""What the website receives: display-ready JSON built from stored answers and plans with presentation.py.

Texts are Markdown with citations as [^1]; the number indexes the "citations" list (1-based).
"""

from datetime import date

import planner
import presentation as show
from rag import TRAVEL_NOTICE, page_label
from weather import describe
from workflow import ALPHA_NOTICE

MARK = "[^{}]"
EXAMPLES = [
    ("Khunjerab fuel stops", "Where should I refuel before traveling to Khunjerab Pass?"),
    ("Rakaposhi trekking season", "What is the best season for Rakaposhi Base Camp?"),
    ("Islamabad to Skardu", "What transport options are available from Islamabad to Skardu?"),
    ("Treks around Hunza", "What are the trekking options near Hunza?"),
    ("The Kalash valleys", "Which three valleys make up the Kalash Valleys group in this guide?"),
    ("Babusar fuel precautions", "What fuel precautions are necessary when crossing Babusar Pass?"),
]


def config_view(policy):
    return {"examples": [{"label": label, "question": question} for label, question in EXAMPLES],
            "max_question_chars": policy.question_chars,
            "trip": {"places": show.place_options(), "transport": list(planner.TRANSPORT), "budgets": list(planner.BUDGETS),
                     "months": list(planner.MONTHS), "interests": list(planner.INTERESTS), "max_days": planner.MAX_DAYS},
            "notices": {"travel": TRAVEL_NOTICE, "alpha": ALPHA_NOTICE}}


def weather_view(weather):
    if not weather:
        return None
    if weather["kind"] == "normals":
        return weather
    text, icon = describe(weather["current"]["code"])
    return {**weather, "current": {**weather["current"], "text": text, "icon": icon},
            "days": [{**day, "weekday": date.fromisoformat(day["date"]).strftime("%a"), "icon": describe(day["code"])[1]}
                     for day in weather["days"]]}


def _listing(places):
    return [{key: place[key] for key in ("name", "kind", "km", "address") if place.get(key) is not None}
            | {"url": show.place_url(place)} for place in places or []]


def live_view(live, *, chat=False, day_pins=()):
    """Facts, route notes, map payload, weather, listings and links; None when there is nothing live to show."""
    if not live:
        return None
    if not chat:
        shown = live
    else:
        shown = show.chat_route_live(live) if live.get("route") else show.location_live(live)
    link = show.directions_link(live)
    return {"facts": [{"icon": icon, "text": text} for icon, text in show.fact_items(live)],
            "notes": [{"tone": tone, "text": text} for tone, _, text in show.route_notes(live)],
            "map": show.map_data(shown, day_pins) if shown.get("points") or shown.get("route") else None,
            "weather": weather_view(live.get("weather")),
            "listings": {"route": _listing(live.get("places_route")), "destination": _listing(live.get("places_destination"))},
            "directions": {"label": link[0], "url": link[1]} if link else None,
            "credits": {"geoapify": bool(live.get("route") or live.get("places_route") or live.get("places_destination")
                                         or any(p.get("source") == "geoapify" for p in live.get("points", []))),
                        "open_meteo": bool(live.get("weather"))}}


def passages_view(matches, cited_ids, citations):
    """Retrieved passages in rank order, with the citation number their label has in the text."""
    passages = []
    for rank, match in enumerate(matches, 1):
        label, cited = page_label(match["metadata"]), match["id"] in cited_ids
        passages.append({"id": match["id"], "rank": rank, "label": label, "cited": cited, "text": match["text"],
                         "number": citations.index(label) + 1 if cited and label in citations else None})
    return passages


def turn_view(row):
    turn, citations = row["turn"], []
    answer = turn["answer"]
    text = show.number_citations(answer["text"], citations, MARK)
    return {"id": row["id"], "created_at": row["created_at"], "question": turn["question"],
            "answer": {"text": text, "answerable": bool(answer.get("answerable")), "notes": answer.get("app_notes", []),
                       "citations": citations},
            "passages": passages_view(turn["matches"], answer.get("cited_ids", []), citations),
            "live": live_view(turn.get("live"), chat=True),
            "follow_ups": show.follow_ups(turn["question"], turn.get("live") or {}),
            "feedback": {"rating": row["rating"], "reason": row["reason"]} if row.get("rating") else None}


def trip_view(row):
    plan, citations = row["plan"], []  # One citation numbering across the whole outline.

    def numbered(text):
        return show.number_citations(text, citations, MARK)
    header, days = show.plan_header(plan), show.day_details(plan)
    overview = numbered(plan["overview"])
    day_list = [{**day, "text": numbered(day["text"]), "place": day["place"]["name"] if day["place"] else None} for day in days]
    options = [{"title": option["title"], "text": numbered(option["text"])} for option in plan.get("destination_options", [])]
    alternatives = numbered(plan.get("transport_alternatives", ""))
    guidance = [{"topic": topic, "text": numbered(text)} for topic, text in plan["guidance"].items() if text]
    exports = ["md", "html"] + (["ics"] if plan.get("start_date") and plan.get("days") else [])
    return {"id": row["id"], "created_at": row["created_at"], "status": plan["status"], "preferences": plan["preferences"],
            "start_date": plan.get("start_date"),
            "header": {"badge": header["badge"], "tone": header["tone"], "stats": header["stats"],
                       "metrics": [{"label": label, "value": value} for label, value in header["metrics"]]},
            "overview": overview, "profile": show.height_profile(plan), "days": day_list, "options": options, "transport_alternatives": alternatives,
            "guidance": guidance, "limitations": plan["limitations"], "checklist": show.checklist_items(plan),
            "suggestions": [{"label": label, "changes": changes} for label, changes in show.alternative_changes(plan)]
            if plan["status"] != "complete" else [],
            "live": live_view(plan.get("live"), day_pins=[(day["day"], day["place"]) for day in days if day["place"]]),
            "route_url": show.plan_route_url(plan), "notes": plan.get("app_notes", []), "exports": exports,
            "citations": citations, "passages": passages_view(plan["matches"], plan["cited_ids"], citations)}
