"""Runs the existing chat and trip graphs for the API: admission, progress, saving. No HTTP here."""

import calendar
from contextlib import contextmanager
from dataclasses import replace
from datetime import datetime, timedelta, timezone
import logging
import os
import time
from uuid import uuid4
from zoneinfo import ZoneInfo

import field_notes
from gemini_protection import provider_log
import planner
from presentation import PLAN_STEP, STEP
import recommendations
from usable import usable_chat, usable_plan
from usage_limits import (BUSY, COOLDOWN, DAILY_LIMIT, KINDS, PROVIDER_BUSY, QUOTA, UNCONFIGURED, Policy, ProcessLimiter,
                          UsageLimitError, is_rate_limit, new_usage)
from workflow import build_workflow, chat_model, needs_rewrite, open_retriever, run_question

from . import views
from .store import DUPLICATE, SHARED_QUOTA

log = logging.getLogger("north.api")
FAILED = "The answer could not be completed. Please try again later."
TRIP_FAILED = "The trip could not be completed. Please try again later."
DAY = 24 * 3600
USED_UP = "You have used up today's allowance. It opens up again within 24 hours."
CODES = {QUOTA: (429, "quota"), SHARED_QUOTA: (429, "quota"), COOLDOWN: (429, "cooldown"), DAILY_LIMIT: (503, "daily_limit"), BUSY: (503, "busy"),
         PROVIDER_BUSY: (503, "provider_busy"), UNCONFIGURED: (503, "unavailable"), DUPLICATE: (409, "duplicate")}


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def limit_error(error):
    status, code = CODES.get(str(error), (422, "invalid"))
    return ApiError(status, code, USED_UP if str(error) == QUOTA else str(error))


class SharedLimiter(ProcessLimiter):
    """The existing burst, concurrency and provider-backoff limits, with the daily allowance kept in Postgres.

    One API process must own these limits: run a single worker.
    """

    def __init__(self, policy, store, **options):
        super().__init__(policy, **options)
        self.store = store
        self.day = self.wall_clock().astimezone(self.quota_timezone).date()
        self.daily_calls.update({kind: n for kind, n in store.provider_calls(self.day).items() if kind in KINDS})

    @contextmanager
    def api_call(self, kind, reservation=None, *, input_tokens=0):
        with super().api_call(kind, reservation, input_tokens=input_tokens):
            try:
                self.store.add_provider_call(self.day, kind)
            except Exception:  # The in-memory count still protects this process.
                log.exception("Could not save the daily provider count")
            yield


def site_policy():
    """The shared limits, counted over a day."""
    return replace(Policy.from_env(), window_seconds=int(os.getenv("USAGE_WINDOW_SECONDS") or DAY))


def allowances(policy):
    """What each person may ask in one window, a day unless USAGE_WINDOW_SECONDS says otherwise."""
    return {"guest": {"chat": policy.chat_requests, "trip_plan": policy.trip_requests},
            "user": {"chat": int(os.getenv("USER_CHAT_REQUESTS_PER_WINDOW") or 10),
                     "trip_plan": int(os.getenv("USER_TRIP_REQUESTS_PER_WINDOW") or 3)}}


