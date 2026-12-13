"""Turn verified research into field-notes passages, chunks and a separate vector index.

Steps (run in order; each reads the previous step's files):
  facts   data/research/*/verification.json -> knowledge/field_notes/facts/<slug>.json
          Only facts whose quote was found on its page (verified/close) are kept. No URLs or site names.
  write   facts -> knowledge/field_notes/<slug>.md, drafted by the app's chat model, then grounded:
          every number and capitalised word in the passage must appear in the place's facts or the registry.
          A passage that fails is not written (the reason is printed). Existing passages are kept unless --force.
  chunks  knowledge/field_notes/*.md -> data/field_notes/chunks.json
          Same size and overlap rules as ingest.py; area chunks repeat each member's lead paragraph, so an area
          and its places share text.
  embed   data/field_notes/chunks.json -> data/field_notes/chroma (collection "field_notes"; same embedding model,
          prefix and dimensions as the guide index; the guide index is never opened for writing).

Review knowledge/field_notes/*.md before committing; the PR diff is the approval step.
"""

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

KNOW = ROOT / "knowledge" / "field_notes"
FACTS = KNOW / "facts"
DATA = ROOT / "data" / "field_notes"
REGISTRY = json.loads((KNOW / "registry.json").read_text(encoding="utf-8"))
CHECKED = {"verified", "close"}
FIELD_TITLES = {"access": "Getting there", "distance_time": "Distance and time", "road_vehicle": "Road and vehicle",
                "season": "Season", "elevation": "Elevation", "trek_duration": "Walking time",
                "difficulty": "Difficulty", "accommodation": "Where to stay", "cost": "Prices",
                "fuel_supplies": "Fuel and supplies", "permits": "Permits and checkpoints", "safety": "Safety",
                "highlights": "Highlights", "guide_operator": "Guides and porters", "connectivity": "Phone signal"}
# Words that may be capitalised in prose without being a fact (sentence starts, months handled as facts).
COMMON = set("""a an and as at be but by can for from has have here how if in into is it its many may most no not of on
one or so some the their there these this those to two up very was we what when where which while with you your
about after along also around before both during each every few first from further high however just last less like
little low more much near next only other over past same short since still such than then through under until upon
via well whole within without visitors travellers travelers walkers hikers trekkers note notes field expect allow
plan bring check carry take go getting there distance time road vehicle season elevation walking difficulty where stay
prices fuel supplies permits checkpoints safety highlights guides porters phone signal reports report locally
pakistan""".split())
MONTHS = "january february march april may june july august september october november december".split()


# ---------- facts ----------
def area_chain(area_id):
    chain = []
    while area_id:
        chain.append(REGISTRY["areas"][area_id])
        area_id = REGISTRY["areas"][area_id]["parent"]
    return chain


def slug_for(place_name):
    for slug, p in REGISTRY["places"].items():
        names = {p["name"].lower(), p["name"].split(" (")[0].lower(), *(a.lower() for a in p["aliases"])}
        if place_name.lower() in names or place_name.split(" (")[0].lower() in names:
            return slug
    return None


