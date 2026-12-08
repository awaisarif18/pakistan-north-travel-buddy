"""Build places.json: guide places with checked points, elevations, kinds, aliases and road heads.

One-off maintenance script (about 1 Geoapify credit per place, Open-Meteo elevation is free):
    python tools/build_places.py            # writes places.json and docs/PLACES.md for review
Points are geocoded inside the guide's region and flagged when far from their guide chapter's area.
"""

import json
from pathlib import Path
import sys
import time
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import rag  # noqa: E402,F401  (loads .env)
import geo  # noqa: E402
import live_data  # noqa: E402

# name: (guide pages, aliases). Spelling variants used in the guide are aliases of one entry.
CANDIDATES = {
    "Rush Lake": ([20, 22], ()), "Snow Lake": ([26], ()), "Diran Base Camp": ([20, 30], ()),
    "Patundas Meadows": ([22], ("Patundas",)), "Borith Lake": ([22, 32], ("Borith",)),
    "Karambar Lake": ([24, 32, 36], ()), "Chatorkhand": ([24], ()), "Ishkoman Valley": ([24], ("Ishkoman",)), "Karambar Pass": ([24], ()),
    "Darkot Pass": ([24], ()), "Chilinji Pass": ([24, 32], ("Chillinji Pass",)), "Hispar Pass": ([26], ()),
    "Baldiyat Meadows": ([26], ()), "Yishkok Meadow": ([26], ("Yashkuk",)), "Irshad Pass": ([26], ()),
    "Shimshal Pass": ([28], ()), "Minglik Sar": ([28], ()), "Shimshal": ([28], ("Shimshal Valley", "Shimshal Village")),
    "Attabad Lake": ([28, 33], ("Attabad",)), "Golden Peak": ([28, 40], ("Spantik",)), "Hopar": ([22, 28], ("Hoper", "Hopar Valley")),
    "Diran Peak": ([30, 33], ()), "Boibar Valley": ([30], ("Boibar",)), "Batura Glacier": ([32], ()),
    "Batura Lake": ([32], ()), "Sheerin Maidon Lake": ([32], ()), "Turgil Meadows": ([33, 57], ()),
    "Sheesha Lake": ([33, 57], ()), "Miacher": ([33, 58], ("Kho Meadows", "Miacher Kho Meadows")),
    "Hapakun": ([20, 33], ("Hapakun Meadows",)), "Gulmit": ([28], ()), "Hussaini": ([22, 28], ("Hussaini Bridge",)),
    "Shishkat": ([33], ()), "Moorkhun": ([30], ("Morkhun",)),
    "Charakusa Valley": ([36, 44], ("Charkusa Valley", "Charakusa Glacier", "Charkusa")),
    "Izmis Lake": ([36, 72], ("Ismis Lake",)), "Tormik Meadows": ([36, 42], ("Tormik",)),
    "Hundarap Valley": ([36], ("Handarap Valley", "Handarap Lake", "Hundarap Lake", "Hundarap")),
    "Khukush Lake": ([36], ("Baha Lake",)), "Kharpocho Fort": ([37], ("Kharpocho",)),
    "Satpara Lake": ([37, 39], ("Sadpara Lake", "Satpara", "Sadpara")), "Sheosar Lake": ([39], ("Sheosar",)),
    "Hushe": ([40, 44], ("Hushe Valley",)), "Arandu": ([40], ("Arandu Valley", "Aroundu")),
    "Chogolungma Glacier": ([28, 40], ("Chogo Lungma Glacier",)), "Askole": ([40], ()),
    "Sogha Lake": ([42], ()), "Kharfaq Lake": ([42], ()), "Thalay Lake": ([42], ()), "Machlu Valley": ([42], ()),
    "Manthoka Waterfall": ([42], ("Manthoka",)), "Kharmang Valley": ([42], ("Kharmang",)), "Khamosh Waterfall": ([42], ()),
    "Laila Peak": ([44, 45], ()), "Masherbrum Base Camp": ([44], ()), "Bilamik": ([47], ()),
    "Thorsay Meadows": ([47], ("Thorsay",)), "Hiran Bhaag Meadows": ([47], ("Hareen Bhaag Meadows", "Hiraan Bhaag Meadows")),
    "Monday Lake": ([47], ()), "Rainbow Lake": ([49], ()), "Burzil Pass": ([49], ("Burzil",)),
    "Nanga Parbat Base Camp": ([51, 53], ()), "Tattu": ([51], ("Tato",)), "Tarashing": ([53], ("Tarishing",)),
    "Rupal Valley": ([53], ("Rupal",)), "Herligkoffer Base Camp": ([53], ("Rupal Base Camp",)),
    "Siran Valley": ([54, 62, 88], ("Siran",)), "Sheitan Gawt Lake": ([54, 74], ("Sheitan Gawt",)),
    "Bahrain": ([54, 74], ("Bahrain Valley",)), "Palas Valley": ([54], ("Palas",)), "Pattan": ([54], ()),
    "Takhto Lake": ([54], ("Takhto Sar Lake",)), "Satrangi Lake": ([57], ()), "Feroza Lake": ([57], ()),
    "Naltar Bala": ([57], ("Upper Naltar",)), "Khun Meadows": ([58], ()), "Khaltoro Valley": ([58], ("Khaltoro",)),
    "Lulusar Lake": ([60], ("Lulusar",)), "Makra Peak": ([60], ()), "Ansoo Lake": ([60, 62], ("Ansoo",)),
    "Saiful Muluk": ([60, 62], ("Lake Saiful Muluk", "Saif ul Malook")), "Chitta Katta Lake": ([64], ("Chitta Katta",)),
    "Shounter Valley": ([64], ("Shounter",)), "Saral Lake": ([64], ()), "Leepa Valley": ([65], ("Leepa",)),
    "Neel Fairy Lake": ([65], ("Neel Fairy Meadows",)), "Rawalakot": ([65], ()), "Chamra Peak": ([67], ()),
    "Shingri Top": ([67], ()), "Damni Lake": ([67], ()), "Gujjar Sar Pass": ([67, 76], ("Gujjar Sar",)),
    "Katora Lake": ([67, 71], ("Katora",)), "Mahodand Lake": ([71], ("Mahodand",)), "Takki Banda": ([71], ("Taki Banda",)),
    "Utror": ([72], ("Utror Valley",)), "Kandol Lake": ([72], ("Kandol", "Kundol Lake", "Kundol")), "Spin Khwar Lake": ([72], ()),
    "Anakar Valley": ([72, 74], ("Ankar", "Blue Water Point")), "Mastij Lake": ([74], ()), "Janshai Meadows": ([74], ()),
    "Daral Lake": ([74], ()), "Lalkoo": ([74], ("Lalku",)), "Gabin Jaba": ([74], ()), "Matta": ([74], ()),
    "Bashkargol Lake": ([76], ()), "Paloga": ([76], ()), "Falaksar Peak": ([76], ()),
    "Shah Jinali Pass": ([78, 83], ()), "Thui Pass": ([78, 83], ()), "Yarkhun Valley": ([78], ("Yarkhun",)),
    "Yasin Valley": ([78, 83], ("Yasin",)), "Booni": ([83], ()), "Qaqlasht Meadows": ([78, 83], ("Qaqlasht",)),
    "Lowari Pass": ([78, 80], ("Lowari Top", "Lowari Tunnel")), "Golain Valley": ([81], ("Golain",)),
    "Madaglasht": ([85], ()), "Shishikoh Valley": ([85], ("Shishikoh",)), "Zani Pass": ([85], ("Zain Pass",)),
    "Tirich Mir Base Camp": ([58, 85], ()), "Dunga Gali": ([87], ()), "Miranjani": ([87], ("Miranjani Peak",)),
    "Manshi Top": ([88], ()), "Kund Bangla": ([88], ()),
}
# Better geocoding text where the bare name is ambiguous or unknown to OpenStreetMap.
QUERY = {"Blue Lake": "Blue Lake Naltar", "Snow Lake": "Snow Lake Hispar", "Monday Lake": "Monday Lake Bilamik",
         "Crystal Lake": "Crystal Lake Skardu", "Hopar": "Hopar Nagar", "Hushe": "Hushe village",
         "Bahrain": "Bahrain Swat", "Matta": "Matta Swat", "Pattan": "Pattan Kohistan", "Arandu": "Arandu Shigar",
         "Utror": "Utror Kalam", "Booni": "Booni Chitral", "Kho Meadows": "Miacher Nagar", "Tattu": "Tattu village Fairy Meadows"}
