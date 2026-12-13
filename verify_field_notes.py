"""Offline checks for the field-notes layer (no network, no model calls).

Run: python verify_field_notes.py
The retrieval regression gate against the real indexes is tools/retrieval_regression.py.
"""

import json
import os
from pathlib import Path
import sys
from unittest.mock import patch

import numpy as np
from langchain_core.documents import Document
from langchain_core.runnables import RunnableLambda

os.environ.setdefault("LANGSMITH_TRACING", "false")
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools"))

import field_notes as fn  # noqa: E402
import build_field_notes as build  # noqa: E402


def names():
    assert fn.named("How do I get to Rush Peak?") == ({"rush-peak"}, set())
    assert fn.named("zamalu lake trek")[0] == {"zamalo-lake"}, "close spelling of a lake"
    assert fn.named("gittidaas meadows")[0] == {"gittidas-meadows"}
    assert fn.named("masroor rock hike")[0] == {"marsour-rock"}, "listed variant"
    # Near-misses that once matched: shared generic words or short common words are not places.
    assert fn.named("How do I reach Rainbow Lake in Astore?") == (set(), set())
    assert fn.named("water depth of Takhto Sar Lake") == (set(), set())
    assert fn.named("Ratti Gali lake from Dowarian") == (set(), set())
    assert fn.named("What else is there around Passu?") == (set(), {"gojal"})
    assert fn.below({"hunza"}) == {"hunza", "central-hunza", "gojal"}
    assert fn.below({"gojal"}) == {"gojal"}


def fake_store():
    def vec(*xs):
        v = np.zeros(4)
        v[:len(xs)] = xs
        return v / np.linalg.norm(v)
    metas = [{"source": "field_notes", "slug": "rush-peak", "area_id": "nagar", "kind": "trek", "place": "Rush Peak",
              "field_label": "Field notes · Rush Peak"},
             {"source": "field_notes", "slug": "rainbow-bridge", "area_id": "gojal", "kind": "sight",
              "place": "Rainbow Bridge", "field_label": "Field notes · Rainbow Bridge"},
             {"source": "field_notes", "slug": "area-hunza", "area_id": "hunza", "kind": "area", "place": "Hunza",
              "field_label": "Field notes · Hunza"}]
    return {"ids": ["fn-rush", "fn-rainbow", "fn-hunza"], "texts": ["Field notes: Rush Peak", "Field notes: Rainbow",
            "Field notes: Hunza"], "metas": metas, "vectors": np.stack([vec(1, 0), vec(0, 1), vec(0, 0.6, 0.8)])}


def gate():
    store = fake_store()
    near_rainbow = [0.0, 1.0, 0.1, 0.0]      # very close to the Rainbow Bridge chunk
    far = [0.0, 0.0, 0.0, 1.0]               # unrelated to everything
    with patch.object(fn, "_store", lambda: store):
        with patch.object(fn, "cached_vector", lambda q: far):
            got = fn.select("Do I need a permit for Rush Peak?", 2)
            assert [d.metadata["slug"] for d in got] == ["rush-peak"] and got[0].metadata["why"] == "named"
            assert fn.select("Which hotels are in Karimabad?", 2) == [], "area named but meaning is far"
            assert fn.select("Kalash festival dates", 2) == []
        with patch.object(fn, "cached_vector", lambda q: near_rainbow):
            got = fn.select("What else can I see around Passu?", 2)
            assert [d.metadata["slug"] for d in got] == ["rainbow-bridge"] and got[0].metadata["why"] == "area"
            got = fn.select("Things to see in Hunza", 1)
            assert len(got) == 1, "limit respected"
            got = fn.select("a colourful painted bridge", 2)
            assert got and all(d.metadata["why"] == "similar" for d in got), "no names: only a very close match"
        with patch.object(fn, "cached_vector", lambda q: None):  # No cached vector: names only, never an API call.
            assert [d.metadata["slug"] for d in fn.select("Rush Peak permit", 2)] == ["rush-peak"]
            assert fn.select("What else can I see around Passu?", 2) == []


def wrapper():
    guide = [Document(id="p001", page_content="guide one", metadata={"source": "pdf", "page_start": 1, "page_end": 1}),
             Document(id="p002", page_content="guide two", metadata={"source": "pdf", "page_start": 2, "page_end": 2})]
    retriever = RunnableLambda(lambda q: list(guide))
    note = Document(id="fn-x", page_content="Field notes: X", metadata={"source": "field_notes", "slug": "x"})
    with patch.object(fn, "select", lambda q, limit, area_max=None: [note]):
        out = fn.wrap(retriever, limit=2).invoke("q")
        assert [d.id for d in out] == ["p001", "p002", "fn-x"], "guide first and unchanged, notes after"
        with patch.dict(os.environ, {"FIELD_NOTES": "off"}):
            assert [d.id for d in fn.wrap(retriever, limit=2).invoke("q")] == ["p001", "p002"]

    def broken(q, limit, area_max=None):
        raise RuntimeError("store unreadable")
    with patch.object(fn, "select", broken):
        assert [d.id for d in fn.wrap(retriever, limit=2).invoke("q")] == ["p001", "p002"], "failure = guide only"