def build_facts():
    FACTS.mkdir(parents=True, exist_ok=True)
    written = 0
    for path in sorted((ROOT / "data" / "research").glob("*/verification.json")):
        for r in json.loads(path.read_text(encoding="utf-8")):
            slug = slug_for(r["place"])
            if not slug or r.get("status") != "identified":
                print(f"skip {r['place']}: {'not in registry' if not slug else r.get('status')}")
                continue
            entry = REGISTRY["places"][slug]
            fields = {}
            for field, info in r["fields"].items():
                facts = [{"value": f["value"], "quote": f["quote"], "source_type": f.get("source_type", ""),
                          "published": f.get("published", "unknown"),
                          "year": (f.get("published") or "unknown")[:4]}
                         for f in info["facts"] if f["check"] in CHECKED]
                if facts:
                    fields[field] = {"trust": info["trust"], "facts": facts}
            relations = [{"type": x["type"], "target": x["target"], "detail": x.get("detail", ""), "quote": x["quote"]}
                         for x in r["relations"] if x["check"] in CHECKED]
            conflicts = [c for c in r.get("conflicts", []) if c.get("field") in fields]
            sheet = {"slug": slug, "place": entry["name"], "kind": entry["kind"], "aliases": entry["aliases"],
                     "areas": [a["name"] for a in area_chain(entry["area"])],
                     "region": REGISTRY["areas"][entry["area"]]["region"], "fields": fields,
                     "relations": relations, "conflicts": conflicts}
            (FACTS / f"{slug}.json").write_text(json.dumps(sheet, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            written += 1
    print(f"fact sheets written: {written}")


# ---------- write ----------
WRITER = """You write one entry for the field notes of a northern-Pakistan travel guide. The entry will be read by a
travel assistant that answers questions only from the guide, so it must be accurate and self-contained.

Use ONLY the facts in the JSON below. Each fact has a value and the exact sentence it came from (quote).
- Do not add anything that is not in the facts: no general advice (water, clothing, fitness), no history, no
  descriptions, no distances, heights, prices, months or names that are not given.
- Trust labels: "single" = one source, write "about"; "traveller" = travellers' reports, write "travellers report";
  "stale" = older source, give the fact's own "year" ("as of <year>"); never use a year that is not in the facts. Where facts disagree (see conflicts or different values),
  give both values or the range; never pick one silently.
- Prices: give the amount with its year if known and say to check locally.
- Never mention websites, blogs, videos, operators or authors by name, and never write URLs.
- "lead": one sentence saying what the place is and where it is (area, district or valley), using the facts.
- "sections": short factual paragraphs, each with one heading from: Getting there, When to go, The walk or visit,
  Stay and supplies, Prices, Permits and safety, What you see, Nearby. Skip a heading when there are no facts for it.
  "Nearby" uses the relations (near, on_route, visible_from, trek_stop, road_head, reached_via).
- Plain English, short sentences, 150 to 350 words in total.

FACTS:
{facts}"""
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["lead", "sections"],
          "properties": {"lead": {"type": "string"},
                         "sections": {"type": "array", "items": {
                             "type": "object", "additionalProperties": False, "required": ["heading", "text"],
                             "properties": {"heading": {"type": "string"}, "text": {"type": "string"}}}}}}


def allowed_words(sheet):
    text = json.dumps(sheet, ensure_ascii=False)
    for area in REGISTRY["areas"].values():
        text += " " + area["name"] + " " + area["region"]
    return text


def norm_num(text):
    return re.sub(r"(?<=\d),(?=\d{3})", "", text)


def grounding_problems(passage, sheet):
    """Numbers and capitalised words in the passage that the facts do not contain."""
    source = allowed_words(sheet)
    source_norm = norm_num(source).casefold()
    source_words = set(re.findall(r"[^\W\d_]+", source.casefold()))
    problems = []
    for number in sorted(set(re.findall(r"\d+(?:\.\d+)?", norm_num(passage)))):  # noqa: E501
        if not re.search(rf"(?<![\d.]){re.escape(number)}(?![\d])", source_norm):
            problems.append(f"number {number}")
    prose = "\n".join(line for line in passage.splitlines() if not line.startswith("#"))  # Headings are fixed.
    # Capitalised words that do not start a sentence are names; sentence starts are mostly ordinary words.
    names = re.findall(r"(?<![.!?:\n]\s)(?<![.!?:\n])(?<=\s)([A-Z][\w’'-]*)", prose)
    for word in sorted(set(names)):
        parts = [w for w in re.findall(r"[^\W\d_]+", word.casefold()) if w not in COMMON
                 and not (w in MONTHS and w[:3] in source_words)]  # "October" is backed by "Oct 2024".
        if any(w not in source_words for w in parts):
            problems.append(f"name {word}")
    for month in MONTHS:
        if re.search(rf"\b{month}\b", passage, re.IGNORECASE) and month not in source.casefold() \
                and month[:3] not in source_words:
            problems.append(f"month {month}")
    return problems


def render(sheet, payload):
    area = sheet["areas"][0]
    head = {"place": sheet["place"], "slug": sheet["slug"], "kind": sheet["kind"], "area": area,
            "areas": sheet["areas"], "region": sheet["region"], "aliases": sheet["aliases"]}
    lines = ["---", json.dumps(head, ensure_ascii=False), "---", f"# {sheet['place']}", "", payload["lead"].strip(), ""]
    for section in payload["sections"]:
        if section["text"].strip():
            lines += [f"## {section['heading'].strip()}", "", section["text"].strip(), ""]
    return "\n".join(lines)


def write_passages(force=False, only=None):
    from gemini_protection import completed_payload, invoke_chat
    from workflow import chat_model
    from langchain_core.prompts import ChatPromptTemplate
    chain = (ChatPromptTemplate.from_messages([("human", "{prompt}")])
             | chat_model().with_structured_output(SCHEMA, method="json_schema", include_raw=True))
    for path in sorted(FACTS.glob("*.json")):
        sheet = json.loads(path.read_text(encoding="utf-8"))
        out = KNOW / f"{sheet['slug']}.md"
        if (only and sheet["slug"] not in only) or (out.exists() and not force):
            continue
        facts = {k: sheet[k] for k in ("place", "kind", "areas", "region", "fields", "relations", "conflicts")}
        payload = completed_payload(invoke_chat(chain, {"prompt": WRITER.format(facts=json.dumps(facts, ensure_ascii=False))}))
        passage = render(sheet, payload)
        body = passage.split("---", 2)[2]
        problems = grounding_problems(body, sheet)
        if problems:
            print(f"REJECTED {sheet['slug']}: {', '.join(problems)}")
            (DATA / "rejected").mkdir(parents=True, exist_ok=True)
            (DATA / "rejected" / f"{sheet['slug']}.md").write_text(passage, encoding="utf-8")
        else:
            out.write_text(passage, encoding="utf-8")
            print(f"written {out.name} ({len(body.split())} words)")
        time.sleep(5)


def check_passages(folder=KNOW):
    """Re-run the grounding check on the passages as they are now (after hand edits)."""
    bad = 0
    for out in sorted(Path(folder).glob("*.md")):
        sheet = json.loads((FACTS / f"{out.stem}.json").read_text(encoding="utf-8"))
        problems = grounding_problems(out.read_text(encoding="utf-8").split("---", 2)[2], sheet)
        print(f"{out.stem}: {'ok' if not problems else ', '.join(problems)}")
        bad += bool(problems)
    return bad


# ---------- chunks ----------
def read_passage(path):
    _, head, body = path.read_text(encoding="utf-8").split("---", 2)
    meta = json.loads(head)
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", body) if p.strip()]
    return meta, paragraphs


def chunk_text(header, paragraphs):
    """ingest.py rules: 1,600-2,800 characters, 320-character overlap; every chunk starts with the place header."""
    from ingest import MAX_CHARS, MIN_CHARS, OVERLAP_CHARS
    budget = MAX_CHARS - len(header) - 2
    units, pending = [], []  # A heading joins the paragraph after it, so a chunk never ends on a heading.
    for p in paragraphs:
        if p.startswith("#"):
            pending.append(p)
            continue
        unit = "\n\n".join(pending + [p])
        pending = []
        piece = budget - OVERLAP_CHARS - 2  # Cut oversized units at a space, leaving room for the overlap.
        while len(unit) > piece:
            cut = unit.rfind(" ", 0, piece)
            units.append(unit[:cut if cut > 0 else piece])
            unit = unit[cut if cut > 0 else piece:].lstrip()
        units.append(unit)
    if pending:
        units.append("\n\n".join(pending))
    chunks, current = [], []
    for unit in units:
        size = sum(len(u) + 2 for u in current)
        if current and size + len(unit) > budget and size >= MIN_CHARS // 2:
            chunks.append(current)
            tail = current[-1][-OVERLAP_CHARS:].split(" ", 1)[-1]
            current = [tail] if len(tail) + len(unit) < budget else []
        current.append(unit)
    if current:
        chunks.append(current)
    return [header + "\n\n" + "\n\n".join(c) for c in chunks]


def build_chunks():
    passages = [read_passage(p) for p in sorted(KNOW.glob("*.md"))]
    chunks = []
    for meta, paragraphs in passages:
        title = paragraphs[0].lstrip("# ").strip()
        header = f"Field notes: {title}, {meta['area']} ({', '.join(meta['areas'][1:]) or meta['region'].split(' ', 1)[1]})."
        correction = REGISTRY["places"][meta["slug"]].get("correction")
        if correction:  # Owner-confirmed fix to the PDF: stated first, in every chunk of the place.
            header = header.replace("Field notes:", "Field notes (correction):", 1) + f" Correction to the guide: {correction}"
        for n, text in enumerate(chunk_text(header, paragraphs[1:]), 1):
            chunks.append(make_chunk(text, place=meta["place"], slug=meta["slug"], area=meta["area"],
                                     area_id=REGISTRY["places"][meta["slug"]]["area"], region=meta["region"],
                                     kind=meta["kind"], n=n))
    # Area chunks: each area with two or more places below it repeats their lead paragraphs (shared text).
    member_sets = {a: {m["slug"] for m, _ in passages if area["name"] in m["areas"]} for a, area in REGISTRY["areas"].items()}
    for area_id, area in REGISTRY["areas"].items():
        members = [(m, p) for m, p in passages if area["name"] in m["areas"]]
        children = [a for a, x in REGISTRY["areas"].items() if x["parent"] == area_id]
        if len(members) < 2 or any(member_sets[c] == member_sets[area_id] for c in children):
            continue  # A sub-area with the same places already has this chunk.
        names = ", ".join(m["place"] for m, _ in members)
        text = (f"Field notes: {area['name']} ({area['region'].split(' ', 1)[1]}). Places described in the field "
                f"notes for this area: {names}.\n\n" + "\n\n".join(f"{m['place']}: {p[1]}" for m, p in members))
        chunks.append(make_chunk(text, place=area["name"], slug=f"area-{area_id}", area=area["name"], area_id=area_id,
                                 region=area["region"], kind="area", n=1))
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    sizes = [len(c["text"]) for c in chunks]
    print(f"chunks: {len(chunks)} ({sum(c['metadata']['kind'] == 'area' for c in chunks)} area); "
          f"characters {min(sizes)}-{max(sizes)}")


def make_chunk(text, *, place, slug, area, area_id, region, kind, n):
    digest = hashlib.sha256(f"field_notes:{slug}:{n}:{text}".encode()).hexdigest()[:12]
    return {"id": f"fn-{slug}-{n}-{digest}", "text": text,
            "metadata": {"source": "field_notes", "place": place, "slug": slug, "area": area, "area_id": area_id,
                         "region": region,
                         "kind": kind, "field_label": f"Field notes · {place}"}}


# ---------- embed ----------
def embed_chunks():
    import chromadb
    import rag
    chunks = json.loads((DATA / "chunks.json").read_text(encoding="utf-8"))
    db = chromadb.PersistentClient(path=str(DATA / "chroma"))
    collection = db.get_or_create_collection("field_notes", embedding_function=None, metadata=rag.INDEX_CONFIG,
                                              configuration={"hnsw": {"space": "cosine"}})
    if any(collection.metadata.get(k) != v for k, v in rag.INDEX_CONFIG.items()):
        raise SystemExit("Field-notes index settings differ from the guide index; rebuild it from scratch.")
    ids = {c["id"] for c in chunks}
    stale = [i for i in collection.get()["ids"] if i not in ids]
    if stale:
        collection.delete(ids=stale)  # Our own derived store: replaced passages are re-embedded.
    have = set(collection.get()["ids"])
    pending = [c for c in chunks if c["id"] not in have]
    print(f"removed {len(stale)}, reused {len(have)}, embedding {len(pending)}")
    if pending:
        with rag.gemini_client() as client:
            for c in pending:
                vector = rag.embed(client, c["text"], document=True)
                collection.add(ids=[c["id"]], embeddings=[vector], documents=[c["text"]], metadatas=[c["metadata"]])
                time.sleep(1)
    print(f"field-notes index: {collection.count()} chunks at {DATA / 'chroma'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["facts", "write", "check", "chunks", "embed"])
    parser.add_argument("--force", action="store_true", help="write: redraft passages that already exist")
    parser.add_argument("--only", nargs="*", help="write: only these slugs")
    parser.add_argument("--folder", help="check: folder of passages (default knowledge/field_notes)")
    args = parser.parse_args()
    if args.step == "facts":
        build_facts()
    elif args.step == "write":
        write_passages(args.force, set(args.only or []))
    elif args.step == "check":
        sys.exit(1 if check_passages(args.folder or KNOW) else 0)
    elif args.step == "chunks":
        build_chunks()
    else:
        embed_chunks()


if __name__ == "__main__":
    main()
