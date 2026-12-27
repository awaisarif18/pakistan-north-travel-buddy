"""Answer feedback and content-free metrics. Mocked storage, synthetic graphs; no network or Gemini calls."""

import os; os.environ["LIVE_DATA"] = "off"  # Offline suite: no live weather, route or place calls.
from contextlib import ExitStack
import sys
import json
import os
import time
from threading import Lock
from unittest.mock import patch
from uuid import uuid4

from google.genai._api_client import BaseApiClient
from langgraph.checkpoint.memory import InMemorySaver
from langsmith import tracing_context
from streamlit.testing.v1 import AppTest

import feedback
import metrics
import rag
import usage_stats
from usage_limits import Policy
from verify_conversation import fixtures
from workflow import OMITTED_NOTE, build_workflow, run_question

MEASURED = {"not_found_text": rag.NOT_FOUND, "omitted_note": OMITTED_NOTE}


class FakeStore:
    """Python model of the two Lua scripts and HGETALL; it does not execute Redis Lua."""

    def __init__(self):
        self.lock, self.hashes, self.calls = Lock(), {}, []

    def _incr(self, key, field, n):
        row = self.hashes.setdefault(key, {})
        row[field] = str(int(row.get(field, "0")) + int(n))

    def command(self, args):
        with self.lock:
            self.calls.append(args)
            if args[0] == "HGETALL":
                return [item for pair in self.hashes.get(args[1], {}).items() for item in pair]
            if args[0] != "EVAL":
                return None
            if args[1] == feedback.RECORD:
                msg, totals, reasons = args[3:6]
                rating, reason, day, flags, _ = args[6:11]
                old = self.hashes.get(msg, {})
                if old.get("rating") != rating:
                    if old.get("rating"):
                        self._incr(totals, old["rating"], -1)
                    if rating:
                        self._incr(totals, rating, 1)
                if old.get("reason", None) != reason:
                    if old.get("reason"):
                        self._incr(reasons, old["reason"], -1)
                    if reason:
                        self._incr(reasons, reason, 1)
                if rating:
                    self.hashes[msg] = {"rating": rating, "reason": reason, "day": day, "flags": flags}
                else:
                    self.hashes.pop(msg, None)
                row = self.hashes.get(totals, {})
                return [row.get("up"), row.get("down")]
            if args[1] == metrics.INCREMENT:
                pairs = args[5:]
                assert len(pairs) % 2 == 0
                for field, n in zip(pairs[::2], pairs[1::2]):
                    assert metrics.FIELD.fullmatch(field) and n.isdigit(), (field, n)
                    self._incr(args[3], field, n)
                return 1
            return None  # Usage-counter scripts are covered by verify_usage_stats.py.

    def evals(self, script):
        return [a for a in self.calls if a[0] == "EVAL" and a[1] == script]


def feedback_checks():
    store, mid = FakeStore(), str(uuid4())
    with patch.object(usage_stats, "_command", side_effect=store.command):
        assert feedback.record(mid, "up") == {"up": 1, "down": 0}
        assert feedback.record(mid, "up") == {"up": 1, "down": 0}, "Repeating a vote must not double count"
        assert feedback.record(mid, "down", "missing", ["not_found"]) == {"up": 0, "down": 1}
        assert feedback.read_feedback()["reasons"] == {"missing": 1}
        feedback.record(mid, "down", "incorrect", ["not_found"])
        assert feedback.read_feedback() == {"up": 0, "down": 1, "reasons": {"incorrect": 1}}
        feedback.record(mid, "up", "incorrect")  # A reason only accompanies thumbs-down.
        assert feedback.read_feedback() == {"up": 1, "down": 0, "reasons": {}}
        feedback.record(mid, "")
        assert feedback.read_feedback() == {"up": 0, "down": 0, "reasons": {}}
        assert not any(":msg:" in key for key in store.hashes), "Retracted vote left a record"
        count = len(store.calls)
        for bad in [("How long is the trek?", "up", ""), (str(uuid4()), "maybe", ""), (str(uuid4()), "down", "free text"),
                    ("00000000-0000-1000-8000-000000000000", "up", "")]:
            assert feedback.record(*bad) is None
        assert feedback.record(str(uuid4()), "up", flags=["answer text"]) is None
        assert len(store.calls) == count, "Invalid feedback reached storage"
        stored = store.hashes[next(k for k in store.hashes if k.endswith(":totals"))]
        assert set(stored) <= {"up", "down"}
    turn = {"question": "Any hotels?", "retrieval_query": "Any hotels at Fairy Meadows?", "preferences": {"party": "couple"},
            "answer": {"text": rag.NOT_FOUND, "app_notes": [OMITTED_NOTE], "technical_failure": True}}
    assert feedback.answer_flags(turn, **MEASURED) == list(feedback.FLAGS)
    plain = {"question": "Q", "retrieval_query": "Q", "answer": {"text": "Supported answer."}}
    assert feedback.answer_flags(plain, **MEASURED) == []


