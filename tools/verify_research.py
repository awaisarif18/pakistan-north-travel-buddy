"""Check researched place data against its sources, then re-score coverage with the checked facts.

Run:  python tools/verify_research.py data/research/pilot

For every fact and relation in <dir>/*.json it fetches the URL and looks for the quote on the page:
  verified    the quote is on the page (after normalising case, quotes, dashes and spacing)
  close       at least 80% of the quote appears as one run of words on the page (small edits, cut-offs)
  (verified and close also need one of the value's numbers, if it has any, to be in the quote)
  value_only  the quote is not there, but every number in the value is on the page (counts as weak, not covered)
  not_on_page the page loaded and neither the quote nor the value's numbers are on it
  unreachable the page could not be fetched (blocked, dead link, timeout); needs a manual check
Trust labels, from the checked facts:
  confirmed   numeric field: 2+ checked sources on different sites, or 1 official source; other fields: 1 checked source
  single      numeric field with only one checked non-official source
  traveller   only video or forum sources
  stale       newest checked source is older than 3 years
  weak        only value_only matches; not counted as covered
Places whose status is not "identified" get no research coverage.
Writes <dir>/VERIFICATION.md and <dir>/verification.json. Pages are cached in <dir>/_pages/.
"""

import hashlib
import html
import json
import re
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coverage_audit as ca  # noqa: E402

NUMERIC = {"elevation", "distance_time", "cost", "trek_duration"}
CHECKED = {"verified", "close"}
COUNTED = {"confirmed", "single", "stale", "traveller"}  # Trust labels that count toward coverage; "weak" does not.
STALE_BEFORE = "2023-12"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/131.0 Safari/537.36", "Accept-Language": "en-US,en;q=0.9"}
PLAIN_UA = {"User-Agent": "travel-guide-research-check/1.0 (python-requests)"}


class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self._skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "svg"):
            self._skip += 1
        if tag == "meta":  # Descriptions and og tags often carry a video's caption.
            a = dict(attrs)
            if a.get("content") and (a.get("name") or a.get("property") or "").lower() in (
                    "description", "og:description", "twitter:description", "og:title"):
                self.parts.append(a["content"])

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "svg") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def norm(text):
    text = html.unescape(text).lower()
    text = text.translate(str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}))
    text = re.sub(r"(?<=\d),(?=\d{3})", "", text)  # 5,098 -> 5098
    text = re.sub(r"(?<=\d)\.(?=\d)", "_", text)  # keep decimals together: 4.5 -> 4_5
    text = re.sub(r"[^\w\s]", " ", text)  # Punctuation and link markup gaps ("baltistan , pakistan") are noise.
    return re.sub(r"\s+", " ", text).strip()


def page_text(url, cache_dir):
    """Page text, normalised; cached on success only, so a re-run retries failures."""
    cache = cache_dir / (hashlib.sha1(url.encode()).hexdigest()[:16] + ".txt")
    if cache.exists():
        return cache.read_text(encoding="utf-8"), ""
    err = ""
    for headers in (UA, PLAIN_UA):  # Some sites refuse browser-like agents (Wikipedia 429), others refuse scripts.
        try:
            r = requests.get(url, headers=headers, timeout=20)
            time.sleep(1)
            if r.status_code >= 400:
                err = f"HTTP {r.status_code}"
                continue
            if "html" in r.headers.get("content-type", "html"):
                p = _Text()
                p.feed(r.text)
                text = " ".join(p.parts)
                # YouTube keeps the full description and chapter titles in embedded JSON, not in visible HTML.
                for m in re.finditer(r'"shortDescription":("(?:[^"\\]|\\.)*")', r.text):
                    text += " " + json.loads(m.group(1))
            else:
                text = r.text
            text = norm(text)
            cache.write_text(text, encoding="utf-8")
            return text, ""
        except Exception as e:  # noqa: BLE001 - any failure means a manual check
            err = str(e)[:200]
    return None, err


def longest_run(quote_words, page):
    best = 0
    for i in range(len(quote_words)):
        for j in range(len(quote_words), i + best, -1):
            if " ".join(quote_words[i:j]) in page:
                best = j - i
                break
    return best


