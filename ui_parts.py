"""Streamlit drawing for answers and trip outlines. What is shown is decided in presentation.py."""

from html import escape

import streamlit as st

from presentation import (KIND_LABEL, PLAN_STEP, STEP, alternative_changes, checklist_items, day_details, day_places,  # noqa: F401
                          directions_link, export_name, fact_items, follow_ups, html_export, ics_export, markdown_export,
                          number_citations, place_url, plain, plan_header, plan_key, plan_route_url)

KIND_ICON = {"fuel": "⛽", "stay": "🛏️", "food": "🍽️", "sight": "🏛️", "nature": "🌲", "place": "📍"}


def sources_legend(order):
    if order:
        st.caption("Sources: " + " · ".join(f"**{i}** {label}" for i, label in enumerate(order, 1)))


def facts(live):
    items = fact_items(live)
    if items:
        st.html('<div class="fact-strip">' + "".join(f'<span class="fact"><b>{icon}</b>{escape(text)}</span>'
                                                      for icon, text in items) + "</div>")


def directions_button(live, key):
    link = directions_link(live)
    if link:
        st.link_button(*link, icon=":material/directions:", width="content")


def place_cards(places, limit=12):
    cards = []
    for place in places[:limit]:
        where = f"km {place['km']}" if "km" in place else escape(place.get("address") or "")
        cards.append(f'<a class="place-card" href="{escape(place_url(place))}" target="_blank" rel="noopener">'
                     f'<span class="place-icon">{KIND_ICON.get(place.get("kind"), "📍")}</span>'
                     f'<span><b>{escape(place["name"])}</b><small>{where}</small></span></a>')
    if cards:
        st.html('<div class="place-grid">' + "".join(cards) + "</div>")


def plan_summary(plan):
    p, header = plan["preferences"], plan_header(plan)
    cells = "".join(f'<div><small>{escape(k)}</small><b>{escape(v)}</b></div>' for k, v in header["metrics"])
    st.html(f'<section class="trip-summary"><div class="trip-head"><div><p class="eyebrow">Trip outline</p>'
            f'<h2>{escape(p["departure"])} → {escape(p["destination"])}</h2><p>{escape(" · ".join(header["stats"]))}</p></div>'
            f'<span class="status-badge {header["tone"]}">{header["badge"]}</span></div>'
            + (f'<div class="trip-metrics">{cells}</div>' if cells else "") + "</section>")


def timeline(plan, order, show_text):
    for day in day_details(plan):
        with st.container(border=True, key=f"day_{day['day']}"):
            st.html(f'<div class="day-head"><span class="day-num">{day["day"]}</span><span class="day-icon">{day["icon"]}</span>'
                    f'<b>{escape(day["title"])}</b></div><div class="day-chips">'
                    + "".join(f"<span>{escape(c)}</span>" for c in day["chips"]) + "</div>")
            show_text(number_citations(day["text"], order))


def checklist(plan):
    key = plan_key(plan)
    for i, item in enumerate(checklist_items(plan)):
        st.checkbox(item, key=f"check_{key}_{i}")


def alternatives(plan):
    """One-click form changes for partial plans whose reason is known; creating the outline again uses a plan."""
    options = alternative_changes(plan)
    if not options:
        return

    def apply(changes):
        st.session_state.update({f"trip_{name}": value for name, value in changes.items()})
        st.session_state.trip_form_note = "Form updated. Create the outline again when you're ready (uses one trip plan)."
    with st.container(horizontal=True):
        for label, changes in options:
            st.button(label, key=f"alt_{label}", on_click=apply, args=(changes,), icon=":material/tune:")


def exports(plan, order):
    key, name = plan_key(plan), export_name(plan)
    with st.container(horizontal=True):
        st.download_button("Markdown", markdown_export(plan), f"{name}.md", "text/markdown",
                           icon=":material/description:", key=f"dl_md_{key}")
        st.download_button("Print / PDF", html_export(plan), f"{name}.html", "text/html",
                           icon=":material/print:", key=f"dl_html_{key}", help="Opens a print-ready page; choose Save as PDF.")
        if plan.get("start_date") and plan.get("days"):
            st.download_button("Calendar (.ics)", ics_export(plan), f"{name}.ics", "text/calendar",
                               icon=":material/calendar_month:", key=f"dl_ics_{key}")
        route_url = plan_route_url(plan)
        if route_url:
            st.link_button("Route in Google Maps", route_url, icon=":material/directions:")