def timing_checks():
    retriever, chat, *_ = fixtures()
    timed = build_workflow(retriever, chat, chat, checkpointer=InMemorySaver())
    plain = build_workflow(retriever, chat, chat, checkpointer=InMemorySaver())
    first = {}
    a = run_question(timed, "Tell me about Skardu.", thread_id="t", timings=first)
    b = run_question(plain, "Tell me about Skardu.", thread_id="t")
    assert a == b, "Streaming with timings changed the returned state"
    assert set(first) == {"prepare_question", "retrieve_evidence", "fetch_live_context", "generate_grounded_answer", "validate_citations"}
    assert all(isinstance(ms, int) and ms >= 0 for ms in first.values())
    second = {}
    a = run_question(timed, "What about its accommodation?", thread_id="t", timings=second)
    b = run_question(plain, "What about its accommodation?", thread_id="t")
    assert a == b and "rewrite_question" in second and "rewrite_question" not in first


def metric_checks():
    ok = {"answer": {"text": "Answer [PDF page 37]", "app_notes": []}}
    fields = metrics.chat_fields(ok, {"prepare_question": 1, "retrieve_evidence": 700}, "ok", **MEASURED)
    assert fields["chat_total"] == fields["outcome:ok"] == 1 and "not_found" not in fields and "rewrite" not in fields
    assert fields["ms:retrieve_evidence:le1000"] == 1 and fields["ms:total:sum"] == 701
    refused = {"answer": {"text": rag.NOT_FOUND, "app_notes": [OMITTED_NOTE]}, "rewrite_fallback": True,
               "recommendation_note": "A personalized recommendation could not be completed."}
    fields = metrics.chat_fields(refused, {"rewrite_question": 40000, "recommend_destinations": 5}, "ok", **MEASURED)
    for name in ("not_found", "source_fallback", "rewrite", "rewrite_fallback", "recommend", "omitted"):
        assert fields[name] == 1, name
    assert fields["ms:rewrite_question:leinf"] == 1
    mixed = metrics.chat_fields(ok, {}, "ok", providers=["coralbricks", "gemini_fallback", "unknown"], **MEASURED)
    assert mixed["provider:coralbricks"] == mixed["provider:gemini_fallback"] == mixed["turn_used_fallback"] == 1
    assert not any("unknown" in key for key in mixed)
    assert "turn_used_fallback" not in metrics.chat_fields(ok, {}, "ok", providers=["coralbricks"], **MEASURED)
    failed = metrics.chat_fields(None, {"prepare_question": 2}, "failed", **MEASURED)
    assert failed["outcome:failed"] == 1 and "ms:total:n" not in failed, "Failed turns must not skew total latency"
    store = FakeStore()
    with patch.object(usage_stats, "_command", side_effect=store.command):
        assert metrics.record_chat(refused, {"rewrite_question": 900}, "ok", **MEASURED)
        assert metrics.record_chat_async(ok, {"retrieve_evidence": 3}, "rate_limited", **MEASURED).join(5) is None
        assert len(store.evals(metrics.INCREMENT)) == 2
        assert all(args[4] == str(90 * 24 * 60 * 60) for args in store.evals(metrics.INCREMENT))
        rows = metrics.read_days(1)
        (day,) = rows
        assert rows[day]["chat_total"] == 2 and rows[day]["outcome:rate_limited"] == 1
        text = metrics.report(rows, feedback.read_feedback())
        assert "NOT_FOUND 100.0%" in text and "rewrite_question" in text
        assert "coralbricks=0 gemini_fallback=0" in text
        text = metrics.report({"d": {"chat_total": 4, "provider:coralbricks": 6, "provider:gemini_fallback": 2,
                                     "turn_used_fallback": 1}}, {"up": 0, "down": 0, "reasons": {}})
        assert "fallback rate 25.0% of Coral Bricks attempts" in text and "needed the fallback 25.0%" in text
    with patch.object(usage_stats, "_command", side_effect=RuntimeError("store down")):
        assert metrics.record_chat(ok, {}, "ok", **MEASURED) is False  # Best effort, never raises.
    assert metrics.percentile({"ms:x:n": 4, "ms:x:le500": 3, "ms:x:leinf": 1}, "x", 0.5) == "<=500 ms"
    assert metrics.percentile({"ms:x:n": 4, "ms:x:le500": 3, "ms:x:leinf": 1}, "x", 0.95) == ">30000 ms"


