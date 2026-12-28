"""Write the website's place pages (web/content/places.json) from the guide and the field notes.

    python tools/build_place_pages.py write [--only slug ...] [--force]   # model calls, resumable
    python tools/build_place_pages.py finish                               # no calls: reviewed corrections, thin pages out
    python tools/build_place_pages.py check                                # no calls: re-check every number and name

The guide speaks to its owner ("you've already done Rakaposhi"), so its text cannot be published as it is. The app's
model rewrites the passages about one place, and a page is kept only when
1. every number, name and month in it is in that place's own passages, and
2. a second reading finds no sentence that the passages do not support, or that is about another place.
Prices are left out: they go stale, and the assistant answers them with their source.
"""

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tools")]

import coverage_audit as audit
import geo
from build_field_notes import COMMON, MONTHS, norm_num

GUIDE = ROOT / "data" / "pages.json"
NOTES = ROOT / "knowledge" / "field_notes"
OUT = ROOT / "web" / "content" / "places.json"
WORK = ROOT / "data" / "place_pages"  # Local: rejected drafts, for a person to look at.
BATCH = 5
MAX_WORDS = 650
TEXTS = ("lead", "getting_there", "visit", "stay", "tips")
FACTS = ("season", "duration", "difficulty", "height")
KIND = {"town": "Town", "valley": "Valley", "sight": "Sight", "trek": "Trek"}
KIND_WORD = [("Valley", r"valley$"), ("Base camp", r"base camp|concordia"), ("Lake", r"\blakes?\b|saiful muluk|ratti gali"), ("Pass", r"\bpass\b|\b(?:la|an)$"),
             ("Meadow", r"meadows?|banda|maidon|siri paye|gabin jaba"), ("Glacier", r"glacier"),
             ("Peak", r"\bpeak\b|\bsar$|parbat|musalla|miranjani|mushkpuri|kini chiish|^rakaposhi$|malubiting"), ("Waterfall", r"waterfall"), ("Fort", r"\bfort\b"),
             ("Plateau", r"^deosai$")]
# Places whose map point is a neighbour's: the pin carries that neighbour's name, and no height is shown.
PIN_AT = {"Hunza": "Karimabad", "Rakaposhi": "Minapin", "Rakaposhi Base Camp": "Minapin", "Chapursan": "Zood Khun",
          "Kaghan Valley": "Naran", "Neelum Valley": "Sharda", "Swat": "Mingora", "Kalash Valleys": "Bumburet",
          "Galliyat": "Nathia Gali", "Rondu": "Dambudas", "Haramosh": "Haramosh"}
PIN_LABEL = {"Haramosh": "Kutwal Lake"}
SAME_AS = {"Ishkoman": "Ishkoman Valley", "Chogo Lungma Glacier": "Chogolungma Glacier", "Kharmang": "Kharmang Valley", "Rama Meadows": "Rama",
           "Kutwal Lake": "Haramosh", "Babusar Pass": "Babusar Top", "Kumrat Valley": "Kumrat", "Yarkhun": "Yarkhun Valley",
           "Nathiagali": "Nathia Gali", "Kachura Lakes": "Kachura", "Machlu": "Machlu Valley"}
TITLE = {"Swat": "Swat Valley", "Hunza": "Hunza Valley", "Kharmang": "Kharmang Valley", "Chapursan": "Chapursan Valley", "Ishkoman": "Ishkoman Valley",
         "Astore": "Astore Valley", "Naltar": "Naltar Valley", "Haramosh": "Haramosh Valley", "Yarkhun": "Yarkhun Valley", "Rondu": "Rondu Valley",
         "Saiful Muluk": "Lake Saiful Muluk", "Ratti Gali": "Ratti Gali Lake", "Kini Chiish (Black Mountain)": "Kini Chiish",
         "Ladai Peak (Ladi Peak)": "Ladai Peak", "Neel Fairy Lake (Haveli)": "Neel Fairy Lake", "Blue Lake (Baltistan)": "Blue Lake"}
