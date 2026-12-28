"""Draw the view from each place, from measured terrain heights, as a flat-ink print (web/public/views).

    python tools/build_views.py heights              # once: public AWS Terrain Tiles, zoom 11, kept in data/terrain
    python tools/build_views.py views [--only slug]  # one picture per place with a map point, and web/content/views.json
    python tools/build_views.py hero                 # the landing page's range, as data the browser lights by itself
    python tools/build_views.py road                 # the Karakoram Highway's climb (one routing request)

No photos and no model calls. The camera stands a little above the place and looks where the skyline is richest; a peak is
drawn from a few kilometres away. A peak's name appears only when the drawn surface at that point really is that peak.
"""

import argparse
import io
import json
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from math import asinh, atan2, cos, degrees, floor, pi, radians, sin, tan
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TERRAIN = ROOT / "data" / "terrain"
GRID = TERRAIN / "north.npy"
CONTENT = ROOT / "web" / "content"
VIEWS = ROOT / "web" / "public" / "views"
ZOOM, BOX = 11, (33.6, 37.3, 71.0, 77.6)  # South, north, west, east.
SIZE, THUMB = (1600, 800), (640, 320)
# Name, lat, lon, height (m). Checked against the terrain grid before use (see peaks()).
PEAKS = [("K2", 35.8808, 76.5151, 8611), ("Nanga Parbat", 35.2375, 74.5892, 8126), ("Broad Peak", 35.8117, 76.5653, 8051),
         ("Distaghil Sar", 36.3258, 75.1878, 7885), ("Masherbrum", 35.6411, 76.3056, 7821), ("Batura Sar", 36.5103, 74.5228, 7795),
         ("Rakaposhi", 36.1425, 74.4892, 7788), ("Tirich Mir", 36.2553, 71.8417, 7708), ("Haramosh", 35.8400, 74.8975, 7409),
         ("Spantik", 36.0571, 74.9661, 7027), ("Diran", 36.1203, 74.6616, 7266), ("Laila Peak", 35.5912, 76.4054, 6096),
         ("Falak Sar", 35.6792, 72.7796, 5957), ("Malika Parbat", 34.8060, 73.7240, 5290)]
FACING = {"fairy-meadows": (170, 330), "concordia-and-k2-base-camp": (8, 320)}  # The view a place is famous for, when the richest skyline is another: direction, height of the camera.
COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"]

tile_x = lambda lon: (lon + 180) / 360 * 2 ** ZOOM
tile_y = lambda lat: (1 - asinh(tan(radians(lat))) / pi) / 2 * 2 ** ZOOM
X0, Y0 = floor(tile_x(BOX[2])), floor(tile_y(BOX[1]))


