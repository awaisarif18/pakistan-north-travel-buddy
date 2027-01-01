"""The places of the passport (web/content/passport.json): every place with a point on the map, reviewed by hand.

    python tools/build_passport.py

From places.json come the name, kind, region, height and point. What is decided here, and why:
- a short name for cards and stamps, a code for the number plate, and one line in our own words that the guide supports;
- HEIGHTS the guide does not give, with their source;
- POINTS for two places whose pin is the village where the walk starts;
- SEEN: mountains people look at. Nobody "visits" the top of Rakaposhi. Three summits are day walks, so they count as reached;
- a valley paints a wider area than a town, so a valley and the town on the same spot each change the map.
"""
import json
from math import log, pi, radians, tan
from pathlib import Path
from zlib import crc32

CONTENT = Path(__file__).resolve().parent.parent / "web" / "content"
WEST, EAST, SOUTH, NORTH = 71.15, 77.25, 33.72, 37.2  # The painted map (tools/build_safarnama.py).
FIRST = ["hunza-valley", "naran", "murree", "skardu", "babusar-pass", "attabad-lake", "lake-saiful-muluk", "khunjerab-pass", "fairy-meadows", "kalam", "deosai", "ratti-gali-lake"]
# Far-off villages, for a badge: at the end of their road, or remote in the guide's own words.
FAR = {"shimshal", "chapursan-valley", "arandu", "askole", "hushe", "taobat", "ishkoman-valley", "yarkhun-valley", "tarashing"}
SEEN = {"rakaposhi", "diran-peak", "golden-peak", "minglik-sar", "distaghil-sar", "laila-peak", "chamra-peak", "falaksar-peak"}
# The passes: read from the terrain at their point, except Khunjerab (road.json) and Shandur (the guide's text). The peaks: as in build_views.py. Miranjani: the commonly given height.
HEIGHTS = {"khunjerab-pass": 4706, "shandur-pass": 3700, "burzil-pass": 4200, "karambar-pass": 4320, "gujjar-sar-pass": 4190, "thui-pass": 4510,
           "rakaposhi": 7788, "laila-peak": 6096, "falaksar-peak": 5957, "miranjani": 2992}
POINTS = {"rakaposhi": (36.1425, 74.4892), "rakaposhi-base-camp": (36.185, 74.525)}  # The summit; and its base camp, between Hapakun and the summit.
# Every place has one stamp: its shape and ink say what kind of place it is, and its tilt never changes.
STAMP = {"Lake": ("round", "blue"), "Waterfall": ("round", "blue"), "Town": ("box", "red"), "Valley": ("scallop", "green"), "Meadow": ("scallop", "brown"), "Plateau": ("scallop", "brown"),
         "Pass": ("arch", "violet"), "Peak": ("arch", "blue"), "Base camp": ("box", "green"), "Trek": ("box", "brown"), "Glacier": ("round", "violet")}
REGIONS = {"hunza-nagar": ("Hunza and Nagar", "#d81e27"), "skardu-baltistan": ("Skardu and Baltistan", "#b52a7c"), "astore-nanga-parbat": ("Astore and Nanga Parbat", "#f5831f"), "gilgit-kohistan": ("Gilgit and Kohistan", "#1277d4"),
           "kaghan-neelum": ("Kaghan and Neelum", "#0d8a45"), "swat-kumrat": ("Swat and Kumrat", "#0f8f9c"), "chitral-kalash": ("Chitral and Kalash", "#6b3fa0"), "galliyat": ("Galliyat", "#7a9a1a")}
WIDE = {"Valley": 1.5, "Plateau": 1.5, "Glacier": 1.25, "Town": 0.95}

