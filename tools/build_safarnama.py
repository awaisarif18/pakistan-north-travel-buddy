"""The art of the passport: the map of the north in pencil and in truck paint, a stamp for every place, the painted travelers, the
badges, and the picture that a shared passport link shows.

    python tools/build_safarnama.py              # all of it, a few minutes
    python tools/build_safarnama.py map stamps   # only some: map, stamps, people, badges, print, link

Needs data/terrain (build_views.py heights), web/content/passport.json (build_passport.py), the drawn views, and the site built once
for its fonts. Writes web/public/passport and web/content/safarnama.json, where every address carries a mark of its content.
"""
from hashlib import sha256
import json
from math import cos, log, pi, radians, sin, tan
from pathlib import Path
import sys
import tempfile

import numpy as np
from PIL import Image, ImageFilter, ImageOps

import build_views as views
from build_passport import EAST, NORTH, SOUTH, WEST
import build_truck as kit
from badge_art import PAINTINGS, pictures
from build_truck import fonts
from paint_finish import finish, noise, pixels, soft
from truck_paintings import HIGH, WIDE, paintings

WEB = Path(__file__).resolve().parent.parent / "web"
OUT, LIST = WEB / "public/passport", WEB / "content/safarnama.json"


def save(image, name, quality=78):
    image.save(OUT / name, quality=quality, method=6, alpha_quality=80)


# ---------- the map ----------
def heights(width):
    (x0, y0), (x1, y1) = views.pixel(NORTH, WEST), views.pixel(SOUTH, EAST)
    part = np.asarray(views.grid()[int(y0):int(y1), int(x0):int(x1)], dtype=np.float32)
    flat = lambda lat: log(tan(pi / 4 + radians(lat) / 2))
    high = round(width * (flat(NORTH) - flat(SOUTH)) / radians(EAST - WEST))
    return soft(np.asarray(Image.fromarray(part).resize((width, high), Image.LANCZOS)), 1.2)


def drawn(ground):
    """The same mountains twice: flat bands of truck paint with a lit and a shaded side, and a pencil sketch on paper."""
    h, w = ground.shape
    s = w / 1080
    gy, gx = np.gradient(soft(ground, 1.2 * s))
    light = np.clip(0.5 - (gx + gy) * 0.0052 * s, 0, 1)
    bands = [(0, (118, 176, 72), (66, 124, 56)), (1500, (150, 190, 76), (84, 136, 60)), (2300, (226, 184, 72), (178, 126, 52)), (3000, (214, 138, 66), (150, 84, 48)),
             (3700, (150, 112, 178), (92, 70, 140)), (4400, (120, 140, 206), (70, 86, 160)), (5000, (250, 246, 238), (176, 200, 236))]
    lit, dark = np.zeros((h, w, 3), np.float32), np.zeros((h, w, 3), np.float32)
    rough = ground + noise(h, w, 9 * s, 9 * s, 3) * 70
    for top, a, b in bands:
        lit[rough >= top], dark[rough >= top] = a, b
    t = np.clip((light - 0.40) / 0.2, 0, 1)
    t = np.where(t > 0.62, 1, np.where(t > 0.34, 0.55, 0))[..., None]
    paint = (lit * t + dark * (1 - t)) * (1 + (noise(h, w, 2 * s, 34 * s, 5) * 0.05 + noise(h, w, 22 * s, 22 * s, 6) * 0.05)[..., None])
    edge, (y, x) = np.clip(np.abs(light - 0.5) * 1.9, 0, 1), np.mgrid[0:h, 0:w]
    hatch = (np.sin((y + x) * 0.9 / s * 1.15 + noise(h, w, 14 * s, 14 * s, 8) * 1.6) > 0.15) * np.clip(0.5 - light, 0, 0.5) * 1.5
    tone = 1 - np.clip(edge * 0.34 * (light < 0.5) + hatch * 0.42 + np.random.default_rng(2).normal(0, 0.018, (h, w)), 0, 0.62)[..., None]
    sketch = np.array([246, 236, 212], np.float32) * tone + np.array([92, 86, 98], np.float32) * (1 - tone)
    return paint, sketch * 0.72 + np.array([248, 239, 217]) * 0.28


