"""Find and check map coordinates for every audited place (and researched waypoints).

Run:  python tools/place_coords.py            -> data/coords/place_coords.json and docs/PLACE_COORDINATES.md
      python tools/place_coords.py --research data/research/batch2   (also check researched points and waypoints)

Sources per place (each kept separately):
  reviewed   places.json (hand-checked points from v1.5.1)
  wikipedia  English Wikipedia article coordinates (search "<name> Pakistan", title must share the place's name)
  geoapify   Geoapify geocode limited to the place's region box (OpenStreetMap-based)
  research   coordinates a research agent quoted from a page
Checks:
  agree      two sources from different origins within 2.5 km (5 km for valleys and towns)
  elevation  the terrain height at the point (Open-Meteo, Copernicus DEM) is within 250 m of the stated elevation
  region     the point lies in the region's box
Status: verified (two sources agree, or one source and the elevation matches), single (one source in the region,
nothing to cross-check), conflict (sources disagree), outside (only points outside the region), missing.
Only verified points should become map pins without a look; single and conflict are listed for review.
"""

import argparse
import json
import math
import re
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))

import coverage_audit as ca  # noqa: E402
from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")  # GEOAPIFY_API_KEY

OUT = ROOT / "data" / "coords"
CACHE_ONLY = "--cache-only" in sys.argv  # Use saved Wikipedia lookups only (no new requests).
UA = {"User-Agent": "travel-guide-coordinate-check/1.0 (python-requests)"}
BOXES = {  # lat_min, lat_max, lon_min, lon_max; generous on purpose (a check against gross errors only)
    "1": (35.8, 37.2, 72.8, 76.0), "2": (34.5, 36.4, 74.6, 77.6), "3": (34.6, 35.8, 74.1, 75.5),
    "4": (34.5, 36.7, 72.3, 75.1), "5": (33.2, 35.4, 73.1, 75.1), "6": (34.3, 36.0, 71.5, 73.1),
    "7": (35.1, 37.1, 71.1, 73.8), "8": (33.7, 34.4, 73.0, 73.7), "9": (34.3, 35.1, 72.7, 73.5),
    "0": (33.3, 37.2, 71.0, 77.7),
}
GENERIC = {"lake", "valley", "meadow", "meadows", "pass", "peak", "glacier", "top", "base", "camp", "fort", "waterfall",
           "the", "and", "village", "trek", "basecamp", "banda", "national", "park", "river", "district"}


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


TYPES = {"lake", "peak", "pass", "glacier", "fort", "waterfall", "meadow", "meadows", "valley", "top", "camp", "river", "hill"}


def type_words(name):
    words = set(re.findall(r"[a-z]+", name.lower())) & TYPES
    return {"meadow" if w == "meadows" else w for w in words}


def same_type(a, b):
    """A name that states a type keeps it: "Rush Peak" must not take "Rush Lake" or plain "Rakaposhi" (the summit),
    and "Tiger Peak" must not take "Battle of Tiger Hill". A valley may match a plain place name."""
    ta, tb = type_words(a) - {"valley"}, type_words(b)
    return not ta or bool(ta & tb)


def core_words(name):
    return {w for w in re.findall(r"[a-z]+", name.lower()) if w not in GENERIC and len(w) > 2}


def inside(point, region):
    box = BOXES.get(region[:1], BOXES["0"])
    return box[0] <= point[0] <= box[1] and box[2] <= point[1] <= box[3]


def wikipedia(name):
    cache_path = OUT / "wikipedia_cache.json"
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    if name in cache:
        return cache[name]
    if CACHE_ONLY:
        return None
    try:
        found = _wikipedia(name)
    except RuntimeError:
        return None  # Lookup failed (rate limit, network): not cached, so the next run tries again.
    OUT.mkdir(parents=True, exist_ok=True)
    cache[name] = found
    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    return found


def _wikipedia(name):
    params = {"action": "query", "generator": "search", "gsrsearch": f"{name} Pakistan", "gsrlimit": 3,
              "prop": "coordinates", "format": "json"}
    for attempt in range(4):  # Wikipedia throttles bursts with 429; back off and retry.
        try:
            r = requests.get("https://en.wikipedia.org/w/api.php", params=params, headers=UA, timeout=20)
            time.sleep(1.5)
            if r.status_code == 200:
                pages = sorted((r.json().get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 9))
                break
        except (requests.RequestException, ValueError):
            pass
        time.sleep(10 * (attempt + 1))
    else:
        raise RuntimeError("Wikipedia lookup failed")
    want = core_words(name)
    for page in pages:
        coords = page.get("coordinates")
        if coords and want and want <= core_words(page["title"]) and same_type(name, page["title"]):
            return {"lat": coords[0]["lat"], "lon": coords[0]["lon"], "source": "wikipedia",
                    "ref": "https://en.wikipedia.org/wiki/" + page["title"].replace(" ", "_")}
    return None