def ui_checks():
    from verify_planner import fixtures as planner_fixtures
    retriever, chat, *_ = fixtures()
    graph, _, _, _ = planner_fixtures()
    store = FakeStore()
    with patch.dict(os.environ, {"ENABLE_RECOMMENDATIONS": "false"}), \
            patch.object(usage_stats, "_command", side_effect=store.command), \
            patch("workflow.open_retriever", return_value=retriever), patch("workflow.chat_model", return_value=chat), \
            patch("planner_ui.planner_resources", return_value=graph), \
            patch("usage_limits.Policy.from_env", return_value=Policy(cooldown_seconds=0, workflows_per_minute=100)):
        app = AppTest.from_file(str(rag.ROOT / "app.py"), default_timeout=20).run()
        assert not app.feedback, "No answer yet, so no feedback widget"
        app.chat_input[0].set_value("Tell me about Skardu.").run()
        assert not app.exception and len(app.feedback) == 1
        deadline = time.time() + 5
        while not store.evals(metrics.INCREMENT) and time.time() < deadline:
            time.sleep(0.05)
        assert len(store.evals(metrics.INCREMENT)) == 1, "One metrics write per completed turn"
        assert "provider:gemini" in store.evals(metrics.INCREMENT)[0], "Gemini-only answers are labelled"
        assert not store.evals(feedback.RECORD)
        app.feedback[0].set_value(0).run()
        assert not app.exception and len(store.evals(feedback.RECORD)) == 1 and app.pills
        app.pills[0].set_value("missing").run()
        writes = store.evals(feedback.RECORD)
        assert len(writes) == 2 and writes[-1][6:8] == ["down", "missing"]
        assert feedback.read_feedback() == {"up": 0, "down": 1, "reasons": {"missing": 1}}
        app.feedback[0].set_value(1).run()
        assert feedback.read_feedback() == {"up": 1, "down": 0, "reasons": {}} and not app.pills
        turn = app.session_state.conversation[1].get_state(
            {"configurable": {"thread_id": app.session_state.conversation[0]}}).values["turns"][0]
        with patch("workflow.run_question", side_effect=ValueError("private diagnostic")):
            app.chat_input[0].set_value("Tell me about Skardu again.").run()
        deadline = time.time() + 5
        while len(store.evals(metrics.INCREMENT)) < 2 and time.time() < deadline:
            time.sleep(0.05)
        assert any("outcome:failed" in args for args in store.evals(metrics.INCREMENT))
    # No question, answer or passage text reaches storage.
    stored = json.dumps([args[2:] for args in store.calls if args[0] == "EVAL"])
    for text in [turn["question"], turn["answer"]["text"], turn["matches"][0]["text"], "Tell me about Skardu again."]:
        assert text not in stored, text