REGION_FIX = {"Satrangi Lake": "4", "Feroza Lake": "4", "Turgil Meadows": "4", "Sheesha Lake": "4", "Murree": "8", "Abbottabad": "8", "Sor Laspur": "7", "Shandur Pass": "7",
              "Ishkoman": "4", "Chatorkhand": "4", "Karambar Lake": "4", "Karambar Pass": "4", "Darkot Pass": "4", "Phander": "4", "Yasin Valley": "4", "Thandiani": "8",
              "Naltar": "4", "Besham": "4", "Golen Gol": "7", "Bashkargol Lake": "7"}
REGION = {"1": ("hunza-nagar", "Hunza and Nagar"), "2": ("skardu-baltistan", "Skardu and Baltistan"), "3": ("astore-nanga-parbat", "Astore and Nanga Parbat"),
          "4": ("gilgit-kohistan", "Gilgit, Ghizer and Kohistan"), "5": ("kaghan-neelum", "Kaghan, Neelum and Hazara"), "6": ("swat-kumrat", "Swat, Kalam and Kumrat"),
          "7": ("chitral-kalash", "Chitral and Kalash"), "8": ("galliyat", "Galliyat")}
REGION["9"] = REGION["5"]  # Allai has one page.


# Read by a person, and changed for a reason. Every edit must still find its text, or `finish` stops.
LEFT_OUT = {"hiran-bhaag-meadows", "kooh-lake",  # Other names for Thorsay Meadows and Andrab Lake.
            "altit-fort", "baltit-fort", "malubiting", "sheerin-maidon-lake", "peryan-sar", "khun-meadows", "dadar-chitta", "dir", "timergara",
            "chakdara", "abbottabad", "adhra-lake", "arwa-lake", "aghost-bar-glacier", "kala-chashma", "zaghi-chatt-lake", "shahzore-banda",
            "broad-peak", "hispar", "crystal-lake", "shatung-pass", "gabral"}  # Said nothing about the place itself.
MIN_WORDS = 55
NO_HEIGHT = {"palogha"}  # The map point is up the valley from the village.
KERAN = ("Athmuqam, Sharda, Kel, Keran", "Athmuqam, Keran, Sharda, Kel")  # The guide's order is wrong: Keran comes well before Sharda.
EDITS = {
    # The Rupal Face is on the far, southern side of Nanga Parbat and cannot be seen from the Fairy Meadows side.
    "fairy-meadows": [(", with views of the Rupal Face, described as the largest mountain face on earth, from Reflection Point along the way", ", passing Reflection Point along the way")],
    "raikot-bridge": [(", with views of the Rupal Face from Reflection Point along the way", ", passing Reflection Point along the way")],
    "nanga-parbat-base-camp": [(", with views of the Rupal Face along the way", ""), (", with views of the Rupal Face from Reflection Point along the way", ", passing Reflection Point along the way"),
                               ("The draw is the Rupal Face, described as the largest mountain face on earth, seen from Reflection Point on the way to base camp.", "The walk passes Reflection Point on the way to base camp.")],
    "neelum-valley": [KERAN], "athmuqam": [("Athmuqam, Sharda, Kel, Keran and Taobat", "Athmuqam, Keran, Sharda, Kel and Taobat")],
    "keran": [("Athmuqam, Sharda, Kel, Keran and Taobat", "Athmuqam, Keran, Sharda, Kel and Taobat")],
    "kel": [("through Athmuqam, Sharda and Kel toward Keran and Taobat", "through Athmuqam, Keran and Sharda to Kel, then on to Taobat"), ("from Sharda toward Keran and Taobat", "from Sharda toward Taobat")],
    "taobat": [("upstream from Keran", "upstream from Kel"), ("through Athmuqam, Sharda, Kel and Keran to Taobat", "through Athmuqam, Keran, Sharda and Kel to Taobat")],
    "ratti-gali-lake": [("A bike mechanic in Keran, Jani Bhai, is on", "A bike mechanic is based in Keran, on")],
    "snow-lake": [(" Diamox (acetazolamide) is widely used by trekkers on this kind of terrain; it is a prescription drug, so talk to a doctor before a trip at this altitude.", " Talk to a doctor before a trip at this altitude.")],
    "shimshal": [(", home to about 2,240 households", "")], "minglik-sar": [(", home to about 2,240 households,", "")],  # A count of people, not of homes.
    "sheitan-gawt-lake": [("when one trekking blog visited", "when one group of trekkers visited")], "bahrain": [("when one trekking blog visited", "when one group of trekkers visited")],
    "bilamik": [(" unless a specific entry says otherwise", "")],
    "khaltoro-valley": [("The Khun Meadows entries appear to be smaller meadow or pasture names", "Khun Meadows appears to be a smaller meadow or pasture")],
}


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def guide():
    return [(page["page"], para["text"].strip(), para["heading"]) for page in json.loads(GUIDE.read_text(encoding="utf-8"))
            for para in page["paragraphs"] if para["text"].strip()]


