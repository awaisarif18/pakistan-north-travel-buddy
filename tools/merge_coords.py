"""Add checked coordinates to places.json (map pins and routing).

Run after tools/place_coords.py:  python tools/merge_coords.py
- Adds places whose status is "owner" (the project owner's point, no check against it) or "verified" (two sources
  agree, or one source and the terrain height matches). Single-source and questioned points are left out.
- Replaces an existing point only where the owner's point was accepted over it (e.g. Kund Bangla).
- New entries get no extra aliases, so broad words cannot start matching a pin; names leave the no_lookup list.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

KINDS = (("lake", "lake"), ("jheel", "lake"), ("pass", "pass"), (" la", "pass"), (" an", "pass"), ("peak", "peak"),
         ("top", "peak"), ("sar", "peak"), ("glacier", "glacier"), ("meadow", "meadow"), ("banda", "meadow"),
         ("base camp", "camp"), ("fort", "sight"), ("waterfall", "sight"), ("bridge", "sight"), ("point", "sight"),
         ("valley", "valley"))


NOT_ALIASES = {"Haveli", "Lalazar Park, Nathiagali"}  # Districts or descriptions, not names of the place.
HOLD = {"Buskochi Top"}
# Road heads from the research or guide, only where the head is a known gazetteer place (routes stop there and the
# trail is drawn beyond); and guide heights where the terrain model reads a summit low.
ROAD_HEADS = {"Rush Peak": "Hopar", "Concordia and K2 Base Camp": "Askole", "Broad Peak": "Askole", "Gondogoro La": "Hushe", "Thagas Track": "Khaplu", "Mushkpuri": "Dunga Gali", "Dagri Bangla": "Nathia Gali", "Turgil Meadows": "Naltar", "Sheesha Lake": "Naltar", "Chamra Peak": "Naran", "Tiger Peak": "Naran", "Beshai Meadow": "Kalam", "Andrab Lake": "Kalam"}
ELEVATIONS = {"Rush Peak": 5098}
# Other spellings used in the guide or the owner's list (they leave no_lookup and reach the same pin).
SPELLINGS = {"Hiran Bhaag Meadows": ["Hareen Bhaag Meadows", "Hiraan Bhaag Meadows"], "Palogha": ["Paloga"],
             "Gujjar Sar Pass": ["Gujjar Sar"], "Neel Fairy Lake": ["Neel Fairy Meadows"], "Siran Valley": ["Siran"],
             "Zani Pass": ["Zain Pass"]}  # Waiting for the owner: the point's terrain (2,471 m) looks like the trailhead, not the top.


def kind(name, audit_kind):
    low = " " + name.lower()
    for word, k in KINDS:
        if word in low:
            return k
    return {"town": "town", "valley": "valley", "sight": "sight"}.get(audit_kind, "place")


def main():
    path = ROOT / "places.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    places = dict(data["places"]) if isinstance(data["places"], list) else data["places"]
    as_list = isinstance(data["places"], list)
    results = json.loads((ROOT / "data/coords/place_coords.json").read_text(encoding="utf-8"))
    sys.path.insert(0, str(ROOT))
    import geo  # Curated gazetteer entries (geo.PLACES minus places.json) always win; never duplicate them.
    curated = {n for n in geo.PLACES if n not in places}
    curated_names = {n.lower() for n in curated} | {a.lower() for n in curated for a in geo.PLACES[n][2]}
    added, replaced, skipped = [], [], []
    for r in results:
        if r["kind"] in ("waypoint", "extra") or r["status"] not in ("owner", "verified") or not r["point"]:
            continue
        p = r["point"]
        name, extra = r["place"], []
        if r["place"].endswith(")") and " (" in r["place"]:  # "Ladai Peak (Ladi Peak)": key + alias
            name, inner = r["place"][:-1].split(" (", 1)
            extra = [] if inner in NOT_ALIASES else [inner]
        if r["place"] in HOLD:
            continue
        if name.lower() in curated_names or r["place"].lower() in curated_names:
            skipped.append(r["place"])
            continue
        existing = places.get(r["place"]) or places.get(name)
        elevation = ELEVATIONS.get(name) or r.get("stated_elevation") or (round(p["dem"]) if p.get("dem") is not None else None)
        try:
            elevation = round(float(str(elevation).replace(",", ""))) if elevation is not None else None
        except ValueError:
            elevation = None
        entry = {"lat": round(p["lat"], 5), "lon": round(p["lon"], 5), "elevation": elevation,
                 "kind": kind(r["place"], r["kind"]), "aliases": extra + SPELLINGS.get(name, []),
                 "road_head": ROAD_HEADS.get(name), "pages": [],
                 "source": {"owner": "owner (Google Maps)", "reviewed": "places.json"}.get(p["source"], p["source"])
                 + f"; {r['why']}"}
        if existing:
            if p["source"] == "owner" and (abs(existing["lat"] - p["lat"]) > 0.01 or abs(existing["lon"] - p["lon"]) > 0.01):
                existing.update(lat=entry["lat"], lon=entry["lon"], source=entry["source"])
                if entry["elevation"]:
                    existing["elevation"] = entry["elevation"]
                replaced.append(r["place"])
            continue
        places[name] = entry
        added.append(r["place"])
    # Field-notes names (knowledge/field_notes/registry.json) reach the same pins: "Thagas death track", "Sarfa Lam".
    registry = json.loads((ROOT / "knowledge/field_notes/registry.json").read_text(encoding="utf-8"))
    taken = curated_names | {n.lower() for n in places} | {a.lower() for e in places.values() for a in e.get("aliases", [])}
    for entry_name in registry["places"].values():
        key = next((k for k in (entry_name["name"], entry_name["name"].split(" (")[0]) if k in places), None)
        if key:
            new = [a for a in entry_name["aliases"] if a.lower() not in taken]
            places[key]["aliases"] = places[key].get("aliases", []) + new
            taken |= {a.lower() for a in new}
    placed = set(places) | {n.split(" (")[0] for n in places} | {a for e in places.values() for a in e.get("aliases", [])}
    data["no_lookup"] = [n for n in data.get("no_lookup", []) if n not in placed and n.split(" (")[0] not in placed]
    data["places"] = list(places.items()) if as_list else places
    data["note"] = (data.get("note", "") + " Owner and two-source points added by tools/merge_coords.py.").strip() \
        if "merge_coords" not in data.get("note", "") else data["note"]
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"added {len(added)}, replaced {len(replaced)} ({', '.join(replaced)}); total {len(places)}; "
          f"no_lookup {len(data['no_lookup'])}")
    print("added:", ", ".join(added))
    print("already curated in geo.py (skipped):", ", ".join(skipped))


if __name__ == "__main__":
    main()
