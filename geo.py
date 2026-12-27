"""Gazetteer, Geoapify geocoding, routing and places. Server-side only; every failure returns None."""

from math import asin, ceil, cos, radians, sin, sqrt
from difflib import get_close_matches
import json
from pathlib import Path
import re

import live_data

GEOAPIFY = "https://api.geoapify.com"
# name: (lat, lon, aliases, road end used for routing or None). GeoNames-checked where listed there;
# the remaining points were checked against Geoapify geocoding.
PLACES = {
    "Islamabad": (33.7215, 73.0433, (), None),
    "Rawalpindi": (33.5973, 73.0479, ("Pindi",), None),
    "Lahore": (31.5580, 74.3507, (), None),
    "Peshawar": (34.0080, 71.5785, (), None),
    "Karachi": (24.8607, 67.0011, (), None),
    "Abbottabad": (34.1463, 73.2117, (), None),
    "Mansehra": (34.3302, 73.1968, (), None),
    "Balakot": (34.5544, 73.3479, (), None),
    "Besham": (34.9294, 72.8791, (), None),
    "Chilas": (35.4129, 74.1041, (), None),
    "Gilgit": (35.9187, 74.3124, (), None),
    "Jaglot": (35.6884, 74.6241, (), None),
    "Muzaffarabad": (34.3700, 73.4708, (), None),
    "Mardan": (34.1979, 72.0496, (), None),
    "Mingora": (34.7795, 72.3627, ("Swat", "Swat Valley"), None),
    "Kalam": (35.4818, 72.5781, (), None),
    "Naran": (34.9053, 73.6486, ("Kaghan Valley",), None),
    "Kaghan": (34.7767, 73.5253, (), None),
    "Babusar Top": (35.1530, 74.0430, ("Babusar Pass", "Babusar"), None),
    "Karimabad": (36.3269, 74.6614, ("Hunza", "Baltit", "Altit"), None),
    "Aliabad": (36.3070, 74.6154, (), None),
    "Nagar": (36.2754, 74.7196, ("Nagir",), None),
    "Minapin": (36.2495, 74.5363, ("Rakaposhi Base Camp", "Rakaposhi"), None),
    "Passu": (36.4663, 74.8941, (), None),
    "Sost": (36.6930, 74.8220, (), None),
    "Khunjerab Pass": (36.8500, 75.4280, ("Khunjerab",), None),
    "Zood Khun": (36.8284, 74.4048, ("Chapursan", "Chapursan Valley"), None),
    "Naltar": (36.1651, 74.1773, ("Naltar Valley",), None),
    "Dambudas": (35.5976, 75.2249, ("Rondu",), None),
    "Sassi": (35.8391, 74.7410, (), None),
    # Kutwal Lake (3,321 m), the guide's Haramosh destination; geocoding "Haramosh" returns the 7,338 m summit.
    "Haramosh": (35.8935, 74.8862, ("Haramosh Valley", "Harmosh", "Kutwal", "Kutwal Lake"), "Sassi"),
    "Skardu": (35.2979, 75.6337, (), None),
    "Kachura": (35.4406, 75.4480, ("Shangrila", "Upper Kachura", "Lower Kachura"), None),
    "Shigar": (35.4238, 75.7391, (), None),
    "Khaplu": (35.1622, 76.3338, (), None),
    "Deosai": (35.0300, 75.4000, ("Deosai Plains", "Deosai National Park"), None),
    "Astore": (35.3566, 74.8570, (), None),
    "Rama": (35.3426, 74.8013, ("Rama Meadows", "Rama Lake"), None),
    "Raikot Bridge": (35.4930, 74.5960, ("Raikot",), None),
    "Fairy Meadows": (35.3880, 74.5780, (), "Raikot Bridge"),
    "Sharda": (34.7932, 74.1920, ("Neelum", "Neelum Valley"), None),
    "Athmuqam": (34.5717, 73.8972, (), None),
    "Kel": (34.8254, 74.3534, (), None),
    "Arang Kel": (34.8087, 74.3503, (), "Kel"),
    "Keran": (34.6537, 73.9531, (), None),
    "Dowarian": (34.7278, 74.0068, ("Dawarian", "Doarian"), None),
    "Ratti Gali": (34.8296, 74.0620, ("Ratti Gali Lake",), "Dowarian"),
    "Taobat": (34.7319, 74.7032, (), None),
    "Thal": (35.4784, 72.2438, (), None),
    "Kumrat": (35.5125, 72.2441, ("Kumrat Valley",), None),
    "Jahaz Banda": (35.4040, 72.3179, (), "Kumrat"),
    "Chitral": (35.8518, 71.7864, (), None),
    "Bumburet": (35.7350, 71.7196, ("Kalash", "Kalash Valleys"), None),
    "Shandur Pass": (36.0744, 72.5179, ("Shandur",), None),
    "Nathia Gali": (34.0688, 73.3967, ("Nathiagali", "Galliyat"), None),
    "Murree": (33.9084, 73.3903, (), None),
}
PLACES_FILE = Path(__file__).with_name("places.json")
PLACE_INFO = {}  # Guide places from places.json: kind and elevation, used to pick pins and weather points.
NO_LOOKUP = set()  # Guide names with no reliable point: never geocoded (the lookup returns a wrong place).