def passages(terms, paragraphs):
    """The guide's own words about a place: whole sections it heads, then single paragraphs that name it."""
    names = re.compile(r"\b(?:" + "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True)) + r")\b")
    sections, mentions, heading = [], [], ""
    for i, (page, text, is_heading) in enumerate(paragraphs):
        if is_heading:
            heading = text
            if names.search(text):
                j = i + 1
                while j < len(paragraphs) and not paragraphs[j][2] and j < i + 14:
                    j += 1
                sections += range(i, j)
        elif names.search(text):
            mentions.append((i, heading))
    chosen, words = {}, 0
    for i in dict.fromkeys(sections):
        if words < MAX_WORDS:
            chosen[i] = paragraphs[i][1]
            words += len(paragraphs[i][1].split())
    for i, under in mentions:
        if i not in chosen and words < MAX_WORDS:
            chosen[i] = (f"[under the heading: {under}] " if under else "") + paragraphs[i][1]
            words += len(chosen[i].split())
    return "\n".join(chosen[i] for i in sorted(chosen)), sorted({paragraphs[i][0] for i in chosen})


def places():
    """Every place in scope with its passages; a place with almost nothing written about it is left out."""
    paragraphs, notes = guide(), {}
    for path in NOTES.glob("*.md"):
        sheet = json.loads((NOTES / "facts" / f"{path.stem}.json").read_text(encoding="utf-8"))
        notes[sheet["place"].split(" (")[0].lower()] = path.read_text(encoding="utf-8").split("---", 2)[2].strip()
    entries = [(n, k, v, None) for n, (k, v) in audit.PLACES.items()] + [(n, k, v, r) for n, (k, v, r) in audit.NOT_IN_GUIDE.items()]
    for name, kind, variants, region in entries:
        short = name.split(" (")[0]
        note = notes.get(short.lower())
        source, pages = passages([short, *variants], paragraphs)
        if note:  # Researched and corrected later than the guide, so it replaces it.
            source, pages = note, []
        if len(source.split()) < 45:
            continue
        region = REGION_FIX.get(name) or audit.REGION_OVERRIDE.get(name) or region or audit.region_of(pages)
        if region[0] not in REGION:
            continue
        pin_name = PIN_AT.get(name) or SAME_AS.get(name) or (short if short in geo.PLACES else None)
        pin = None
        if pin_name:
            lat, lon = geo.PLACES[pin_name][:2]
            pin = {"lat": lat, "lon": lon, "label": PIN_LABEL.get(name) or (pin_name if name in PIN_AT else TITLE.get(name, short))}
        title = TITLE.get(name, short)
        label = next((label for label, pattern in KIND_WORD if re.search(pattern, short, re.IGNORECASE)), KIND[kind])
        yield {"slug": slugify(title), "name": title, "kind": label, "region": REGION[region[0]][0], "pin": pin,
               "terrain": None if name in PIN_AT or not pin_name or label in ("Peak", "Pass", "Glacier") else geo.height(pin_name),
               "road_head": geo.PLACES[pin_name][3] if pin_name and name not in PIN_AT else None,
               "pages": pages, "field_notes": bool(note), "source": source, "terms": [short, title, *variants]}