def heights():
    TERRAIN.mkdir(parents=True, exist_ok=True)
    xs, ys = range(X0, floor(tile_x(BOX[3])) + 1), range(Y0, floor(tile_y(BOX[0])) + 1)

    def tile(xy):
        path = TERRAIN / f"{ZOOM}-{xy[0]}-{xy[1]}.png"
        for attempt in range(4):
            try:
                if not path.exists():
                    path.write_bytes(urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{xy[0]}/{xy[1]}.png", timeout=20).read())
                a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)
                return xy, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            except Exception:  # noqa: BLE001 - a failed or broken download: fetch it again.
                path.unlink(missing_ok=True)
                time.sleep(1 + attempt)
        raise RuntimeError(f"tile {xy}")
    grid = np.zeros((len(ys) * 256, len(xs) * 256), np.int16)
    with ThreadPoolExecutor(12) as pool:
        for (x, y), a in pool.map(tile, [(x, y) for x in xs for y in ys]):
            grid[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = np.where(a < 150, 150, a).round()
    np.save(GRID, grid)
    print("heights:", grid.shape, grid.min(), grid.max())


_grid = None


def grid():
    global _grid
    if _grid is None:
        _grid = np.load(GRID, mmap_mode="r")
    return _grid


def pixel(lat, lon):
    return (tile_x(lon) - X0) * 256, (tile_y(lat) - Y0) * 256


def at(x, y):
    """Terrain height at grid positions, blended between the four nearest samples."""
    g = grid()
    x, y = np.clip(x, 0, g.shape[1] - 1.01), np.clip(y, 0, g.shape[0] - 1.01)
    i, j = np.asarray(x).astype(np.int32), np.asarray(y).astype(np.int32)
    u, v = x - i, y - j
    return (g[j, i] * (1 - u) + g[j, i + 1] * u) * (1 - v) + (g[j + 1, i] * (1 - u) + g[j + 1, i + 1] * u) * v


def look(lat, lon, azimuth, *, fov=95, lift=140, size=SIZE, horizon=0.72, steep=1.15, near=90, step=0.0035):
    """What a camera there sees: for every picture point its distance, height and surface direction."""
    w, h = size
    x, y = pixel(lat, lon)
    metres = 156543.03 * cos(radians(lat)) / 2 ** ZOOM
    eye = float(at(np.array([x]), np.array([y]))[0]) + lift
    turn = np.radians(azimuth + fov * (np.arange(w) / (w - 1) - 0.5))
    distance = [float(near)]
    while distance[-1] < 170_000:
        distance.append(distance[-1] + max(30, distance[-1] * step))
    distance = np.array(distance)
    dx, dy = np.sin(turn) / metres, -np.cos(turn) / metres
    ground = at(x + distance[:, None] * dx, y + distance[:, None] * dy)
    drop = distance[:, None] ** 2 * 0.87 / (2 * 6.371e6)  # The Earth's curve, less the bending of light.
    focal = w / radians(fov)
    rows = h * horizon - (ground - eye - drop) / distance[:, None] * steep * focal
    ridge = np.minimum.accumulate(rows, 0)
    depth = np.full((h, w), np.nan, np.float32)
    r = np.arange(h)
    for c in range(w):
        k = np.searchsorted(-ridge[:, c], -r, side="left")
        k1 = np.clip(k, 1, len(distance) - 1)
        upper, lower = ridge[k1 - 1, c], ridge[k1, c]
        t = np.clip((upper - r) / np.maximum(upper - lower, 1e-3), 0, 1)
        depth[:, c] = np.where(k < len(distance), distance[k1 - 1] + (distance[k1] - distance[k1 - 1]) * t, np.nan)
    sky = np.isnan(depth)
    d = np.where(sky, 1, depth)
    px, py = x + d * dx, y + d * dy
    s = 1.2
    east, south = (at(px + s, py) - at(px - s, py)) / (2 * s * metres), (at(px, py + s) - at(px, py - s)) / (2 * s * metres)
    n = np.sqrt(east ** 2 + south ** 2 + 1)
    return {"depth": depth, "sky": sky, "height": at(px, py), "normal": np.stack([-east / n, -south / n, 1 / n]), "eye": eye, "focal": focal, "steep": steep,
            "horizon": horizon, "azimuth": azimuth, "fov": fov, "lat": lat, "lon": lon, "metres": metres, "skyline": np.clip(ridge[-1], 0, h)}


# ---------- inks ----------
rgb = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float)
LIGHT = {  # Sky from the top down; snow, rock and green from shade to full light; the colour distance fades into.
    "dawn": {"sky": ["#28476f", "#3b5f88", "#5f7fa3", "#8d9bb8", "#bdb0c2", "#e6bdbd", "#f8cfb8", "#fde0c2"], "haze": "#d5b7c3",
             "snow": ["#6a7fae", "#a3a6c9", "#f1b5ae", "#ffe9d6"], "rock": ["#2a3b5e", "#4d5677", "#a87478", "#e0a183"], "green": ["#1b3547", "#2d5258", "#628070", "#a9a67c"]},
    "day": {"sky": ["#1c6189", "#2a769d", "#418cb0", "#62a4c1", "#88bdd1", "#aed3de", "#cfe5e8", "#e6f1ee"], "haze": "#a9c9d6",
            "snow": ["#6f97bd", "#a9c5dc", "#e8f0f3", "#ffffff"], "rock": ["#34506a", "#5f7180", "#a08d7c", "#d6b48c"], "green": ["#174a4b", "#2a6a5c", "#5a9168", "#a5b871"]},
    "dusk": {"sky": ["#1b355a", "#27476f", "#44608a", "#70779a", "#a38a9f", "#d49c93", "#f0b088", "#fbcb98"], "haze": "#d3a29b",
             "snow": ["#5b6c96", "#a08fae", "#f3a98a", "#ffe3c4"], "rock": ["#1f2f4f", "#3f4668", "#a4615c", "#e58e62"], "green": ["#132a3c", "#1f4450", "#54705c", "#b1935c"]},
    "moon": {"sky": ["#0c1a33", "#10223f", "#152c4d", "#1d395d", "#29496f", "#395b80", "#4c6f92", "#6485a3"], "haze": "#3c5c80",
             "snow": ["#31507c", "#5678a3", "#93b0cd", "#dbe8f1"], "rock": ["#0e1c33", "#1a2d49", "#33496a", "#5c7492"], "green": ["#0a1a2b", "#10293a", "#1f4350", "#3c6468"]},
}