# Road heads stated in the guide's route lines (the last place reachable by ordinary car or bike).
ROAD_HEAD = {
    "Diran Base Camp": "Minapin", "Hapakun": "Minapin", "Diran Peak": "Minapin", "Patundas Meadows": "Borith Lake",
    "Batura Glacier": "Borith Lake", "Shimshal Pass": "Shimshal", "Minglik Sar": "Shimshal", "Golden Peak": "Hopar",
    "Rush Lake": "Hopar", "Boibar Valley": "Moorkhun", "Kho Meadows": "Miacher", "Laila Peak": "Hushe",
    "Charakusa Valley": "Hushe", "Masherbrum Base Camp": "Hushe", "Thorsay Meadows": "Bilamik",
    "Hiran Bhaag Meadows": "Bilamik", "Monday Lake": "Bilamik", "Nanga Parbat Base Camp": "Raikot Bridge",
    "Herligkoffer Base Camp": "Tarashing", "Rupal Valley": "Tarashing", "Satrangi Lake": "Naltar Bala",
    "Feroza Lake": "Naltar Bala", "Khun Meadows": "Sassi", "Khaltoro Valley": "Sassi", "Katora Lake": "Thal",
    "Takki Banda": "Thal", "Kandol Lake": "Utror", "Spin Khwar Lake": "Utror", "Sheitan Gawt Lake": "Bahrain",
    "Daral Lake": "Bahrain", "Gabin Jaba": "Lalkoo", "Falaksar Peak": "Paloga", "Qaqlasht Meadows": "Booni",
    "Shishikoh Valley": "Madaglasht", "Miranjani": "Nathia Gali", "Snow Lake": "Askole", "Karambar Lake": "Chatorkhand",
}
# Reviewed coordinates where geocoding was wrong or missing: GeoNames (via Open-Meteo) and OSM/Wikipedia entries
# found by web research (December 2026). Source recorded per place.
OVERRIDES = {
    "Ishkoman Valley": (36.5151, 73.8505, "GeoNames: Ishkoman"), "Chilinji Pass": (36.7948, 74.0637, "GeoNames"),
    "Hispar Pass": (36.0080, 75.6406, "GeoNames"), "Yishkok Meadow": (36.8211, 74.3822, "GeoNames: Yashkuk"),
    "Golden Peak": (36.0571, 74.9661, "GeoNames: Spantik"), "Diran Peak": (36.1203, 74.6616, "GeoNames"),
    "Machlu Valley": (35.2435, 76.3977, "GeoNames: Machlu"), "Kharmang Valley": (34.9449, 76.2175, "GeoNames: Kharmang"),
    "Bahrain": (35.2093, 72.5485, "GeoNames"), "Palas Valley": (35.1028, 73.0010, "GeoNames: Palas"),
    "Janshai Meadows": (35.5137, 72.6540, "GeoNames: Janshai"), "Shah Jinali Pass": (36.7723, 72.8377, "GeoNames"),
    "Thui Pass": (36.6288, 73.0703, "GeoNames: Thui An"),
    "Rush Lake": (36.1734, 74.8828, "https://en.wikipedia.org/wiki/Rush_Lake_(Pakistan)"),
    "Diran Base Camp": (36.1854, 74.6018, "https://osm.org/node/10825211071"),
    "Patundas Meadows": (36.4761, 74.8105, "https://osm.org/node/4362528690"),
    "Minglik Sar": (36.4783, 75.6953, "https://en.wikipedia.org/wiki/Mingli_Sar"),
    "Hopar": (36.2257, 74.7590, "https://osm.org/node/4029763283"),
    "Boibar Valley": (36.6347, 74.9315, "https://osm.org/node/13337302560"),
    "Moorkhun": (36.6131, 74.8646, "https://osm.org/node/769392664"),
    "Hussaini": (36.4254, 74.8754, "https://osm.org/node/739670280"),
    "Miacher": (36.2469, 74.5701, "https://osm.org/node/4025903792"),
    "Khaltoro Valley": (35.9132, 74.7158, "https://osm.org/node/8121633241"),
    "Naltar Bala": (36.1650, 74.1800, "https://osm.org/node/6605680985"),
    "Hundarap Valley": (36.0686, 72.7455, "https://osm.org/way/747836085"),
    "Khukush Lake": (35.9956, 72.6116, "https://en.wikipedia.org/wiki/Khukush_Lake"),
    "Chatorkhand": (36.3471, 73.8467, "https://osm.org/node/4012070540"),
    "Charakusa Valley": (35.4735, 76.5200, "https://osm.org/relation/17603112"),
    "Laila Peak": (35.5912, 76.4054, "https://en.wikipedia.org/wiki/Laila_Peak_(Hushe_Valley)"),
    "Hushe": (35.4525, 76.3572, "https://en.wikipedia.org/wiki/Hushe"),
    "Sheosar Lake": (34.9914, 75.2367, "https://en.wikipedia.org/wiki/Sheosar_Lake"),
    "Manthoka Waterfall": (35.0665, 75.9948, "https://osm.org/node/6342603364"),
    "Askole": (35.6820, 75.8178, "https://en.wikipedia.org/wiki/Askole"),
    "Rainbow Lake": (34.7519, 75.1815, "https://osm.org/way/369278354"),
    "Tattu": (35.4305, 74.5957, "https://osm.org/node/2679446289"),
    "Tarashing": (35.2380, 74.7280, "https://en.wikipedia.org/wiki/Tarishing"),
    "Saiful Muluk": (34.8772, 73.6944, "https://osm.org/way/23335438"),
    "Pattan": (35.1102, 73.0052, "https://osm.org/node/740166697"),
    "Chitta Katta Lake": (34.9199, 74.5208, "https://osm.org/way/369278887"),
    "Sheitan Gawt Lake": (35.3599, 72.5159, "https://osm.org/way/840717887"),
    "Spin Khwar Lake": (35.4337, 72.4520, "https://osm.org/way/446742842"),
    "Utror": (35.4915, 72.4690, "https://osm.org/node/951543862"),
    "Anakar Valley": (35.5418, 72.5566, "https://osm.org/node/11566090185"),
    "Bashkargol Lake": (35.9117, 72.3340, "https://osm.org/way/349308743"),
    "Mahodand Lake": (35.7083, 72.6540, "https://osm.org/relation/15625734"),
    "Falaksar Peak": (35.6792, 72.7796, "https://osm.org/node/3524632530"),
    "Lalkoo": (35.1265, 72.3936, "https://osm.org/node/12014282478"),
    "Gabin Jaba": (35.1738, 72.3681, "https://osm.org/node/6550740667"),
    "Matta": (34.9256, 72.4144, "https://osm.org/node/4557925242"),
    "Booni": (36.2701, 72.2625, "https://osm.org/node/747012666"),
    "Qaqlasht Meadows": (36.2761, 72.2303, "https://osm.org/node/3559453927"),
    "Golain Valley": (35.9335, 71.9828, "https://osm.org/node/7496630987"),
    "Madaglasht": (35.7772, 72.0341, "https://osm.org/way/992741267"),
    "Kund Bangla": (34.4827, 73.2935, "https://osm.org/node/2707554340"),
    "Miranjani": (34.1083, 73.4056, "https://en.wikipedia.org/wiki/Miranjani"),
    "Tormik Meadows": (35.6121, 75.3156, "https://osm.org/node/4012883691 (Tormik village)"),
    "Kandol Lake": (35.4198, 72.4325, "Google Maps place (owner-provided); GeoNames Kundol Shahin Banda 0.8 km away"),
}
# Geocoded to a different place despite passing the distance check (e.g. a Kandol village in Chitral).
WRONG_MATCH = set()
# Guide chapter areas (pages -> anchor towns) used only to flag doubtful points for review.
CHAPTERS = [((18, 36), ("Karimabad", "Gilgit", "Sost")), ((37, 50), ("Skardu", "Khaplu", "Astore")),
            ((51, 53), ("Fairy Meadows", "Astore")), ((54, 56), ("Besham", "Mingora", "Kalam")), ((57, 59), ("Gilgit",)),
            ((60, 63), ("Naran", "Balakot")), ((64, 66), ("Sharda", "Muzaffarabad")), ((67, 68), ("Naran", "Astore", "Kalam")),
            ((69, 77), ("Kalam", "Thal", "Mingora")), ((78, 86), ("Chitral", "Gilgit")), ((87, 89), ("Nathia Gali",))]
