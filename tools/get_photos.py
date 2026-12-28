"""Real photos for the place pages, from Wikimedia Commons, only under licences that allow reuse with credit.

    python tools/get_photos.py find              # candidates for every place, into data/photos/found.json
    python tools/get_photos.py sheets            # numbered contact sheets to look at (a person or model with eyes chooses)
    python tools/get_photos.py keep              # downloads the choices in tools/photo_choices.json, resized, with credits

A search result is only a candidate: Commons files are often of a neighbouring valley, so nothing is used unseen.
"""

import html
import io
import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "data" / "photos"
CONTENT = ROOT / "web" / "content"
API = "https://en.wikipedia.org/w/api.php?"  # Its file search includes the whole of Wikimedia Commons.
AGENT = "travel-guide-photo-tool/1.0"
FREE = re.compile(r"^(?:CC0|CC BY(?:-SA)? \d\.\d(?: [a-z-]+)?|CC BY(?:-SA)?|Public domain)\b", re.IGNORECASE)
COUNTRY = re.compile(r"pakistan|gilgit|baltistan|hunza|skardu|chitral|swat|kashmir|kaghan|naran|karakor|hindu ?kush|khyber|kpk|astore|nagar|ghizer|himalaya|diamer|neelum|nathia|murree|galliyat|kohistan|\bdir\b", re.IGNORECASE)
NOT_A_VIEW = re.compile(r"\bmaps?\b|logo|flag|diagram|portrait|stamp|coat of arms|satellite|\bISS\d*|landsat|locator|poster|screenshot|book|plan of|chart|flower|bird|insect|butterfly|species|flora|specimen|aircraft|airline|boeing|protest|ceremony|minister|president", re.IGNORECASE)


def fetch(url):
    """curl waits and retries by itself when the server is busy, and picks an address that works."""
    return subprocess.run(["curl", "-sfL", "-4", "--retry", "3", "--retry-delay", "8", "-m", "60", "-A", AGENT, url], check=True, capture_output=True).stdout


def ask(**query):
    return json.loads(fetch(API + urlencode({"action": "query", "format": "json", "formatversion": 2, **query}))).get("query", {})