def cover(view):
    """Where the land is under snow and where it is green."""
    flat, height = view["normal"][2], view["height"]
    dry = min(1, max(0, (view["lat"] - 35.0) / 0.7))  # Forest climbs far higher in Kaghan and Swat than in Hunza.
    return height + (flat - 0.75) * 1300 > 4500 + 200 * dry, height + (0.8 - flat) * 700 < 3500 - 750 * dry


def ink(view, light, sun, sun_height=17):
    inks = LIGHT[light]
    h, w = view["sky"].shape
    a, b = radians(sun), radians(sun_height)
    slope = view["normal"] * np.array([1.5, 1.5, 1])[:, None, None]  # Deeper relief than nature's, as an engraver would.
    lit = (slope * np.array([sin(a) * cos(b), -cos(a) * cos(b), sin(b)])[:, None, None]).sum(0) / np.sqrt((slope ** 2).sum(0))
    level = np.digitize(lit, [-0.1, 0.08, 0.24, 0.4, 0.56, 0.74])  # Seven inks, mixed from the four below.
    snow, green = cover(view)
    colour = lambda name: np.array([np.interp(np.arange(7) / 2, np.arange(4), [rgb(c)[i] for c in inks[name]]) for i in range(3)]).T[level]
    land = np.where(snow[..., None], colour("snow"), np.where(green[..., None], colour("green"), colour("rock")))
    fade = np.digitize(np.nan_to_num(view["depth"], nan=1e6), [3500, 9000, 18000, 32000, 55000, 90000])[..., None] * 0.12
    land = land * (1 - fade) + rgb(inks["haze"]) * fade
    stops = np.array([rgb(c) for c in inks["sky"]])
    t = np.clip(np.arange(h) / (h * (view["horizon"] - 0.06)), 0, 1) * (len(stops) * 2 - 1.01)
    fine = np.array([np.interp(np.arange(len(stops) * 2) / 2, np.arange(len(stops)), stops[:, i]) for i in range(3)]).T
    picture = np.repeat(fine[t.astype(int)][:, None], w, 1)
    picture[~view["sky"]] = land[~view["sky"]]
    return Image.fromarray(picture.clip(0, 255).astype(np.uint8))


# ---------- choosing and naming ----------
def bearing(lat1, lon1, lat2, lon2):
    east = (lon2 - lon1) * cos(radians((lat1 + lat2) / 2))
    return degrees(atan2(east, lat2 - lat1)) % 360, 111_195 * ((lat2 - lat1) ** 2 + east ** 2) ** 0.5


