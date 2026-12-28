"""Run with: streamlit run app.py. Presentation only; RAG runs in workflow.py."""

from html import escape
import importlib
from pathlib import Path
import os
import re
from uuid import uuid4

import streamlit as st

if os.getenv("OLD_APP") != "1":  # The app moved. OLD_APP=1 still runs it, for local work and the checks.
    from moved import show
    show()
    st.stop()

import runtime_bootstrap

RUNTIME_VERSION = "1.6.3"  # Must equal workflow.RUNTIME_VERSION.
if not hasattr(runtime_bootstrap, "refresh_stale_modules"):
    importlib.reload(runtime_bootstrap)  # A hot update can leave the previous bootstrap cached too.
from runtime_bootstrap import discard_legacy_conversation, refresh_legacy_runtime, refresh_stale_modules

refresh_legacy_runtime(st.cache_resource.clear)
MODULES_REFRESHED = refresh_stale_modules(RUNTIME_VERSION)

import feedback
import field_notes
import metrics
import usage_stats
from recommendations import load_catalog
from langgraph.checkpoint.memory import InMemorySaver

from rag import NOT_FOUND, TRAVEL_NOTICE, page_label
from workflow import ALPHA_NOTICE, OMITTED_NOTE, build_workflow, chat_model, needs_rewrite, open_retriever, run_question
from gemini_protection import provider_log
from usage_limits import Policy, ProcessLimiter, UsageLimitError, is_rate_limit, new_usage, PROVIDER_BUSY

st.set_page_config(page_title="Pakistan North Tours AI", page_icon="🏔️", layout="wide")
st.html(f"<style>{Path(__file__).with_name('ui.css').read_text(encoding='utf-8')}</style>")

MOUNTAIN = '<span class="mountain-icon" aria-hidden="true"><i></i><b></b></span>'
FEEDBACK_URL = os.getenv("FEEDBACK_FORM_URL", "").strip() or "https://forms.gle/5McdABdSnigwwdNz5"
RECOMMENDATIONS_ENABLED = os.getenv("ENABLE_RECOMMENDATIONS", "true").strip().lower() == "true"
EXAMPLES = [
    ("Khunjerab fuel stops", "local_gas_station", "Where should I refuel before traveling to Khunjerab Pass?"),
    ("Rakaposhi trekking season", "hiking", "What is the best season for Rakaposhi Base Camp?"),
    ("Islamabad to Skardu", "directions_bus", "What transport options are available from Islamabad to Skardu?"),
    ("Treks around Hunza", "landscape", "What are the trekking options near Hunza?"),
    ("The Kalash valleys", "explore", "Which three valleys make up the Kalash Valleys group in this guide?"),
    ("Babusar fuel precautions", "route", "What fuel precautions are necessary when crossing Babusar Pass?"),
]


@st.cache_resource
def resources():
    # Only stateless clients are shared; each session owns its graph/checkpointer.
    # Field notes are appended after the guide passages; the guide ranking itself is unchanged.
    guide = open_retriever(mode=os.getenv("RETRIEVAL_MODE", "dense"), chat_evidence=True)
    return field_notes.wrap(guide, limit=field_notes.CHAT_LIMIT), chat_model(), chat_model(rewrite=True)


@st.cache_resource
def destination_catalog():
    # v1.3 beta is enabled by default; an explicit environment override can disable it.
    if not RECOMMENDATIONS_ENABLED:
        return []
    return load_catalog()


@st.cache_resource
def shared_limiter():
    return ProcessLimiter(Policy.from_env())


if MODULES_REFRESHED:
    # Rebuild clients, planner and profile catalog from the reloaded modules; the shared limiter keeps its quotas.
    import planner_ui
    resources.clear()
    destination_catalog.clear()
    planner_ui.planner_resources.clear()


def queue_question():
    st.session_state.pending_submission = {"id": str(uuid4()), "text": st.session_state.chat_question}


def queue_follow_up(text):
    st.session_state.pending_submission = {"id": str(uuid4()), "text": text}