def build_map():
    for name, art in zip(("paint", "sketch"), drawn(heights(1600))):
        image = Image.fromarray(art.clip(0, 255).astype(np.uint8))
        for width in (1600, 1080):
            save(image.resize((width, round(width * image.height / image.width)), Image.LANCZOS), f"{name}-{width}.webp", 74)
    for k in range(4):  # Brushy splashes that the browser presses down where someone has been.
        y, x = np.mgrid[0:256, 0:256]
        r = np.hypot(x - 128, y - 128) / 104 + noise(256, 256, 40, 40, k * 9 + 1) * 0.17 + noise(256, 256, 9, 44, k * 9 + 2) * 0.11
        mask = np.zeros((256, 256, 4), np.uint8)
        mask[..., 3] = np.clip((1 - r) * 9, 0, 1) * 255
        save(Image.fromarray(mask, "RGBA"), f"splash-{k}.webp", 80)
    print("map", Image.open(OUT / "paint-1600.webp").size)


# ---------- the stamps ----------
SIDE, COLUMNS, ROWS, CRISP = 300, 8, 5, 1.2
FILL = 'fill="#000"'


def skyline(slug, seed):
    """The place's own skyline, as a rubber stamp would print it."""
    image = Image.open(WEB / f"public/views/{slug}.webp").convert("L")
    w, h = image.size
    side = min(w, h)
    image = image.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)).resize((420, 420))
    grey = np.asarray(ImageOps.autocontrast(image.filter(ImageFilter.GaussianBlur(1.2)), cutoff=4), dtype=float) / 255
    levels = np.select([grey < 0.3, grey < 0.5, grey < 0.7], [1, 0.72, 0.36], 0.06)
    out = np.zeros((420, 420, 4), np.uint8)
    out[..., 3] = (levels * 235).clip(0, 255)
    return Image.fromarray(out, "RGBA")