REVIEWED = """
hunza-valley||HNZ|Old forts above the highway
karimabad||KRM|The heart of Hunza
aliabad||ALB|Where Hunza rents its bikes
nagar||NGR|Meadows facing Golden Peak
minapin||MNP|Where the Rakaposhi trail begins
rakaposhi||RKP|The giant over the highway
rakaposhi-base-camp|Rakaposhi BC|RBC|Camp at the edge of the ice
hapakun||HPK|Campsite on the way to Rakaposhi
diran-base-camp|Diran BC|DBC|One more camp past Tagaphari
diran-peak||DRN|A white pyramid east of Rakaposhi
hopar||HPR|Where the Rush Lake trek starts
rush-lake||RSH|Two glaciers to cross for it
golden-peak||GLD|Also called Spantik
hispar-pass||HSP|From Hunza to Baltistan on ice
snow-lake||SNW|Where two great glaciers meet
gulmit||GLM|Old Gojal, good guides
hussaini||HSN|The bridge with the gaps
passu||PSU|The Cones at last
borith-lake||BRT|Where the glacier walks begin
patundas-meadows|Patundas|PTD|Sixteen giants in one view
batura-glacier||BTR|Ice as far as you can see
shishkat||SHK|The village by Attabad
attabad-lake||ATB|Blue that needs no filter
shimshal||SHM|Hunza’s highest village
shimshal-pass||SMP|Days on foot, past the last village
minglik-sar||MNG|A summit in the Pamir
distaghil-sar||DSG|7,885 m, seen from Yashpirt
sost||SST|Last town before the border
khunjerab-pass|Khunjerab|KNJ|The top of the highway
moorkhun||MRK|The way in to Boibar
boibar-valley||BBR|Old juniper trees, no road
chapursan-valley|Chapursan|CHP|Wakhi villages at the end of Gojal
chilinji-pass||CLJ|From Ishkoman to Chapursan on foot
miacher-kho-meadows|Miacher Kho|MCK|A short walk above Nagar
chogo-lungma-glacier|Chogo Lungma|CGL|44 km of ice, with caves
skardu||SKD|Cold desert, old fort, two rivers
kachura-lakes||KCR|Two lakes and a red roof
satpara-lake||STP|The lake on the way to Deosai
deosai||DSI|Brown bears and wildflowers
sheosar-lake||SHS|Deosai’s lake in the sky
shigar||SGR|The fort on the road to K2
arandu||ARD|The village by the ice caves
askole||ASK|The last village before K2
concordia-and-k2-base-camp|K2 Base Camp|KTO|On foot to the biggest of all
gondogoro-la||GGL|The high way home from K2
khaplu||KPL|The palace town
hushe||HSH|The village where the road ends
charakusa-valley||CRK|Granite walls above Hushe
laila-peak||LLA|The most photogenic of all
masherbrum-base-camp|Masherbrum BC|MSB|Under a granite wall
kharmang-valley|Kharmang|KRG|The valley of waterfalls
manthoka-waterfall|Manthoka|MTK|Stand close, get wet
bilamik||BLM|Balti and Shina, one village
rondu-valley||RND|A gorge that opens into green
moses-peak||MSP|A day walk with a view of K2
barah-broq||BRB|Apricots below, K2 ahead
bari-la-lake||BRL|The pass with a lake on top
shagarthang||SHG|The quiet way to Deosai
thagas-track||TGS|A hand-built path near Khaplu
astore-valley|Astore|AST|The green side of Nanga Parbat
rama-meadows||RMA|Pines, a lake and stars
burzil-pass||BRZ|The jeep road to Minimarg
fairy-meadows||FRY|Nanga Parbat from your tent
raikot-bridge||RKT|Leave the highway, take the jeep
tarashing||TRS|Last village under the Rupal Face
rupal-valley||RPL|The other side of Nanga Parbat
herligkoffer-base-camp|Herligkoffer BC|HRL|Camp under the Rupal Face
chilas||CLS|Everyone’s night stop on the KKH
gujjar-sar-pass|Gujjar Sar|GJS|Kashmir one side, Astore the other
karambar-lake||KBL|Almost at the Afghan border
karambar-pass||KBP|The Chitral way to Karambar
darkot-pass||DKT|The old way from Chitral to Karambar
ishkoman-valley|Ishkoman|ISH|Far up in Ghizer
gilgit||GLT|Where all the roads meet
naltar-valley|Naltar|NLT|Lakes that change colour
satrangi-lake||STR|Seven colours in one lake
feroza-lake||FRZ|The third of Naltar’s lakes
haramosh-valley|Haramosh|HRM|A 7,409 m wall at its end
kutwal-lake||KTW|A lake under Haramosh
sassi||SSI|Turn off here for Haramosh
khaltoro-valley|Khaltoro|KLT|Quiet pastures near Haramosh
besham||BSM|Last petrol before the gorges
pattan||PTN|Cross here for Palas
palas-valley||PLS|Kohistan off the highway
takhto-lake||TKT|Hardly anyone has been
morro-meadows||MRO|Jeep first, then your feet
shinkiari||SNK|Gateway to the Siran Valley
naran||NRN|Where the road to Babusar starts
kaghan-valley|Kaghan|KGN|Lakes, peaks and trout
balakot||BLK|The gate to Kaghan
siri-paye||SRP|Green tops under Makra
lake-saiful-muluk|Saiful Muluk|SFM|The lake of the old love story
babusar-pass|Babusar|BBS|The summer short cut north
chamra-peak||CHM|A climb above Naran
muzaffarabad||MZD|Where the road to Neelum starts
neelum-valley|Neelum|NLM|Villages along a river
athmuqam||ATQ|First stops on the Neelum road
keran||KRN|On the Neelum road, above Athmuqam
sharda||SRD|The turn for Shounter
kel||KEL|Fuel up before Taobat
arang-kel||ARK|Take the chairlift, stay the night
taobat||TBT|The last village of Neelum
ratti-gali-lake|Ratti Gali|RTG|Red flowers, blue water
chitta-katta-lake|Chitta Katta|CKT|High above Shounter
leepa-valley|Leepa|LPA|Terraces, apples, wooden houses
neel-fairy-lake|Neel Fairy|NFL|Water lilies in Haveli
siran-valley||SRN|The start of the Munro Trail
kund-bangla||KND|First stop on the Munro Trail
manshi-top||MST|Through Sharan Forest
mansehra||MNS|Halfway to the mountains
maheen-lake||MHN|A first alpine lake for beginners
ladai-peak||LDI|Behind the meadows of Allai
gittidas-meadows|Gittidas|GTD|Herders’ tents below Babusar
munro-trail||MUN|66 km from another century
sheitan-gawt-lake|Sheitan Gawt|SGT|The largest lake of Swat
swat-valley|Swat|SWT|Hidden lakes in side valleys
mingora||MGR|The city before the hills
bahrain||BHR|Where Swat’s side valleys open
kalam||KLM|The base for half of Swat
utror||UTR|Small village, big lakes
mahodand-lake|Mahodand|MHD|Trout water north of Kalam
palogha||PLG|Last village before Mahodand
falaksar-peak|Falak Sar|FLK|The high one of Swat
kandol-lake||KDL|Saiful Muluk without the crowd
spin-khwar-lake|Spin Khwar|SPK|Kandol’s quiet neighbour
izmis-lake||IZM|The lake named for its caves
anakar-valley||ANK|Lakes and meadows near Kalam
daral-lake||DRL|On foot from Gabin Jaba
gabin-jaba||GBJ|The honey marshes
andrab-lake||ADB|Blue at noon, jade by evening
kumrat-valley|Kumrat|KMR|Forest, river, no rush
thal||THL|Park the car here for Kumrat
jahaz-banda||JHZ|A meadow you sleep on
katora-lake||KTR|A bowl full of sky
takki-banda||TKB|Where the jeep gives up
beshai-meadow||BSH|Wildflowers under Chamareen
thallo-pass||TLP|From Chitral to Kumrat on foot
bashkargol-lake|Bashkargol|BSK|A mirror in the morning
chitral||CTL|Across the Hindu Kush
kalash-valleys|Kalash|KLS|Three valleys, one old culture
bumburet||BMB|The liveliest Kalash valley
rumbur||RMB|A quieter Kalash valley
birir||BIR|Kalash music and dancing in May
booni||BNI|The hub of Upper Chitral
qaqlasht-meadows|Qaqlasht|QQL|A wide plateau, all Hindu Kush
mastuj||MSJ|On the way to Shandur
shandur-pass|Shandur|SDR|Polo on the roof of the world
madaglasht||MDG|First village of the Lohigal trek
yarkhun-valley|Yarkhun|YRK|Far up the Chitral river
shah-jinali-pass|Shah Jinali|SJP|The king’s polo ground
thui-pass||THU|From Yarkhun into Yasin
zani-pass||ZNP|On the way to Tirich Mir
lohigal-pass||LHG|A high pass without a glacier
golain-valley|Golain|GLN|Cliffs, forest and a river
lowari-pass||LWR|The old road into Chitral
nathiagali||NTG|Pine trails close to Islamabad
murree||MRE|Corn, honey and everyone’s first hill
miranjani||MRJ|The top of Galliyat
dagri-bangla||DGR|The rest house named for leopards
"""