try:
    limiter = shared_limiter()
except (ValueError, TypeError):
    st.error("The travel assistant is temporarily unavailable. Please try again later.")
    st.stop()
if "usage" not in st.session_state:
    st.session_state.usage = new_usage()
discard_legacy_conversation(st.session_state)


def show_text(text):
    # Travel prices are literal currency, not LaTeX. Keep stored answers unchanged.
    st.markdown(re.sub(r"(?<!\\)\$", r"\\$", text))


def show_sources(message, order):
    matches = message["matches"]
    if not matches:
        return
    cited_count = len(message["cited_ids"])
    label = f"Source evidence · {cited_count} cited · {len(matches)} passages"
    with st.expander(label, icon=":material/library_books:"):
        # Show cited evidence first; keep the retriever's original rank visible. Numbers match the answer's badges.
        ordered = sorted(enumerate(matches, 1), key=lambda item: item[1]["id"] not in message["cited_ids"])
        for rank, match in ordered:
            cited = match["id"] in message["cited_ids"]
            page = page_label(match["metadata"])
            number = f'<span class="cite-num">{order.index(page) + 1}</span>' if page in order and cited else ""
            preview = " ".join(match["text"].split())
            preview = preview[:220].rsplit(" ", 1)[0] + "…" if len(preview) > 220 else preview
            st.html(f'<div class="source-card"><div class="source-meta">{number}'
                    f'<span class="page-badge">{escape(page)}</span>'
                    f'<span class="source-kind">{"Cited in answer" if cited else "Retrieved passage"} · {rank:02d}</span>'
                    f'</div><p>{escape(preview)}</p></div>')
            with st.expander(f"Read full passage · {page}"):
                st.caption(match["metadata"]["source"])
                show_text(match["text"])
                st.caption(f"Passage reference: {match['id']}")


def show_answer(message):
    # Presentation only: numbered badges replace the backend's page labels, which stay listed under the answer.
    import ui_parts
    order = []
    body = ui_parts.number_citations(message["text"], order)
    live = message.get("live")
    if live:
        left, right = st.columns([3, 2], gap="medium")  # Stacks on phones.
    else:
        left = right = st.container()
    with left:
        show_text(body)
        ui_parts.sources_legend(order)
        for note in message.get("app_notes", []):
            st.caption(note)
    if live:
        with right:
            import live_ui
            live_ui.chat_live(live, message["live_key"], show_map=message.get("latest", False))
    show_sources(message, order)
    if message.get("latest") and message.get("question"):
        suggestions = ui_parts.follow_ups(message["question"], live or {})
        if suggestions:
            with st.container(horizontal=True, key=f"followups_{message['live_key']}"):
                for index, text in enumerate(suggestions):
                    st.button(text, key=f"follow_{message['live_key']}_{index}", on_click=queue_follow_up, args=(text,),
                              icon=":material/arrow_forward:", type="tertiary")


def show_message(message, key):
    role = message["role"]
    with st.container(key=f"chat_{role}_{key}"):
        avatar = ":material/landscape:" if role == "assistant" else ":material/person:"
        with st.chat_message(role, avatar=avatar):
            st.caption("North Tours AI" if role == "assistant" else "You")
            if role == "assistant":
                show_answer(message)
            else:
                show_text(message["text"])


def send_feedback(message_id, turn):
    rating = {1: "up", 0: "down"}.get(st.session_state.get(f"fb_{message_id}"), "")
    reason = st.session_state.get(f"fbr_{message_id}") or ""
    flags = feedback.answer_flags(turn, not_found_text=NOT_FOUND, omitted_note=OMITTED_NOTE)
    st.session_state[f"fbe_{message_id}"] = feedback.record(message_id, rating, reason, flags) is None