def geoapify(name, region):
    import live_data
    box = BOXES.get(region[:1], BOXES["0"])
    data = live_data.fetch("https://api.geoapify.com/v1/geocode/search",
                           {"text": f"{name}, Pakistan", "filter": f"rect:{box[2]},{box[0]},{box[3]},{box[1]}",
                            "limit": 3, "format": "json"}, ttl=30 * live_data.DAY, credits=1, keyed=True)
    want = core_words(name)
    for best in (data or {}).get("results", []):
        label = " ".join(str(best.get(k, "")) for k in ("name", "formatted", "address_line1"))
        roads = {"road", "track", "street", "highway"} - set(name.lower().split())  # "Fairy Meadows jeep track"
        if roads & set(re.findall(r"[a-z]+", label.lower())):
            continue
        if best.get("rank", {}).get("confidence", 0) >= 0.5 and want <= core_words(label) and same_type(name, label):
            return {"lat": float(best["lat"]), "lon": float(best["lon"]), "source": "geoapify",
                    "ref": best.get("formatted", "")}
    return None


def elevations(points):
    """Terrain height for many points, 100 per request (Open-Meteo elevation API, keyless)."""
    import live_data
    heights = []
    for i in range(0, len(points), 100):
        part = points[i:i + 100]
        data = live_data.fetch("https://api.open-meteo.com/v1/elevation",
                               {"latitude": ",".join(f"{p[0]:.5f}" for p in part),
                                "longitude": ",".join(f"{p[1]:.5f}" for p in part)}, ttl=365 * live_data.DAY)
        got = (data or {}).get("elevation") or [None] * len(part)
        heights += got
    return heights


def judge(kind, region, candidates, stated_elevation, name=""):
    """Pick the point and status from the candidate sources."""
    limit = 5.0 if kind in ("valley", "town") else 2.5
    # The 90 m terrain grid smooths summits and saddles down by a few hundred metres.
    tolerance = 450 if type_words(name) & {"peak", "pass", "top"} or kind == "waypoint" else 250
    inside_c = [c for c in candidates if inside((c["lat"], c["lon"]), region)]
    if not candidates:
        return None, "missing", ""
    if not inside_c:
        return candidates[0], "outside", "every source is outside the region box"
    pairs = [(a, b) for i, a in enumerate(inside_c) for b in inside_c[i + 1:] if a["source"] != b["source"]]
    agreeing = [(a, b) for a, b in pairs if km((a["lat"], a["lon"]), (b["lat"], b["lon"])) <= limit]
    order = {"owner": -1, "reviewed": 0, "research": 1, "wikipedia": 2, "geoapify": 3}
    own = next((c for c in candidates if c["source"] == "owner"), None)
    if own:  # The owner's point is used; the other sources only raise flags for a second look.
        flags = []
        if own not in inside_c:
            flags.append("outside the region box")
        far = [c for c in candidates if c is not own and km((own["lat"], own["lon"]), (c["lat"], c["lon"])) > limit]
        if far:
            flags.append("; ".join(f"{c['source']} point {km((own['lat'], own['lon']), (c['lat'], c['lon'])):.1f} km away"
                                   for c in far))
        if stated_elevation and own.get("dem") is not None and abs(own["dem"] - stated_elevation) > tolerance:
            flags.append(f"terrain {own['dem']:.0f} m vs stated {stated_elevation:.0f} m")
        near = [c["source"] for c in candidates if c is not own and c not in far]
        why = ("agrees with " + ", ".join(near)) if near else "owner point"
        if flags and own.get("accepted"):  # Looked at and kept: record why instead of asking again.
            return own, "owner", "accepted: " + own["accepted"]
        return own, ("owner_check" if flags else "owner"), "; ".join(flags) or why
    if agreeing:
        best = min((x for pair in agreeing for x in pair), key=lambda c: order[c["source"]])
        return best, "verified", f"{agreeing[0][0]['source']} and {agreeing[0][1]['source']} agree"
    if stated_elevation:
        matched = [c for c in inside_c if c.get("dem") is not None and abs(c["dem"] - stated_elevation) <= tolerance]
        if matched:
            best = min(matched, key=lambda c: order[c["source"]])
            return best, "verified", f"{best['source']} point; terrain {best['dem']:.0f} m vs stated {stated_elevation} m"
    if len(inside_c) > 1:
        spread = max(km((a["lat"], a["lon"]), (b["lat"], b["lon"])) for a, b in pairs) if pairs else 0
        return min(inside_c, key=lambda c: order[c["source"]]), "conflict", f"sources up to {spread:.1f} km apart"
    only = inside_c[0]
    note = ""
    if stated_elevation and only.get("dem") is not None:
        note = f"terrain {only['dem']:.0f} m vs stated {stated_elevation} m"
        return only, "conflict", note
    return only, "single", f"only {only['source']}"


