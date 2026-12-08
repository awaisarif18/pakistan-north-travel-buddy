"""Focused synthetic v1.3 checks. No Gemini, Redis, Chroma opening or trace uploads."""

import os; os.environ["LIVE_DATA"] = "off"  # Offline suite: no live weather, route or place calls.
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import Mock, patch

from langchain_core.documents import Document
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langgraph.checkpoint.memory import InMemorySaver
from langsmith import tracing_context

import rag
import recommendations as rec
from retrieval import select_recommendation_evidence
from usage_limits import Policy, ProcessLimiter, UsageLimitError, api_call, new_usage
from usage_stats import usable_chat
from workflow import build_workflow, needs_rewrite, run_question


def envelope(payload, finish="STOP"):
    return {"raw": AIMessage(content="", response_metadata={"finish_reason": finish}),
            "parsed": payload, "parsing_error": None}


def paragraph(text="Synthetic cited guidance.", source="S1"):
    return {"text": text, "sources": [source]}


def decision(**changes):
    return {"answerable": True, "paragraphs": [paragraph()], "decision": "recommend",
            "preferences": {"walking": "little walking", "budget": "mid-range"},
            "candidate_ids": ["fixture"], "queries": ["Fixture lakes access", "Fixture hotels season"], **changes}


def fixtures(payloads, *, policy=None, catalog=None):
    docs = [Document(id=f"fixture-{i}", page_content=f"Synthetic passage {i}.",
                     metadata={"source": "synthetic.pdf", "page_start": i, "page_end": i + 1})
            for i in range(1, 12)]
    if catalog is None:
        catalog = [{"id": "fixture", "name": "Fixture", "facts": [], "unknowns": ["Accessibility"]}]
    queries, contexts = [], []
    replies = list(payloads)

    def retrieve(query):
        queries.append(query)
        with api_call("embedding"):
            return docs[:5] if len(queries) == 1 else docs[3:8]

    def respond(prompt):
        context = json.loads(prompt.messages[-1].content)
        queued_rewrite = replies and isinstance(replies[0], dict) and "standalone_query" in (replies[0].get("parsed") or {})
        if "excerpts" not in context and not queued_rewrite:
            # Unscripted rewrite call (place-less follow-up): keep the question, so later replies line up.
            return envelope({"standalone_query": context["question"]})
        contexts.append(context)
        model.prompt_messages.append(prompt.to_messages())
        payload = replies.pop(0)
        if isinstance(payload, Exception):
            raise payload
        return payload

    model = Mock()
    model.prompt_messages = []
    model.with_structured_output.return_value = RunnableLambda(respond)
    graph = build_workflow(RunnableLambda(retrieve), model, model,
                           recommendation_catalog=catalog, checkpointer=InMemorySaver())
    limiter = ProcessLimiter(policy or Policy(cooldown_seconds=0, workflows_per_minute=100,
                                             generation_calls_per_minute=100, embedding_calls_per_minute=100))
    return graph, limiter, queries, contexts, model, docs


def ask(graph, limiter, question="Recommend a fixture.", thread="one", usage=None, rewrite=False):
    # Reserve the rewrite call exactly as app.py does.
    turns = graph.get_state({"configurable": {"thread_id": thread}}).values.get("turns", [])
    rewrite = rewrite or needs_rewrite({"question": question, "turns": turns})
    with limiter.workflow(usage if usage is not None else new_usage(), "chat", question, question,
                          api_budget={"generation": 2 if rewrite else 1, "embedding": 1}):
        return run_question(graph, question, thread_id=thread, trace=False)