def check(item, cache_dir):
    url = item.get("url", "")
    if not url.startswith("http"):
        return "unreachable", "no url"
    page, err = page_text(url, cache_dir)
    if page is None:
        return "unreachable", err
    quote = norm(item.get("quote", "")).strip(" .,")
    nums = re.findall(r"(?<![a-z\d_])\d+(?:_\d+)?", norm(item.get("value", item.get("detail", ""))))
    # A real quote without any of the claimed numbers proves nothing (any, not all: values may add unit conversions).
    backs_value = not nums or any(re.search(rf"(?<![\d_]){n}(?![\d_])", quote) for n in nums)
    if quote and quote in page and backs_value:
        return "verified", ""
    words = quote.split()
    if words and backs_value and longest_run(words, page) >= 0.8 * len(words):
        return "close", ""
    if nums and all(re.search(rf"(?<![\d_]){n}(?![\d_])", page) for n in nums):
        return "value_only", ""
    return "not_on_page", ""


def trust(field, facts):
    ok = [f for f in facts if f["check"] in CHECKED]
    if not ok:
        return "weak" if any(f["check"] == "value_only" for f in facts) else ""
    if all(f.get("source_type") in ("video", "forum") for f in ok):
        return "traveller"
    newest = max((f.get("published") or "unknown") for f in ok)
    if newest != "unknown" and newest < STALE_BEFORE and not any(f.get("published") == "unknown" for f in ok):
        return "stale"
    if field in NUMERIC:
        sites = {urlparse(f["url"]).netloc.removeprefix("www.") for f in ok}
        if len(sites) < 2 and not any(f.get("source_type") == "official" for f in ok):
            return "single"
    return "confirmed"


def guide_row(place, rows):
    key = place.lower().split(" (")[0]
    for r in rows:
        if r["place"].lower().split(" (")[0] == key:
            return r
    for r in rows:
        if key in r["place"].lower() or r["place"].lower().split(" (")[0] in key:
            return r
    return None


