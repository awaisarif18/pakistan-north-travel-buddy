"""Refresh older cached module APIs during a Streamlit hot update, before app imports."""

import importlib
import sys
from threading import RLock

_LOCK = RLock()
# Dependency order: a module is reloaded after the modules it imports names from.
RELOAD_MODULES = ("rag", "gemini_protection", "usage_stats", "feedback", "metrics", "recommendations", "live_data",
                  "geo", "weather", "presentation", "live_context", "field_notes", "workflow", "planner", "live_ui", "ui_parts", "planner_ui")


def refresh_stale_modules(version):
    """Reload cached modules once when workflow.RUNTIME_VERSION differs from the app's; quotas are not touched.

    Returns True when the caller should drop cached retrievers, models, planner and destination catalog.
    """
    with _LOCK:
        workflow = sys.modules.get("workflow")
        if workflow is None or getattr(workflow, "RUNTIME_VERSION", None) == version:
            return False  # Fresh process or already current: normal reruns change nothing.
        for name in RELOAD_MODULES:
            module = sys.modules.get(name)
            if module is not None:
                importlib.reload(module)
        return True


def refresh_legacy_runtime(clear_resources):
    with _LOCK:
        limits = importlib.import_module("usage_limits")
        if callable(getattr(limits, "reserve_additional_calls", None)) and hasattr(getattr(limits, "ProcessLimiter", None), "extend"):
            return False  # Normal reruns must not reset quotas or cached clients.
        importlib.reload(limits)
        for name in ("rag", "gemini_protection", "retrieval", "recommendations", "workflow", "planner", "planner_ui", "usage_stats"):
            module = sys.modules.get(name)
            if module is not None:
                importlib.reload(module)
        clear_resources()  # Drop cached instances of the old limiter/workflows once.
        return True


def discard_legacy_conversation(state):
    conversation = state.get("conversation")
    if conversation and "recommend_destinations" not in conversation[1].nodes:
        state.pop("conversation", None)
        state.pop("pending_submission", None)
        # Keep session usage counters and planner results; never reset allowances here.
