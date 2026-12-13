"""Turn owner-supplied coordinates (decimal, plus codes, Google Maps links) into checked points.

Run:  python tools/owner_coords.py   (reads data/coords/owner_input.json, writes data/coords/owner_points.json)
Then: python tools/place_coords.py --cache-only --research ...   (owner points become the first-choice source)

Plus codes follow the Open Location Code specification; a short code ("8V79+MJC, Gojal") is recovered from the
reference point given for it. Links are only followed to read the coordinates in the final Maps URL.
"""

import json
import re
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "data" / "coords"
ALPHABET = "23456789CFGHJMPQRVWX"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}


def olc_decode(code):
    """Centre of a full plus code."""
    code = code.upper().replace("+", "").rstrip("0")
    lat, lon, res = -90.0, -180.0, 20.0
    for i in range(0, min(len(code), 10), 2):
        lat += ALPHABET.index(code[i]) * res
        lon += ALPHABET.index(code[i + 1]) * res
        if i + 2 < min(len(code), 10):
            res /= 20
    lat_res = lon_res = res
    for ch in code[10:]:  # Grid refinement: 5 rows x 4 columns.
        lat_res, lon_res = lat_res / 5, lon_res / 4
        v = ALPHABET.index(ch)
        lat += (v // 4) * lat_res
        lon += (v % 4) * lon_res
    return lat + lat_res / 2, lon + lon_res / 2


def olc_prefix(lat, lon, length):
    lat, lon, out, res = lat + 90, lon + 180, "", 20.0
    for _ in range(length // 2):
        out += ALPHABET[int(lat // res)] + ALPHABET[int(lon // res)]
        lat, lon, res = lat % res, lon % res, res / 20
    return out


def olc_recover(short, ref):
    """Nearest full code to the reference point (OLC recoverNearest)."""
    short = short.upper()
    pad = 8 - short.index("+")
    if pad <= 0:
        return olc_decode(short)
    res = 20 ** (2 - pad / 2)
    lat, lon = olc_decode(olc_prefix(ref[0], ref[1], pad) + short)
    if ref[0] + res / 2 < lat:
        lat -= res
    elif ref[0] - res / 2 > lat:
        lat += res
    if ref[1] + res / 2 < lon:
        lon -= res
    elif ref[1] - res / 2 > lon:
        lon += res
    return lat, lon


def from_link(url):
    """Coordinates from the final Google Maps URL of a share link, or None (e.g. a search page)."""
    try:
        r = requests.get(url, headers=UA, timeout=25, allow_redirects=True)
        time.sleep(1)
    except requests.RequestException:
        return None, "link did not open"
    final = r.url
    for pattern in (r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", r"@(-?\d+\.\d+),(-?\d+\.\d+)", r"[?&]q=(-?\d+\.\d+),\s*(-?\d+\.\d+)",
                    r"/place/(-?\d+\.\d+),(-?\d+\.\d+)"):
        m = re.search(pattern, final) or re.search(pattern, r.text[:200000] if "google.com/maps" in final else "")
        if m:
            return (float(m.group(1)), float(m.group(2))), final
    return None, final


def parse(raw, ref=None):
    raw = (raw or "").strip()
    m = re.match(r"(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?,\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?", raw)
    if m:
        lat, lon = float(m.group(1)), float(m.group(3))
        lat = -lat if m.group(2) == "S" else lat
        lon = -lon if m.group(4) == "W" else lon
        return (lat, lon), "decimal"
    m = re.match(r"([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]*)", raw.upper())
    if m:
        code = m.group(1)
        if code.index("+") == 8:
            return olc_decode(code), "plus code"
        if ref:
            return olc_recover(code, ref), "short plus code"
        return None, "short plus code without a reference"
    if raw.startswith("http"):
        point, final = from_link(raw)
        return point, f"link -> {final[:120]}" if point else f"link without coordinates ({final[:80]})"
    return None, "no location"


def main():
    data = json.loads((DIR / "owner_input.json").read_text(encoding="utf-8"))
    out = {"places": [], "waypoints": []}
    for item in data["places"]:
        if item.get("use") is False:  # Checked and set aside (reason recorded in owner_input.json).
            print(f"{item['place']:30} not used: {item.get('reason', '')}")
            continue
        point, how = parse(item["raw"], item.get("ref"))
        link_point = link_how = None
        if item.get("link"):
            link_point, link_how = from_link(item["link"])
        if point is None and link_point:
            point, how = link_point, link_how
        also = parse(item["also"], item.get("ref"))[0] if item.get("also") else None
        entry = {"place": item["place"], "lat": point and round(point[0], 6), "lon": point and round(point[1], 6),
                 "how": how, "elevation": item.get("elevation"), "note": item.get("note", ""),
                 "accepted": item.get("accepted", "")}
        if also:
            entry["also"] = [round(also[0], 6), round(also[1], 6)]
        if link_point:
            entry["link_point"] = [round(link_point[0], 6), round(link_point[1], 6)]
        out["places"].append(entry)
        print(f"{item['place']:30} {entry['lat']}, {entry['lon']}  [{how[:60]}]"
              + (f"  link {entry['link_point']}" if link_point else "") + (f"  also {entry['also']}" if also else ""))
    for w in data["waypoints"]:
        point, how = parse(w["raw"], w.get("ref"))
        out["waypoints"].append({**w, "lat": point and round(point[0], 6), "lon": point and round(point[1], 6), "how": how})
    (DIR / "owner_points.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