# ---------- write ----------
WRITER = """You write short place pages for a public travel website about northern Pakistan.
For each place below you get PASSAGES: private guide notes written to one person. Rewrite what they say about that place.

Rules
- Use ONLY what that place's passages say about THAT place. The passages often discuss other places too: leave those facts
  out. If you cannot tell which place a fact belongs to, leave it out.
- Add nothing: no scenery, history, advice, distances, months or names that are not in the passages.
- Never write a price, fee, rate or cost. Never state the height of the place itself (it is shown separately).
- Keep hedges: "about", "reported", "usually", "one source says". Keep every safety, permit and closure warning.
- The notes talk to their owner ("you've already done", "your list", "last time", "I'll cover"). Never carry that over, and
  never mention the guide, notes, sources, lists or research. Address any reader.
- Name the area a place is in only if its passages do.
- Plain English, short complete sentences, no hype, no dashes used as punctuation. Do not start with "Nestled".

Fields for each place
- lead: one or two sentences saying what it is, where it is, and why people go, from the passages.
- getting_there: route, road, vehicle, walking start. null if not covered.
- visit: what there is to see or do, or the walk day by day. null if not covered.
- stay: where to sleep, camp, eat, buy fuel or supplies (no prices). null if not covered.
- tips: permits, guides, risks, closures, phone signal. null if not covered.
- season: best time in at most 8 words, such as "June to September". null if not given for this place.
- duration: walking or visiting time in at most 8 words, such as "2 to 3 days". null if not given.
- difficulty: at most 6 words, such as "Moderate". null if not given.
- height: the height of the place ITSELF in metres, digits only, such as "4700". null if the passages do not give it.
Each text field is at most 90 words. null is always better than a guess.

PLACES
{places}"""
NULLABLE = {"anyOf": [{"type": "string"}, {"type": "null"}]}
PAGE = {"type": "object", "additionalProperties": False, "required": ["slug", *TEXTS, *FACTS],
        "properties": {"slug": {"type": "string"}, "lead": {"type": "string"}, **{f: NULLABLE for f in (*TEXTS[1:], *FACTS)}}}
WRITE_SCHEMA = {"title": "PlacePages", "type": "object", "additionalProperties": False, "required": ["pages"], "properties": {"pages": {"type": "array", "items": PAGE}}}

READER = """You check place pages against the passages they were written from. For each place, list every sentence or value on its
page that is wrong for that place: the passages do not say it, they say it about a DIFFERENT place, or it changes their
meaning (a dropped warning, a guess made certain, a wrong direction or order). Copy the exact text from the page. These are NOT
problems: rewording, a fact left out (unless it is a warning about danger or a closed road), a price left out on purpose,
"KKH" written as "Karakoram Highway", or a true fact placed in another section. An empty list means the page is right.

PLACES
{places}"""
READ_SCHEMA = {"title": "PlaceChecks", "type": "object", "additionalProperties": False, "required": ["checks"], "properties": {"checks": {"type": "array", "items": {
    "type": "object", "additionalProperties": False, "required": ["slug", "problems"], "properties": {"slug": {"type": "string"}, "problems": {"type": "array", "items": {
        "type": "object", "additionalProperties": False, "required": ["text", "why"], "properties": {"text": {"type": "string"}, "why": {"type": "string"}}}}}}}}}
PRICE = re.compile(r"\b(?:PKR|Rs\.?|USD|US\$|rupees?)\b|\$\s?\d", re.IGNORECASE)
PRIVATE = re.compile(r"\b(?:your (?:\w+ )?list|last time|on (?:the|your|this) list|I'll|I'd|I've|this (?:guide|document|doc)|the (?:guide|passages?|notes)|you've already|sources? (?:say|mention|disagree))\b", re.IGNORECASE)


SPELLED_OUT = {"KKH": "Karakoram Highway", "KPK?": "Khyber Pakhtunkhwa", "GB": "Gilgit Baltistan", "Skardu": "Baltistan", "Rupal": "Nanga Parbat",
               "Raikot": "Nanga Parbat", "Rakaposhi": "Karakoram", "Kalam": "Swat", "Utror": "Swat"}