def feedback_controls(message_id, turn):
    # Stores the rating, an optional fixed reason and content-free flags; never the question or answer.
    with st.container(key=f"feedback_{message_id}"):
        st.feedback("thumbs", key=f"fb_{message_id}", on_change=send_feedback, args=(message_id, turn))
        if st.session_state.get(f"fb_{message_id}") == 0:
            st.pills("What went wrong? (optional)", list(feedback.REASONS), format_func=feedback.REASONS.get,
                     key=f"fbr_{message_id}", on_change=send_feedback, args=(message_id, turn))
        if st.session_state.get(f"fbe_{message_id}"):
            st.caption("Feedback could not be saved right now.")


def empty_state():
    st.html(f'<section class="welcome"><div class="welcome-mark">{MOUNTAIN}</div>'
            '<p class="eyebrow">A little guidance for the road ahead</p>'
            '<h1>Pakistan North Tours <span>AI</span></h1>'
            '<p class="welcome-description">Routes, treks, and local know-how for Northern Pakistan.</p>'
            '<div class="guide-pill">92-page travel guide <span>·</span> Answers with PDF sources</div></section>')
    with st.container(key="suggestions"):
        st.caption("A place to start")
        columns = st.columns(2, gap="small")
        for index, (label, icon, question) in enumerate(EXAMPLES):
            with columns[index % 2]:
                if st.button(label, icon=f":material/{icon}:", key=f"example_{index}", width="stretch"):
                    return question
    st.html('<section class="ask-about"><h2>A few things you can ask</h2><div class="ask-grid">'
            '<div><h3>The way there</h3><p>Roads, transport &amp; fuel stops</p></div>'
            '<div><h3>A place to explore</h3><p>Lakes, trails &amp; mountain valleys</p></div>'
            '<div><h3>Plan the details</h3><p>Seasons, stays &amp; guide prices</p></div></div></section>')
    return None


with st.sidebar:
    st.html(f'<div class="sidebar-brand"><div class="brand-mark">{MOUNTAIN}</div>'
            '<div><strong>North Tours</strong><span>Your Pakistan travel companion</span></div></div>')
    stats_panel = usage_stats.sidebar_metrics()
    view = st.radio("Explore", ["Chat", "Plan a Trip"], key="app_view", label_visibility="collapsed")
    if RECOMMENDATIONS_ENABLED:
        st.caption("Destination recommendations are BETA. Verify walking effort, access and suitability before travelling.")
    if st.button("New conversation", icon=":material/edit_square:", key="clear_chat", width="stretch"):
        st.session_state.pop("conversation", None)
        st.session_state.pop("pending_submission", None)
        st.session_state.pending_usage_counts = {
            slot: event for slot, event in st.session_state.get("pending_usage_counts", {}).items()
            if not slot.startswith("chat:")}
        st.rerun()
    st.caption(f"{limiter.remaining(st.session_state.usage)} of {limiter.policy.chat_requests} chat questions remaining in this session window.")
    st.html('<div class="sidebar-section"><p class="eyebrow">The guide</p>'
            '<h2>A little closer to the north.</h2><p>From Hunza’s trails to the valleys of Kalash. '
            'Explore at your own pace, with the guide beside you.</p></div>'
            '<div class="sidebar-facts"><span>92 pages</span><span>8 regions</span><span>PDF sources</span></div>')
    with st.expander("About this companion", icon=":material/info:"):
        st.write("Answers come from your Pakistan North Tours guide. Open the source evidence beneath an answer to read the passages behind it.")
        st.caption("Ask follow-up questions about your current destination. Context uses the last four exchanges and resets with a new conversation.")
        st.link_button("Help Test Future Releases", FEEDBACK_URL, icon=":material/science:", width="stretch")
        st.caption("Volunteer through the form. Only opt in and provide an email if you want future testing invitations.")
    st.link_button("Send Feedback", FEEDBACK_URL, icon=":material/rate_review:", width="stretch")
    st.caption("Rate answers with 👍/👎. Use this Google Form for anything else; your chat and trip details are not sent automatically.")
    st.html('<p class="sidebar-note">For thoughtful planning.<br>Always check local conditions before you go.</p>')

