"""Streamlit trip form and outline; admission precedes retrieval and generation."""

import calendar
from datetime import date, timedelta
from uuid import uuid4

import streamlit as st

import field_notes
import geo
import live_ui
import ui_parts
import usage_stats

from planner import (API_BUDGET, BUDGETS, INTERESTS, MAX_DAYS, MONTHS, RETRIEVAL_MODE,
                     TRANSPORT, build_planner, run_trip, validate_preferences)
from rag import TRAVEL_NOTICE
from usage_limits import PROVIDER_BUSY, UsageLimitError, is_rate_limit
from workflow import ALPHA_NOTICE, chat_model, open_retriever

DEFAULTS = {"trip_departure": "Gilgit", "trip_destination": "Hunza", "trip_days": 5, "trip_transport": TRANSPORT[0],
            "trip_budget": BUDGETS[0], "trip_month": MONTHS[0], "trip_interests": ["Nature", "Sightseeing"],
            "trip_start": None}


@st.cache_resource
def planner_resources():
    guide = open_retriever(mode=RETRIEVAL_MODE)
    notes = field_notes.wrap(guide, limit=field_notes.PLANNER_LIMIT, area_max=field_notes.PLANNER_AREA_MAX_DISTANCE)
    return build_planner(notes, chat_model(planning=True))


def place_options():
    """Known places and their common names for the pickers; any other text can still be typed."""
    names = set()
    for name, (_, _, aliases, _) in geo.PLACES.items():
        names.add(name)
        names.update(alias for alias in aliases if len(alias) > 3)
    return sorted(names)


def trip_form():
    for key, value in DEFAULTS.items():
        st.session_state.setdefault(key, value)
    options = place_options()
    for key in ("trip_departure", "trip_destination"):  # Keep a typed value selectable on reruns.
        if st.session_state[key] and st.session_state[key] not in options:
            options.append(st.session_state[key])
    with st.form("trip_preferences"):
        left, right = st.columns(2)
        departure = left.selectbox("Departure city", options, key="trip_departure", accept_new_options=True,
                                   placeholder="Choose or type a place")
        destination = right.selectbox("Destination or region", options, key="trip_destination", accept_new_options=True,
                                      placeholder="Choose or type a place")
        left, right = st.columns(2)
        days = left.number_input("Total travel days", min_value=1, max_value=MAX_DAYS, key="trip_days")
        transport = right.selectbox("Transport preference", TRANSPORT, key="trip_transport")
        left, right = st.columns(2)
        budget = left.selectbox("Budget preference", BUDGETS, key="trip_budget")
        month = right.selectbox("Travel month, optional", MONTHS, key="trip_month")
        start = st.date_input("Start date, optional (sets the month; adds day-by-day weather within a week)",
                              min_value=date.today(), max_value=date.today() + timedelta(days=365), key="trip_start")
        interests = st.multiselect("Travel interests", INTERESTS, key="trip_interests")
        submitted = st.form_submit_button("Create my trip outline", icon=":material/route:", width="stretch")
    if start:
        month = calendar.month_name[start.month]
    return submitted, {"departure": departure or "", "destination": destination or "", "days": days,
                       "transport": transport, "budget": budget, "month": month, "interests": interests}, start


