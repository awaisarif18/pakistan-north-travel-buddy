"""Field notes: verified place knowledge kept beside the PDF guide, added after the guide's own passages.

Safety by construction:
- A separate Chroma store (data/field_notes/chroma). The guide index, its rankings and the recommendation
  catalogue are never touched; field notes are appended after the guide passages, never mixed into them.
- A field note is added only when the question names its place (or a close spelling), or names an area above it
  and the note is close in meaning, or (with no names at all) it is a very close semantic match.
- No API calls: the query vector comes from the cache the guide retriever has just filled. Without a cached vector
  only named places are used.
- Any failure returns the guide passages unchanged. FIELD_NOTES=off disables the layer.
"""

from difflib import get_close_matches
from functools import lru_cache
import hashlib
import json
import logging
import os
from pathlib import Path
import re

from langchain_core.documents import Document
from langchain_core.runnables import RunnableLambda

ROOT = Path(__file__).resolve().parent
STORE = ROOT / "data" / "field_notes" / "chroma"
REGISTRY_PATH = ROOT / "knowledge" / "field_notes" / "registry.json"
COLLECTION = "field_notes"
CHAT_LIMIT = 2
PLANNER_LIMIT = 3
# Cosine distances, set on the dev questions in evals/field_notes/questions.json (see docs/FIELD_NOTES.md).
AREA_MAX_DISTANCE = 0.29  # dev: area positives 0.23-0.28; closest unrelated guide questions 0.295-0.31
# The planner names the trip's destination itself, so every note under that area qualifies (ranked by closeness);
# chat keeps the strict area limit above.
PLANNER_AREA_MAX_DISTANCE = 1.0
SIMILAR_MAX_DISTANCE = 0.24  # dev: unnamed positive 0.231; closest unnamed negative 0.30
GENERIC = {"lake", "valley", "meadow", "meadows", "pass", "peak", "glacier", "top", "base", "camp", "fort", "bridge",
           "track", "trek", "rock", "point", "the", "mountain"}
log = logging.getLogger(__name__)


def enabled():
    return os.getenv("FIELD_NOTES", "on").strip().lower() != "off"


@lru_cache(maxsize=1)
def registry():
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _store():
    """All field-notes chunks with their vectors (a few hundred at most), or None when the store is missing."""
    if not (STORE / "chroma.sqlite3").exists():
        return None
    import chromadb
    import numpy as np
    import rag
    collection = chromadb.PersistentClient(path=str(STORE)).get_collection(COLLECTION, embedding_function=None)
    if any(collection.metadata.get(k) != v for k, v in rag.INDEX_CONFIG.items()):
        raise ValueError("Field-notes index settings differ from the guide index.")
    got = collection.get(include=["embeddings", "documents", "metadatas"])
    vectors = np.asarray(got["embeddings"], dtype=float)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    return {"ids": got["ids"], "texts": got["documents"], "metas": got["metadatas"], "vectors": vectors}


def available():
    try:
        return enabled() and _store() is not None
    except Exception:  # noqa: BLE001 - an unreadable store means the layer is off
        return False


def _alias_index():
    reg = registry()
    pairs = [(a, ("place", slug)) for slug, p in reg["places"].items() for a in (p["name"].split(" (")[0], *p["aliases"])]
    pairs += [(a, ("area", aid)) for aid, area in reg["areas"].items() for a in (area["name"], *area["aliases"])]
    return sorted(pairs, key=lambda pair: -len(pair[0]))


@lru_cache(maxsize=1)
def _patterns():
    pairs = _alias_index()
    pattern = re.compile(r"\b(" + "|".join(re.escape(a) for a, _ in pairs) + r")\b", re.IGNORECASE)
    lookup = {a.casefold(): target for a, target in pairs}
    # Close spellings are compared with whole aliases, generic words included: comparing only the distinctive part
    # made "Rainbow Lake" match "Rainbow Bridge" and "depth" match "Death Track".
    spellings = {}
    for alias, (kind, target) in pairs:
        if kind == "place" and len(alias) >= 6:
            spellings.setdefault(alias.casefold(), target)
    return pattern, lookup, spellings