st.html('<header class="workspace-header"><span>Pakistan North Tours AI</span>'
        '<span class="workspace-tag"><i></i> Your guide to the north</span></header>')
if view == "Plan a Trip":
    from planner_ui import show_planner
    show_planner(limiter, show_sources, show_text, stats_panel)
    st.stop()
try:
    if "conversation" not in st.session_state:
        st.session_state.conversation = (str(uuid4()), build_workflow(
            *resources(), checkpointer=InMemorySaver(), recommendation_catalog=destination_catalog()))
    thread_id, workflow = st.session_state.conversation
    turns = workflow.get_state({"configurable": {"thread_id": thread_id}}).values.get("turns", [])
except Exception:
    st.error("The guide could not be opened. Check the local index and Gemini configuration, then reload the app.")
    st.stop()

example = empty_state() if not turns else None
if turns:
    st.html('<div class="conversation-heading"><h1>A little guidance, wherever you go.</h1>'
            '<p>Answers from the guide. Sources within reach.</p></div>')
    st.caption(ALPHA_NOTICE)  # Once per conversation, not under every answer.
with st.container(key="conversation"):
    for index, turn in enumerate(turns):
        show_message({"role": "user", "text": turn["question"]}, f"{index}_user")
        show_message({"role": "assistant", **turn["answer"], "matches": turn["matches"], "live": turn.get("live"),
                      "live_key": f"{thread_id}_{index}", "latest": index == len(turns) - 1,
                      "question": turn["question"]}, f"{index}_assistant")
        message_id = st.session_state.get("message_ids", {}).get(f"{thread_id}:{index}")
        if message_id:
            feedback_controls(message_id, turn)
        usage_stats.record_displayed(f"chat:{thread_id}:{index}", stats_panel)

with st.container(key="travel_note"):
    st.caption(TRAVEL_NOTICE)
st.chat_input("Ask about your next trip…", key="chat_question", on_submit=queue_question,
              max_chars=limiter.policy.question_chars)
if example:
    st.session_state.pending_submission = {"id": str(uuid4()), "text": example}
submission = st.session_state.pop("pending_submission", None)
if submission:
    timings, providers = {}, []
    measured = {"not_found_text": NOT_FOUND, "omitted_note": OMITTED_NOTE, "providers": providers}
    try:
        budget = {"generation": 1, "embedding": 0 if os.getenv("RETRIEVAL_MODE", "dense") == "bm25" else 1}
        if needs_rewrite({"question": submission["text"], "turns": turns}):
            budget["generation"] += 1
        with limiter.workflow(st.session_state.usage, "chat", submission["id"], submission["text"], api_budget=budget):
            show_message({"role": "user", "text": submission["text"]}, "pending")
            with st.container(key="chat_assistant_pending"):
                with st.chat_message("assistant", avatar=":material/landscape:"):
                    import ui_parts
                    with st.status("Understanding your question…") as status, provider_log(providers):
                        result = run_question(workflow, submission["text"], thread_id=thread_id, trace=False,
                                              timings=timings,
                                              on_step=lambda node: status.update(label=ui_parts.STEP.get(node, "Working…")))
                        status.update(label="Done", state="complete")
        metrics.record_chat_async(result, timings, "ok", **measured)
        st.session_state.setdefault("message_ids", {})[f"{thread_id}:{len(result['turns']) - 1}"] = submission["id"]
        if usage_stats.usable_chat(result):
            usage_stats.queue_completion(f"chat:{thread_id}:{len(result['turns']) - 1}", "questions", submission["id"])
        st.rerun()
    except UsageLimitError as error:
        st.info(str(error))
    except Exception as error:
        metrics.record_chat_async(None, timings, "rate_limited" if is_rate_limit(error) else "failed", **measured)
        st.error(PROVIDER_BUSY if is_rate_limit(error) else "The answer could not be completed. Please try again later.")
        st.caption(ALPHA_NOTICE)