def stamp(place, picture, i, whole):
    """One stamp in a 300 x 300 square. The large one leaves its foot empty: the page writes the height and the month there (lib/stamps.ts)."""
    name, foot = place["short"].upper(), f'{place["height"]:,} M' if place["height"] else place["kind"].upper()
    foot = foot if whole else ""
    line = lambda size, text, x=150, y=150, weight=800, gap=1: f'<text x="{x}" y="{y}" font-family="Mona" font-weight="{weight}" font-size="{size:.1f}" letter-spacing="{gap}" text-anchor="middle" {FILL}>{text}</text>'
    ring = lambda d, width: f'<path d="{d}" fill="none" stroke="#000" stroke-width="{width}"/>'
    image = lambda clip, x, y, size: f'<clipPath id="c{i}">{clip}</clipPath><image href="{picture}" x="{x}" y="{y}" width="{size}" height="{size}" clip-path="url(#c{i})"/>'
    around = lambda path, size, text, gap: f'<text font-family="Mona" font-weight="800" font-size="{size:.1f}" letter-spacing="{gap}" text-anchor="middle" {FILL}><textPath href="#{path}{i}" startOffset="50%">{text}</textPath></text>'
    if place["shape"] in ("round", "scallop"):
        top = 116 if place["shape"] == "round" else 111
        arcs = f'<defs><path id="t{i}" d="M{150 - top},150A{top},{top} 0 0 1 {150 + top},150"/><path id="b{i}" d="M25,150A125,125 0 0 0 275,150"/></defs>'
        if place["shape"] == "round":
            edge = '<circle cx="150" cy="150" r="143" fill="none" stroke="#000" stroke-width="5"/>'
        else:
            steps = [(150 + (141 + 4.5 * cos(a * 24)) * cos(a), 150 + (141 + 4.5 * cos(a * 24)) * sin(a)) for a in (k * 2 * pi / 480 for k in range(480))]
            edge = ring("M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in steps) + "Z", 4.5)
        return arcs + edge + '<circle cx="150" cy="150" r="96" fill="none" stroke="#000" stroke-width="3"/>' + image('<circle cx="150" cy="150" r="92"/>', 58, 58, 184) + around("t", min(27, 430 / max(12, len(name))), name, 2) + around("b", 20, foot, 1.5) + "".join(f'<circle cx="{x}" cy="150" r="4" {FILL}/>' for x in (30, 270))
    if place["shape"] == "arch":  # The pointed arch of the old forts and mosques, for what stands high.
        arch = lambda k: f"M{24 + k},282V{122 + k * 0.4:.0f}C{24 + k},{66 + k} {96 + k * 0.5:.0f},{44 + k} 150,{8 + k * 1.3:.0f}C{204 - k * 0.5:.0f},{44 + k} {276 - k},{66 + k} {276 - k},{122 + k * 0.4:.0f}V282Z"
        inner = "M38,206V128C38,80 102,62 150,28C198,62 262,80 262,128V206Z"
        return ring(arch(0), 6) + ring(inner, 2.5) + image(f'<path d="{inner}"/>', 38, 8, 224) + line(min(31, 300 / max(8.5, len(name))), name, y=239) + line(21, foot, y=267, weight=700)
    return (f'<rect x="6" y="34" width="288" height="232" rx="12" fill="none" stroke="#000" stroke-width="6"/><rect x="16" y="44" width="268" height="212" rx="6" fill="none" stroke="#000" stroke-width="2"/>'
            + image('<rect x="20" y="92" width="260" height="122"/>', 20, 20, 260) + line(min(30, 292 / max(9, len(name))), name, y=80) + line(21, foot, y=243, weight=700))


def build_stamps():
    places = json.loads((WEB / "content/passport.json").read_text(encoding="utf-8"))["places"]
    (OUT / "stamps").mkdir(parents=True, exist_ok=True)
    each, size = COLUMNS * ROWS, round(SIDE * CRISP)
    with tempfile.TemporaryDirectory() as folder:
        for sheet, whole in ((s, w) for s in range(0, len(places), each) for w in (False, True)):
            some, art = places[sheet:sheet + each], ""
            for i, place in enumerate(some):
                picture = Path(folder, f'{place["slug"]}.png')
                skyline(place["slug"], i).save(picture)
                art += f'<g transform="translate({i % COLUMNS * SIDE} {i // COLUMNS * SIDE})">{stamp(place, picture.as_uri(), i, whole)}</g>'
            w, h = COLUMNS * SIDE, ROWS * SIDE
            shot = pixels(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{art}</svg>', w, h, CRISP, fonts())[..., 3]
            for i, place in enumerate(some):
                x, y, seed = i % COLUMNS * size, i // COLUMNS * size, sheet + i
                worn = np.clip(1.15 - 0.5 * np.clip(noise(size, size, 5, 5, seed) + noise(size, size, 44, 44, seed + 500) * 0.9 - 0.5, 0, 1) - 0.25 * np.clip(noise(size, size, 2, 2, seed + 900) - 0.3, 0, 1), 0, 1)
                print_ = np.zeros((size, size, 4), np.uint8)
                print_[..., 3] = (shot[y:y + size, x:x + size] * worn * 255).clip(0, 255)
                image = Image.fromarray(print_, "RGBA")
                save(image.resize((132, 132), Image.LANCZOS) if whole else image, f'stamps/{place["slug"]}{"-small" if whole else ""}.webp', 60)
    made = list((OUT / "stamps").glob("*.webp"))
    print("stamps", len(made), sum(f.stat().st_size for f in made) // 1024, "KB")


# ---------- the travelers ----------
LINE = 'stroke="#0f2350" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"'
NAVY = "#0f2350"


def dot(x, y, r, fill, extra=""):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" {extra}/>'


def path(d, fill="none", extra=LINE):
    return f'<path d="{d}" fill="{fill}" {extra}/>'


def traveler(skin, shade, cloth, trim, top="hair", head="", hair="#2b1c14", eyes="open", beard="", pack="", sky="#35a4ee", ground="#8b93c9", mouth="smile", extra=""):
    """A painted traveler, for anyone who would rather not show their own face. Gives the person, and the sky behind them."""
    behind = f'<rect width="200" height="200" fill="{sky}"/>' + path("M0,140L45,70L78,118L120,52L165,112L200,80V200H0Z", ground, "") + path("M45,70L32,92L45,86L55,92L62,94ZM120,52L102,79L118,72L134,82L142,80Z", "#fff", "") + path("M0,168Q50,146 100,164T200,158V200H0Z", "#0d8a45", "")
    s = ""
    if top == "dupatta":
        s += path("M48,96C44,38 156,38 152,96C160,140 168,170 172,206H28C32,170 40,140 48,96Z", head)
    elif top in ("long", "cap-long", "beanie-long", "bucket-long"):
        s += path("M56,92C50,40 150,40 144,92C146,120 156,140 158,168Q100,182 42,168C44,140 54,120 56,92Z", hair)
    s += path("M22,206C24,158 62,146 86,142H114C138,146 176,158 178,206Z", cloth)
    if pack:  # The straps of a rucksack.
        s += path("M52,153C48,172 50,190 52,206H70C67,186 66,166 70,147Z", pack) + path("M148,153C152,172 150,190 148,206H130C133,186 134,166 130,147Z", pack) + dot(61, 178, 4, "#ffd21f", LINE.replace('"4"', '"2.5"')) + dot(139, 178, 4, "#ffd21f", LINE.replace('"4"', '"2.5"'))
    s += path("M86,142Q100,164 114,142L111,124H89Z", shade)
    if trim:
        s += f'<path d="M80,146Q100,178 120,146" fill="none" stroke="{trim}" stroke-width="7" stroke-linecap="round"/>' + "".join(dot(100, y, 2.6, trim) for y in (176, 187, 198))
    if top != "dupatta" and "long" not in top:
        s += path("M63,92C54,86 54,108 64,110Z", skin) + path("M137,92C146,86 146,108 136,110Z", skin)
    s += f'<ellipse cx="100" cy="98" rx="38" ry="44" fill="{skin}" {LINE}/>' + path("M128,70C138,92 136,122 112,139C134,134 140,108 137,88Z", shade, 'opacity=".75"')
    if beard == "full":
        s += path("M63,102C64,148 84,156 100,156C116,156 136,148 137,102C130,116 118,112 100,111C82,112 70,116 63,102Z", hair)
    elif beard == "moustache":
        s += path("M78,114Q90,104 100,111Q110,104 122,114Q110,118 100,115Q90,118 78,114Z", hair, LINE.replace('"4"', '"2.5"'))
    brow = hair if beard != "full" or hair != "#e9e6df" else "#e9e6df"
    if eyes == "shades":
        s += f'<path d="M64,91H95V100C95,114 66,114 64,100ZM105,91H136V100C134,114 105,114 105,100ZM95,94H105" fill="{NAVY}" stroke="#ffd21f" stroke-width="3.5" stroke-linejoin="round"/>' + path("M70,96L80,96M111,96L121,96", "none", 'stroke="#9bd3ee" stroke-width="3" stroke-linecap="round"')
    elif eyes == "happy":
        s += path("M77,99Q85,91 93,99M107,99Q115,91 123,99", "none")
    else:
        s += "".join(dot(x, 98, 5, NAVY) + dot(x + 1.6, 96.2, 1.6, "#fff") for x in (85, 115))
        if eyes == "lashes":
            s += path("M76,95L80,97M124,95L120,97", "none", LINE.replace('"4"', '"3"'))
        if eyes == "glasses":
            s += f'<g fill="none" stroke="#b3401d" stroke-width="3.5"><circle cx="84" cy="98" r="13"/><circle cx="116" cy="98" r="13"/><path d="M97,97Q100,94 103,97"/></g>'
    if eyes != "shades":
        s += f'<path d="M75,85Q84,79 93,84M107,84Q116,79 125,85" fill="none" stroke="{brow}" stroke-width="4.5" stroke-linecap="round"/>'
    s += path("M100,101Q96,110 101,112", "none", f'stroke="{NAVY}" stroke-width="3" stroke-linecap="round" opacity=".7"') if beard != "moustache" else ""
    low = 125 if beard == "full" else 121
    s += path(f"M84,{low}Q100,{low + 17} 116,{low}Z", "#fff", LINE.replace('"4"', '"3.5"')) if mouth == "smile" else path(f"M87,{low + 1}Q100,{low + 11} 113,{low + 1}", "none")
    s += dot(74, 113, 6.5, "#ef4a5c", 'opacity=".42"') + dot(126, 113, 6.5, "#ef4a5c", 'opacity=".42"')
    if top in ("pakol", "pakol-feather"):
        s += path("M56,72C54,38 146,38 144,72Z", head) + path("M50,70Q100,52 150,70Q155,84 147,87Q100,70 53,87Q45,84 50,70Z", head) + path("M64,78Q100,66 136,78", "none", 'stroke="#fff" stroke-width="3" opacity=".5"')
        if top == "pakol-feather":
            s += path("M132,66C138,40 152,26 166,20C168,38 156,56 140,70Z", "#fff") + path("M136,66L160,28", "none", LINE.replace('"4"', '"2"'))
    elif top in ("beanie", "beanie-long"):
        s += path("M58,78C54,28 146,28 142,78Z", head) + "".join(path(f"M{x},42V66", "none", f'stroke="{trim or "#fff"}" stroke-width="4" opacity=".6"') for x in (80, 100, 120)) + path("M54,72Q100,58 146,72V87Q100,72 54,87Z", trim or "#fff") + dot(100, 33, 11, trim or "#fff", LINE)
    elif top == "dupatta":
        s += path("M61,96C58,48 142,48 139,96C134,76 118,66 100,61C82,66 66,76 61,96Z", hair)
        s += path("M58,94C58,50 82,44 100,44C118,44 142,50 142,94C148,70 140,40 100,38C60,40 52,70 58,94Z", head) + "".join(dot(63 + i * 12.3, 66 - 15 * sin(pi * (i + 0.4) / 6.8), 3, "#ffd21f") for i in range(7)) + path("M60,142C78,172 122,172 146,138C150,160 120,184 92,180C70,178 58,160 60,142Z", head)
    elif top in ("cap", "cap-long"):
        s += path("M60,76C60,36 140,36 140,76Z", head) + path("M54,76Q100,60 160,80Q152,90 141,85Q100,71 60,85Z", trim or "#fff")
    elif top in ("bucket", "bucket-long"):
        s += path("M66,66C66,36 134,36 134,66Z", head) + path("M62,62Q100,52 138,62L156,84Q100,66 44,84Z", head) + path("M66,62Q100,53 134,62", "none", f'stroke="{trim or "#fff"}" stroke-width="5"')
    elif top == "turban":
        s += path("M54,80C44,40 84,26 104,30C138,30 158,54 146,80Q100,62 54,80Z", head) + path("M56,74Q96,40 144,50M54,64Q84,38 120,34M70,70Q110,52 147,66", "none", LINE.replace('"4"', '"3"')) + path("M140,70C156,88 154,118 150,140L136,136C142,112 140,92 134,76Z", head)
    elif top == "long":
        s += path("M58,96C52,44 148,40 142,96C140,74 124,66 112,58C98,72 72,70 58,96Z", hair)
    elif top == "curls":
        s += "".join(dot(100 + 42 * cos(a), 76 + 33 * sin(a), 14, hair, LINE) for a in (pi + k * pi / 7 for k in range(8))) + "".join(dot(100 + 24 * cos(a), 66 + 16 * sin(a), 13, hair) for a in (pi + k * pi / 4 for k in range(5)))
    else:
        s += path("M60,92C52,42 146,36 141,92C136,72 124,70 112,58C96,70 72,68 60,92Z", hair)
    return s + extra, behind


CAMERA = f'<g transform="translate(58 158)">{path("M0,8H18L23,0H42L47,8H66V46H0Z", "#3a4358")}{dot(33, 27, 14, "#9bd3ee", LINE)}{dot(33, 27, 6, NAVY)}{dot(56, 15, 3, "#ffd21f")}</g>'
CUP = f'<g transform="translate(128 150)">{path("M0,8H34L29,48H5Z", "#fbf7ec")}{path("M2,22H32L28.500,45H5.500Z", "#b5642a", "")}{path("M10,0q-5,-9 0,-17M22,0q-5,-9 0,-17", "none", LINE.replace("#0f2350", "#fff"))}</g>'
# Twelve people, women and men, with their own clothes and colouring. The order is fixed: a passport remembers the number.
PEOPLE = [
    ("Chitrali cap and sunglasses", dict(skin="#d9a066", shade="#b97c45", cloth="#1277d4", trim="#ffd21f", top="pakol", head="#c98d4f", eyes="shades", sky="#35a4ee")),
    ("Red dupatta", dict(skin="#e8b98a", shade="#cd9460", cloth="#b52a7c", trim="#ffd21f", top="dupatta", head="#d81e27", eyes="lashes", sky="#8fd0f8")),
    ("Wool hat and beard", dict(skin="#c98d5c", shade="#a86c3e", cloth="#0d8a45", trim="#fff", top="beanie", head="#f5831f", beard="full", pack="#d81e27", sky="#9bd3ee")),
    ("Cap and long hair", dict(skin="#efc79a", shade="#d6a271", cloth="#f5831f", trim="#fff", top="cap-long", head="#0d8a45", eyes="lashes", pack="#1277d4", sky="#35a4ee")),
    ("Camera round the neck", dict(skin="#b97a48", shade="#96592d", cloth="#d81e27", trim="", hair="#1c1410", sky="#8fd0f8", extra=CAMERA)),
    ("Yellow dupatta and sunglasses", dict(skin="#dca877", shade="#bb834f", cloth="#35a4ee", trim="#fff", top="dupatta", head="#ffc21f", eyes="shades", sky="#f7b27c", ground="#a8748c")),
    ("White beard and feathered cap", dict(skin="#d2995f", shade="#ad733d", cloth="#7a4a2a", trim="#f6e3b8", top="pakol-feather", head="#f4ead2", hair="#e9e6df", beard="full", eyes="happy", sky="#f7b27c", ground="#a8748c")),
    ("Wool hat and long hair", dict(skin="#e3b07f", shade="#c38a58", cloth="#5d3f8f", trim="#ffd21f", top="beanie-long", head="#d81e27", hair="#4a2a18", eyes="happy", sky="#9bd3ee", extra=CUP)),
    ("Sun hat and moustache", dict(skin="#a86a3c", shade="#864c24", cloth="#f6e3b8", trim="#b3401d", top="bucket", head="#0a6a38", beard="moustache", hair="#1c1410", pack="#3a4358", sky="#ffd27a", ground="#c98a5a")),
    ("Green dupatta and glasses", dict(skin="#c68a58", shade="#a1683a", cloth="#f4ead2", trim="#0d8a45", top="dupatta", head="#0f7a6a", eyes="glasses", sky="#bfe6f5")),
    ("Turban", dict(skin="#b87845", shade="#94562a", cloth="#14284a", trim="#ffd21f", top="turban", head="#e8452c", beard="moustache", hair="#1c1410", eyes="open", sky="#8fd0f8")),
    ("Curly hair and glasses", dict(skin="#e9bd8f", shade="#cb9564", cloth="#0f7a6a", trim="#ffd21f", top="curls", hair="#3a2014", eyes="glasses", pack="#f5831f", sky="#f2a7b8", ground="#9d7fb0")),
]


def build_people():
    columns, side, scale = 4, 200, 2.4
    w, h = columns * side, len(PEOPLE) // columns * side
    for name, whole in (("person", True), ("cut", False)):
        art = ""
        for i, (_, look) in enumerate(PEOPLE):
            person, behind = traveler(**look)
            art += f'<svg x="{i % columns * side}" y="{i // columns * side}" width="{side}" height="{side}" viewBox="0 0 200 200">{behind if whole else ""}{person}</svg>'
        picture = finish(pixels(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{art}</svg>', w, h, scale), scale, wobble=0.5, worn=0.35, seed=21)
        each = round(side * scale)
        for i in range(len(PEOPLE)):
            one = picture.crop((i % columns * each + 2, i // columns * each + 2, (i % columns + 1) * each - 2, (i // columns + 1) * each - 2))
            save(one.convert("RGB") if whole else one, f"{name}-{i + 1}.webp", 84)
    print("people", len(PEOPLE))


# ---------- the badges ----------
def build_badges():
    """Each in a ring of petals: in colour, and grey for one that is still to be earned."""
    (OUT / "badges").mkdir(parents=True, exist_ok=True)
    art, columns, side, scale = pictures(), 6, 224, 3
    subjects = paintings(kit)
    for name, painting in PAINTINGS.items():
        middle_x, middle_y, cut = subjects[painting][1]  # The part that its round window on the truck shows.
        k, left, top = 168 / cut, middle_x - cut / 2, middle_y - cut / 2
        art[name] = f'<image href="{(WEB / f"public/truck/art-{painting}.webp").as_uri()}" x="{16 - left * k:.1f}" y="{16 - top * k:.1f}" width="{WIDE * k:.1f}" height="{HIGH * k:.1f}"/>'
    rows, sheet = -(-len(art) // columns), ""
    petals = "".join(kit.turned(100 + 80 * cos(i * pi / 8), 100 + 80 * sin(i * pi / 8), i * 22.5, kit.petal(25, 13, ["#ffd21f", "#d81e27", "#0d8a45", "#f5831f"][i % 4], "#fff", 2)) for i in range(16))
    for i, drawing in enumerate(art.values()):
        sheet += (f'<svg x="{i % columns * side}" y="{i // columns * side}" width="{side}" height="{side}" viewBox="-12 -12 224 224">{petals}<clipPath id="b{i}"><circle cx="100" cy="100" r="78"/></clipPath><g clip-path="url(#b{i})">{drawing}</g>'
                  '<circle cx="100" cy="100" r="79" fill="none" stroke="#ffd21f" stroke-width="9"/><circle cx="100" cy="100" r="79" fill="none" stroke="#d81e27" stroke-width="2.5" stroke-dasharray="6 6"/></svg>')
    w, h, each = columns * side, rows * side, round(side * scale)
    picture = finish(pixels(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{sheet}</svg>', w, h, scale), scale, wobble=0.45, worn=0.3, seed=33)
    for i, name in enumerate(art):
        one = picture.crop((i % columns * each, i // columns * each, (i % columns + 1) * each, (i // columns + 1) * each))
        save(one, f"badges/{name}-big.webp", 80)
        one = one.resize((336, 336), Image.LANCZOS)
        save(one, f"badges/{name}.webp", 82)
        pale = np.asarray(one, dtype=np.float32).copy()
        grey = pale[..., :3] @ np.array([0.3, 0.59, 0.11], dtype=np.float32)
        pale[..., :3] = (150 + (grey - 110) * 0.42)[..., None] * np.array([1.0, 0.975, 0.91], dtype=np.float32)
        pale[..., 3] *= 0.62
        save(Image.fromarray(pale.clip(0, 255).astype(np.uint8), "RGBA"), f"badges/{name}-off.webp", 74)
    print("badges", len(art), sum(f.stat().st_size for f in (OUT / "badges").glob("*.webp")) // 1024, "KB")


# ---------- the fine lines of a passport page ----------
def build_print():
    """What is printed on every page before the first stamp: waves that repeat, and a rosette of turning curves."""
    waves = "".join(f'<path d="M0,{y}q45,{-lift} 90,0t90,0" stroke="{c}"/>' for y, lift, c in ((18, 30, "#b2222a"), (44, 22, "#1c3f8c"), (69, 14, "#146842")))
    (OUT / "waves.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="78" viewBox="0 0 180 78"><g fill="none" stroke-width="1.1" opacity=".3">{waves}</g></svg>\n', encoding="utf-8", newline="\n")
    curves = ""
    for k, (size, deep, folds, c) in enumerate(((188, 0.16, 12, "#146842"), (150, 0.24, 9, "#b2222a"), (108, 0.34, 7, "#1c3f8c"), (64, 0.4, 5, "#a86f05"))):
        for turn in range(6):
            points = []
            for i in range(241):
                a = 2 * pi * i / 240
                r = size * (1 - deep + deep * cos(folds * a + turn * pi / 3))
                points.append(f"{200 + r * cos(a + turn * 0.02):.1f},{200 + r * sin(a + turn * 0.02):.1f}")
            curves += f'<path d="M{"L".join(points)}Z" stroke="{c}"/>'
    (OUT / "rosette.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g fill="none" stroke-width=".7">{curves}</g></svg>\n', encoding="utf-8", newline="\n")
    print("print", (OUT / "rosette.svg").stat().st_size // 1024, "KB")


# ---------- the picture of a shared link ----------
def build_link():
    """What WhatsApp shows for a passport link, without what is someone's own: their map, traveler, name and number (lib/preview.ts puts them in)."""
    w, h = 1200, 630
    waves = "".join(f'<path d="M-20,{y}' + "".join(f"q45,{-34 + (y // 26 % 3) * 9} 90,0t90,0" for _ in range(7)) + f'" fill="none" stroke="{["#b2222a", "#1c3f8c", "#146842"][y // 26 % 3]}" stroke-width="2"/>' for y in range(20, 660, 26))
    words = lambda x, y, size, text, colour="#13233f", weight=700: f'<text x="{x}" y="{y}" font-family="Mona" font-weight="{weight}" font-size="{size}" fill="{colour}">{text}</text>'
    art = (f'<defs><radialGradient id="p" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#fbf3df"/><stop offset=".75" stop-color="#f0e2c2"/><stop offset="1" stop-color="#e2cfa6"/></radialGradient></defs><rect width="{w}" height="{h}" fill="url(#p)"/><g opacity=".16">{waves}</g>'
           + words(64, 92, 35, "A passport of the north") + words(64, 480, 42, "of 159 places painted", "#13233f", 800) + words(64, 572, 27, "Paint yours at north.awaisarif.tech", "#7d0c13")
           + '<rect x="560" y="46" width="594" height="538" fill="#3c280a" opacity=".16" rx="4" transform="translate(6 12)"/><rect x="560" y="46" width="594" height="538" fill="#fff"/>')
    image = pixels(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{art}</svg>', w, h, 1, fonts())
    Image.fromarray((image[..., :3] * 255 + 0.5).astype(np.uint8)).save(OUT / "link.webp", quality=90, method=6)
    # The sign over a crew truck, for the same pictures: the server has no Urdu letters.
    sign = "".join(f'<text x="{400 + d}" y="{92 + d}" font-family="Urdu" font-size="60" text-anchor="middle" direction="rtl" fill="{c}">دیکھ مگر پیار سے</text>' for d, c in ((4, "#e02229"), (2, "#e02229"), (0, "#ffc814")))
    crown = pixels(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 150">{sign}</svg>', 800, 150, 1, fonts())
    save(Image.fromarray((crown * 255 + 0.5).astype(np.uint8), "RGBA"), "crown.webp", 86)
    print("link")


def main():
    wanted = sys.argv[1:] or ["map", "stamps", "people", "badges", "print", "link"]
    OUT.mkdir(parents=True, exist_ok=True)
    for part in wanted:
        {"map": build_map, "stamps": build_stamps, "people": build_people, "badges": build_badges, "print": build_print, "link": build_link}[part]()
    mark = lambda data: sha256(data).hexdigest()[:8]
    art = {f.stem: f"/passport/{f.name}?v={mark(f.read_bytes())}" for f in sorted([*OUT.glob("*.webp"), *OUT.glob("*.svg")])}
    badges = mark(b"".join(f.read_bytes() for f in sorted((OUT / "badges").glob("*.webp"))))
    stamps = mark(b"".join(f.read_bytes() for f in sorted((OUT / "stamps").glob("*.webp"))))  # One mark for all of them, so the page does not carry 318 addresses.
    size = Image.open(OUT / "paint-1600.webp").size
    LIST.write_text(json.dumps({"stamps": stamps, "badges": badges, "shape": round(size[1] / size[0], 4), "people": [name for name, _ in PEOPLE], "art": art}, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("all", sum(f.stat().st_size for f in OUT.rglob("*.webp")) // 1024, "KB")


if __name__ == "__main__":
    main()