def named(question):
    """Places and areas the question names, by alias or by a close spelling of a place's distinctive name."""
    pattern, lookup, spellings = _patterns()
    places, areas = set(), set()
    text = question or ""
    for match in pattern.finditer(text):
        kind, target = lookup[match.group(1).casefold()]
        (places if kind == "place" else areas).add(target)
        text = text.replace(match.group(1), " ")
    words = re.findall(r"[^\W\d_]+", text.casefold())
    for size in (3, 2, 1):  # "zamalu lake" -> Zamalo Lake; same first letter and 6+ letters, as geo.close_match does.
        for i in range(len(words) - size + 1):
            phrase = " ".join(words[i:i + size])
            if len(phrase) < 6 or words[i] in GENERIC:
                continue
            options = [a for a in spellings if a[:1] == phrase[:1] and abs(len(a) - len(phrase)) <= 3]
            hit = get_close_matches(phrase, options, n=1, cutoff=0.85)
            if hit:
                places.add(spellings[hit[0]])
    return places, areas


def below(area_ids):
    """The areas given and every area under them in the registry tree."""
    reg, found, changed = registry()["areas"], set(area_ids), True
    while changed:
        changed = False
        for aid, area in reg.items():
            if area["parent"] in found and aid not in found:
                found.add(aid)
                changed = True
    return found


def cached_vector(question):
    """The query vector the guide retriever cached for this exact text, or None. Never calls the API."""
    import rag
    key = hashlib.sha256(json.dumps([rag.INDEX_CONFIG, question], sort_keys=True).encode()).hexdigest()
    from contextlib import closing
    with closing(rag._query_cache()) as db:
        row = db.execute("SELECT vector FROM vectors WHERE key = ?", (key,)).fetchone()
    return json.loads(row[0]) if row else None


def select(question, limit, area_max=None):
    """Field-notes documents for a question, best first, with the reason each was chosen."""
    store = _store()
    if store is None or limit < 1:
        return []
    import numpy as np
    places, areas = named(question)
    scope = below(areas)
    vector = cached_vector(question)
    distances = None
    if vector is not None:
        v = np.asarray(vector, dtype=float)
        distances = 1 - store["vectors"] @ (v / np.linalg.norm(v))
    picked = {}
    for i, meta in enumerate(store["metas"]):
        d = float(distances[i]) if distances is not None else None
        if meta["kind"] != "area" and meta["slug"] in places:
            why, rank = "named", 0
        elif meta.get("area_id") in scope and d is not None and d <= (AREA_MAX_DISTANCE if area_max is None else area_max):
            why, rank = "area", 1
        elif d is not None and d <= SIMILAR_MAX_DISTANCE:
            why, rank = "similar", 2
        else:
            continue
        key = meta["slug"]
        if key not in picked or (rank, d or 0) < picked[key][:2]:
            picked[key] = (rank, d or 0, i, why)
    best = sorted(picked.values())[:limit]
    return [Document(id=store["ids"][i], page_content=store["texts"][i],
                     metadata={**store["metas"][i], "why": why, "distance": round(d, 4)})
            for _, d, i, why in best]


def wrap(retriever, *, limit, area_max=None):
    """The guide retriever unchanged, followed by up to `limit` field notes."""
    def invoke(query):
        documents = retriever.invoke(query)
        if not enabled():
            return documents
        try:
            seen = {d.id for d in documents}
            return documents + [d for d in select(query, limit, area_max) if d.id not in seen]
        except Exception:  # noqa: BLE001 - field notes must never break guide answers
            log.warning("Field notes skipped after an error.", exc_info=True)
            return documents
    return RunnableLambda(invoke)
