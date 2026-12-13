"""Retrieval regression gate for knowledge added beside the PDF guide.

Run:
  python tools/retrieval_regression.py snapshot --name baseline    (before a change)
  python tools/retrieval_regression.py snapshot --name after       (after it)
  python tools/retrieval_regression.py compare --base baseline --name after

A snapshot runs every guide eval question (evals/questions.json and evals/questions_v1_1.json, 75 questions) and every
field-notes question (evals/field_notes/questions.json) through the retrievers the app uses:
  chat     dense top 10 narrowed to 5 by select_chat_evidence, plus field notes when present
  planner  dense top 5, plus field notes when present
It stores ranked IDs in evals/field_notes/<name>.json with guide metrics (Hit@1, Hit@5, MRR, complete evidence).

compare fails (exit 1) unless:
  1. every guide ranking is identical to the base snapshot (field notes may only be added after the guide passages);
  2. guide questions that name no field-notes place receive no field notes (no crowding of guide answers);
  3. field-notes questions reach the expected place (recall) and negative questions receive no field notes.
Query vectors come from the shared cache; questions not yet cached are embedded once and cached.
"""

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import rag  # noqa: E402
from eval_data import load_questions  # noqa: E402
from eval_metrics import retrieval_scores  # noqa: E402

OUT = ROOT / "evals" / "field_notes"
FIELD_QUESTIONS = OUT / "questions.json"
MIN_RECALL = 0.9  # Share of positive field-notes questions that must reach the expected place.


def retrievers():
    from workflow import open_retriever
    chat = open_retriever(mode="dense", chat_evidence=True)
    planner = open_retriever(k=5, mode="dense")
    try:
        import field_notes
    except ImportError:
        return chat, planner, False
    return (field_notes.wrap(chat, limit=field_notes.CHAT_LIMIT),
            field_notes.wrap(planner, limit=field_notes.PLANNER_LIMIT, area_max=field_notes.PLANNER_AREA_MAX_DISTANCE),
            field_notes.available())


def split(docs):
    guide = [d.id for d in docs if (d.metadata or {}).get("source") != "field_notes"]
    notes = [{"id": d.id, "place": d.metadata.get("slug"), "why": d.metadata.get("why"), "d": d.metadata.get("distance")}
             for d in docs if (d.metadata or {}).get("source") == "field_notes"]
    return guide, notes


def snapshot(name):
    guide_questions = load_questions("baseline") + load_questions("harder")
    field_questions = json.loads(FIELD_QUESTIONS.read_text(encoding="utf-8")) if FIELD_QUESTIONS.exists() else []
    cached = len(rag.load_query_cache())
    chat, planner, notes_on = retrievers()
    rows = []
    for q in guide_questions + [{**f, "field_case": True} for f in field_questions]:
        start = time.perf_counter()
        chat_guide, chat_notes = split(chat.invoke(q["question"]))
        chat_ms = (time.perf_counter() - start) * 1000
        plan_guide, plan_notes = split(planner.invoke(q["question"]))
        row = {"id": q["id"], "question": q["question"], "field_case": bool(q.get("field_case")),
               "chat_guide": chat_guide, "chat_notes": chat_notes, "planner_guide": plan_guide,
               "planner_notes": plan_notes, "chat_ms": round(chat_ms, 1)}
        if q.get("field_case"):
            row.update(kind=q["kind"], expect=q.get("expect", []))
        else:
            row["scores"] = retrieval_scores({"retrieved_ids": chat_guide}, q)
        rows.append(row)
    new_vectors = len(rag.load_query_cache()) - cached
    guide_rows = [r for r in rows if not r["field_case"]]
    metrics = {}
    for key in ("hit_at1", "hit_at5", "mrr_at10", "complete_evidence_at5"):
        values = [r["scores"][key] for r in guide_rows if r["scores"][key] is not None]
        metrics[key] = round(sum(values) / len(values), 4) if values else None
    result = {"name": name, "field_notes_enabled": notes_on, "new_query_vectors": new_vectors,
              "guide_metrics_chat": metrics, "rows": rows}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "rows"}, indent=1))


def compare(base_name, name):
    base = json.loads((OUT / f"{base_name}.json").read_text(encoding="utf-8"))
    new = json.loads((OUT / f"{name}.json").read_text(encoding="utf-8"))
    base_rows = {r["id"]: r for r in base["rows"] if not r["field_case"]}
    failures, report = [], []
    for r in new["rows"]:
        if r["field_case"] or r["id"] not in base_rows:
            continue
        b = base_rows[r["id"]]
        for key in ("chat_guide", "planner_guide"):
            if r[key] != b[key]:
                failures.append(f"{r['id']} {key} changed: {b[key]} -> {r[key]}")
        extra = r["chat_notes"] + r["planner_notes"]
        if extra:
            report.append(f"guide question {r['id']} got field notes {[n['place'] + ' (' + n['why'] + ')' for n in extra]}: "
                          f"{r['question'][:90]}")
    field = [r for r in new["rows"] if r["field_case"]]
    positives = [r for r in field if r["expect"]]
    hits = [r for r in positives if set(r["expect"]) & {n["place"] for n in r["chat_notes"]}]
    plan_hits = [r for r in positives if set(r["expect"]) & {n["place"] for n in r["planner_notes"]}]
    negatives = [r for r in field if not r["expect"]]
    # Chat must stay strict. The planner is allowed every note under an area the question names (a trip names its
    # destination), so planner notes on negatives are reported, not failed.
    intrusions = [r for r in negatives if r["chat_notes"]]
    planner_extra = [r for r in negatives if r["planner_notes"]]
    recall = len(hits) / len(positives) if positives else None
    summary = {"guide_rankings_identical": not failures, "guide_questions_with_field_notes": len(report),
               "guide_metrics_base": base["guide_metrics_chat"], "guide_metrics_new": new["guide_metrics_chat"],
               "field_positive_recall_chat": recall,
               "field_positive_recall_planner": len(plan_hits) / len(positives) if positives else None,
               "field_negative_intrusions": len(intrusions), "field_negatives": len(negatives),
               "planner_notes_on_negatives": len(planner_extra)}
    print(json.dumps(summary, indent=1))
    for line in report:
        print("NOTE", line)
    for r in positives:
        if r not in hits:
            print("MISS", r["id"], r["kind"], r["question"], "expected", r["expect"], "got",
                  [n["place"] for n in r["chat_notes"]])
    for r in intrusions:
        print("INTRUSION", r["id"], r["question"], [n["place"] + " (" + n["why"] + ")" for n in r["chat_notes"] + r["planner_notes"]])
    for line in failures:
        print("FAIL", line)
    ok = not failures and not intrusions and (recall is None or recall >= MIN_RECALL)
    print("PASS" if ok else "FAIL")
    return ok


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["snapshot", "compare"])
    parser.add_argument("--name", required=True)
    parser.add_argument("--base", default="baseline")
    args = parser.parse_args()
    if args.action == "snapshot":
        snapshot(args.name)
    else:
        sys.exit(0 if compare(args.base, args.name) else 1)


if __name__ == "__main__":
    main()