def show_planner(limiter, show_evidence, show_text, stats_panel):
    st.markdown('<div class="conversation-heading"><h1>Make room for the north.</h1>'
                '<p>A personal trip outline, grounded in the guide.</p></div>', unsafe_allow_html=True)
    st.caption("Travel days include the outward and return journeys. Plans may be partial when the guide lacks details.")
    submitted, values, start = trip_form()
    if st.session_state.get("trip_form_note"):
        st.info(st.session_state.pop("trip_form_note"), icon=":material/tune:")
    if submitted:
        # One event consumed in this run; stored output, not form values, is replayed on reruns.
        try:
            preferences = validate_preferences(values)
            request_id = str(uuid4())
            with limiter.workflow(st.session_state.usage, "trip_plan", request_id,
                                  f"{preferences['departure']} to {preferences['destination']}", api_budget=API_BUDGET):
                early = st.container()
                with st.status("Finding routes, stays, and a little inspiration…") as status:
                    done = set()

                    def progress(node, update):
                        done.add(node)
                        label = ui_parts.PLAN_STEP.get(node, "Working…")
                        if node in {"retrieve_trip_evidence", "fetch_live_context"} and                                 {"retrieve_trip_evidence", "fetch_live_context"} <= done:
                            label = "Route and guide ready · writing your itinerary…"
                        status.update(label=label)
                        ui = (update.get("live") or {}).get("ui") if node == "fetch_live_context" else None
                        if ui:  # Route, map and weather appear while the itinerary is still being written.
                            with early:
                                st.markdown(f"#### {preferences['departure']} → {preferences['destination']}")
                                ui_parts.facts(ui)
                                live_ui.route_map(ui, height=380)
                    result = run_trip(planner_resources(), preferences, trace=False, on_update=progress)
                    status.update(label="Done", state="complete")
                plan = result["plan"]
                if start:
                    plan["start_date"] = start.isoformat()
                st.session_state.trip_plan = plan
            if usage_stats.usable_plan(plan):
                usage_stats.queue_completion("planner", "trip_plans", request_id)
            st.rerun()
        except (UsageLimitError, ValueError) as error:
            st.info(str(error) if isinstance(error, UsageLimitError)
                    else "Check your trip preferences and try a simpler trip. The guide may lack enough evidence.")
            st.caption(ALPHA_NOTICE)
        except Exception as error:
            st.error(PROVIDER_BUSY if is_rate_limit(error) else "The trip could not be completed. Please try again later.")
            st.caption(ALPHA_NOTICE)
    st.caption(f"{limiter.remaining(st.session_state.usage, 'trip_plan')} of {limiter.policy.trip_requests} trip plans remaining in this session window.")
    if "trip_plan" in st.session_state:
        show_plan(st.session_state.trip_plan, show_evidence, show_text)
        usage_stats.record_displayed("planner", stats_panel)
    st.caption(TRAVEL_NOTICE)


def show_plan(plan, show_evidence, show_text):
    order = []  # One citation numbering across the whole outline.
    live = plan.get("live") or {}
    ui_parts.plan_summary(plan)
    if plan["status"] != "complete":
        st.info("A partial outline: some days or details could not be established from the guide."
                if plan["status"] == "partial" else "This trip is not supported by the guide.")
        ui_parts.alternatives(plan)
    places = ui_parts.day_places(plan)
    overview, days_tab, practical, sources = st.tabs(["Overview & map", "Day by day", "Practical", "Sources & export"])
    with overview:
        if plan["overview"]:
            show_text(ui_parts.number_citations(plan["overview"], order))
        if live:
            ui_parts.facts(live)
            live_ui.plan_live(live, plan["preferences"]["destination"],
                              day_pins=[(day["day"], place) for day, place in zip(plan["days"], places) if place])
    with days_tab:
        if plan["days"]:
            ui_parts.timeline(plan, order, show_text)
        else:
            st.caption("No day-by-day schedule could be established; see the options and practical notes.")
        if plan.get("destination_options"):
            st.markdown("#### Destination options · not scheduled")
            st.caption("Local ideas from the guide. These are not a confirmed route or daily schedule.")
            for option in plan["destination_options"]:
                with st.container(border=True):
                    show_text(f"#### {option['title']}")
                    show_text(ui_parts.number_citations(option["text"], order))
    with practical:
        st.markdown("#### Before you go")
        ui_parts.checklist(plan)
        if plan.get("transport_alternatives"):
            with st.expander("Optional transport arrangements", expanded=True):
                show_text(ui_parts.number_citations(plan["transport_alternatives"], order))
        for topic, text in plan["guidance"].items():
            if text:
                with st.expander(topic, expanded=topic in {"Season", "Safety"}):
                    show_text(ui_parts.number_citations(text, order))
        if plan["limitations"]:
            st.markdown("#### Before you make arrangements")
            for line in plan["limitations"]:
                show_text(f"• {line}")
    with sources:
        ui_parts.sources_legend(order)
        show_evidence({"text": "", "cited_ids": plan["cited_ids"], "matches": plan["matches"]}, order)
        for note in plan.get("app_notes", []):
            st.caption(note)
        st.markdown("#### Take it with you")
        ui_parts.exports(plan, order)
    st.caption(ALPHA_NOTICE)