# Research files are named by slug; their "place" text often carries descriptors, so map slugs to audit names.
SLUG_PLACE = {"concordia-k2-base-camp": "Concordia and K2 Base Camp", "fairy-meadows-nanga-parbat-bc": "Fairy Meadows",
              "broghil-valley": "Broghil", "mushkpuri-top": "Mushkpuri", "thagas-track": "Thagas Track",
              "ladai-peak": "Ladai Peak (Ladi Peak)", "kini-chiish": "Kini Chiish (Black Mountain)",
              "maheen-lake": "Maheen Lake"}


def research_points(folder):
    """Main points and waypoints quoted by research agents, keyed by audit place name."""
    found = {}
    for path in sorted(Path(folder).glob("*.json")):
        if path.name in ("verification.json",) or path.name.startswith("apricot"):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        data["place"] = SLUG_PLACE.get(path.stem, data["place"])
        ident = data.get("identity") or {}
        if ident.get("lat") is not None and ident.get("lon") is not None:
            src = (ident.get("coord_sources") or [{}])[0].get("url", "")
            found[data["place"]] = {"lat": float(ident["lat"]), "lon": float(ident["lon"]), "source": "research",
                                    "ref": src, "elevation": ident.get("elevation_m"), "file": path.name}
        for wp in data.get("waypoints") or []:
            if wp.get("lat") is not None and wp.get("lon") is not None:
                found.setdefault(f"{data['place']} :: {wp['name']}", {
                    "lat": float(wp["lat"]), "lon": float(wp["lon"]), "source": "research", "ref": wp.get("url", ""),
                    "elevation": wp.get("elevation_m"), "file": path.name, "waypoint_of": data["place"],
                    "waypoint": wp["name"]})
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--research", nargs="*", default=[], help="research folders whose points are also checked")
    parser.add_argument("--cache-only", action="store_true", help="no new Wikipedia lookups; use the saved ones")
    parser.add_argument("--offline", action="store_true", help="no Wikipedia or Geoapify lookups (reviewed + research only)")
    args = parser.parse_args()
    reviewed = json.loads((ROOT / "places.json").read_text(encoding="utf-8"))["places"]
    reviewed = dict(reviewed) if isinstance(reviewed, list) else reviewed
    rows = ca.audit()
    research = {}
    for folder in args.research:
        research.update(research_points(folder))
    waypoint_names = {r["waypoint"].split(" (")[0].split(" / ")[0].strip().lower(): r
                      for r in research.values() if "waypoint" in r}
    owner_path = OUT / "owner_points.json"  # Points the project owner supplied (tools/owner_coords.py).
    owner_data = json.loads(owner_path.read_text(encoding="utf-8")) if owner_path.exists() else {"places": [], "waypoints": []}
    owner_places = {o["place"]: o for o in owner_data["places"] if o.get("lat") is not None}
    results = []
    for n, row in enumerate(rows, 1):
        name, kind, region = row["place"], row["kind"], row["region"]
        base = name.split(" (")[0]
        cands = []
        rev = reviewed.get(name) or reviewed.get(base)
        stated = None
        own = owner_places.get(name) or owner_places.get(base)
        if own:
            cands.append({"lat": own["lat"], "lon": own["lon"], "source": "owner", "ref": own.get("how", ""),
                          "accepted": own.get("accepted", "")})
            stated = own.get("elevation")
        if rev:
            cands.append({"lat": rev["lat"], "lon": rev["lon"], "source": "reviewed", "ref": rev.get("source", "")})
            stated = rev.get("elevation")
        if name in research or base in research:
            r = research.get(name) or research.get(base)
            cands.append({k: r[k] for k in ("lat", "lon", "source", "ref")})
            stated = stated or r.get("elevation")
        elif base.lower() in waypoint_names:  # A trek's waypoint can be this place (Askole, Thal, Shinkiari).
            r = waypoint_names[base.lower()]
            cands.append({k: r[k] for k in ("lat", "lon", "source", "ref")})
            stated = stated or r.get("elevation")
        if not args.offline:
            for found in (wikipedia(base), geoapify(base, region)):
                if found:
                    cands.append(found)
        results.append({"place": name, "kind": kind, "region": region, "stated_elevation": stated, "candidates": cands})
        if n % 25 == 0:
            print(f"looked up {n}/{len(rows)}", flush=True)
    for key, r in research.items():  # Waypoints: checked against terrain height and region only.
        if "waypoint_of" in r:
            owner = next((x for x in results if x["place"].split(" (")[0] == r["waypoint_of"].split(" (")[0]), None)
            region = owner["region"] if owner else "0"
            results.append({"place": key, "kind": "waypoint", "region": region, "stated_elevation": r.get("elevation"),
                            "candidates": [{k: r[k] for k in ("lat", "lon", "source", "ref")}]})
    for w in owner_data["waypoints"]:
        if w.get("lat") is not None:
            owner_row = next((x for x in results if x["place"].split(" (")[0] == w["trek"].split(" (")[0]), None)
            results.append({"place": f"{w['trek']} :: {w['name']}", "kind": "waypoint",
                            "region": owner_row["region"] if owner_row else "0", "stated_elevation": w.get("elevation"),
                            "candidates": [{"lat": w["lat"], "lon": w["lon"], "source": "owner", "ref": w.get("how", "")}]})
    known = {r["place"] for r in results}
    for o in owner_data["places"]:  # Owner points for names the audit does not track (e.g. Lake Saiful Muluk, Gojal).
        if o.get("lat") is not None and o["place"] not in known and o["place"].split(" (")[0] not in known:
            results.append({"place": o["place"], "kind": "extra", "region": "0", "stated_elevation": o.get("elevation"),
                            "candidates": [{"lat": o["lat"], "lon": o["lon"], "source": "owner", "ref": o.get("how", "")}]})
    flat = [c for r in results for c in r["candidates"]]
    for c, h in zip(flat, elevations([(c["lat"], c["lon"]) for c in flat])):
        c["dem"] = h
    for r in results:
        stated = r["stated_elevation"]
        try:
            stated = float(str(stated).replace(",", "")) if stated not in (None, "") else None
        except ValueError:
            stated = None
        best, status, why = judge(r["kind"], r["region"], r["candidates"], stated, r["place"])
        r.update(status=status, why=why, point=None if best is None else {
            "lat": round(best["lat"], 5), "lon": round(best["lon"], 5), "source": best["source"], "dem": best.get("dem")})
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "place_coords.json").write_text(json.dumps(results, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    write_report(results)


def write_report(results):
    from collections import Counter
    places = [r for r in results if r["kind"] not in ("waypoint", "extra")]
    waypoints = [r for r in results if r["kind"] == "waypoint"]
    counts = Counter(r["status"] for r in places)
    out = ["# Place coordinates", "", "Generated by `tools/place_coords.py`. Sources: reviewed points (places.json), "
           "Wikipedia, Geoapify (OpenStreetMap) and research quotes; terrain heights from Open-Meteo.", "",
           "| Status | Places | Meaning |", "|---|---|---|",
           f"| owner | {counts['owner']} | your point; no other source disagrees |",
           f"| owner_check | {counts['owner_check']} | your point, but a check disagrees (see the list) |",
           f"| verified | {counts['verified']} | two sources agree, or one source and the terrain height matches |",
           f"| single | {counts['single']} | one source inside the region; nothing to cross-check |",
           f"| conflict | {counts['conflict']} | sources disagree, or the terrain height does not match |",
           f"| outside | {counts['outside']} | only points outside the region |",
           f"| missing | {counts['missing']} | no source found |", ""]
    for status in ("owner_check", "conflict", "outside", "single", "missing", "owner", "verified"):
        group = [r for r in places if r["status"] == status]
        if not group:
            continue
        out += [f"## {status.capitalize()} ({len(group)})", "", "| Place | Region | Point | Why | Candidates |", "|---|---|---|---|---|"]
        for r in sorted(group, key=lambda r: (r["region"], r["place"])):
            p = r["point"]
            point = f"{p['lat']}, {p['lon']} ({p['source']})" if p else "—"
            cands = "; ".join(f"{c['source']} {c['lat']:.4f},{c['lon']:.4f}" + (f" ~{c['dem']:.0f}m" if c.get("dem") is not None else "")
                              for c in r["candidates"])
            out.append(f"| {r['place']} | {r['region']} | {point} | {r['why']} | {cands} |")
        out.append("")
    if waypoints:
        out += ["## Research waypoints", "", "| Waypoint | Point | Terrain | Stated | Status |", "|---|---|---|---|---|"]
        for r in waypoints:
            p = r["point"] or {}
            out.append(f"| {r['place']} | {p.get('lat')}, {p.get('lon')} | {p.get('dem')} | {r['stated_elevation']} | "
                       f"{r['status']}: {r['why']} |")
    (ROOT / "docs" / "PLACE_COORDINATES.md").write_text("\n".join(out) + "\n", encoding="utf-8")
    print("\n".join(out[:12]))


if __name__ == "__main__":
    main()