def hot_update_checks():
    """A process still holding older modules (v1.3 or v1.4) reloads them once; normal reruns change nothing."""
    import subprocess
    import sys
    code = """import importlib, sys
import workflow, rag, usage_limits, gemini_protection, runtime_bootstrap
# Synthetic v1.4 process: older workflow marker, Gemini-only completion check, older bootstrap API.
workflow.RUNTIME_VERSION = '1.6.2'  # Running v1.6.2 process: a motorway mention empties a motorbike plan.
gemini_protection.completed_payload = lambda response: 'old'
del workflow.PLANNER_MAX_TOKENS
del runtime_bootstrap.refresh_stale_modules
limiter = usage_limits._CURRENT_LIMITER
if not hasattr(runtime_bootstrap, 'refresh_stale_modules'):  # Same guard as app.py.
    importlib.reload(runtime_bootstrap)
from runtime_bootstrap import refresh_stale_modules
assert refresh_stale_modules('1.6.3') is True
assert workflow.RUNTIME_VERSION == '1.6.3' and workflow.PLANNER_MAX_TOKENS == 8000
assert hasattr(workflow, 'live_context') and 'live_data' in runtime_bootstrap.RELOAD_MODULES
assert runtime_bootstrap.RELOAD_MODULES.index('field_notes') < runtime_bootstrap.RELOAD_MODULES.index('workflow')
import geo
assert hasattr(geo, 'nearest_towns') and hasattr(geo, 'trip_month') and len(geo.PLACES) > 140
import rag
assert not hasattr(rag, 'generate_answer')
import metrics, inspect
assert 'providers' in inspect.signature(metrics.record_chat).parameters
from langchain_core.messages import AIMessage
ok = {'raw': AIMessage(content='', response_metadata={'finish_reason': 'stop'}), 'parsed': {}, 'parsing_error': None}
assert gemini_protection.completed_payload(ok) == {}
import planner
assert planner.completed_payload is gemini_protection.completed_payload, 'planner kept the stale import'
assert refresh_stale_modules('1.6.3') is False and usage_limits._CURRENT_LIMITER is limiter
"""
    done = subprocess.run([sys.executable, "-B", "-c", code], cwd=rag.ROOT, capture_output=True, text=True,
                          env={**os.environ, "LANGSMITH_TRACING": "false"})
    assert done.returncode == 0, done.stderr[-2000:]
    source = (rag.ROOT / "app.py").read_text(encoding="utf-8")
    assert source.index("refresh_stale_modules(RUNTIME_VERSION)") < source.index("from workflow import")
    assert "shared_limiter.clear" not in source
    import workflow
    assert f'RUNTIME_VERSION = "{workflow.RUNTIME_VERSION}"' in source, "app.py and workflow.py versions differ"