def details(titles, width=330):
    rows = ask(titles="|".join(titles), prop="imageinfo", iiprop="url|size|mime|extmetadata", iiurlwidth=width,
               iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|ImageDescription|Categories").get("pages", [])
    return {p["title"]: p for p in rows if p.get("imageinfo")}


plain = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def candidates(place, names, titles, known):
    words = sorted({n for n in names if len(n) > 3} | {place["name"]}, key=len, reverse=True)
    core = re.compile("|".join(re.escape(re.sub(r"^lake | (?:lake|valley|pass|peak|meadows?|fort)$", "", w, flags=re.IGNORECASE)) for w in words), re.IGNORECASE)
    rows = []
    for title in titles:
        info = known.get(title, {}).get("imageinfo", [{}])[0]
        meta = {k: plain(v.get("value")) for k, v in info.get("extmetadata", {}).items()}
        about = f"{title} {meta.get('ImageDescription', '')} {meta.get('Categories', '')}"
        w, h = info.get("width", 0), info.get("height", 1)
        if info.get("mime") != "image/jpeg" or w < 1400 or not 1.2 <= w / h <= 2.6 or not FREE.match(meta.get("LicenseShortName", "")) or NOT_A_VIEW.search(title):
            continue
        named = 3 * bool(core.search(title)) + 2 * bool(core.search(meta.get("Categories", ""))) + bool(core.search(meta.get("ImageDescription", "")))
        if named < 2 or not COUNTRY.search(about):
            continue
        quality = 3 * bool(re.search(r"featured|quality images|valued", meta.get("Categories", ""), re.IGNORECASE)) + 1.5 * bool(re.search("wiki loves", meta.get("Categories", ""), re.IGNORECASE))
        rows.append({"title": title, "thumb": info["thumburl"].split("?")[0], "url": info["url"].split("?")[0], "page": info["descriptionurl"], "width": w, "height": h, "licence": meta["LicenseShortName"],
                     "licence_url": info["extmetadata"].get("LicenseUrl", {}).get("value", ""), "artist": meta.get("Artist", "")[:90], "about": meta.get("ImageDescription", "")[:180],
                     "score": named + quality + min(w, 5000) / 2500})
    return sorted(rows, key=lambda r: -r["score"])[:6]


def find():
    """Titles per place come from one slow curl run (see docs/WEB.md); this reads about the likeliest, fifty to a request."""
    places = {p["slug"]: p for p in json.loads((CONTENT / "places.json").read_text(encoding="utf-8"))["places"]}
    names = {}
    for name, slug in json.loads((CONTENT / "names.json").read_text(encoding="utf-8")).items():
        names.setdefault(slug, []).append(name)
    titles = json.loads((WORK / "titles.json").read_text(encoding="utf-8")) if (WORK / "titles.json").exists() else {}
    for path in (WORK / "s").glob("*.json"):
        try:
            titles[path.stem] = [r["title"] for r in json.loads(path.read_text(encoding="utf-8"))["query"]["search"]]
        except (ValueError, KeyError):
            print("no answer for", path.stem)
    good = {}
    for slug, rows in titles.items():
        words = re.sub(r"-(?:lake|valley|pass|peak|meadows?|fort|and|base|camp|waterfall|la)(?=-|$)", "", slug).split("-")
        rows = [t for t in rows if re.search(r"\.jpe?g$", t, re.IGNORECASE) and not NOT_A_VIEW.search(t)]
        good[slug] = sorted(rows, key=lambda t: -sum(w in t.lower() for w in words))[:6]
    path = WORK / "known.json"
    known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    todo = [t for t in dict.fromkeys(t for rows in good.values() for t in rows) if t not in known]
    print(len(good), "places,", len(todo), "photos to read about", flush=True)
    for n in range(0, len(todo), 50):
        try:
            known.update(details(todo[n:n + 50]))
        except subprocess.CalledProcessError as error:
            print("stopped by the server, run again later:", error.returncode)
            break
        path.write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")
        print("read", len(known), flush=True)
        time.sleep(6)
    done = {slug: candidates(places.get(slug, {"name": slug.replace("-", " ").title()}), names.get(slug, []), rows, known) for slug, rows in good.items()}
    (WORK / "found.json").write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
    print(sum(bool(r) for r in done.values()), "places with candidates;", sum(map(len, done.values())), "photos")


def sheets():
    """Rows of ten places, up to six numbered candidates each."""
    from PIL import Image, ImageDraw, ImageFont
    found = {s: r for s, r in json.loads((WORK / "found.json").read_text(encoding="utf-8")).items() if r}
    (WORK / "thumbs").mkdir(exist_ok=True)

    def thumb(row):
        path = WORK / "thumbs" / (re.sub(r"\W+", "_", row["title"])[:120] + ".jpg")
        try:
            if not path.exists():
                path.write_bytes(fetch(row["thumb"]))
            return path
        except subprocess.CalledProcessError:
            return None  # Shown as a gap; run `sheets` again to try it once more.
    with ThreadPoolExecutor(2) as pool:
        paths = dict(zip([r["title"] for rows in found.values() for r in rows], pool.map(thumb, [r for rows in found.values() for r in rows])))
    font = ImageFont.load_default(17)
    slugs = list(found)
    for n in range(0, len(slugs), 10):
        part = slugs[n:n + 10]
        sheet = Image.new("RGB", (6 * 226, len(part) * 172), "white")
        draw = ImageDraw.Draw(sheet)
        for y, slug in enumerate(part):
            draw.text((4, y * 172 + 1), slug, "black", font)
            for x, row in enumerate(found[slug]):
                if not paths[row["title"]]:
                    continue
                im = Image.open(paths[row["title"]]).convert("RGB")
                im.thumbnail((222, 148))
                sheet.paste(im, (x * 226, y * 172 + 22))
                draw.rectangle((x * 226, y * 172 + 22, x * 226 + 18, y * 172 + 42), "black")
                draw.text((x * 226 + 5, y * 172 + 22), str(x + 1), "white", font)
        sheet.save(WORK / f"sheet-{n // 10:02}.jpg", quality=82)
    print(len(slugs), "places on", (len(slugs) + 9) // 10, "sheets")


def keep():
    """Fetch the chosen photos, sized for the site, and write down who took them and under which licence."""
    from PIL import Image, ImageOps
    choices = json.loads((ROOT / "tools" / "photo_choices.json").read_text(encoding="utf-8"))
    found = json.loads((WORK / "found.json").read_text(encoding="utf-8"))
    names = {p["slug"]: p["name"] for p in json.loads((CONTENT / "places.json").read_text(encoding="utf-8"))["places"]}
    out = ROOT / "web" / "public" / "photos"
    out.mkdir(parents=True, exist_ok=True)
    (WORK / "large").mkdir(parents=True, exist_ok=True)

    path = WORK / "large.json"
    large = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    todo = [t for t in dict.fromkeys(c["title"] for rows in choices.values() for c in rows) if t not in large]
    for n in range(0, len(todo), 50):
        large.update({t: p["imageinfo"][0]["thumburl"].split("?")[0] for t, p in details(todo[n:n + 50], 1920).items()})
        path.write_text(json.dumps(large), encoding="utf-8")
        time.sleep(5)

    def one(job):
        slug, n, choice = job
        row = next((r for rows in found.values() for r in rows if r["title"] == choice["title"]), None)
        if not row:
            raise SystemExit(f"{slug}: {choice['title']} is not among the photos found")
        file, source = slug if n == 0 else f"{slug}-{n + 1}", WORK / "large" / (re.sub(r"\W+", "_", row["title"])[:120] + ".jpg")
        if not source.exists():
            source.write_bytes(fetch(large[row["title"]]))
        im = ImageOps.exif_transpose(Image.open(source)).convert("RGB")
        width = min(1360, im.width)
        im.resize((width, round(im.height * width / im.width)), Image.LANCZOS).save(out / f"{file}.webp", quality=60, method=4)
        im.resize((560, round(im.height * 560 / im.width)), Image.LANCZOS).save(out / f"{file}-small.webp", quality=62, method=4)
        artist = re.sub(r"^(?:Photographer|User):?\s*|\s*\(talk\).*$|https?://\S+", "", row["artist"]).strip(" ,") or "Unknown photographer"
        return slug, {"file": file, "width": width, "height": round(im.height * width / im.width), "alt": choice.get("alt") or names.get(slug, slug), "focus": choice.get("focus", 50),
                      "artist": artist, "licence": row["licence"], "licence_url": row["licence_url"], "page": row["page"]}
    jobs = [(slug, n, c) for slug, rows in choices.items() for n, c in enumerate(rows)]
    photos = {}
    with ThreadPoolExecutor(2) as pool:
        for slug, photo in pool.map(one, jobs):
            photos.setdefault(slug, []).append(photo)
    wanted = {p["file"] for rows in photos.values() for p in rows}
    for path in out.glob("*.webp"):
        if path.stem.removesuffix("-small") not in wanted:
            path.unlink()
    (CONTENT / "photos.json").write_text(json.dumps(photos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (CONTENT / "photographed.json").write_text(json.dumps({s: rows[0]["focus"] for s, rows in photos.items()}) + "\n", encoding="utf-8")
    print(len(photos), "places,", len(jobs), "photos,", sum(p.stat().st_size for p in out.glob("*.webp")) // 1_000_000, "MB")


if __name__ == "__main__":
    {"find": find, "sheets": sheets, "keep": keep}[sys.argv[1]]()