class Engine:
    """Shared, stateless graphs. Earlier turns come from the database with each question."""

    def __init__(self, store, *, chat_graph=None, trip_graph=None, policy=None):
        self.store = store
        self.policy = policy or site_policy()
        self.allowances = allowances(self.policy)
        self.limiter = SharedLimiter(self.policy, store)
        self.guests_per_address = int(os.getenv("GUEST_REQUESTS_PER_ADDRESS") or 60)  # Mobile networks share addresses.
        self.embeds = os.getenv("RETRIEVAL_MODE", "dense") != "bm25"
        self.chat_graph = chat_graph or self._chat_graph()
        self.trip_graph = trip_graph or self._trip_graph()

    @staticmethod
    def _chat_graph():
        guide = open_retriever(mode=os.getenv("RETRIEVAL_MODE", "dense"), chat_evidence=True)
        enabled = os.getenv("ENABLE_RECOMMENDATIONS", "true").strip().lower() == "true"
        return build_workflow(field_notes.wrap(guide, limit=field_notes.CHAT_LIMIT), chat_model(), chat_model(rewrite=True),
                              recommendation_catalog=recommendations.load_catalog() if enabled else [])

    @staticmethod
    def _trip_graph():
        guide = open_retriever(mode=planner.RETRIEVAL_MODE)
        return planner.build_planner(field_notes.wrap(guide, limit=field_notes.PLANNER_LIMIT,
                                                      area_max=field_notes.PLANNER_AREA_MAX_DISTANCE), chat_model(planning=True))

    def numbers(self):
        """The owner's page: the counts, and how much of today's shared AI allowance is gone."""
        day = datetime.now(ZoneInfo("America/Los_Angeles")).date()  # The provider's day, as in SharedLimiter.
        return {**self.store.numbers(), "ai_calls_today": {"used": self.store.provider_calls(day).get("generation", 0), "limit": self.policy.generation_calls_per_day}}

    def usage(self, subject):
        used = self.store.used(subject, self.policy.window_seconds)
        limits = self.allowances[subject.split(":", 1)[0]]
        left = {action: max(0, limit - used.get(action, 0)) for action, limit in limits.items()}
        return {"window_seconds": self.policy.window_seconds,
                **{action: {"limit": limit, "remaining": left[action],
                            "next_at": None if left[action] else self.store.opens_at(subject, action, limit, self.policy.window_seconds)}
                   for action, limit in limits.items()}}

    @contextmanager
    def _admitted(self, subject, address, action, request_id, text, budget, failed):
        """Personal allowance first, then the shared limits; refunds it only when nothing was started."""
        try:
            self.store.claim(request_id, subject, action, limit=self.allowances[subject.split(":", 1)[0]][action],
                             window_seconds=self.policy.window_seconds, cooldown_seconds=self.policy.cooldown_seconds,
                             address=address if subject.startswith("guest:") else None, address_limit=self.guests_per_address)
        except UsageLimitError as error:
            raise limit_error(error) from None
        admitted, outcome, providers, start = False, "failed", [], time.perf_counter()
        result = {"counted": False}  # The caller says whether the person got something usable.
        try:
            with self.limiter.workflow(new_usage(subject), action, str(request_id), text, api_budget=budget), provider_log(providers):
                admitted = True
                yield result
            outcome = "ok"
        except UsageLimitError as error:
            outcome = "limited"
            raise limit_error(error) from None
        except ApiError:
            raise
        except Exception as error:
            if is_rate_limit(error):
                outcome = "limited"
                raise ApiError(503, "provider_busy", PROVIDER_BUSY) from None
            log.exception("%s failed", action)
            raise ApiError(502, "failed", failed) from None
        finally:
            if admitted:
                self.store.finish(request_id, outcome, round((time.perf_counter() - start) * 1000), providers,
                                  counted=outcome == "ok" and result["counted"])
            else:
                self.store.release(request_id)

    # ---------- chat ----------
    def ask(self, subject, address, question, request_id, conversation_id, emit):
        """Emits "step" events, then one "answer". A repeated request ID returns the saved answer."""
        saved = self.store.turn(subject, request_id)
        if saved:
            emit("answer", {"conversation_id": saved["conversation_id"], "turn": views.turn_view(saved)})
            return
        turns = []
        if conversation_id:
            if not self.store.owns_conversation(subject, conversation_id):
                raise ApiError(404, "not_found", "This conversation was not found.")
            turns = [row["turn"] for row in self.store.turns(subject, conversation_id)]
        conversation_id = conversation_id or uuid4()
        budget = {"generation": 1 + needs_rewrite({"question": question, "turns": turns}), "embedding": int(self.embeds)}
        with self._admitted(subject, address, "chat", request_id, question, budget, FAILED) as request:
            emit("step", {"label": "Understanding your question…"})
            result = run_question(self.chat_graph, question, turns=turns, trace=False,
                                  on_step=lambda node: emit("step", {"node": node, "label": STEP.get(node, "Working…")}))
            turn = result["turns"][-1]
            self.store.save_turn(subject, conversation_id, request_id, turn)
            request["counted"] = usable_chat(result)
        emit("answer", {"conversation_id": conversation_id,
                        "turn": views.turn_view({"id": request_id, "turn": turn, "created_at": datetime.now(timezone.utc)})})

    # ---------- trips ----------
    def plan(self, subject, address, preferences, start_date, request_id, emit):
        """Emits "step", an early "preview" (route, map, weather) and then the "trip"."""
        saved = self.store.trip(subject, request_id)
        if saved:
            emit("trip", views.trip_view(saved))
            return
        if start_date:
            today = datetime.now(ZoneInfo("Asia/Karachi")).date()
            if not today - timedelta(days=1) <= start_date <= today + timedelta(days=366):
                raise ApiError(422, "invalid", "Choose a start date within the next year.")
            preferences = {**preferences, "month": calendar.month_name[start_date.month]}
        try:
            preferences = planner.validate_preferences(preferences)
        except ValueError as error:
            raise ApiError(422, "invalid", str(error)) from None

        def progress(node, update):
            emit("step", {"node": node, "label": PLAN_STEP.get(node, "Working…")})
            live = (update.get("live") or {}).get("ui") if node == "fetch_live_context" else None
            if live:
                emit("preview", {"preferences": preferences, "live": views.live_view(live)})

        text = f"{preferences['departure']} to {preferences['destination']}"
        with self._admitted(subject, address, "trip_plan", request_id, text, planner.API_BUDGET, TRIP_FAILED) as request:
            emit("step", {"label": "Finding routes, stays, and a little inspiration…"})
            plan = planner.run_trip(self.trip_graph, preferences, trace=False, on_update=progress)["plan"]
            if start_date:
                plan["start_date"] = start_date.isoformat()
            self.store.save_trip(subject, request_id, plan)
            request["counted"] = usable_plan(plan)
        emit("trip", views.trip_view({"id": request_id, "plan": plan, "created_at": datetime.now(timezone.utc)}))