def fallback_checks():
    """Coral Bricks first; Gemini only when Coral Bricks is unreachable, overloaded or times out."""
    import httpx
    import openai
    from langchain_core.messages import AIMessage
    from langchain_core.runnables import RunnableLambda
    from langchain_google_genai import ChatGoogleGenerativeAI
    from langchain_openai import ChatOpenAI
    import gemini_protection
    import workflow

    request = httpx.Request("POST", "https://inference.coralbricks.ai/v1/chat/completions")
    status = lambda cls, code: cls("synthetic", response=httpx.Response(code, request=request), body=None)
    envelope = lambda finish, parsed: {"raw": AIMessage(content="", response_metadata={"finish_reason": finish}),
                                       "parsed": parsed, "parsing_error": None}

    class Fake:
        def __init__(self, behaviour):
            self.behaviour, self.schemas, self.calls = behaviour, [], 0

        def with_structured_output(self, schema, **options):
            self.schemas.append(schema)

            def run(_):
                self.calls += 1
                if isinstance(self.behaviour, Exception):
                    raise self.behaviour
                return self.behaviour
            return RunnableLambda(run)

    schema = {"type": "object", "properties": {"answerable": {"type": "boolean"}}}
    for failure in [openai.APITimeoutError(request=request), openai.APIConnectionError(request=request),
                    status(openai.InternalServerError, 503), status(openai.RateLimitError, 429)]:
        gemini = Fake(envelope("STOP", {"answerable": True, "from": "gemini"}))
        primary = Fake(failure)
        out = workflow.FallbackChat(primary, gemini).with_structured_output(schema, method="json_schema").invoke("q")
        assert out["parsed"]["from"] == "gemini" and primary.calls == gemini.calls == 1, type(failure).__name__
        assert out["provider"] == "gemini_fallback"
        assert primary.schemas[0]["title"] == "structured_response" and "title" not in gemini.schemas[0]
    # Reachable Coral Bricks: its own answer is used and Gemini is never called, even when the answer is unusable.
    for reply in [envelope("stop", {"answerable": True}), envelope("length", {"answerable": True}),
                  {**envelope("stop", None), "parsing_error": ValueError("bad json")}]:
        gemini = Fake(envelope("STOP", {}))
        out = workflow.FallbackChat(Fake(reply), gemini).with_structured_output(schema).invoke("q")
        assert gemini.calls == 0 and out["raw"] is reply["raw"] and out["provider"] == "coralbricks"
    assert gemini_protection.completed_payload(envelope("stop", {"a": 1})) == {"a": 1}
    for bad in [envelope("length", {"a": 1}), {**envelope("stop", None), "parsing_error": ValueError("bad")}]:
        try:
            gemini_protection.completed_payload(bad)
        except ValueError:
            pass
        else:
            raise AssertionError("Truncated or malformed provider output was accepted")
    gemini = Fake(envelope("STOP", {}))
    try:
        workflow.FallbackChat(Fake(status(openai.AuthenticationError, 401)), gemini).with_structured_output(schema).invoke("q")
    except openai.AuthenticationError:
        assert gemini.calls == 0
    else:
        raise AssertionError("A rejected key is a configuration error, not an outage")
    # Configuration: no key means Gemini only; a key builds the Coral Bricks client with a short timeout.
    with patch.dict(os.environ, {"GEMINI_API_KEY": "test-only", "CORALBRICKS_API_KEY": ""}):
        assert isinstance(workflow.chat_model(), ChatGoogleGenerativeAI)
    with patch.dict(os.environ, {"GEMINI_API_KEY": "test-only", "CORALBRICKS_API_KEY": "test-only",
                                 "CORALBRICKS_BASE_URL": "http://127.0.0.1:9/v1", "CORALBRICKS_TIMEOUT_SECONDS": "5"}):
        model = workflow.chat_model(planning=True)
        assert isinstance(model, workflow.FallbackChat) and isinstance(model.primary, ChatOpenAI)
        assert model.primary.model_name == "deepseek-v4.1-flash-fast" and model.primary.max_retries == 0
        assert model.primary.max_tokens == workflow.PLANNER_MAX_TOKENS == 8000 and isinstance(model.fallback, ChatGoogleGenerativeAI)
        # A real client against a closed local port: connection refused, so the Gemini fallback answers.
        model.fallback = Fake(envelope("STOP", {"answerable": True, "from": "gemini"}))
        out = model.with_structured_output(schema, method="json_schema", include_raw=True).invoke("q")
        assert out["parsed"]["from"] == "gemini" and out["provider"] == "gemini_fallback"
    # invoke_chat records one content-free label per generation call; untagged (Gemini-only) replies count as gemini.
    from gemini_protection import invoke_chat, provider_log
    tagged = workflow.FallbackChat(Fake(envelope("stop", {})), Fake(envelope("STOP", {}))).with_structured_output(schema)
    with provider_log() as labels:
        invoke_chat(tagged, {"q": 1})
        invoke_chat(Fake(envelope("STOP", {})).with_structured_output(schema), {"q": 2})
    assert labels == ["coralbricks", "gemini"]
    invoke_chat(tagged, {"q": 3})  # Outside a log: nothing is recorded and nothing fails.
    assert labels == ["coralbricks", "gemini"]
    with patch.dict(os.environ, {"GEMINI_API_KEY": "test-only", "CORALBRICKS_API_KEY": "test-only"}):
        with patch.dict(sys.modules, {"langchain_openai": None}):
            assert isinstance(workflow.chat_model(), ChatGoogleGenerativeAI), "Missing package must not break answers"


if __name__ == "__main__":
    with ExitStack() as stack:
        stack.enter_context(tracing_context(enabled=False))
        for method in ("request", "async_request"):
            stack.enter_context(patch.object(BaseApiClient, method, side_effect=AssertionError("No API calls authorized")))
        stack.enter_context(patch.object(usage_stats._HTTP, "open", side_effect=AssertionError("No network authorized")))
        stack.enter_context(patch("langsmith.run_trees.RunTree.post", side_effect=AssertionError("No uploads authorized")))
        for check in (feedback_checks, timing_checks, metric_checks, ui_checks, hot_update_checks, fallback_checks):
            check()
            print(f"{check.__name__}: pass")
    print("Real Gemini calls: 0. Network writes: 0.")