NORTH_RECT = "rect:71.0,33.4,77.9,37.2"  # lon1,lat1,lon2,lat2


KIND_OVERRIDE = {"Saiful Muluk": "lake", "Miranjani": "peak", "Gabin Jaba": "meadow"}


def kind(name):
    if name in KIND_OVERRIDE:
        return KIND_OVERRIDE[name]
    words = name.lower().split()
    for key, value in [("base", "base_camp"), ("lake", "lake"), ("pass", "pass"), ("glacier", "glacier"),
                       ("peak", "peak"), ("sar", "peak"), ("meadow", "meadow"), ("valley", "valley"), ("fort", "sight"),
                       ("waterfall", "sight"), ("top", "pass"), ("banda", "meadow")]:
        if any(word == key or word.startswith(key) and key in {"meadow", "lake", "glacier", "valley"} for word in words):
            return value
    return "village"


def anchors(pages):
    names = {a for (start, end), towns in CHAPTERS for p in pages if start <= p <= end for a in towns}
    return [geo.PLACES[a] for a in names]


def main():
    live_data.CACHE_PATH = ROOT / "data" / "live_cache.sqlite3"
    rows = {}
    for name, (pages, aliases) in CANDIDATES.items():
        data = live_data.fetch(f"{geo.GEOAPIFY}/v1/geocode/search", {"text": QUERY.get(name, name), "filter": NORTH_RECT,
                               "limit": 3, "format": "json"}, ttl=30 * live_data.DAY, credits=1, keyed=True)
        results = (data or {}).get("results", [])
        near = anchors(pages)
        scored = []
        for r in results:
            distance = min((geo.km((a[0], a[1]), (r["lat"], r["lon"])) for a in near), default=0)
            scored.append((distance, r))
        best = min(scored, key=lambda item: item[0], default=(None, None))
        distance, result = best
        rows[name] = {"pages": pages, "aliases": list(aliases), "kind": kind(name), "road_head": ROAD_HEAD.get(name),
                      "lat": round(result["lat"], 4) if result else None, "lon": round(result["lon"], 4) if result else None,
                      "matched": result.get("formatted") if result else None,
                      "confidence": result.get("rank", {}).get("confidence") if result else None,
                      "km_from_chapter": round(distance) if distance is not None else None}
        time.sleep(0.3)
    for name in WRONG_MATCH:
        rows[name].update(lat=None, lon=None, flag="wrong match")
    for name, (lat, lon, source) in OVERRIDES.items():
        rows[name].update(lat=lat, lon=lon, source=source, flag="")
    for row in rows.values():
        if "source" not in row:
            row["flag"] = ("not found" if row["lat"] is None else "far from chapter" if row["km_from_chapter"] > 120
                           else "low confidence" if (row["confidence"] or 0) < 0.5 else "")
            row["source"] = f"Geoapify geocoding: {row['matched']}" if not row["flag"] else ""
    keep = [n for n, r in rows.items() if not r["flag"]]
    for start in range(0, len(keep), 90):
        batch = keep[start:start + 90]
        query = urlencode({"latitude": ",".join(str(rows[n]["lat"]) for n in batch),
                           "longitude": ",".join(str(rows[n]["lon"]) for n in batch)})
        for n, e in zip(batch, json.load(urlopen(f"https://api.open-meteo.com/v1/elevation?{query}", timeout=20))["elevation"]):
            rows[n]["elevation"] = round(e)
    places = {n: {"lat": rows[n]["lat"], "lon": rows[n]["lon"], "elevation": rows[n]["elevation"], "kind": rows[n]["kind"],
                  "aliases": rows[n]["aliases"], "road_head": rows[n]["road_head"], "pages": rows[n]["pages"],
                  "source": rows[n]["source"]} for n in keep}
    # Names with no reliable point: never geocoded at runtime either, since the lookup returns the same wrong places.
    no_lookup = sorted({alias for n, r in rows.items() if n not in places for alias in (n, *r["aliases"])})
    (ROOT / "places.json").write_text(json.dumps({"version": 1, "note": "Generated by tools/build_places.py; reviewed points.",
                                                  "places": places, "no_lookup": no_lookup}, ensure_ascii=False, indent=1),
                                      encoding="utf-8")
    lines = ["# Guide places (places.json)", "",
             "Generated by `tools/build_places.py`. Points are lakes, meadows, villages, passes or summits as named; "
             "the road head is the last place reachable by car or bike stated in the guide (blank: the app uses "
             "where the road network ends). Summits and high passes take their weather at the road head.", "",
             "| Place | Kind | Lat, Lon | Elevation | Road head | Guide pages | Source |", "|---|---|---|---|---|---|---|"]
    for n in sorted(places):
        e = places[n]
        lines.append(f"| {n} | {e['kind']} | {e['lat']}, {e['lon']} | {e['elevation']} m | {e['road_head'] or ''} | "
                     f"{', '.join(map(str, e['pages']))} | {e['source']} |")
    dropped = sorted(n for n in rows if n not in places)
    lines += ["", f"Not included ({len(dropped)}; no reliable point found, so the app shows no pin rather than a wrong one): "
              + ", ".join(dropped) + "."]
    (ROOT / "docs" / "PLACES.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(rows)} candidates; {len(places)} kept; {len(dropped)} dropped; credits ~{live_data.GUARD.used}")

if __name__ == "__main__":
    main()