def main():
    data = json.loads((CONTENT / "places.json").read_text(encoding="utf-8"))
    places = {p["slug"]: p for p in data["places"] if p["pin"]}
    rows = [line.split("|") for line in REVIEWED.strip().splitlines()]
    slugs, codes = [r[0] for r in rows], [r[2] for r in rows]
    assert set(slugs) == set(places) and len(slugs) == len(set(slugs)), (set(slugs) ^ set(places))
    assert len(codes) == len(set(codes)) and all(len(c) == 3 for c in codes), [c for c in codes if codes.count(c) > 1 or len(c) != 3]
    flat = lambda lat: log(tan(pi / 4 + radians(lat) / 2))
    out = []
    for slug, short, code, line in rows:
        p = places[slug]
        lat, lon = POINTS.get(slug, (p["pin"]["lat"], p["pin"]["lon"]))
        x, y = (lon - WEST) / (EAST - WEST), (flat(NORTH) - flat(lat)) / (flat(NORTH) - flat(SOUTH))
        assert 0 < x < 1 and 0 < y < 1, slug
        height = p["height"] or HEIGHTS.get(slug)
        out.append({"slug": slug, "name": p["name"], "short": short or p["name"], "code": code, "line": line, "kind": p["kind"], "region": p["region"],
                    "height": round(height) if height else None, "x": round(x, 4), "y": round(y, 4), "lat": round(lat, 4), "lon": round(lon, 4),
                    "wide": WIDE.get(p["kind"], 1), "shape": STAMP[p["kind"]][0], "ink": STAMP[p["kind"]][1], "tilt": crc32(slug.encode()) % 25 - 12, **({"seen": True} if slug in SEEN else {}), **({"far": True} if slug in FAR else {})})
    regions = [{"slug": r["slug"], "name": REGIONS[r["slug"]][0], "colour": REGIONS[r["slug"]][1]} for r in data["regions"]]
    assert all(s in places for s in FIRST) and FAR <= set(places)
    (CONTENT / "passport.json").write_text(json.dumps({"first": FIRST, "regions": regions, "places": out}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(len(out), "places,", sum(1 for p in out if not p["height"]), "without a height,", sum(1 for p in out if p.get("seen")), "only seen, longest line", max(len(p["line"]) for p in out), "longest name", max(out, key=lambda p: len(p["short"]))["short"])


if __name__ == "__main__":
    main()