def problems(page, place):
    """Numbers, names and months that the place's own passages do not contain; prices; words meant for the guide's owner."""
    source = " ".join([place["source"], *place["terms"], dict(REGION.values())[place["region"]]])
    source = norm_num(source + "".join(f" {long}" for short, long in SPELLED_OUT.items() if re.search(rf"\b{short}\b", source)))
    folded, words = source.casefold(), set(re.findall(r"[^\W\d_]+", source.casefold()))
    found = []
    for field in (*TEXTS, *FACTS):
        text = page.get(field)
        if field == "height":
            if isinstance(text, str) and not re.search(rf"(?<!\d){re.sub(r'\D', '', text) or 'x'}(?!\d)", folded):
                page["height"] = None  # Worked out from feet, or a guess: the terrain height is used instead.
            continue
        if not text:
            continue
        found += [f"{field}: number {n}" for n in sorted(set(re.findall(r"\d+(?:\.\d+)?", norm_num(text)))) if not re.search(rf"(?<![\d.]){re.escape(n)}(?!\d)", folded)]
        for word in sorted(set(re.findall(r"(?<![.!?:] )(?<!^)\b([A-Z][\w’'-]*)", text))):
            parts = [w for w in re.findall(r"[^\W\d_]+", re.sub(r"[’']s$", "", word).casefold()) if w not in COMMON]
            if any(w not in words and not (w in MONTHS and w[:3] in words) for w in parts):
                found.append(f"{field}: name {word}")
        found += [f"{field}: price" for _ in PRICE.findall(text)[:1]] + [f"{field}: {m.group(0)}" for m in PRIVATE.finditer(text)]
    return found


def model(schema):
    from langchain_core.prompts import ChatPromptTemplate
    from gemini_protection import completed_payload, invoke_chat
    from workflow import chat_model
    chain = ChatPromptTemplate.from_messages([("human", "{prompt}")]) | chat_model(planning=True).with_structured_output(schema, method="json_schema", include_raw=True)
    return lambda prompt: completed_payload(invoke_chat(chain, {"prompt": prompt}))


def patient(call, prompt):
    """The app's own per-minute budget applies here too: wait for it instead of going round it."""
    import time
    for attempt in range(8):
        try:
            return call(prompt)
        except Exception as error:  # noqa: BLE001 - quota, a cut-off reply or a provider hiccup: all are worth another try.
            print(f"  waiting ({type(error).__name__}: {str(error)[:90]})", flush=True)
            time.sleep(15)
    return {}


def load():
    return {p["slug"]: p for p in json.loads(OUT.read_text(encoding="utf-8"))["places"]} if OUT.exists() else {}