def main(folder):
    folder = Path(folder)
    cache_dir = folder / "_pages"
    cache_dir.mkdir(exist_ok=True)
    rows = ca.audit()
    results, catalogues = [], []
    for path in sorted(folder.glob("*.json")):
        if path.name == "verification.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if "packages" in data and "place" not in data:  # An operator catalogue, not a place.
            for pack in data["packages"]:
                pack["check"], pack["check_note"] = check({**pack, "value": pack.get("price", "")}, cache_dir)
            catalogues.append({"file": path.name, **data})
            continue
        # Coordinates, trek waypoints and approved-operator packages are checked like facts.
        extras = []
        for c in (data.get("identity") or {}).get("coord_sources") or []:
            extras.append(("coordinate", c))
        for wp in data.get("waypoints") or []:
            extras.append(("waypoint", wp))
        for op in data.get("operators") or []:
            extras.append(("operator", op))
        for label, item in extras:
            if item.get("url") and item.get("quote"):
                value = item.get("price", "") if label == "operator" else ""
                item["check"], item["check_note"] = check({**item, "value": value}, cache_dir)
            else:
                item["check"], item["check_note"] = "no_source", ""
        fields = {}
        for field, facts in (data.get("facts") or {}).items():
            for f in facts:
                f["check"], f["check_note"] = check(f, cache_dir)
            fields[field] = {"facts": facts, "trust": trust(field, facts)}
        rels = data.get("relations") or []
        for rel in rels:
            rel["check"], rel["check_note"] = check(rel, cache_dir)
        row = guide_row(data["place"], rows)
        kind = row["kind"] if row else "trek"
        applicable = ca.APPLIES[kind]
        guide_cov = set(row["covered"]) if row else set()
        identified = data.get("status") == "identified"  # Facts about a place we can't pin down don't count.
        research_cov = {k for k, v in fields.items() if identified and v["trust"] in COUNTED and k in applicable}
        total = sum(ca.FIELDS[f][1] for f in applicable)
        score = lambda s: round(100 * sum(ca.FIELDS[f][1] for f in s & set(applicable)) / total)  # noqa: E731
        results.append({"file": path.name, "place": data["place"], "status": data.get("status"), "kind": kind,
                        "guide_place": row["place"] if row else None, "identity": data.get("identity"),
                        "fields": fields, "relations": rels, "not_found": data.get("not_found", []),
                        "conflicts": data.get("conflicts", []), "notes": data.get("notes", ""),
                        "waypoints": data.get("waypoints") or [], "operators": data.get("operators") or [],
                        "depth": data.get("depth", "full"),
                        "coverage_guide": score(guide_cov), "coverage_research": score(research_cov),
                        "coverage_combined": score(guide_cov | research_cov),
                        "still_missing": [f for f in applicable if f not in guide_cov | research_cov]})
    (folder / "verification.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    if catalogues:
        (folder / "operators_verification.json").write_text(json.dumps(catalogues, ensure_ascii=False, indent=1),
                                                            encoding="utf-8")
    write_report(folder, results, catalogues)


def write_report(folder, results, catalogues=()):
    all_items = [f for r in results for v in r["fields"].values() for f in v["facts"]] + \
                [rel for r in results for rel in r["relations"]]
    counts = {k: sum(i["check"] == k for i in all_items) for k in
              ("verified", "close", "value_only", "not_on_page", "unreachable")}
    out = ["# Research verification", "",
           f"{len(results)} places, {len(all_items)} sourced items (facts and relations).", "",
           "| Check | Items |", "|---|---|"] + [f"| {k} | {v} |" for k, v in counts.items()]
    extra = [(label, i) for r in results for label, key in (("coordinate source", None), ("waypoint", "waypoints"),
                                                             ("Apricot package", "operators"))
             for i in ((r.get("identity") or {}).get("coord_sources") or [] if key is None else r.get(key, []))]
    extra += [("catalogue package", p) for c in catalogues for p in c.get("packages", [])]
    if extra:
        out += ["", "| Coordinates, waypoints, operators | verified | close | value_only | not_on_page | unreachable | no_source |",
                "|---|---|---|---|---|---|---|"]
        for label in dict.fromkeys(l for l, _ in extra):
            items = [i for l, i in extra if l == label]
            out.append(f"| {label} ({len(items)}) | " + " | ".join(str(sum(i.get('check') == k for i in items)) for k in
                       ("verified", "close", "value_only", "not_on_page", "unreachable", "no_source")) + " |")
    out += ["", "## Coverage before and after", "",
            "| Place | Status | Kind | Guide | Research | Combined | Still missing |", "|---|---|---|---|---|---|---|"]
    for r in sorted(results, key=lambda r: r["coverage_combined"]):
        out.append(f"| {r['place']} | {r['status']} | {r['kind']} | {r['coverage_guide']}% | {r['coverage_research']}% | "
                   f"{r['coverage_combined']}% | {', '.join(ca.FIELDS[f][0] for f in r['still_missing']) or '—'} |")
    out += ["", "## Items that failed or need a manual check", ""]
    for r in results:
        bad = [(k, f) for k, v in r["fields"].items() for f in v["facts"] if f["check"] in ("not_on_page", "unreachable")]
        bad += [("relation:" + rel.get("type", ""), rel) for rel in r["relations"] if rel["check"] in ("not_on_page", "unreachable")]
        if bad:
            out.append(f"**{r['place']}**")
            out += [f"- {k}: {f['check']} — {f.get('value', f.get('target', ''))} — {f.get('url', '')} {f.get('check_note', '')}"
                    for k, f in bad]
            out.append("")
    out += ["## Trust per field", ""]
    for r in results:
        labels = ", ".join(f"{k}={v['trust'] or 'none'}" for k, v in r["fields"].items())
        out.append(f"- **{r['place']}**: {labels}")
    (folder / "VERIFICATION.md").write_text("\n".join(out) + "\n", encoding="utf-8")
    print("\n".join(out[:12]))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/research/pilot")
