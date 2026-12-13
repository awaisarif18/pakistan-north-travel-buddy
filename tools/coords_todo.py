"""Write docs/COORDINATES_TODO.md: what still needs a point, what needs a second look, one-source points.

Run after tools/place_coords.py.
"""

import csv
import glob
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DONE_WAYPOINTS = {"nanga parbat base camp", "manda gucha", "dhor bridge / dhor camp site", "manshi top", "chukail banda",
                  "sharan", "siri / paye"}  # Covered by owner points under another name.
NOTES = {"Buskochi Top": "terrain 2,471 m here looks like the valley floor; trailhead? send the top if you have it"}


def main():
    results = json.loads((ROOT / "data/coords/place_coords.json").read_text(encoding="utf-8"))
    owner = json.loads((ROOT / "data/coords/owner_points.json").read_text(encoding="utf-8"))
    owner_list = {r["place"] for r in csv.DictReader(open(ROOT / "docs/coverage_audit.csv", encoding="utf-8"))
                  if r["owner_list"] == "yes"}
    places = [r for r in results if r["kind"] not in ("waypoint", "extra")]
    covered = {p["place"].lower() for p in owner["places"]} | {w["name"].lower() for w in owner["waypoints"]}
    covered |= {r["place"].lower() for r in places if r["status"] != "missing"}
    missing = [r for r in places if r["status"] == "missing"]
    check = [r for r in places if r["status"] in ("owner_check", "conflict", "outside")]
    single = [r for r in places if r["status"] == "single" and (r["point"] or {}).get("source") != "reviewed"]
    waypoints = []
    for f in sorted(glob.glob(str(ROOT / "data/research/pilot/*.json")) + glob.glob(str(ROOT / "data/research/batch2/*.json"))):
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        if not isinstance(d, dict) or "place" not in d:
            continue
        trek = "Fairy Meadows trek" if "Fairy" in d["place"] else d["place"].split(" (")[0].split(" with ")[0]
        for w in d.get("waypoints") or []:
            n = w["name"].split(" (")[0]
            if w.get("lat") is None and n.lower() not in DONE_WAYPOINTS and n.lower() not in covered:
                waypoints.append((trek, n))

    def region(r):
        return r["region"].split(" ", 1)[1]

    lines = ["Location : Link or Coordinates", "", "## A. Still no coordinates", ""]
    for group, rows in (("Your list", [r for r in missing if r["place"] in owner_list]),
                        ("Other guide places", [r for r in missing if r["place"] not in owner_list])):
        lines.append(f"### {group}")
        current = None
        for r in sorted(rows, key=lambda r: (r["region"], r["place"])):
            if region(r) != current:
                current = region(r)
                lines.append(f"[{current}]")
            lines.append(f"{r['place']} : ")
        lines.append("")
    lines += ["## B. Please check (your point or our sources look off)", ""]
    for r in sorted(check, key=lambda r: r["place"]):
        p = r["point"] or {}
        lines.append(f"{r['place']} : {p.get('lat')}, {p.get('lon')}   <- {r['why']}")
    for r in places:
        if r["place"] in NOTES and r["status"] not in ("owner_check",):
            p = r["point"] or {}
            lines.append(f"{r['place']} : {p.get('lat')}, {p.get('lon')}   <- {NOTES[r['place']]}")
    lines += ["", "## C. Trek points still without coordinates", ""]
    current = None
    for trek, n in waypoints:
        if trek != current:
            current = trek
            lines.append(f"[{trek}]")
        lines.append(f"{n} : ")
    lines += ["", "## D. One source only (optional: replace only if wrong)", ""]
    current = None
    for r in sorted(single, key=lambda r: (r["region"], r["place"])):
        if region(r) != current:
            current = region(r)
            lines.append(f"[{current}]")
        lines.append(f"{r['place']} : {r['point']['lat']}, {r['point']['lon']}")
    (ROOT / "docs/COORDINATES_TODO.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"missing {len(missing)}, check {len(check)}, trek points {len(waypoints)}, single {len(single)}")


if __name__ == "__main__":
    main()