def save(done, order):
    OUT.parent.mkdir(parents=True, exist_ok=True)
    rows = sorted(done.values(), key=lambda p: order.get(p["slug"], 999))
    regions = [{"slug": s, "name": n} for s, n in dict(REGION.values()).items() if any(p["region"] == s for p in rows)]
    OUT.write_text(json.dumps({"regions": regions, "places": rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def write(only=(), force=False):
    everything = list(places())
    order = {p["slug"]: i for i, p in enumerate(everything)}
    done = load()
    todo = [p for p in everything if (p["slug"] in only if only else force or p["slug"] not in done)]
    print(f"{len(everything)} places have passages; writing {len(todo)}", flush=True)
    writer, reader = model(WRITE_SCHEMA), model(READ_SCHEMA)
    WORK.mkdir(parents=True, exist_ok=True)
    notes = {}
    for round_ in range(3):
        failed = []
        for start in range(0, len(todo), BATCH):
            batch = {p["slug"]: p for p in todo[start:start + BATCH]}
            ask = "\n\n".join(f"### slug: {s}\nPlace: {p['name']} ({p['kind']})\n" + (f"Fix these from your last try: {notes[s]}\n" if s in notes else "")
                              + f"PASSAGES:\n{p['source']}" for s, p in batch.items())
            pages = {p["slug"]: p for p in patient(writer, WRITER.format(places=ask)).get("pages", []) if p["slug"] in batch}
            good = {}
            for slug, place in batch.items():
                found = problems(pages[slug], place) if slug in pages else ["no page came back"]
                if found:
                    notes[slug] = "; ".join(found)[:600]
                    failed.append(place)
                else:
                    good[slug] = pages[slug]
            if good:
                check = "\n\n".join(f"### slug: {s}\nPlace: {batch[s]['name']}\nPASSAGES:\n{batch[s]['source']}\nPAGE:\n{json.dumps(p, ensure_ascii=False)}" for s, p in good.items())
                verdicts = {c["slug"]: c["problems"] for c in patient(reader, READER.format(places=check)).get("checks", [])}
                for slug, page in good.items():
                    if slug not in verdicts or verdicts[slug]:
                        notes[slug] = "; ".join(f"\"{v['text']}\" ({v['why']})" for v in verdicts.get(slug, []))[:900] or "not checked"
                        failed.append(batch[slug])
                        continue
                    kept = {k: batch[slug][k] for k in ("slug", "name", "kind", "region", "pin", "road_head", "pages", "field_notes")}
                    page["height"] = re.sub(r"\D", "", page["height"] or "") or None
                    done[slug] = {**kept, **{f: (page[f] or "").strip() or None for f in (*FACTS, *TEXTS)}, "height": int(page["height"]) if page["height"] else batch[slug]["terrain"]}
                    notes.pop(slug, None)
            save(done, order)
            print(f"round {round_ + 1}: {min(start + BATCH, len(todo))}/{len(todo)}, {len(done)} pages, {len(failed)} to retry", flush=True)
        todo = failed
        if not todo:
            break
    (WORK / "rejected.json").write_text(json.dumps(notes, ensure_ascii=False, indent=1), encoding="utf-8")
    print("left out:", ", ".join(notes) or "none")


def finish():
    """Apply the reviewed corrections, leave out pages with too little on them, and write the names the site looks places up by."""
    known, kept = {p["slug"]: p for p in places()}, {}
    for slug, page in load().items():
        if slug in LEFT_OUT or slug not in known or sum(len((page[f] or "").split()) for f in TEXTS) < MIN_WORDS:
            continue
        for before, after in EDITS.get(slug, []):
            hits = [f for f in TEXTS if before in (page[f] or "")]
            if not hits and not any(after and after in (page[f] or "") for f in TEXTS) and after:
                sys.exit(f"{slug}: the text to correct is gone: {before[:60]}")
            for f in hits:
                page[f] = page[f].replace(before, after)
        page["region"], page["height"] = known[slug]["region"], None if slug in NO_HEIGHT else page["height"]
        if page["season"] and len(page["season"]) > 30:
            page["season"] = re.split(r"[,;]", page["season"])[0]
        kept[slug] = page
    save(kept, {s: i for i, s in enumerate(known)})
    names = {}
    for slug in kept:
        for name in known[slug]["terms"]:
            names.setdefault(name.lower(), slug)
    (OUT.parent / "names.json").write_text(json.dumps(names, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(len(kept), "pages,", len(names), "names")


def check():
    known, bad = {p["slug"]: p for p in places()}, 0
    for slug, page in load().items():
        found = problems(page, known[slug]) if slug in known else ["no passages"]
        bad += bool(found)
        if found:
            print(f"{slug}: {'; '.join(found)}")
    print(f"{len(load())} pages checked, {bad} with problems")
    return bad


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("step", choices=("write", "finish", "check", "list"))
    parser.add_argument("--only", nargs="*", default=())
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    if args.step == "write":
        write(set(args.only), args.force)
    elif args.step == "finish":
        finish()
    elif args.step == "check":
        sys.exit(1 if check() else 0)
    else:
        rows = list(places())
        print(len(rows), "places;", sum(len(p["source"].split()) for p in rows), "words;", sum(p["pin"] is None for p in rows), "without a pin")
        for p in rows:
            print(p["slug"], "|", p["kind"], "|", p["region"], "|", len(p["source"].split()), "|", (p["pin"] or {}).get("label"), p["terrain"], p["road_head"])