def _load_places():
    """Add the reviewed guide places (tools/build_places.py) without overriding the curated entries above."""
    try:
        data = json.loads(PLACES_FILE.read_text(encoding="utf-8"))
        entries = data["places"]
    except (OSError, ValueError, KeyError, TypeError):
        return
    NO_LOOKUP.update(name.lower() for name in data.get("no_lookup", []))
    for name, entry in entries.items():
        try:
            lat, lon = float(entry["lat"]), float(entry["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        PLACE_INFO[name] = {"kind": entry.get("kind", "place"), "elevation": entry.get("elevation")}
        if name not in PLACES:
            PLACES[name] = (lat, lon, tuple(entry.get("aliases", ())), entry.get("road_head"))
    for name, (lat, lon, aliases, road_head) in list(PLACES.items()):
        if road_head and road_head not in PLACES:
            PLACES[name] = (lat, lon, aliases, None)  # Never route to an unknown road head.


_load_places()
# Seasonal passes: a route within the radius (km) is flagged so the plan checks the guide's season.
SEASONAL_PASSES = {"Babusar Pass": (35.1530, 74.0430, 6), "Shandur Pass": (36.0744, 72.5179, 6),
                   "Deosai Plains": (35.0300, 75.4000, 15), "Khunjerab Pass": (36.8500, 75.4280, 6)}
# Highest road point of each seasonal crossing (m), so a trip's "highest point" includes the pass it crosses.
PASS_ELEVATION = {"Babusar Pass": 4173, "Shandur Pass": 3738, "Deosai Plains": 4114, "Khunjerab Pass": 4693}
# Main road for a seasonal crossing that should not carry the main route: Dambudas (Rondu) keeps Skardu
# routes on the Gilgit-Skardu road instead of Deosai. Babusar stays on the main route (owner's choice) and is
# only flagged as seasonal.
YEAR_ROUND_VIA = {"Deosai Plains": "Dambudas"}
# Babusar carries the main route only in its open season (the guide: a May-October option). In the other months
# the year-round road through Besham and the Karakoram Highway is the main route and Babusar the grey alternative.
WINTER_VIA = {"Babusar Pass": "Besham"}
BABUSAR_OPEN_MONTHS = {"May", "June", "July", "August", "September", "October"}


# Motorbikes may not use motorways. When a motorbike route uses one, it is requested again through the towns of
# the old road beside it (no avoid=highways, which costs extra on every request): a corridor applies when the
# route passes within 15 km of its anchor. Coordinates from Geoapify geocoding (cities), checked by hand.
BIKE_CORRIDORS = [
    # Parallel old road: a town is used only when the motorway route passes near it, so a Naran trip is not sent
    # through Thakot (radius_km).
    {"name": "Hazara (N-35 instead of M-15)", "anchor": (34.0519, 73.1535), "radius_km": 12,
     "via": [("Haripur", 33.9945, 72.9332), ("Havelian", 34.0519, 73.1535), ("Abbottabad", 34.1463, 73.2117),
             ("Mansehra", 34.3302, 73.1968), ("Shinkiari", 34.4716, 73.2686), ("Battal", 34.5845, 73.1464), ("Chattar Plain", 34.6152, 73.1184), ("Battagram", 34.6786, 73.0281),
             ("Thakot", 34.7864, 72.9286)]},
    # Separate old roads, far from the motorway by nature: all towns are used.
    {"name": "Swat (N-5 and N-45/N-95 instead of M-1 and the Swat Expressway)", "anchor": (34.6556, 72.0314), "radius_km": 30,
     "via": [("Taxila", 33.7475, 72.8073), ("Hasan Abdal", 33.8218, 72.6874), ("Attock", 33.7695, 72.3611),
             ("Nowshera", 34.0156, 71.9813), ("Mardan", 34.1979, 72.0496), ("Takht Bhai", 34.2464, 71.9229), ("Dargai", 34.5069, 71.9024),
             ("Batkhela", 34.6134, 71.9677),
             ("Mingora", 34.7795, 72.3627), ("Khwazakhela", 34.9363, 72.4693), ("Madyan", 35.1413, 72.5374)]},
    {"name": "GT Road (N-5 instead of M-2)", "anchor": (32.7818, 72.6994),
     "via": [("Gujranwala", 32.1525, 74.1934), ("Jhelum", 32.9247, 73.7194), ("Gujar Khan", 33.2543, 73.3066)]},
]


BIKE_MOTORWAY_KM = 20  # A motorbike route may keep this much motorway (where OpenStreetMap lacks the old road).


def _bike_route(main, a, b, mode, exclude, vias):
    """The same trip on the old roads beside the motorways, or None when no corridor applies or it still uses one."""
    near = lambda lat, lon: min(km((lat, lon), (q[1], q[0])) for q in main["path"])  # noqa: E731
    corridor_points = []
    for corridor in BIKE_CORRIDORS:
        if near(*corridor["anchor"]) <= 15:
            corridor_points += [{"name": name, "lat": lat, "lon": lon} for name, lat, lon in corridor["via"]
                                if near(lat, lon) <= corridor.get("radius_km", 10_000)]
    if not corridor_points:
        return None
    stops = sorted([*corridor_points, *[point(name) for name in vias]],
                   key=lambda p: _position(main["path"], (p["lat"], p["lon"])))
    bike = _request_route([a, *stops, b], mode, exclude | {p["name"] for p in corridor_points})
    if not bike or bike["motorway_km"] > BIKE_MOTORWAY_KM:
        return None
    if bike["motorway"]:  # A short stretch the map data has only as motorway (e.g. M-15 near Shinkiari-Battal).
        bike["bike_note"] = (f"About {bike['motorway_km']:.0f} km of this estimate is on "
                             f"{', '.join(bike['motorway_roads'])}; ride the old road beside it there.")
        bike["motorway"] = False
    return bike


# Terrain heights (m, Open-Meteo elevation API) of the towns in PLACES that places.json has no height for.
TOWN_HEIGHT = {
    "Islamabad": 583, "Rawalpindi": 507, "Lahore": 219, "Peshawar": 340, "Karachi": 7, "Abbottabad": 1243, "Mansehra": 1075,
    "Balakot": 1068, "Besham": 613, "Chilas": 1266, "Gilgit": 1466, "Jaglot": 1421, "Muzaffarabad": 740, "Mardan": 312,
    "Mingora": 937, "Kalam": 2092, "Naran": 2433, "Kaghan": 2067, "Babusar Top": 4177, "Karimabad": 2397, "Aliabad": 2226,
    "Nagar": 2419, "Minapin": 2031, "Passu": 2487, "Sost": 2821, "Khunjerab Pass": 4706, "Zood Khun": 3312, "Naltar": 2874,
    "Dambudas": 2093, "Sassi": 1453, "Haramosh": 3321, "Skardu": 2240, "Kachura": 2353, "Shigar": 2289, "Khaplu": 2603,
    "Deosai": 3895, "Astore": 2448, "Rama": 3244, "Raikot Bridge": 1147, "Fairy Meadows": 3293, "Sharda": 1922,
    "Athmuqam": 1430, "Kel": 2175, "Arang Kel": 2368, "Keran": 1555, "Dowarian": 1721, "Ratti Gali": 3677, "Taobat": 2294,
    "Thal": 2067, "Kumrat": 2209, "Jahaz Banda": 3432, "Chitral": 1516, "Bumburet": 1787, "Shandur Pass": 3710,
    "Nathia Gali": 2439, "Murree": 2068}


def height(name):
    """Approximate height of a known place in metres, or None."""
    return PLACE_INFO.get(name, {}).get("elevation") or TOWN_HEIGHT.get(name)


def trip_month(month=None):
    """The trip's month name, or the current month in Pakistan when none was chosen."""
    if month and month != "Not specified":
        return month
    from datetime import datetime
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("Asia/Karachi")).strftime("%B")
PAKISTAN = (23.5, 37.2, 60.8, 77.9)  # lat min, lat max, lon min, lon max
NORTH = (33.4, 37.2, 71.0, 77.9)  # The guide's region, including Galliyat, Neelum and Chitral.
# Motorways: M-numbers, "Motorway", and the two expressways that are motorways (Hazara = M-15, Swat = M-16). City
# expressways such as Islamabad's Margalla or Kashmir Highway are open to motorbikes and do not count.
MOTORWAY = re.compile(r"\bM-?\d{1,2}\b|\bmotorway\b|\b(?:hazara|swat)\s+expressway\b", re.IGNORECASE)
ROUTE_CATEGORIES = ("service.vehicle.fuel", "accommodation.hotel", "accommodation.guest_house", "tourism.sights")
INTEREST_CATEGORIES = {"Trekking": ("natural", "tourism.sights"), "Sightseeing": ("tourism.sights",),
                       "Nature": ("natural",), "Culture": ("tourism.sights", "heritage"),
                       "Relaxation": ("accommodation.hotel", "accommodation.guest_house")}
GENERIC_NAMES = {"petrol station", "petrolstation", "petrol pump", "fuel station", "filling station", "gas station",
                 "hotel", "guest house", "guesthouse", "restaurant", "cafe", "motel", "fuel", "pump"}
KIND = {"service.vehicle.fuel": "fuel", "accommodation": "stay", "catering": "food",
        "tourism": "sight", "natural": "nature", "heritage": "sight"}


def _aliases():
    pairs = [(alias, name) for name, (_, _, aliases, _) in PLACES.items() for alias in (name, *aliases)]
    return sorted(pairs, key=lambda pair: -len(pair[0]))  # Longest first: "Arang Kel" before "Kel".


ALIAS_PATTERN = re.compile(r"\b(" + "|".join(re.escape(alias) for alias, _ in _aliases()) + r")\b", re.IGNORECASE)
ALIAS_NAME = {alias.lower(): name for alias, name in _aliases()}


def point(name, source="gazetteer"):
    lat, lon, _, _ = PLACES[name]
    return {"name": name, "lat": lat, "lon": lon, "source": source}


def find_places(text, limit=3):
    """Gazetteer places named in text, in order of first mention."""
    found = []
    for match in ALIAS_PATTERN.finditer(text or ""):
        name = ALIAS_NAME[match.group(1).lower()]
        if name not in found:
            found.append(name)
    return [point(name) for name in found[:limit]]


def _inside(lat, lon, box):
    return box[0] <= lat <= box[1] and box[2] <= lon <= box[3]


GENERIC_WORDS = {"lake", "valley", "meadow", "meadows", "pass", "peak", "glacier", "top", "base", "camp", "fort",
                 "waterfall", "village", "jheel", "the"}


def _core(name):
    return " ".join(w for w in name.lower().split() if w not in GENERIC_WORDS)


def close_match(text):
    """A gazetteer place for a near-miss spelling ("Harmosh", "Skardo"); no network, no credits.

    Only the distinctive part is compared ("Sheesha Lake" must not become "Sheosar Lake" because both say "Lake"),
    it must start with the same letter ("Testabad" is not "Attabad") and be at least 5 letters long.
    """
    core = _core(text or "")
    if len(core) < 5:
        return None
    cores = {}
    for alias, name in ALIAS_NAME.items():
        if _core(alias)[:1] == core[:1]:
            cores.setdefault(_core(alias), name)
    match = get_close_matches(core, list(cores), n=1, cutoff=0.8)
    return point(cores[match[0]]) if match else None


def locate(text, *, region=PAKISTAN):
    """Gazetteer, then a close spelling, then one Geoapify geocode limited to Pakistan and the given box."""
    places = find_places(text, limit=1)
    if places:
        return places[0]
    if (text or "").strip().lower() in NO_LOOKUP:
        return None  # Known guide name without a reliable point: no pin rather than a wrong one.
    near = close_match(text)
    if near:
        return near
    data = live_data.fetch(f"{GEOAPIFY}/v1/geocode/search", {"text": text, "filter": "countrycode:pk",
                           "limit": 1, "format": "json"}, ttl=30 * live_data.DAY, credits=1, keyed=True)
    try:
        best = data["results"][0]
        lat, lon = float(best["lat"]), float(best["lon"])
        if best.get("rank", {}).get("confidence", 0) < 0.5 or not _inside(lat, lon, region):
            return None
        return {"name": text.strip(), "lat": lat, "lon": lon, "source": "geoapify"}
    except (TypeError, KeyError, IndexError, ValueError):
        return None


def km(a, b):
    """Haversine distance between (lat, lon) pairs in kilometres."""
    lat1, lon1, lat2, lon2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * asin(sqrt(h))


def road_point(place):
    end = PLACES.get(place["name"], (None, None, None, None))[3]
    return point(end) if end else place


def latin(text):
    """True for names a reader of the English UI can use (Urdu/Arabic or Korean script is skipped)."""
    return bool(text) and all(ord(ch) < 0x0590 for ch in text)


def _request_route(points, mode, exclude):
    waypoints = "|".join(f"{p['lat']},{p['lon']}" for p in points)
    data = live_data.fetch(f"{GEOAPIFY}/v1/routing", {"waypoints": waypoints, "mode": mode,
                           "details": "instruction_details", "units": "metric"},
                           ttl=7 * live_data.DAY, credits=len(points), keyed=True)
    try:
        feature = data["features"][0]
        props, geometry = feature["properties"], feature["geometry"]
        lines = geometry["coordinates"] if geometry["type"] == "MultiLineString" else [geometry["coordinates"]]
        path = [[float(lon), float(lat)] for line in lines for lon, lat in line]
        steps = [step for leg in props.get("legs", []) for step in leg.get("steps", [])]
        distance_km, hours = float(props["distance"]) / 1000, float(props["time"]) / 3600
    except (TypeError, KeyError, IndexError, ValueError):
        return None
    if len(path) < 2:
        return None
    roads = {}
    for step in steps:
        instruction = step.get("instruction", {})
        names = instruction.get("streets") or re.findall(r"onto (.+?)(?:\.|$)", instruction.get("text", ""))
        for name in names[:1]:
            roads[name] = roads.get(name, 0) + float(step.get("distance", 0))
    every = max(1, ceil(len(path) / 500))
    simplified = path[::every] + ([path[-1]] if (len(path) - 1) % every else [])
    towns = [name for name, (lat, lon, _, _) in PLACES.items()
             if name not in exclude and min(km((lat, lon), (q[1], q[0])) for q in simplified) < 3]
    passes = [name for name, (lat, lon, radius) in SEASONAL_PASSES.items()
              if min(km((lat, lon), (q[1], q[0])) for q in simplified) < radius]
    return {"distance_km": round(distance_km), "hours": round(hours, 1), "path": simplified,
            "roads": [name for name, _ in sorted(roads.items(), key=lambda item: -item[1]) if latin(name)][:3],
            "towns": sorted(towns, key=lambda name: _position(simplified, PLACES[name])),
            "seasonal_passes": passes, "motorway": any(MOTORWAY.search(name) for name in roads),
            "motorway_km": round(sum(d for name, d in roads.items() if MOTORWAY.search(name)) / 1000, 1),
            "motorway_roads": [name for name in roads if MOTORWAY.search(name)]}


def route(origin, destination, transport, *, month=None):
    """Road route between two located points; motorbike uses Geoapify's motorcycle profile, all else drive.

    When the shortest road crosses Deosai, the route through the Gilgit-Skardu road becomes the main route and
    the Deosai shortcut is kept alongside, clearly labelled. Babusar is the main route only from May to October;
    in other months (month = trip month, else the current month) the Karakoram Highway route via Besham is.
    """
    a, b = road_point(origin), road_point(destination)
    if km((a["lat"], a["lon"]), (b["lat"], b["lon"])) < 2:
        return None  # Same place: no road route to show.
    mode = "motorcycle" if transport == "Motorbike" else "drive"
    exclude = {origin["name"], destination["name"], a["name"], b["name"]}
    shortest = _request_route([a, b], mode, exclude)
    if not shortest and b is destination:
        # The destination is too far from any road to route to (e.g. a lake reached by jeep track or trail):
        # route to the nearest town or village instead; the rest becomes the off-road leg.
        for name in nearest_towns(destination):
            if km((PLACES[name][0], PLACES[name][1]), (a["lat"], a["lon"])) < 2:
                continue  # The nearest town is the start itself: there is no road leg to show (e.g. Skardu-Deosai).
            b = point(name)
            exclude.add(name)
            shortest = _request_route([a, b], mode, exclude)
            if shortest:
                break
    if not shortest or shortest["distance_km"] < 1:
        return None  # No road route, or a zero-length one: never show "0 km · 0.0 h".
    avoid = dict(YEAR_ROUND_VIA)
    if trip_month(month) not in BABUSAR_OPEN_MONTHS:
        avoid.update(WINTER_VIA)
    vias = [avoid[name] for name in shortest["seasonal_passes"] if name in avoid and avoid[name] not in exclude]
    main, seasonal = shortest, None
    if vias:
        vias = sorted(dict.fromkeys(vias), key=lambda name: _position(shortest["path"], PLACES[name]))
        year_round = _request_route([a, *[point(name) for name in vias], b], mode, exclude)
        if year_round and set(year_round["seasonal_passes"]) < set(shortest["seasonal_passes"]):
            main, seasonal = year_round, shortest
    if mode == "motorcycle" and main["motorway"]:
        used = vias if main is not shortest else []
        bike = _bike_route(main, a, b, mode, exclude, used)
        if bike:
            main = bike  # Same seasonal choice, motorway-free: usable for a motorbike plan.
    result = {"origin": a, "destination": b, "mode": mode, **main}
    if seasonal:
        result["seasonal_alternative"] = seasonal
    # Where the road network stops short (a jeep track or trail beyond a road head such as Dowarian, Raikot
    # Bridge or Sassi), the last leg is reported separately and never routed or timed.
    end, target = main["path"][-1], (destination["lat"], destination["lon"])
    gap = km((end[1], end[0]), target)
    if gap > 1.5:
        to = [destination["lon"], destination["lat"]]
        leg = {"from": end, "to": to, "km": round(gap, 1), "destination": destination["name"], "path": [end, to],
               "mapped": False}
        # The jeep track or trail itself when OpenStreetMap maps it (hike profile, 1 credit); else a straight line.
        trail = _request_route([{"lat": end[1], "lon": end[0]}, destination], "hike", set())
        if (trail and km((trail["path"][-1][1], trail["path"][-1][0]), target) <= 1.5
                and trail["distance_km"] <= max(3 * gap, gap + 5)):
            leg.update(path=trail["path"], mapped=True, trail_km=trail["distance_km"])
        result["offroad"] = leg
    return result


def nearest_towns(place, *, limit=2, within_km=60):
    """Known towns and villages near a place, nearest first: fallback road heads for unroutable points."""
    towns = [(km((lat, lon), (place["lat"], place["lon"])), name) for name, (lat, lon, _, head) in PLACES.items()
             if name != place["name"] and not head and PLACE_INFO.get(name, {}).get("kind", "village") in {"village", "valley"}]
    return [name for distance, name in sorted(towns) if distance <= within_km][:limit]


def weather_point(place):
    """Weather for the place itself, or for its road head when the place is a summit or high pass."""
    info = PLACE_INFO.get(place["name"], {})
    if (info.get("elevation") or 0) > 4500 or info.get("kind") == "peak":
        head = road_point(place)
        if head is not place:
            return head
        towns = nearest_towns(place, limit=1, within_km=40)  # No road head known: the nearest town, not the summit.
        return point(towns[0]) if towns else place
    return place


def _position(path, place):
    """Index of the path point nearest to a place: orders towns and stops along the route."""
    lat, lon = place[0], place[1]
    return min(range(len(path)), key=lambda i: (path[i][1] - lat) ** 2 + (path[i][0] - lon) ** 2)


def _cumulative_km(path):
    total, out = 0.0, [0.0]
    for previous, current in zip(path, path[1:]):
        total += km((previous[1], previous[0]), (current[1], current[0]))
        out.append(total)
    return out


def _kind(categories):
    for category in categories or []:
        for prefix, kind in KIND.items():
            if category.startswith(prefix):
                return kind
    return "place"


def _places(features):
    places = []
    for feature in features or []:
        props = feature.get("properties", {})
        name = ((props.get("name_international") or {}).get("en") or props.get("name") or "").strip()
        if not latin(name) or name.lower() in GENERIC_NAMES:
            continue  # No English name, or only a generic label such as "petrol station".
        try:
            lat, lon = float(props["lat"]), float(props["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if name:
            places.append({"name": name[:80], "lat": lat, "lon": lon, "kind": _kind(props.get("categories")),
                           "address": (props.get("address_line2") or "")[:120]})
    return places


def places_along(route_info, *, per_bucket=2, bucket_km=60):
    """Fuel, stays and sights within 2 km of the route, spread along its whole length."""
    path = route_info["path"]
    data = live_data.fetch(f"{GEOAPIFY}/v2/places", {}, ttl=7 * live_data.DAY, credits=4, keyed=True, body={
        "categories": list(ROUTE_CATEGORIES), "limit": 80,
        "filter": {"type": "polyline", "geometry": {"type": "LineString", "coordinates": path}, "buffer": 2000}})
    if data is None:
        return None
    marks = _cumulative_km(path)
    chosen, counts = [], {}
    for place in _places(data.get("features")):
        at = marks[_position(path, (place["lat"], place["lon"]))]
        slot = (int(at // bucket_km), place["kind"])
        if counts.get(slot, 0) < per_bucket:
            counts[slot] = counts.get(slot, 0) + 1
            chosen.append({**place, "km": round(at)})
    return sorted(chosen, key=lambda place: place["km"])


def places_near(place, interests=(), *, categories=None, limit=30, radius_m=15000):
    wanted = list(categories or dict.fromkeys(
        ["accommodation.hotel", "accommodation.guest_house", "catering.restaurant",
         *[c for interest in interests for c in INTEREST_CATEGORIES.get(interest, ())]]))
    data = live_data.fetch(f"{GEOAPIFY}/v2/places", {
        "categories": ",".join(wanted), "filter": f"circle:{place['lon']},{place['lat']},{radius_m}",
        "bias": f"proximity:{place['lon']},{place['lat']}", "limit": limit},
        ttl=7 * live_data.DAY, credits=ceil(limit / 20), keyed=True)
    return None if data is None else _places(data.get("features"))