class RecommendationChecks(unittest.TestCase):
    def test_information_request_discards_draft_before_final_generation(self):
        draft = decision(paragraphs=[paragraph("Synthetic personalized draft must not escape.")])
        original = deepcopy(draft)
        graph, limiter, _, contexts, model, _ = fixtures([
            envelope(draft), envelope({"paragraphs": [paragraph("Synthetic final answer.")]})])
        with limiter.workflow(new_usage(), "chat", "info-request", "Suggest a destination", api_budget={"generation": 1, "embedding": 1}):
            updates = list(graph.stream({"question": "Suggest a destination"},
                config={"configurable": {"thread_id": "one"}}, stream_mode="updates"))
        initial = next(u["generate_grounded_answer"] for u in updates if "generate_grounded_answer" in u)
        self.assertEqual(initial["payload"], {"answerable": False, "paragraphs": []})
        self.assertTrue(initial["recommendation_request"])
        self.assertNotIn("personalized draft", json.dumps(contexts[-1]))
        self.assertEqual(draft, original)
        self.assertEqual(limiter.daily_calls["generation"], 2)
        schema = model.with_structured_output.call_args_list[0].args[0]
        self.assertNotIn("clarification", schema["properties"])
        self.assertIn("empty for decision=recommend", schema["properties"]["paragraphs"]["description"])

    def test_comparison_failures_keep_sources_without_draft_or_extra_calls(self):
        from google.genai.errors import ServerError
        class QuotaError(Exception):
            code = 429
        errors = [TimeoutError("private diagnostics"), QuotaError("private diagnostics"),
                  ServerError(503, {"error": {"code": 503, "message": "private diagnostics"}})]
        for error in errors:
            with self.subTest(error=type(error).__name__):
                graph, limiter, queries, _, _, _ = fixtures([envelope(decision()), error])
                result = ask(graph, limiter)
                self.assertTrue(result["answer"]["technical_failure"])
                self.assertNotIn("private", result["answer"]["text"])
                self.assertNotIn("Synthetic cited", result["answer"]["text"])
                self.assertEqual(result["answer"]["cited_ids"], [])
                self.assertTrue(result["matches"])
                self.assertEqual(len(result["turns"]), 1)
                self.assertEqual(len(queries), 3)
                self.assertEqual(limiter.daily_calls["generation"], 2)
                self.assertEqual(limiter.reserved, {"generation": 0, "embedding": 0})
                if isinstance(error, QuotaError):
                    self.assertGreater(limiter.blocked_until, limiter.clock())

    def test_failed_target_search_stops_before_other_search_or_generation(self):
        _, limiter, _, _, model, docs = fixtures([envelope(decision())])
        queries = []
        def retrieve(query):
            queries.append(query)
            with api_call("embedding"):
                if len(queries) > 1:
                    raise TimeoutError("private diagnostics")
                return docs[:5]
        graph = build_workflow(RunnableLambda(retrieve), model, model, checkpointer=InMemorySaver(),
                               recommendation_catalog=[{"id": "fixture", "name": "Fixture", "facts": []}])
        result = ask(graph, limiter)
        self.assertEqual(len(queries), 2)
        self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 2})
        self.assertEqual(result["matches"][0]["text"], docs[0].page_content)
        self.assertTrue(result["answer"]["technical_failure"])

    def test_context_uses_exact_spans_and_scoped_unknowns_without_duplicate_quotes(self):
        case = self.frozen_case("r11")
        docs = [Document(id=m["id"], page_content=m["text"], metadata=m["metadata"]) for m in case["conversation_before"][-1]["matches"]]
        profiles = rec.read_profiles()
        request = rec.parse_request(case["generations"][0]["parsed"], profiles,
                                    question=case["question"], has_answer=True, turns=case["conversation_before"])
        context = rec.recommendation_context({**case, "retrieval_query": case["question"]}, request, profiles, docs)
        for annotation in context["source_annotations"]:
            doc = docs[int(annotation["source_id"][1:])-1]
            exact = doc.page_content[slice(*annotation["quote_range"])]
            self.assertTrue(any(f["quote"] == exact for p in profiles for f in p["facts"]))
            self.assertNotIn("quote", annotation)
            self.assertIn(annotation["heading"], doc.page_content)
        for note in context["unknowns"]:
            profile = next(p for p in profiles if p["name"] == note["destination"])
            self.assertEqual(note["details"], profile["unknowns"])
            self.assertTrue(any(f["chunk_id"] in {d.id for d in docs} for f in profile["facts"]))
        self.assertEqual([e["text"] for e in context["excerpts"]], [d.page_content for d in docs])

    def test_verified_catalog_does_not_activate_public_app_without_opt_in(self):
        import streamlit as st
        from streamlit.testing.v1 import AppTest
        for enabled in ("false", "true"):
            _, limiter, _, _, model, docs = fixtures([])
            st.cache_resource.clear()
            with patch.dict("os.environ", {"ENABLE_RECOMMENDATIONS": enabled}), patch("usage_stats._command", return_value=None), \
                    patch("workflow.open_retriever", return_value=RunnableLambda(lambda q: docs[:5])), \
                    patch("workflow.chat_model", return_value=model), patch("usage_limits.ProcessLimiter", return_value=limiter), \
                    patch("recommendations.load_catalog", return_value=[{"id": "fixture", "name": "Fixture", "facts": []}]) as load:
                app = AppTest.from_file(str(rag.ROOT / "app.py"), default_timeout=20).run()
                self.assertFalse(app.exception)
                self.assertEqual(load.call_count, int(enabled == "true"))
                self.assertFalse(model.with_structured_output.called)
        st.cache_resource.clear()

    def test_source_only_fallback_renders_evidence_once_across_reruns(self):
        import streamlit as st
        from streamlit.testing.v1 import AppTest
        from workflow import ALPHA_NOTICE
        st.cache_resource.clear()
        _, limiter, queries, _, model, docs = fixtures([envelope(decision()), TimeoutError()])
        def retrieve(query):
            queries.append(query)
            with api_call("embedding"):
                return docs[:5]
        with patch.dict("os.environ", {"ENABLE_RECOMMENDATIONS": "true"}), patch("usage_stats._command", return_value=None), \
                patch("workflow.open_retriever", return_value=RunnableLambda(retrieve)), patch("workflow.chat_model", return_value=model), \
                patch("usage_limits.ProcessLimiter", return_value=limiter), \
                patch("recommendations.load_catalog", return_value=[{"id": "fixture", "name": "Fixture", "facts": []}]):
            app = AppTest.from_file(str(rag.ROOT / "app.py"), default_timeout=20).run()
            app.chat_input[0].set_value("Suggest a destination").run()
            self.assertFalse(app.exception)
            self.assertTrue(any("guide passages remain available" in m.value for m in app.markdown))
            self.assertFalse(any("Synthetic cited" in m.value for m in app.markdown))
            self.assertTrue(any("Source evidence" in e.label for e in app.expander))
            self.assertEqual(sum(c.value == ALPHA_NOTICE for c in app.caption), 1)
            counts = limiter.daily_calls.copy()
            app.run()
            app.radio(key="app_view").set_value("Plan a Trip").run()
            app.radio(key="app_view").set_value("Chat").run()
            self.assertFalse(app.exception)
            self.assertEqual(limiter.daily_calls, counts)
            self.assertEqual(len(model.prompt_messages), 2)
        st.cache_resource.clear()

    @staticmethod
    def frozen_case(cid):
        path = rag.ROOT / "data/v1_3_checks/frozen_dev_0329ade_continuation/results.json"
        return next(c for c in json.loads(path.read_text(encoding="utf-8"))["cases"] if c["case_id"] == cid)

    def test_frozen_refinement_overrides_incomplete_direct_comparison(self):
        case = self.frozen_case("r11")
        # Exact failed decision/history; final output is a synthetic fixture, not new Gemini output.
        graph, limiter, queries, contexts, model, docs = fixtures([
            envelope(case["generations"][0]["parsed"]),
            envelope({"paragraphs": [paragraph("Synthetic qualified comparison.")]})], catalog=rec.read_profiles())
        docs[:] = self.saved_ranking(case["queries"][0])
        config = {"configurable": {"thread_id": "one"}}
        graph.update_state(config, {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        # r11 names no place, so it now gets one rewrite call before retrieval.
        with limiter.workflow(new_usage(), "chat", "frozen-refinement", case["question"],
                              api_budget={"generation": 2, "embedding": 1}):
            updates = list(graph.stream({"question": case["question"]}, config=config, stream_mode="updates"))
        route = [node for update in updates for node in update]
        self.assertIn("rewrite_question", route)
        self.assertIn("recommend_destinations", route)
        self.assertEqual(len(queries), 3)
        self.assertEqual(limiter.daily_calls, {"generation": 3, "embedding": 3})
        initial, final = contexts
        self.assertEqual(initial["recent_exchanges"][-1]["question"], case["conversation_before"][-1]["question"])
        self.assertEqual(final["comparison_targets"], ["Hunza / Nagar", "Skardu / Kachura"])
        self.assertEqual(final["preferences"], case["preferences"])
        state = graph.get_state(config).values
        self.assertIn("p037-039-63413879f3c2", [m["id"] for m in state["matches"]])
        self.assertIn("p033-035-97d114c1c3a8", [m["id"] for m in state["matches"]])
        self.assertLessEqual(len(state["matches"]), 8)
        self.assertEqual(len(state["turns"]), 2)
        self.assertIn("comparison", model.prompt_messages[-1][0].content)
        self.assertIn("information request", model.prompt_messages[0][0].content)
        self.assertIn(rec.FACTUAL_SCOPE, model.prompt_messages[-1][0].content)

    def test_refinement_routing_uses_changed_preferences_not_old_hints(self):
        case = self.frozen_case("r11")
        catalog = rec.read_profiles()
        saved = deepcopy(case["generations"][0]["parsed"])
        request = rec.parse_request(saved, catalog, question=case["question"], has_answer=True,
                                    turns=case["conversation_before"])
        self.assertEqual(request["comparison_ids"], ["hunza", "skardu"])
        for key, value in [("budget", "budget"), ("interests", "culture"), ("transport", "Car")]:
            changed = {**saved, "preferences": {key: value}, "candidate_ids": []}
            self.assertTrue(rec.parse_request(changed, catalog, question="And with this preference?",
                                             has_answer=True, turns=case["conversation_before"]))
        for changes, question in [
            ({"preferences": case["conversation_before"][-1]["preferences"]}, case["question"]),
            ({"preferences": {}}, case["question"]),
            ({"conversation_scope": "new_topic"}, "A different factual question"),
            ({}, "Just Hunza, with less walking"),
        ]:
            with self.subTest(changes=changes, question=question):
                self.assertEqual(rec.parse_request({**saved, **changes}, catalog, question=question,
                    has_answer=True, turns=case["conversation_before"]), {})

    def test_refinement_not_tied_to_known_destinations_or_walking_words(self):
        catalog = [{"id": "coast", "name": "Coast", "facts": []},
                   {"id": "forest", "name": "Forest", "facts": []}]
        turns = [{"question": "Coast or Forest?", "retrieval_query": "Coast or Forest?",
                  "answer": {"text": "Synthetic comparison"}, "preferences": {"budget": "mid-range"}}]
        payload = decision(decision="answer", conversation_scope="continuation", queries=[],
                           candidate_ids=[], preferences={"budget": "budget"})
        request = rec.parse_request(payload, catalog, question="And with a smaller budget?", has_answer=True, turns=turns)
        self.assertEqual(request["comparison_ids"], ["coast", "forest"])
        self.assertEqual(len(request["queries"]), 2)

    def test_frozen_factual_controls_still_complete_without_gathering(self):
        for cid in ("r13", "r15"):
            case = self.frozen_case(cid)
            graph, limiter, queries, _, _, docs = fixtures(
                [envelope(g["parsed"]) for g in case["generations"]], catalog=rec.read_profiles())
            docs[:] = self.saved_ranking(case["queries"][0])
            graph.update_state({"configurable": {"thread_id": "one"}},
                               {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
            result = ask(graph, limiter, case["question"], rewrite=case["rewrite_required"])
            self.assertEqual(result["answer"], case["answer"])
            self.assertEqual(result["recommendation_request"], {})
            self.assertEqual(len(queries), 1)
            self.assertEqual(limiter.daily_calls["generation"], len(case["generations"]))

    def test_qualified_comparison_can_keep_useful_content_without_other_source(self):
        case = self.frozen_case("r11")
        turns = deepcopy(case["conversation_before"])
        turns[-1]["matches"] = []  # Deliberately unavailable comparison evidence, not a new retrieval result.
        qualified = {"paragraphs": [paragraph("Synthetic useful option; the other destination's walking effort is unknown.")]}
        graph, limiter, _, contexts, _, docs = fixtures([
            envelope(case["generations"][0]["parsed"]), envelope(qualified)], catalog=rec.read_profiles())
        docs[:] = self.saved_ranking(case["queries"][0])
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": turns}, as_node="validate_citations")
        result = ask(graph, limiter, case["question"])
        self.assertTrue(result["answer"]["answerable"])
        self.assertIn("unknown", result["answer"]["text"])
        self.assertEqual(contexts[-1]["comparison_targets"], ["Hunza / Nagar", "Skardu / Kachura"])
        self.assertNotIn("p037-039-63413879f3c2", [m["id"] for m in result["matches"]])

    def test_factual_scope_contract_is_shared_without_semantic_certification(self):
        from workflow import supported_parts
        for cid, fragment in [("r05", "altitude concerns"), ("r10", "rougher jeep")]:
            case = self.frozen_case(cid)
            bad = next(p for p in case["payload"]["paragraphs"] if fragment in p["text"])
            self.assertTrue(supported_parts([bad], {f"S{i}": m for i, m in enumerate(case["matches"], 1)})[0])
        # Contract assertions only. They cannot prove future model compliance or reject semantic errors.
        for guidance in ("transport mode alone", "individual altitude tolerance", "multi-hour"):
            self.assertIn(guidance, rec.FINAL)
        self.assertIn("each comparison target", rec.FINAL)
        self.assertIn("unknown", rec.FINAL)

    def test_actual_candidate_signal_payload_commits_direct_factual_turn(self):
        saved = json.loads((rag.ROOT / "data/v1_3_checks/factual_retest/results.json").read_text(encoding="utf-8"))
        case = saved["cases"][0]
        graph, limiter, queries, _, _, docs = fixtures([
            envelope(case["generations"][0]["parsed"]), envelope(case["generations"][1]["parsed"]),
            envelope({"paragraphs": [paragraph("Synthetic forbidden expansion tripwire.")]})], catalog=rec.read_profiles())
        docs[:] = self.saved_ranking(case["queries"][0])
        config = {"configurable": {"thread_id": "one"}}
        graph.update_state(config, {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        with tracing_context(enabled=False), limiter.workflow(new_usage(), "chat", "candidate-r13", case["question"],
                              api_budget={"generation": 2, "embedding": 1}):
            updates = list(graph.stream({"question": case["question"]}, config=config, stream_mode="updates"))
        route = [node for update in updates for node in update]
        result = graph.get_state(config).values
        self.assertEqual(route, ["prepare_question", "rewrite_question", "retrieve_evidence", "fetch_live_context",
                                 "generate_grounded_answer", "validate_citations"])
        self.assertEqual(result["recommendation_request"], {})
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 1})
        self.assertEqual(len(queries), 1)
        self.assertEqual(result["answer"]["text"], "The ideal season for the Rakaposhi Base Camp Trek is June through September. [PDF pages 20-22]")
        self.assertEqual(result["turns"][-1]["answer"], result["answer"])
        self.assertEqual(len(result["turns"]), 3)
        # The ACTUAL saved payload says continuation, so this routing fix must not invent a topic classification.
        self.assertEqual(result["preferences"], case["generations"][1]["parsed"]["preferences"])

    def test_conflicting_candidate_query_decision_and_answer_combinations(self):
        for choice in ("answer", "recommend"):
            for candidates in ([], ["fixture"]):
                for queries in ([], ["Fixture source search"]):
                    for parts in ([paragraph()], [], [paragraph(source="S99")]):
                        with self.subTest(decision=choice, candidates=candidates, queries=queries, parts=parts):
                            expand = choice == "recommend" or bool(queries) or parts != [paragraph()]
                            graph, limiter, actual_queries, _, _, _ = fixtures([
                                envelope(decision(decision=choice, candidate_ids=candidates, queries=queries, paragraphs=parts)),
                                envelope({"paragraphs": [paragraph("Synthetic gathered evidence.")]})])
                            result = ask(graph, limiter)
                            self.assertEqual(bool(result["recommendation_request"]), expand)
                            self.assertEqual(limiter.daily_calls, {"generation": 1+int(expand), "embedding": 1+int(expand)})
                            self.assertEqual(len(actual_queries), 1+int(expand))

    def test_saved_rakaposhi_direct_answer_finishes_without_recommendation_node(self):
        saved = json.loads((rag.ROOT / "data/v1_3_checks/coverage_live/results.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r13")
        # Exact saved rewrite and factual payload. Third reply is a synthetic tripwire:
        # the old route consumes it, while the corrected route must never reach it.
        graph, limiter, queries, _, _, docs = fixtures([
            envelope(case["generations"][0]["parsed"]), envelope(case["generations"][1]["parsed"]),
            envelope({"paragraphs": [paragraph("Synthetic unnecessary recommendation.")]})], catalog=rec.read_profiles())
        docs[:] = self.saved_ranking(case["queries"][0])
        config = {"configurable": {"thread_id": "one"}}
        graph.update_state(config, {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        with tracing_context(enabled=False), limiter.workflow(new_usage(), "chat", "saved-r13", case["question"],
                              api_budget={"generation": 2, "embedding": 1}):
            updates = list(graph.stream({"question": case["question"]}, config=config, stream_mode="updates"))
        route = [node for update in updates for node in update]
        result = graph.get_state(config).values
        self.assertEqual(route, ["prepare_question", "rewrite_question", "retrieve_evidence", "fetch_live_context",
                                 "generate_grounded_answer", "validate_citations"])
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 1})
        self.assertEqual(len(queries), 1)
        self.assertEqual(result["recommendation_request"], {})
        self.assertEqual(result["answer"]["text"], "The ideal season for the Rakaposhi Base Camp Trek is June through September. [PDF pages 20-22]")
        self.assertEqual(result["answer"]["cited_ids"], ["p020-022-8d8b2710273b"])
        self.assertEqual(result["preferences"], case["generations"][1]["parsed"]["preferences"])
        self.assertEqual(result["turns"][:-1], case["conversation_before"])
        self.assertEqual(len(result["turns"]), 3)

    def test_valid_direct_answer_with_preferences_alone_stays_direct(self):
        graph, limiter, queries, _, _, _ = fixtures([envelope(decision(
            decision="answer", preferences={"budget": "mid-range"}, candidate_ids=[], queries=[]))])
        with patch.object(rec, "recommendation_pass", wraps=rec.recommendation_pass) as expand:
            result = ask(graph, limiter, "A supported factual question")
        self.assertEqual(expand.call_count, 0)
        self.assertEqual(result["preferences"], {"budget": "mid-range"})
        self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 1})
        self.assertEqual(len(queries), 1)
        self.assertTrue(result["answer"]["answerable"])

    def test_empty_or_invalid_direct_answer_with_preferences_still_recovers(self):
        for parts in ([], [paragraph(source="S99")], [paragraph(text=" ")]):
            with self.subTest(parts=parts):
                graph, limiter, queries, _, _, _ = fixtures([
                    envelope(decision(decision="answer", preferences={"budget": "mid-range"},
                                      candidate_ids=[], queries=[], paragraphs=parts)),
                    envelope({"paragraphs": [paragraph("Synthetic supported recovery.")]})])
                result = ask(graph, limiter)
                self.assertEqual(result["recommendation_request"]["reason"], "evidence_recovery")
                self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 2})
                self.assertEqual(len(queries), 2)
                self.assertIn("Synthetic supported recovery", result["answer"]["text"])
        graph, limiter, _, _, _, _ = fixtures([envelope(decision(decision="answer", candidate_ids=[], queries=[],
            paragraphs=[paragraph("Useful direct fact."), paragraph("Bad independent detail.", "S99")]))])
        result = ask(graph, limiter)
        self.assertIn("Useful direct fact", result["answer"]["text"])
        self.assertNotIn("Bad independent detail", result["answer"]["text"])
        self.assertEqual(limiter.daily_calls["generation"], 1)

    def test_intentional_recommendation_signals_still_expand(self):
        for signals in ({"decision": "recommend", "candidate_ids": [], "queries": []},
                        {"decision": "recommend", "candidate_ids": ["fixture"], "queries": []},
                        {"decision": "answer", "candidate_ids": [], "queries": ["Fixture target"]}):
            with self.subTest(signals=signals):
                graph, limiter, queries, _, _, _ = fixtures([
                    envelope(decision(**signals)), envelope({"paragraphs": [paragraph("Synthetic comparison.")]})])
                result = ask(graph, limiter)
                self.assertTrue(result["recommendation_request"])
                self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 2})
                self.assertEqual(len(queries), 2)

    def test_confirmed_independent_factual_topic_clears_inherited_preferences(self):
        saved = json.loads((rag.ROOT / "data/v1_3_checks/factual_retest/results.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r13")
        # Manually adapted scope fixture, NOT a new model result: saved Gemini said continuation.
        independent = {**deepcopy(case["generations"][1]["parsed"]), "conversation_scope": "new_topic", "preferences": {}}
        graph, limiter, _, contexts, _, docs = fixtures([
            envelope(case["generations"][0]["parsed"]), envelope(independent),
            envelope(decision(decision="answer", conversation_scope="continuation", preferences={}, candidate_ids=[], queries=[]))])
        docs[:] = self.saved_ranking(case["queries"][0])
        config = {"configurable": {"thread_id": "one"}}
        graph.update_state(config, {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        result = ask(graph, limiter, case["question"], rewrite=True)
        self.assertEqual(result["preferences"], {})
        self.assertNotIn("preferences", result["turns"][-1])
        self.assertEqual(result["turns"][-1]["conversation_scope"], "new_topic")
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 1})
        result = ask(graph, limiter, "Rakaposhi campsite information")
        self.assertEqual(len(contexts[-1]["recent_exchanges"]), 1)
        self.assertEqual(contexts[-1]["recent_exchanges"][0]["question"], case["question"])
        self.assertEqual(contexts[-1]["recent_exchanges"][0]["preferences"], {})
        self.assertEqual(result["preferences"], {})

    @staticmethod
    def saved_context_case(cid):
        saved = json.loads((rag.ROOT / "data/v1_3_checks/context_live/results.json").read_text(encoding="utf-8"))
        return next(c for c in saved["cases"] if c["case_id"] == cid)

    @staticmethod
    def saved_ranking(query):
        rows = {r["id"]: r for r in query["top10"]}
        return [Document(id=cid, page_content=rows[cid]["text"], metadata=rows[cid]["metadata"])
                for cid in query["selected_ids"]]

    def test_saved_r11_queries_keep_both_explicit_comparison_destinations(self):
        case = self.saved_context_case("r11")
        request = rec.parse_request(case["generations"][0]["parsed"], rec.read_profiles(),
            question=case["question"], has_answer=True, turns=case["conversation_before"])
        self.assertEqual(len(request["queries"]), 2)
        self.assertIn("Hunza", request["queries"][0])
        self.assertIn("Skardu", request["queries"][1])
        for query in request["queries"]:
            # Conversation history belongs in the final prompt, not in the embedded search text.
            self.assertNotIn("Conversation context", query)
            self.assertLess(len(query), 1000)
            self.assertIn('"walking": "very little"', query)
            self.assertIn('"budget": "mid-range"', query)
            self.assertIn('"interests": "nature"', query)

    def test_saved_r11_selection_restores_original_comparison_passages_within_eight(self):
        case = self.saved_context_case("r11")
        initial, *rankings = [self.saved_ranking(q) for q in case["queries"]]
        before = select_recommendation_evidence(initial, rankings)
        self.assertEqual([d.id for d in before], [m["id"] for m in case["matches"]])
        profiles = rec.read_profiles()
        request = rec.parse_request(case["generations"][0]["parsed"], profiles,
            question=case["question"], has_answer=True, turns=case["conversation_before"])
        anchors = rec.comparison_anchors(request, profiles, initial, rankings, case["conversation_before"])
        after = select_recommendation_evidence(initial, rankings, anchors=anchors)
        self.assertEqual(len(after), 8)
        self.assertEqual(len({d.id for d in after}), 8)
        self.assertIn("p037-039-63413879f3c2", [d.id for d in after])
        self.assertNotIn("p037-039-63413879f3c2", [d.id for d in before])
        facts = rec.selected_facts(profiles, after)
        for subject, excerpt in [("Hunza mid-range room category", "4,000"),
                                 ("Skardu city hotels and Kachura resort examples", "14,000"),
                                 ("Miacher Kho Meadows, Nagar", "30 minute")]:
            relevant = [f for f in facts if f["subject"] == subject]
            self.assertTrue(any(excerpt in after[int(f["source_id"][1:])-1].page_content[slice(*f["quote_range"])] for f in relevant))
        skardu_attractions = next(f for f in facts if f["subject"] == "Named Skardu-area attractions")
        self.assertIn("not evidence", skardu_attractions["scope_note"])
        # Offline selection uses the exact OLD rankings plus original checkpoint passages.
        # It does not estimate what the revised queries would retrieve from Gemini embeddings.

    def test_comparison_cached_sources_require_exact_provenance_and_no_equal_split(self):
        case = self.saved_context_case("r11")
        profiles = rec.read_profiles()
        request = rec.parse_request(case["generations"][0]["parsed"], profiles,
            question=case["question"], has_answer=True, turns=case["conversation_before"])
        initial, *rankings = [self.saved_ranking(q) for q in case["queries"]]
        turns = deepcopy(case["conversation_before"])
        for match in turns[-1]["matches"]:
            if match["id"] == "p037-039-63413879f3c2":
                match["text"] = "Synthetic altered passage, not original PDF text."
        anchors = rec.comparison_anchors(request, profiles, initial, rankings, turns)
        self.assertNotIn("p037-039-63413879f3c2", [d.id for d in anchors])
        self.assertTrue(anchors)  # Missing Skardu proof does not discard useful Hunza evidence.
        self.assertEqual(rec.comparison_anchors(request, profiles, [], [], []), [])

    def test_comparison_scope_is_not_a_destination_whitelist_or_sticky_topic(self):
        profiles = rec.read_profiles()
        request = rec.parse_request(decision(conversation_scope="new_topic", queries=["Unprofiled valley views"]),
            profiles, question="Compare two unprofiled valleys", has_answer=True, turns=[])
        self.assertEqual(request["queries"], ["Unprofiled valley views\nExplicit travel preferences: "
                         + json.dumps(request["preferences"], ensure_ascii=False)])
        self.assertEqual(request["comparison_ids"], [])
        case = self.saved_context_case("r11")
        request = rec.parse_request(decision(conversation_scope="new_topic", queries=["Skardu hotels"]),
            profiles, question="Tell me about Skardu hotels", has_answer=True, turns=case["conversation_before"])
        self.assertEqual(request["comparison_ids"], [])
        self.assertEqual(request["recent_exchanges"], [])

    def test_final_handoff_separates_history_discovery_and_current_evidence(self):
        case = self.saved_context_case("r11")
        replies = [envelope(case["generations"][0]["parsed"]),
                   envelope({"paragraphs": [paragraph("Synthetic qualified option.")]})]
        graph, limiter, _, contexts, model, docs = fixtures(replies, catalog=rec.read_profiles())
        docs[:] = self.saved_ranking(case["queries"][0])
        graph.update_state({"configurable": {"thread_id": "one"}},
                           {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        ask(graph, limiter, case["question"])
        final = contexts[-1]
        self.assertEqual(final["recent_exchanges"], contexts[0]["recent_exchanges"])
        self.assertEqual(final["comparison_targets"], ["Hunza / Nagar", "Skardu / Kachura"])
        self.assertNotIn("evidence_roles", final)  # Authority rules now appear once, in the system prompt.
        self.assertTrue(final["source_annotations"] and final["unknowns"])
        self.assertIn("chunk_id", final["excerpts"][0])
        self.assertIn("page_start", final["excerpts"][0]["metadata"])
        self.assertTrue(any("14,000" in e["text"] for e in final["excerpts"]))
        self.assertIn("previous assistant", model.prompt_messages[-1][0].content)
        self.assertIn("unknown", model.prompt_messages[-1][0].content)
        self.assertEqual(limiter.daily_calls, {"generation": 3, "embedding": 3})  # Includes the follow-up rewrite.

    def test_saved_good_comparison_and_recovery_selection_do_not_regress(self):
        profiles = rec.read_profiles()
        for cid in ("r01", "r02", "r10"):
            with self.subTest(case=cid):
                case = self.saved_context_case(cid)
                initial, *rankings = [self.saved_ranking(q) for q in case["queries"]]
                request = rec.parse_request(case["generations"][0]["parsed"], profiles,
                    question=case["question"], has_answer=bool(case["generations"][0]["parsed"]["paragraphs"]),
                    turns=case["conversation_before"])
                anchors = rec.comparison_anchors(request, profiles, initial, rankings, case["conversation_before"])
                after = select_recommendation_evidence(initial, rankings, anchors=anchors)
                self.assertEqual({d.id for d in after}, {m["id"] for m in case["matches"]})
                # Same search intent as the saved run; only the appended conversation format changed.
                search = lambda q: q.split("\nEarlier questions in this conversation: ")[0].split("\nConversation context")[0].split("\nExplicit travel")[0]
                self.assertEqual([search(q) for q in request["queries"]],
                                 [search(q) for q in case["recommendation_request"]["queries"]])

    def test_known_bad_skardu_claim_is_not_certified_by_valid_citation_ids(self):
        from workflow import supported_parts
        case = self.saved_context_case("r11")
        sources = {f"S{i}": m for i, m in enumerate(case["matches"], 1)}
        bad = case["generations"][-1]["parsed"]["paragraphs"][1]
        self.assertIn("minimal walking", bad["text"])
        self.assertEqual(sources[bad["sources"][0]]["id"], "p047-049-8dc49f1b20f2")
        self.assertNotIn("14,000", sources[bad["sources"][0]]["text"])
        self.assertTrue(supported_parts([bad], sources)[0])
        # This remains deliberately ID validation, NOT a semantic fact-checker.

    def test_saved_empty_r02_recovery_receives_actual_honeymoon_history(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_flow_live_minute.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r02")
        # Actual saved initial decision and conversation; final reply is synthetic.
        graph, limiter, queries, contexts, _, _ = fixtures([envelope(case["generations"][0]["parsed"]),
            envelope({"answerable": True, "paragraphs": [paragraph("Synthetic conditional couples guidance.")]})])
        graph.update_state({"configurable": {"thread_id": "one"}},
                           {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        result = ask(graph, limiter, case["question"])
        prior = contexts[0]["recent_exchanges"][0]
        self.assertEqual(prior["question"], case["conversation_before"][0]["question"])
        self.assertEqual(prior["answer"], case["conversation_before"][0]["answer"]["text"][:1200])
        self.assertEqual(prior["preferences"], {})
        self.assertIn(prior["question"], queries[1])
        # The earlier question carries the intent; the earlier assistant answer stays out of the search text.
        self.assertNotIn(prior["answer"][:200], queries[1])
        self.assertEqual(contexts[-1]["recent_exchanges"], contexts[0]["recent_exchanges"])
        self.assertEqual(result["preferences"], {})  # No fabricated extraction from the saved output.
        self.assertEqual(limiter.daily_calls, {"generation": 3, "embedding": 2})  # Includes the follow-up rewrite.

    def test_continuation_keeps_extracted_purpose_with_empty_new_preferences(self):
        # Synthetic decisions explicitly exercise the new scope contract, not Gemini compliance.
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision(conversation_scope="new_topic", preferences={"interests": "honeymoon"}, queries=[])),
            envelope({"paragraphs": [paragraph("Synthetic first couples option.")]}),
            envelope(decision(conversation_scope="continuation", decision="answer", preferences={},
                              candidate_ids=[], queries=[], answerable=False, paragraphs=[])),
            envelope({"paragraphs": [paragraph("Synthetic continuation.")]})])
        ask(graph, limiter, "What is the best honeymoon destination in Northern Pakistan?")
        result = ask(graph, limiter, "Where should I travel with my wife?")
        self.assertEqual(result["preferences"], {"interests": "honeymoon"})
        self.assertEqual(result["turns"][-1]["preferences"], result["preferences"])
        self.assertIn('"interests": "honeymoon"', queries[-1])
        self.assertEqual(contexts[-1]["preferences"], result["preferences"])

    def test_walking_change_keeps_actual_comparison_context_and_other_preferences(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_flow_live_minute.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r11")
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision(conversation_scope="continuation", preferences={"walking": "very little walking"},
                              candidate_ids=[], queries=["Low-effort nature options"])),
            envelope({"paragraphs": [paragraph("Synthetic low-effort comparison.")]})])
        graph.update_state({"configurable": {"thread_id": "one"}},
                           {"turns": deepcopy(case["conversation_before"])}, as_node="validate_citations")
        result = ask(graph, limiter, case["question"])
        self.assertEqual(result["preferences"]["walking"], "very little walking")
        self.assertEqual(result["preferences"]["budget"], "mid-range lodging")
        self.assertEqual(result["preferences"]["interests"], "nature, scenery")
        for text in (queries[-1], json.dumps(contexts[-1])):
            for expected in ("Hunza", "Skardu", "mid-range lodging", "nature", "very little walking"):
                self.assertIn(expected, text)

    def test_explicit_topic_switch_excludes_old_context_from_recovery_and_later_turns(self):
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision(conversation_scope="new_topic", decision="answer", preferences={},
                              candidate_ids=[], queries=[], answerable=False, paragraphs=[])),
            envelope({"answerable": False, "paragraphs": []}),
            envelope(decision(conversation_scope="continuation", decision="answer", preferences={},
                              candidate_ids=[], queries=[]))])
        prior = {"question": "A honeymoon with mid-range lodging", "retrieval_query": "honeymoon",
                 "preferences": {"interests": "honeymoon", "budget": "mid-range"},
                 "answer": {"text": "Synthetic couples option"}, "matches": []}
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": [prior]},
                           as_node="validate_citations")
        result = ask(graph, limiter, "What is tomorrow's weather in Chitral?")
        self.assertTrue(contexts[0]["recent_exchanges"])  # Decision sees history to decide its relevance.
        self.assertEqual(contexts[1]["recent_exchanges"], [])
        self.assertEqual(result["preferences"], {})
        self.assertNotIn("honeymoon", queries[-1])
        self.assertNotIn("mid-range", queries[-1])
        ask(graph, limiter, "Chitral guide information")
        self.assertEqual(len(contexts[-1]["recent_exchanges"]), 1)
        self.assertNotIn("honeymoon", json.dumps(contexts[-1]))

    def test_direct_factual_continuation_gets_context_without_extra_calls(self):
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision(conversation_scope="continuation", decision="answer", preferences={},
                              candidate_ids=[], queries=[]))])
        prior = {"question": "A honeymoon in Hunza", "retrieval_query": "Hunza honeymoon",
                 "preferences": {"interests": "honeymoon"}, "answer": {"text": "Synthetic prior answer"}, "matches": []}
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": [prior]},
                           as_node="validate_citations")
        result = ask(graph, limiter, "What does the guide say about Hunza hotels?")
        self.assertEqual(contexts[0]["recent_exchanges"][0]["answer"], prior["answer"]["text"])
        self.assertEqual(result["preferences"], prior["preferences"])
        self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 1})
        self.assertEqual(len(queries), 1)

    def test_shared_history_is_bounded_and_rewrite_uses_the_same_representation(self):
        turns = [{"question": "Q" * 900, "retrieval_query": "R" * 900,
                  "answer": {"text": "A" * 2000}, "preferences": {"budget": "mid-range"}}
                 for _ in range(6)]
        history = rec.recent_exchanges(turns)
        self.assertEqual(len(history), 4)
        self.assertEqual([len(history[0][k]) for k in ("question", "resolved_question", "answer")], [700, 700, 1200])
        history[0]["preferences"]["budget"] = "changed copy"
        self.assertEqual(turns[-4]["preferences"]["budget"], "mid-range")
        graph, limiter, _, contexts, _, _ = fixtures([
            envelope({"standalone_query": "Fixture season"}),
            envelope(decision(conversation_scope="continuation", decision="answer", preferences={},
                              candidate_ids=[], queries=[]))])
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": turns}, as_node="validate_citations")
        ask(graph, limiter, "What's the best season?", rewrite=True)
        self.assertEqual(contexts[0]["recent_exchanges"], contexts[1]["recent_exchanges"])

    def test_actual_decision_contract_extracts_purpose_without_citing_history(self):
        graph, limiter, _, contexts, model, _ = fixtures([
            envelope(decision(conversation_scope="new_topic", preferences={"interests": "honeymoon"})),
            envelope({"paragraphs": [paragraph("Synthetic cited option.")]})])
        ask(graph, limiter, "Suggest a honeymoon destination")
        schema = model.with_structured_output.call_args_list[0].args[0]
        self.assertIn("conversation_scope", schema["required"])
        self.assertEqual(schema["properties"]["conversation_scope"]["enum"], ["continuation", "new_topic"])
        self.assertIn("explicit trip purpose in interests", model.prompt_messages[0][0].content)
        self.assertIn("context, not travel evidence", model.prompt_messages[0][0].content)
        self.assertIn("previous assistant answers", model.prompt_messages[-1][0].content)
        self.assertEqual(contexts[-1]["preferences"], {"interests": "honeymoon"})
        self.assertEqual(limiter.daily_calls["generation"], 2)

    def test_saved_r01_refusal_gets_one_bounded_evidence_recovery(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_phase2.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r01")
        # Exact prior model decision; the final reply below is explicitly synthetic.
        graph, limiter, queries, _, _, _ = fixtures([envelope(case["generations"][0]["parsed"]),
            envelope({"answerable": True, "paragraphs": [paragraph("Synthetic conditional recommendation.")]})])
        result = ask(graph, limiter, case["question"])
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 2})
        self.assertEqual(len(queries), 2)
        self.assertIn("Synthetic conditional recommendation", result["answer"]["text"])
        self.assertEqual(result["recommendation_request"]["reason"], "evidence_recovery")

    def test_saved_legacy_r11_candidate_hints_do_not_force_gathering(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_phase2.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r11")
        graph, limiter, queries, _, _, _ = fixtures([envelope(case["generations"][0]["parsed"]),
            envelope({"answerable": True, "paragraphs": [paragraph("Synthetic qualified option.")]})],
            catalog=rec.read_profiles())
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": deepcopy(case["conversation_before"])},
                           as_node="validate_citations")
        result = ask(graph, limiter, case["question"])
        self.assertEqual(len(queries), 1)
        self.assertEqual(result["recommendation_request"], {})
        self.assertEqual(limiter.daily_calls["generation"], 2)  # Follow-up rewrite plus one answer; no gathering.
        # Known BAD historical draft: citation-ID validity is not semantic support.
        # The approved candidate-hint policy no longer incidentally expands this answer.
        self.assertIn("drive-up", result["answer"]["text"])

    def test_saved_r02_targeted_lodging_survives_selection(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_phase2.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r02")
        def documents(query):
            rows = {r["id"]: r for r in query["top10"]}
            return [Document(id=cid, page_content=rows[cid]["text"], metadata=rows[cid]["metadata"])
                    for cid in query["selected_ids"]]
        selected = select_recommendation_evidence(documents(case["queries"][0]),
            [documents(q) for q in case["queries"][1:]])
        lodging = "p020-022-8d8b2710273b"
        self.assertNotIn(lodging, [m["id"] for m in case["matches"]])
        self.assertIn(lodging, [d.id for d in selected])
        self.assertEqual(len(selected), 8)
        self.assertEqual(selected[:2], documents(case["queries"][0])[:2])

    def test_discovery_hints_have_no_profile_quotations(self):
        profiles = rec.read_profiles()
        context = rec.discovery_context(profiles, [])
        serialized = json.dumps(context)
        for profile in profiles:
            for fact in profile["facts"]:
                self.assertNotIn(fact["quote"], serialized)
        self.assertEqual(len(context["destination_catalog"]), 14)
        self.assertIn("topics", context["destination_catalog"][0])
        self.assertNotIn("facts", context["destination_catalog"][0])

    def test_scoped_facts_require_selected_original_passages(self):
        profiles = rec.read_profiles()
        chunks = json.loads((rag.DATA_DIR / "chunks.json").read_text(encoding="utf-8"))
        selected = [Document(id=c["id"], page_content=c["text"], metadata=c["metadata"])
                    for c in chunks if c["id"] == "p033-035-97d114c1c3a8"]
        facts = rec.selected_facts(profiles, selected)
        self.assertTrue(facts)
        for fact in facts:
            self.assertEqual(fact["source_id"], "S1")
            self.assertNotIn("quote", fact)
            self.assertTrue(selected[0].page_content[slice(*fact["quote_range"])])
            self.assertTrue(fact["subject"] and fact["scope_note"])
            self.assertNotIn("Skardu", fact["subject"])
        self.assertEqual(rec.selected_facts(profiles, []), [])

    def test_saved_r10_scope_is_available_but_ids_do_not_validate_claims(self):
        from workflow import supported_parts
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_phase2.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r10")
        docs = [Document(id=m["id"], page_content=m["text"], metadata=m["metadata"]) for m in case["matches"]]
        valid, _ = supported_parts(case["payload"]["paragraphs"], {f"S{i}": d for i,d in enumerate(docs,1)})
        # The known geographic/access/citation-support mistakes still have valid IDs. This
        # negative probe deliberately shows the boundary of the mechanical validator.
        self.assertTrue(valid)
        profiles = rec.read_profiles()
        facts = rec.selected_facts(profiles, docs)
        skardu = next(p for p in profiles if p["id"] == "skardu")
        inventory = next(f for f in skardu["facts"] if f["attribute"] == "attractions")
        scoped = next(f for f in facts if docs[int(f["source_id"][1:])-1].page_content[slice(*f["quote_range"])] == inventory["quote"])
        self.assertEqual(scoped["scope_note"], inventory["scope_note"])
        self.assertEqual(scoped["source_id"], "S1")
        for fact in facts:
            doc = docs[int(fact["source_id"][1:])-1]
            self.assertTrue(doc.page_content[slice(*fact["quote_range"])])
            self.assertIn(fact["heading"], doc.page_content)

    def test_reference_provenance_and_review_gate(self):
        chunks = json.loads((rag.DATA_DIR / "chunks.json").read_text(encoding="utf-8"))
        docs = {c["id"]: Document(id=c["id"], page_content=c["text"], metadata=c["metadata"]) for c in chunks}
        profiles = rec.read_profiles()
        self.assertEqual(len(profiles), 14)
        self.assertEqual(len({p["id"] for p in profiles}), 14)
        for profile in profiles:
            self.assertEqual(profile["verification_status"], "verified")
            self.assertIn("controlled v1.3 development pilot only", profile["approval_scope"])
            rec.check_profile(profile, docs)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "profiles.json"
            draft = deepcopy(profiles[0])
            draft["verification_status"] = "needs_review"
            path.write_text(json.dumps({"profiles": [draft]}), encoding="utf-8")
            with patch("rag.open_collection", side_effect=AssertionError("Unreviewed catalog opened index")):
                self.assertEqual(rec.load_catalog(path), [])
            reviewed = deepcopy(profiles[0])
            reviewed["verification_status"] = "verified"
            path.write_text(json.dumps({"profiles": [reviewed]}), encoding="utf-8")
            collection = Mock()
            collection.get.return_value = {"ids": list(docs), "documents": [d.page_content for d in docs.values()],
                                           "metadatas": [d.metadata for d in docs.values()]}
            self.assertEqual(len(rec.load_catalog(path, collection)), 1)
            reviewed["facts"][0]["chunk_sha256"] = "changed"
            path.write_text(json.dumps({"profiles": [reviewed]}), encoding="utf-8")
            self.assertEqual(rec.load_catalog(path, collection), [])
        cases = json.loads((rag.ROOT / "evals/recommendations_v1_3.json").read_text(encoding="utf-8"))["cases"]
        self.assertEqual(len({c["id"] for c in cases}), 16)
        for case in cases:
            self.assertEqual(case["verification_status"], "verified")
            self.assertIn("controlled v1.3 development pilot only", case["approval_scope"])
            for fact in case["source_references"]:
                self.assertIn(fact["chunk_id"], docs)
                if "quote" in fact:
                    self.assertIn(fact["quote"], docs[fact["chunk_id"]].page_content)

    def test_factual_no_second_pass(self):
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision(decision="answer", preferences={}, candidate_ids=[], queries=[]))])
        result = ask(graph, limiter)
        self.assertTrue(result["answer"]["answerable"])
        self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 1})
        self.assertEqual(len(contexts), 1)
        self.assertEqual(len(queries), 1)

    def test_corrected_scopes_and_version_metadata(self):
        document = json.loads(rec.PROFILE_PATH.read_text(encoding="utf-8"))
        profiles = {p["id"]: p for p in document["profiles"]}
        self.assertEqual(sum(len(p["facts"]) for p in profiles.values()), 43)
        self.assertFalse(any(f["attribute"] == "geography" for f in profiles["hunza"]["facts"]))
        self.assertTrue(any(f["attribute"] == "geography" for f in profiles["naltar"]["facts"]))
        self.assertTrue(any("~30 minute walk" in f["quote"] for f in profiles["hunza"]["facts"]))
        self.assertTrue(any("twin-share" in f["quote"] for f in profiles["fairy-meadows"]["facts"]))
        self.assertTrue(any("Budget guesthouses" in f["quote"] for f in profiles["hunza"]["facts"]))
        self.assertTrue(any("homestays" in f["quote"] for f in profiles["chapursan"]["facts"]))
        self.assertTrue(any("heritage hotel" in f["quote"] for f in profiles["shigar"]["facts"]))
        self.assertNotIn("8,379m", json.dumps(profiles["neelum"]))
        pdf_hash = hashlib.sha256((rag.ROOT / "pakistan-north-tours-final.pdf").read_bytes()).hexdigest()
        for profile in profiles.values():
            for fact in profile["facts"]:
                source = document["source_versions"][fact["source_version"]]
                self.assertEqual(source["sha256"], pdf_hash)
                self.assertEqual(source["source"], fact["source"])
                self.assertTrue(fact["subject"] and fact["scope_note"])
        context = rec.discovery_context(list(profiles.values()), [])
        self.assertIn("topics", context["destination_catalog"][0])
        self.assertNotIn("facts", context["destination_catalog"][0])
        cases = json.loads((rag.ROOT / "evals/recommendations_v1_3.json").read_text(encoding="utf-8"))["cases"]
        fuel = next(c for c in cases if c["id"] == "r15")
        self.assertTrue(any("no fuel whatsoever" in f["quote"] for f in fuel["source_references"]))

    def test_new_profile_and_optional_metadata_need_no_workflow_change(self):
        profile = deepcopy(rec.read_profiles()[0])
        profile.update(id="new-reviewed-destination", name="Synthetic new identity", unknowns=[],
                       verification_status="verified")
        profile["facts"] = profile["facts"][:1]
        profile["facts"][0]["attribute"] = "future_attribute"
        profile["facts"][0]["source_uri"] = "https://example.invalid/not-fetched"
        chunk = next(c for c in json.loads((rag.DATA_DIR / "chunks.json").read_text(encoding="utf-8"))
                     if c["id"] == profile["facts"][0]["chunk_id"])
        collection = Mock()
        collection.get.return_value = {"ids": [chunk["id"]], "documents": [chunk["text"]],
                                       "metadatas": [chunk["metadata"]]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "profiles.json"
            path.write_text(json.dumps({"profiles": [profile]}), encoding="utf-8")
            loaded = rec.load_catalog(path, collection)
        self.assertEqual(loaded[0]["id"], "new-reviewed-destination")
        self.assertEqual(loaded[0]["facts"][0]["attribute"], "future_attribute")
        # No mandatory lodging, accessibility, season, region or other attribute checklist.

    def test_recommendation_bounds_and_citations(self):
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(decision()), envelope({"answerable": True, "paragraphs": [paragraph("May suit you.")]} )])
        result = ask(graph, limiter)
        self.assertIn("PDF pages 1-2", result["answer"]["text"])
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 3})
        self.assertEqual(len(queries), 3)
        self.assertLessEqual(len(contexts[-1]["excerpts"]), 8)
        self.assertEqual(result["turns"][-1]["preferences"]["budget"], "mid-range")
        self.assertEqual(limiter.reserved, {"generation": 0, "embedding": 0})
        before = limiter.daily_calls.copy()
        graph.get_state({"configurable": {"thread_id": "one"}})
        self.assertEqual(limiter.daily_calls, before)

    def test_invalid_plans_never_search(self):
        for change in ({"queries": None}, {"queries": ["x"] * 3}, {"queries": ["x" * 351]},
                       {"preferences": {"invented": "x"}}):
            with self.subTest(change=change):
                graph, limiter, queries, _, _, _ = fixtures([envelope(decision(**change))])
                result = ask(graph, limiter)
                self.assertEqual(len(queries), 1)
                self.assertFalse(result["answer"]["answerable"])
                self.assertTrue(result["answer"]["technical_failure"])
                self.assertTrue(result["matches"])

    def test_optional_candidate_ids_are_not_a_whitelist(self):
        for candidates in (["outside-catalog"], ["fixture", None, "outside-catalog", "fixture"], None, "prose"):
            with self.subTest(candidates=candidates):
                graph, limiter, queries, _, _, _ = fixtures([envelope(decision(candidate_ids=candidates)),
                    envelope({"answerable": True, "paragraphs": [paragraph("A useful comparison.")]})])
                result = ask(graph, limiter)
                self.assertEqual(len(queries), 3)
                self.assertIn("A useful comparison", result["answer"]["text"])
                self.assertNotIn("outside-catalog", result["recommendation_request"]["candidate_ids"])

    def test_capacity_and_completion_fallbacks(self):
        for reply in (envelope(None, "MAX_TOKENS"), envelope({"paragraphs": [paragraph(source="S99")]})):
            graph, limiter, _, _, _, _ = fixtures([envelope(decision()), reply])
            result = ask(graph, limiter)
            self.assertNotIn("Synthetic cited", result["answer"]["text"])
            self.assertFalse(usable_chat(result))
            self.assertTrue(result["matches"])
            self.assertEqual(result["answer"]["cited_ids"], [])
        policy = Policy(generation_calls_per_day=1)
        for parts in ([paragraph()], []):
            graph, limiter, queries, _, _, _ = fixtures([
                envelope(decision(paragraphs=parts, answerable=bool(parts)))], policy=policy)
            result = ask(graph, limiter)
            self.assertEqual(len(queries), 1)
            self.assertFalse(usable_chat(result))  # A request draft never becomes a quota fallback answer.
            self.assertTrue(result["matches"])
            self.assertEqual(limiter.reserved, {"generation": 0, "embedding": 0})

    def test_provider_failure_stops(self):
        class QuotaError(Exception):
            code = 429
        for error in (QuotaError("private diagnostics"), TimeoutError()):
            graph, limiter, queries, _, _, _ = fixtures([error])
            with self.assertRaises((UsageLimitError, TimeoutError)):
                ask(graph, limiter)
            self.assertEqual(len(queries), 1)
            self.assertEqual(limiter.daily_calls["generation"], 1)
            self.assertEqual(limiter.reserved, {"generation": 0, "embedding": 0})

    def test_independent_bad_citations(self):
        graph, limiter, _, _, _, _ = fixtures([envelope(decision()), envelope({"answerable": True,
            "paragraphs": [paragraph("Useful comparison."), paragraph("Invalid claim.", "S99")]})])
        result = ask(graph, limiter)
        self.assertIn("Useful comparison", result["answer"]["text"])
        self.assertNotIn("Invalid claim", result["answer"]["text"])

    def test_context_and_session_isolation(self):
        outputs = [envelope(decision()), envelope({"paragraphs": [paragraph()]}),
                   envelope({"standalone_query": "Fixture with little walking in August"}),
                   envelope(decision(preferences={"month": "August", "walking": "little walking"})),
                   envelope({"paragraphs": [paragraph()]}),
                   envelope(decision(decision="answer", preferences={}, candidate_ids=[], queries=[]))]
        graph, limiter, _, contexts, _, _ = fixtures(outputs)
        ask(graph, limiter)
        result = ask(graph, limiter, "What about August?", rewrite=True)
        self.assertEqual(contexts[3]["recent_exchanges"][-1]["preferences"]["budget"], "mid-range")
        self.assertEqual(contexts[4]["question"], "What about August?")
        self.assertEqual(contexts[4]["retrieval_query"], "Fixture with little walking in August")
        self.assertEqual(result["turns"][-1]["preferences"]["month"], "August")
        ask(graph, limiter, "A new standalone question", thread="two")
        self.assertEqual(contexts[-1]["recent_exchanges"], [])
        self.assertEqual(len(graph.get_state({"configurable": {"thread_id": "one"}}).values["turns"]), 2)

    def test_direct_answer_preserves_preferences_without_candidate_only_expansion(self):
        preferences = {"party": "family", "interests": "peaceful nature", "budget": "mid-range"}
        graph, limiter, queries, _, _, _ = fixtures([
            envelope(decision(decision="answer", preferences=preferences, queries=[])),
            envelope(decision(decision="answer", preferences={}, candidate_ids=[], queries=[]))])
        result = ask(graph, limiter, "A peaceful family holiday")
        self.assertEqual(result["turns"][-1]["preferences"], preferences)
        result = ask(graph, limiter, "A new factual question")
        self.assertFalse(result["turns"][-1].get("preferences"))
        self.assertEqual(limiter.daily_calls, {"generation": 3, "embedding": 2})  # Second turn names no place: rewrite.
        self.assertEqual(len(queries), 2)

    def test_comparison_receives_context_even_if_decision_drops_preference(self):
        graph, limiter, _, contexts, _, _ = fixtures([
            envelope(decision(decision="answer", preferences={"interests": "couples trip"}, queries=[])),
            envelope(decision(preferences={"party": "wife"})),
            envelope({"answerable": True, "paragraphs": [paragraph()]})])
        ask(graph, limiter, "A couples trip")
        result = ask(graph, limiter, "Where should I travel with my wife?")
        final = contexts[-1]
        self.assertEqual(final["question"], "Where should I travel with my wife?")
        self.assertEqual(final["recent_exchanges"][-1]["preferences"]["interests"], "couples trip")
        self.assertNotIn("destination_catalog", final)
        self.assertEqual(len(result["turns"]), 2)
        self.assertEqual(limiter.daily_calls["generation"], 4)  # Includes the follow-up rewrite.

    def test_saved_factual_controls_keep_fast_path_and_exact_citations(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_pilot_continuation4.json").read_text(encoding="utf-8"))
        for cid in ["r13", "r15"]:
            case = next(c for c in saved["cases"] if c["case_id"] == cid and c["status"] == "completed")
            with self.subTest(case=cid):
                graph, limiter, queries, _, _, docs = fixtures([envelope(case["generations"][0]["parsed"])])
                docs[:] = [Document(id=m["id"], page_content=m["text"], metadata=m["metadata"]) for m in case["matches"]]
                result = ask(graph, limiter, case["question"])
                self.assertEqual(result["answer"]["text"], case["answer"]["text"])
                self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 1})
                self.assertEqual(len(queries), 1)

    def test_unsupported_factual_recovery_is_bounded_and_may_still_refuse(self):
        refused = decision(decision="answer", preferences={}, candidate_ids=[], queries=[],
                           answerable=False, paragraphs=[])
        graph, limiter, queries, contexts, _, _ = fixtures([
            envelope(refused), envelope({"answerable": False, "paragraphs": []})])
        result = ask(graph, limiter, "Synthetic unsupported live-data request")
        self.assertEqual(result["answer"]["text"], rag.NOT_FOUND)
        self.assertEqual(result["answer"]["cited_ids"], [])
        self.assertEqual(len(queries), 2)
        self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 2})
        self.assertEqual(contexts[-1]["reason"], "evidence_recovery")

    def test_empty_answer_recovery_respects_capacity_before_search(self):
        refused = decision(decision="answer", preferences={}, candidate_ids=[], queries=[],
                           answerable=False, paragraphs=[])
        graph, limiter, queries, _, _, _ = fixtures([envelope(refused)], policy=Policy(generation_calls_per_day=1))
        result = ask(graph, limiter)
        self.assertEqual(len(queries), 1)
        self.assertEqual(limiter.daily_calls, {"generation": 1, "embedding": 1})
        self.assertTrue(result["answer"]["technical_failure"])
        self.assertFalse(usable_chat(result))

    def test_option_labels_compounds_and_independent_citations(self):
        from workflow import answer_schema
        schema = rec.scoped_schema(answer_schema(["S1", "S2"]))
        item = schema["properties"]["paragraphs"]["items"]
        self.assertIn("destination", item["required"])
        self.assertNotIn("enum", item["properties"]["destination"])
        raw = {"answerable": True, "paragraphs": [
            {**paragraph("Synthetic cross-section comparison."), "destination": "Alias A / Compound B", "sources": ["S1", "S2"]},
            {**paragraph("Synthetic foreign-source claim.", "S99"), "destination": "Another option"}]}
        original = deepcopy(raw)
        graph, limiter, _, _, _, _ = fixtures([envelope(decision()), envelope(raw)])
        result = ask(graph, limiter)
        self.assertEqual(raw, original, "Formatting must not mutate captured provider output")
        self.assertIn("Alias A / Compound B:", result["answer"]["text"])
        self.assertNotIn("foreign-source claim", result["answer"]["text"])
        self.assertEqual(len(result["answer"]["cited_ids"]), 2)
        self.assertEqual(len(result["turns"]), 1)

    def test_saved_r04_draft_is_not_promoted_when_final_capacity_is_unavailable(self):
        saved = json.loads((rag.ROOT / "evals/recommendations_v1_3_phase2.json").read_text(encoding="utf-8"))
        case = next(c for c in saved["cases"] if c["case_id"] == "r04")
        graph, limiter, queries, _, _, docs = fixtures([envelope(case["generations"][0]["parsed"])],
                                                      policy=Policy(generation_calls_per_day=1))
        docs[:] = [Document(id=m["id"], page_content=m["text"], metadata=m["metadata"]) for m in case["matches"]]
        result = ask(graph, limiter, case["question"])
        self.assertNotEqual(result["answer"]["text"], case["answer"]["text"])
        self.assertTrue(result["answer"]["technical_failure"])
        self.assertEqual(result["matches"], case["matches"])
        self.assertEqual(result["turns"][-1]["preferences"]["party"], "family")
        self.assertEqual(len(queries), 1)
        self.assertFalse(usable_chat(result))

    def test_little_walking_restored_context_keeps_budget_without_replay(self):
        graph, limiter, queries, contexts, _, docs = fixtures([
            envelope(decision(preferences={"walking": "very little walking", "budget": "mid-range"})),
            envelope({"answerable": True, "paragraphs": [paragraph("Synthetic lower-effort option.")]})])
        # Synthetic checkpoint fixture only; the live runner restores the actual saved r10 turn.
        saved = {"question": "Relaxed nature with mid-range lodging in two regions?",
                 "retrieval_query": "Two regions, nature and mid-range lodging",
                 "preferences": {"interests": "nature", "budget": "mid-range"},
                 "answer": {"text": "Synthetic prior comparison", "answerable": True, "cited_ids": []},
                 "matches": [{"id": docs[0].id, "text": docs[0].page_content, "metadata": docs[0].metadata}]}
        graph.update_state({"configurable": {"thread_id": "one"}}, {"turns": [deepcopy(saved)]},
                           as_node="validate_citations")
        result = ask(graph, limiter, "What if we want very little walking instead?")
        self.assertEqual(result["turns"][0], saved)
        self.assertEqual(contexts[-1]["recent_exchanges"][0]["preferences"]["budget"], "mid-range")
        self.assertEqual(contexts[-1]["preferences"]["walking"], "very little walking")
        self.assertEqual(limiter.daily_calls["generation"], 3)  # Includes the follow-up rewrite.
        self.assertEqual(len(queries), 3)
        self.assertEqual(len(result["turns"]), 2)

    def test_blank_preferences_do_not_override_explicit_context(self):
        self.assertEqual(rec.parse_preferences({"preferences": {"budget": "  ", "walking": " short walks "}}),
                         {"walking": "short walks"})
        for invalid in (None, [], {"invented": "x"}, {"budget": 0}, {"budget": "x" * 181}):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                rec.parse_preferences({"preferences": invalid})

    def test_saved_pilot_answers_still_render_without_proving_claim_support(self):
        path = rag.ROOT / "evals/recommendations_v1_3_pilot_continuation4.json"
        if not path.is_file():
            self.skipTest("Saved local pilot outputs are not distributed runtime data")
        from workflow import validate_citations
        completed = {c["case_id"]: c for c in json.loads(path.read_text(encoding="utf-8"))["cases"]
                     if c["status"] == "completed"}
        self.assertEqual(len(completed), 7)
        for cid, case in completed.items():
            with self.subTest(case=cid):
                result = validate_citations({"question": case["question"], "retrieval_query": case["retrieval_query"],
                    "payload": case["payload"], "matches": case["matches"], "turns": []})
                self.assertEqual(result["answer"]["text"], case["answer"]["text"])
                self.assertEqual(result["answer"]["cited_ids"], case["answer"]["cited_ids"])
        # These include the known unsupported bakery/geographic claims. Rendering them unchanged
        # proves only compatibility and ID resolution, never semantic correctness or improvement.

    def test_selection_deduplicates_and_keeps_anchors(self):
        _, _, _, _, _, docs = fixtures([])
        selected = select_recommendation_evidence(docs[:5], [docs[3:8], docs[6:]])
        self.assertEqual(selected[:2], docs[:2])
        self.assertEqual(len(selected), 8)
        self.assertEqual(len({d.id for d in selected}), 8)
        self.assertIn(docs[6], selected)

    def test_extension_atomicity(self):
        limiter = ProcessLimiter(Policy(generation_calls_per_day=2))
        usage = new_usage()
        with limiter.workflow(usage, "chat", "one", "Question", api_budget={"generation": 1}):
            from usage_limits import _CURRENT_LIMITER, reserve_additional_calls
            _, reservation = _CURRENT_LIMITER.get()
            with ThreadPoolExecutor(max_workers=2) as pool:
                def extend(_):
                    try:
                        limiter.extend(reservation, {"generation": 1})
                        return True
                    except UsageLimitError:
                        return False
                self.assertEqual(sum(pool.map(extend, range(2))), 1)
            before = limiter.reserved.copy()
            with self.assertRaises(UsageLimitError):
                reserve_additional_calls(embedding=1, generation=1)
            self.assertEqual(limiter.reserved, before)
            self.assertEqual(len(usage["events"]["chat"]), 1)
        self.assertEqual(limiter.reserved, {"generation": 0, "embedding": 0})
        with self.assertRaises(UsageLimitError):
            limiter.extend(reservation, {"generation": 1})

    def test_streamlit_completion_rerun_navigation_and_reset(self):
        from streamlit.testing.v1 import AppTest
        from workflow import ALPHA_NOTICE
        graph, limiter, queries, contexts, model, docs = fixtures([
            envelope(decision()), envelope({"answerable": True, "paragraphs": [paragraph("Synthetic comparison.")]})])
        def retrieve(query):
            queries.append(query)
            with api_call("embedding"):
                return docs[:5]
        catalog = [{"id": "fixture", "name": "Fixture", "facts": [], "unknowns": []}]
        with patch.dict("os.environ", {"ENABLE_RECOMMENDATIONS": "true"}), patch("usage_stats._command", return_value=None), \
                patch("workflow.open_retriever", return_value=RunnableLambda(retrieve)), \
                patch("workflow.chat_model", return_value=model), patch("recommendations.load_catalog", return_value=catalog), \
                patch("usage_limits.ProcessLimiter", return_value=limiter):
            app = AppTest.from_file(str(rag.ROOT / "app.py"), default_timeout=20).run()
            self.assertFalse(app.exception)
            app.chat_input[0].set_value("Suggest a scenic destination.").run()
            self.assertFalse(app.exception)
            self.assertTrue(any("Synthetic comparison" in m.value for m in app.markdown))
            self.assertEqual(sum(c.value == ALPHA_NOTICE for c in app.caption), 1)
            self.assertTrue(any("Source evidence" in e.label for e in app.expander))
            self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 3})
            app.run()
            app.radio(key="app_view").set_value("Plan a Trip").run()
            app.radio(key="app_view").set_value("Chat").run()
            self.assertFalse(app.exception)
            self.assertEqual(limiter.daily_calls, {"generation": 2, "embedding": 3})
            app.button(key="clear_chat").click().run()
            self.assertEqual(limiter.remaining(app.session_state.usage), 2)
            self.assertEqual(len(contexts), 2)


if __name__ == "__main__":
    original_connect = socket.socket.connect
    def local_connect(sock, address):
        # Windows asyncio uses a localhost socket pair; external transport stays blocked.
        if not isinstance(address, tuple) or address[0] not in {"127.0.0.1", "::1"}:
            raise AssertionError("External network forbidden in offline checks")
        return original_connect(sock, address)
    with patch("socket.socket.connect", new=local_connect):
        unittest.main(verbosity=2)