def peaks():
    """Each peak moved to the terrain's own summit nearby; left out when the terrain has no such summit there."""
    found = []
    for name, lat, lon, height in PEAKS:
        x, y = pixel(lat, lon)
        r = 22  # About 1.4 km.
        patch = np.asarray(grid()[int(y) - r:int(y) + r, int(x) - r:int(x) + r])
        j, i = np.unravel_index(patch.argmax(), patch.shape)
        if height - 450 <= patch[j, i] <= height + 120:
            found.append((name, int(x) - r + i, int(y) - r + j, int(patch[j, i])))
        else:
            print(f"peak left out: {name}, terrain says {patch[j, i]} m")
    return found


def named(view, summits):
    """Peaks whose own slopes are on the skyline in this picture."""
    h, w = view["sky"].shape
    x, y = pixel(view["lat"], view["lon"])
    labels = []
    for name, px, py, height in summits:
        away = ((px - x) ** 2 + (py - y) ** 2) ** 0.5 * view["metres"]
        if not 1500 < away < 130_000:
            continue
        turn = (degrees(atan2(px - x, -(py - y))) - view["azimuth"] + 180) % 360 - 180
        col = (turn / view["fov"] + 0.5) * (w - 1)
        row = h * view["horizon"] - (height - view["eye"] - away ** 2 * 0.87 / (2 * 6.371e6)) / away * view["steep"] * view["focal"]
        if not (0.03 * w < col < 0.97 * w and 0.05 * h < row < h):
            continue
        # The summit may hide just behind its own crest, so the crest carries the name if it is high on the same mountain.
        crest = view["skyline"][int(col)]
        shown = min(h - 1, int(max(row, crest)) + 3)
        distance, ground = view["depth"][shown, int(col)], view["height"][shown, int(col)]
        if abs(row - crest) < 0.05 * h and abs(distance - away) < 0.18 * away and ground > height - 1300:
            labels.append({"name": name, "x": round(col / w, 4), "y": round(float(crest) / h, 4)})
    labels.sort(key=lambda p: p["y"])
    kept = []
    for label in labels:  # The higher one keeps its name when two would overlap.
        if all(abs(label["x"] - k["x"]) > 0.11 for k in kept):
            kept.append(label)
    return kept


def score(view):
    """Prefer a high, varied skyline with depth behind it and no hillside filling the picture."""
    h, w = view["sky"].shape
    line = view["horizon"] - view["skyline"] / h
    depth = np.nan_to_num(view["depth"], nan=0)
    upper = depth[: int(h * 0.7)]
    close = ((upper > 0) & (upper < 1800)).mean()
    rough = np.abs(np.diff(line)).mean() * w
    snow = ((view["height"] > 4700) & ~view["sky"]).mean()
    bands = len(np.unique(np.digitize(depth[::4, ::4], [1, 1500, 4000, 9000, 18000, 35000, 70000])))
    return 2.2 * min(line.mean(), 0.42) + 0.10 * min(rough, 3) + 1.1 * snow + 0.06 * bands - 3.5 * close - 2 * max(0, line.max() - 0.62)