def planner_slots():
    import planner

    def ranking(prefix):
        return [Document(id=f"{prefix}{i}", page_content="g", metadata={"source": "pdf"}) for i in range(6)]
    notes = [Document(id=f"fn-{i}", page_content="n", metadata={"source": "field_notes"}) for i in range(3)]
    captured = {}

    class Model:
        def with_structured_output(self, *a, **k):
            return RunnableLambda(lambda x: (_ for _ in ()).throw(RuntimeError("stop after retrieval")))

    def run(with_notes):
        rankings = {"q1": ranking("a"), "q2": ranking("b"), "q3": ranking("c")}
        retriever = RunnableLambda(lambda q: rankings[q] + (notes if with_notes else []))
        graph = planner.build_planner(retriever, Model())
        node = graph.nodes["retrieve_trip_evidence"].bound
        return node.invoke({"queries": ["q1", "q2", "q3"]})["documents"]
    plain, extended = run(False), run(True)
    assert [d.id for d in extended[:12]] == [d.id for d in plain] and len(plain) == 12
    assert [d.id for d in extended[12:]] == ["fn-0", "fn-1", "fn-2"], "notes get their own slots"
    captured["ok"] = True


def labels():
    import rag
    import ui_parts
    assert rag.page_label({"field_label": "Field notes · Rush Peak", "source": "field_notes"}) == "Field notes · Rush Peak"
    assert rag.page_label({"page_start": 3, "page_end": 4}) == "PDF pages 3-4"
    order = []
    text = ui_parts.number_citations("Rush Peak is 5,098 m. [PDF pages 20-22; Field notes · Rush Peak]", order)
    assert order == ["PDF pages 20-22", "Field notes · Rush Peak"] and ":gray-badge[2]" in text


def grounding():
    sheet = json.loads((ROOT / "knowledge/field_notes/facts/rush-peak.json").read_text(encoding="utf-8"))
    ok = "Rush Peak is in Nagar. The peak is given as 5,098 m. Summers are ideal."
    assert build.grounding_problems(ok, sheet) == []
    bad = "Rush Peak is 5,300 m. Hire a porter in Karimabad in March."
    problems = build.grounding_problems(bad, sheet)
    assert "number 5300" in problems and "name Karimabad" in problems and "month march" in problems, problems
    assert build.check_passages() == 0, "a committed passage no longer matches its facts"


def chunking():
    from ingest import OVERLAP_CHARS
    paragraphs = [x for i in range(6) for x in ("## Section %d" % i, "Sentence about the trek with some detail. " * 20)]
    paragraphs.append("One very long paragraph without breaks. " * 120)  # Longer than a chunk: must be cut.
    chunks = build.chunk_text("Field notes: Test, Area.", paragraphs)
    assert len(chunks) >= 2 and all(c.startswith("Field notes: Test") for c in chunks)
    assert all(len(c) <= 2800 for c in chunks)
    for a, b in zip(chunks, chunks[1:]):  # Consecutive chunks share text, as guide chunks do.
        tail = a[-OVERLAP_CHARS:].split(" ", 1)[-1][:60]
        assert tail in b, "no overlap between consecutive chunks"


def data_consistency():
    registry = json.loads((ROOT / "knowledge/field_notes/registry.json").read_text(encoding="utf-8"))
    passages = sorted(p.stem for p in (ROOT / "knowledge/field_notes").glob("*.md"))
    assert set(passages) <= set(registry["places"]), "passage without a registry entry"
    for slug, place in registry["places"].items():
        assert place["area"] in registry["areas"], slug
    for aid, area in registry["areas"].items():
        assert area["parent"] is None or area["parent"] in registry["areas"], aid
    chunks = json.loads((ROOT / "data/field_notes/chunks.json").read_text(encoding="utf-8"))
    assert {c["metadata"]["slug"] for c in chunks if c["metadata"]["kind"] != "area"} == set(passages)
    assert all("http" not in c["text"] and "www." not in c["text"] for c in chunks), "no web citations in the app"
    for slug, place in registry["places"].items():  # A confirmed correction heads every chunk of its place.
        if place.get("correction"):
            mine = [c for c in chunks if c["metadata"]["slug"] == slug]
            assert mine and all(c["text"].startswith("Field notes (correction):") for c in mine), slug
    store = fn._store()
    assert store is not None and sorted(store["ids"]) == sorted(c["id"] for c in chunks), "index differs from chunks"


for check in (names, gate, wrapper, planner_slots, labels, grounding, chunking, data_consistency):
    check()
    print(f"ok  {check.__name__}")
print("Field-notes checks passed.")