def draw(place):
    small = (200, 100)
    lat, lon = place["pin"]["lat"], place["pin"]["lon"]
    summits = peaks_once()
    if place["kind"] == "Peak":
        best = None
        x, y = pixel(lat, lon)
        for back in range(0, 360, 15):
            for away in (8000, 12000):
                m = 156543.03 * cos(radians(lat)) / 2 ** ZOOM
                cx, cy = x + sin(radians(back)) * away / m, y - cos(radians(back)) * away / m
                clat = degrees(np.arctan(np.sinh(pi * (1 - 2 * (cy / 256 + Y0) / 2 ** ZOOM))))
                clon = (cx / 256 + X0) / 2 ** ZOOM * 360 - 180
                v = look(clat, clon, (back + 180) % 360, size=small, lift=500, fov=70, step=0.012)
                middle = v["depth"][:, 92:108]
                seen = (np.abs(middle - away) < 0.12 * away).mean()
                value = score(v) + 2.5 * seen + (v["horizon"] - v["skyline"][92:108].min() / 100)
                if best is None or value > best[0]:
                    best = (value, clat, clon, (back + 180) % 360, back)
        _, lat, lon, azimuth, back = best
        settings, words = {"lift": 500, "fov": 70}, f"{place['name']} from the {COMPASS[round(back / 45) % 8]}"
    else:
        options = [(score(look(lat, lon, a, size=small, lift=lift, step=0.012)) - lift / 2500, a, lift) for lift in (120, 320, 650) for a in range(0, 360, 12)]
        azimuth, lift = FACING.get(place["slug"]) or max(options)[1:]
        settings, words = {"lift": lift}, f"Looking {COMPASS[round(azimuth / 45) % 8]} from {place['pin']['label']}"
    view = look(lat, lon, azimuth, size=(SIZE[0] * 3 // 2, SIZE[1] * 3 // 2), **settings)
    # Light from the side shows the shape of the land. Each light stands where the sun or moon can really be.
    side = lambda sun: abs(abs((sun - azimuth + 180) % 360 - 180) - 78)
    light, sun = min((("dawn", 85), ("dusk", 278), ("day", 150), ("day", 212), ("moon", 180)), key=lambda o: side(o[1]) + (14 if o[0] == "moon" else 0))
    picture = ink(view, light, sun)
    VIEWS.mkdir(parents=True, exist_ok=True)
    picture.resize(SIZE, Image.LANCZOS).save(VIEWS / f"{place['slug']}.webp", quality=74, method=6)
    picture.resize(THUMB, Image.LANCZOS).save(VIEWS / f"{place['slug']}-small.webp", quality=72, method=6)
    return place["slug"], {"words": words, "light": light, "peaks": named(view, summits)}


_summits = None


def peaks_once():
    global _summits
    if _summits is None:
        _summits = peaks()
    return _summits


def views(only=()):
    rows = [p for p in json.loads((CONTENT / "places.json").read_text(encoding="utf-8"))["places"] if p["pin"]]
    path = CONTENT / "views.json"
    done = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    todo = [p for p in rows if p["slug"] in only] if only else [p for p in rows if p["slug"] not in done]
    start = time.time()
    with ProcessPoolExecutor(6) as pool:
        for slug, entry in pool.map(draw, todo):
            done[slug] = entry
    keep = {p["slug"] for p in rows}
    path.write_text(json.dumps({s: done[s] for s in sorted(done) if s in keep}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for picture in VIEWS.glob("*.webp"):  # Pictures of places that no longer have a page.
        if picture.stem.removesuffix("-small") not in keep | {"hero", "hero-data"}:
            picture.unlink()
    print(f"{len(todo)} views in {time.time() - start:.0f} s")


# ---------- the landing page ----------
HERO = {"lat": 35.3880, "lon": 74.5780, "azimuth": 170, "fov": 78, "lift": 330, "horizon": 0.86}  # Nanga Parbat from Fairy Meadows.


def hero():
    """The view as data, not as a picture: surface direction, height, haze and outline, so the page can move the sun."""
    where = {k: v for k, v in HERO.items() if k not in ("lat", "lon", "azimuth")}
    view = look(HERO["lat"], HERO["lon"], HERO["azimuth"], size=(3200, 1800), step=0.002, near=60, **where)
    ink(view, "dusk", 278).resize((1600, 900), Image.LANCZOS).save(VIEWS / "hero.webp", quality=76, method=6)
    land = ~view["sky"]
    haze = np.digitize(np.nan_to_num(view["depth"], nan=1e6), [3500, 9000, 18000, 32000, 55000, 90000]) / 6
    snow, green = cover(view)
    layers = [view["normal"][0] / 2 + 0.5, view["normal"][1] / 2 + 0.5, snow.astype(float), green.astype(float), haze * 0.8 + 0.1, land.astype(float)]
    top = int(np.floor(view["skyline"].min() / 1800 * 20)) / 20  # The rows above the highest summit are only sky.
    rows = slice(int(top * 1800), None)
    sheets = []
    for layer in layers[:-1]:  # Carry the land's edge values up into the sky, so nothing bleeds across the outline.
        layer = np.where(land, layer, np.take_along_axis(layer, np.clip(np.ceil(view["skyline"]), 0, 1799).astype(int)[None, :], 0))
        sheets.append(layer[rows])
    sheets.append(layers[-1][rows])
    images = [Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((1600, round(a.shape[0] / 2)), Image.LANCZOS) for a in sheets]
    atlas = Image.new("L", (1600, sum(i.height for i in images)))
    for n, image in enumerate(images):
        atlas.paste(image, (0, n * image.height))
    atlas.save(VIEWS / "hero-data.webp", quality=93, method=6)
    data = {"azimuth": HERO["azimuth"], "latitude": HERO["lat"], "top": top, "peaks": named(view, peaks_once()), "light": LIGHT}
    (CONTENT / "hero.json").write_text(json.dumps(data) + "\n", encoding="utf-8")
    print("hero:", atlas.size, (VIEWS / "hero-data.webp").stat().st_size // 1024, "KB,", (VIEWS / "hero.webp").stat().st_size // 1024, "KB", data["peaks"])


def road():
    """The Karakoram Highway from Islamabad to the Chinese border: the road's own line, with the terrain's height under it."""
    import sys
    sys.path.insert(0, str(ROOT))
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    import geo
    stops = ["Islamabad", "Abbottabad", "Mansehra", "Besham", "Dasu", "Chilas", "Raikot Bridge", "Jaglot", "Gilgit", "Minapin", "Karimabad", "Attabad Lake", "Gulmit", "Passu", "Sost", "Khunjerab Pass"]
    found = geo.route(geo.point("Islamabad"), geo.point("Khunjerab Pass"), "Car", month="January")
    path = np.array(found["path"], float)  # Longitude, latitude or the reverse: the north's longitudes are above 70.
    lon, lat = (path[:, 0], path[:, 1]) if path[0, 0] > 60 else (path[:, 1], path[:, 0])
    leg = np.hypot(np.diff(lat), np.diff(lon) * np.cos(np.radians(lat[:-1]))) * 111.195
    along = np.concatenate([[0], np.cumsum(leg)])
    along *= found["distance_km"] / along[-1]
    at_km = np.arange(0, along[-1], 2.0)
    la, lo = np.interp(at_km, along, lat), np.interp(at_km, along, lon)
    height = np.array([float(at(*map(np.array, pixel(a, b)))) for a, b in zip(la, lo)])
    height = np.array([height[max(0, i - 3): i + 4].min() for i in range(len(height))])  # The road runs in the valley floor, not on the slope beside it.
    height = np.convolve(np.pad(height, 2, mode="edge"), np.ones(5) / 5, "valid")
    last = geo.height(stops[-1])  # The smoothing above shaves the pass off: climb to its real height over the last 12 km.
    height[-7:] = np.linspace(height[-7], last, 7)
    towns = []
    for name in stops:
        if name not in geo.PLACES:
            continue
        a, b = geo.PLACES[name][:2]
        i = int(np.argmin(np.hypot(la - a, (lo - b) * cos(radians(a)))))
        towns.append({"name": "Hunza" if name == "Karimabad" else name, "km": int(at_km[i]), "height": geo.height(name)})
    (CONTENT / "road.json").write_text(json.dumps({"km": round(found["distance_km"]), "every": 2, "heights": [int(round(h)) for h in height], "towns": towns}) + "\n", encoding="utf-8")
    print("road:", round(found["distance_km"]), "km", towns)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("step", choices=("heights", "views", "hero", "road"))
    parser.add_argument("--only", nargs="*", default=())
    args = parser.parse_args()
    {"heights": heights, "views": lambda: views(args.only), "hero": hero, "road": road}[args.step]()
