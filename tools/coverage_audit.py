"""Score how well the indexed guide covers each place, rank the gaps, and build a research queue.

Run:  python tools/coverage_audit.py        -> docs/COVERAGE_AUDIT.md and docs/coverage_audit.csv

Method (deterministic, no model or network calls):
1. Each place has a canonical name, its spelling variants and a kind (town, valley, lake, trek destination, sight).
2. Its context is the guide text about it: every sentence that names it plus the next two sentences, and the whole
   section when the place has its own heading.
3. Each information field is a keyword test on that context. Only fields that apply to the place's kind count;
   core fields count double. Coverage = covered weight / applicable weight.
This measures whether a topic is mentioned, not whether it is correct or complete.
"""

import csv
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import quote_plus

ROOT = Path(__file__).resolve().parents[1]
CHUNKS = ROOT / "data" / "chunks.json"

REGIONS = [((18, 36), "1 Hunza–Nagar–Gojal"), ((37, 48), "2 Skardu–Baltistan"),
           ((49, 53), "3 Astore–Nanga Parbat–Fairy Meadows"), ((54, 59), "4 Gilgit–Naltar–Kohistan"),
           ((60, 68), "5 Kaghan–Naran–Kashmir"), ((69, 77), "6 Swat–Kalam–Kumrat–Dir"),
           ((78, 86), "7 Chitral & Kalash"), ((87, 90), "8 Galliyat–Nathiagali")]

# field: (label, weight, regex)
FIELDS = {
    "access": ("Access route", 2, r"\broute\b|\bvia\b|\breach(?:ed)?\b|jeep|\broad\b|trailhead|start point|→|\bfrom [A-Z]|drive|bus\b|walk from|trek from"),
    "distance_time": ("Distance or travel time", 1, r"\d+(?:\s?[-–]\s?\d+)?\s?-?\s?(?:km|kilomet|hours?|hrs?\b|h\b|minutes?|mins?\b)|\bday[- ]trip\b|\bdays? (?:up|down|one-way|return)"),
    "road_vehicle": ("Road and vehicle type", 1, r"bike-accessible|motorbike|\bbike\b|4x4|jeep track|jeep road|paved|unpaved|metalled|rough|\bcar\b|vehicle|road condition|track"),
    "season": ("Best season and closures", 2, r"season|\b(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\b|winter|summer|snow|closed|closes|best time|monsoon"),
    "elevation": ("Elevation", 1, r"\d[\d,]{2,}\s?m\b|\d[\d,]{3,}\s?(?:ft|feet)\b|altitude|elevation|\bmetres?\b"),
    "trek_duration": ("Trek or hike duration", 1, r"(?:trek|hike|walk|climb)[^.]{0,80}?\d+(?:\s?[-–]\s?\d+)?\s?-?\s?(?:hours?|hrs?|days?|h\b)|\d+(?:\s?[-–]\s?\d+)?\s?-?\s?(?:hours?|hrs?|days?)[^.]{0,40}?(?:trek|hike|walk|up|down)"),
    "difficulty": ("Difficulty", 1, r"\beasy\b|moderate|difficult|strenuous|challenging|beginner|technical|graded|demanding|tough"),
    "accommodation": ("Accommodation or camping", 1, r"hotel|guest ?house|campsite|camping|\bcamp\b|homestay|resort|rest ?house|\bhut\b|\btent|\bstay\b|lodg"),
    "cost": ("Prices", 1, r"PKR|\bRs\.?\s?\d|US\$|\$\d|\bcost|\bprice|\bfee\b|per night|per person|rupees"),
    "fuel_supplies": ("Fuel, cash and supplies", 1, r"\bfuel\b|petrol|\bpumps?\b|\bATMs?\b|\bcash\b|bazaar|supplies|restaurant|\bfood\b|\bshops?\b"),
    "permits": ("Permits, ID and checkpoints", 1, r"permit|\bNOC\b|CNIC|passport|checkpoint|registration|entry fee|foreigners?"),
    "safety": ("Safety and hazards", 1, r"safety|danger|\brisk|avalanche|landslide|altitude sickness|\bAMS\b|crevasse|rockfall|caution|warning|Line of Control|\bLoC\b|flood|security"),
    "highlights": ("Highlights", 2, r"view|famous|known for|scenic|beautiful|stunning|festival|wildlife|reflection|culture|heritage|museum|attraction|panoram|best for|worth"),
    "guide_operator": ("Guides, porters or operators", 1, r"\bguides?\b|porter|operator|tour company|\bhire\b"),
    "connectivity": ("Phone signal", 1, r"signal|network|SCOM|\bJazz\b|\bZong\b|Telenor|Ufone|internet|wi-?fi|connectivity"),
}
APPLIES = {
    "town": ["access", "distance_time", "road_vehicle", "season", "elevation", "accommodation", "cost", "fuel_supplies",
             "permits", "safety", "highlights", "connectivity"],
    "valley": ["access", "distance_time", "road_vehicle", "season", "elevation", "accommodation", "cost", "fuel_supplies",
               "permits", "safety", "highlights", "guide_operator"],
    "trek": ["access", "distance_time", "road_vehicle", "season", "elevation", "trek_duration", "difficulty",
             "accommodation", "cost", "permits", "safety", "highlights", "guide_operator"],
    "sight": ["access", "distance_time", "season", "cost", "highlights"],
}
SEARCH_HINT = {
    "access": "how to reach route from", "distance_time": "distance km travel time", "road_vehicle": "road condition jeep car bike",
    "season": "best time to visit season closed", "elevation": "altitude elevation metres", "trek_duration": "trek duration days hours",
    "difficulty": "trek difficulty level", "accommodation": "hotels camping where to stay", "cost": "jeep fare hotel price PKR 2026",
    "fuel_supplies": "fuel station ATM shops", "permits": "permit NOC foreigners CNIC checkpoint", "safety": "safety risks avalanche landslide",
    "highlights": "things to do attractions", "guide_operator": "local guide porter hire", "connectivity": "mobile signal SCOM Jazz Zong",
}

# Canonical place: (kind, variants). Kinds: town, valley, trek (lakes, meadows, passes, peaks, base camps, glaciers), sight.
PLACES = {
    # Region 1 Hunza–Nagar–Gojal
    "Hunza": ("valley", ["Hunza Valley", "Upper Hunza"]), "Karimabad": ("town", []), "Aliabad": ("town", []),
    "Nagar": ("valley", ["Nagar Valley", "Nagar Khas"]), "Minapin": ("town", []), "Rakaposhi": ("trek", ["Rakaposhi Peak"]),
    "Rakaposhi Base Camp": ("trek", ["Tagaphari"]), "Hapakun": ("trek", ["Hapakun Meadows"]), "Diran Base Camp": ("trek", []),
    "Diran Peak": ("trek", ["Diran"]), "Rakaposhi Zero Point": ("sight", []), "Altit Fort": ("sight", ["Altit"]),
    "Baltit Fort": ("sight", ["Baltit"]), "Hopar": ("valley", ["Hoper", "Hopar Valley"]), "Rush Lake": ("trek", []),
    "Barpu": ("trek", ["Bualtar"]), "Golden Peak": ("trek", ["Spantik", "Ghenish Chhish"]), "Malubiting": ("trek", []),
    "Hispar": ("town", ["Hispar village"]), "Hispar Pass": ("trek", ["Hispar La"]), "Snow Lake": ("trek", ["Biafo"]),
    "Gulmit": ("town", []), "Ghulkin": ("town", []), "Hussaini": ("town", ["Hussaini Bridge"]), "Passu": ("town", ["Passu Cones"]),
    "Borith Lake": ("trek", ["Borith"]), "Patundas Meadows": ("trek", ["Patundas", "Passugar", "Luzhdur", "Lazhdar"]),
    "Batura Glacier": ("trek", ["Batura", "Yunzben", "Yashpirt", "Yashperth"]), "Batura Lake": ("trek", []),
    "Sheerin Maidon Lake": ("trek", ["Sheerin Maidon"]), "Shishkat": ("town", []), "Attabad Lake": ("trek", ["Attabad"]),
    "Shimshal": ("valley", ["Shimshal Valley", "Shimshal Village"]), "Shimshal Pass": ("trek", ["Shimshal Lakes", "Shujerab", "Korband", "Gharsar"]),
    "Minglik Sar": ("trek", []), "Peryan Sar": ("trek", []), "Distaghil Sar": ("trek", []), "Sost": ("town", []),
    "Khunjerab Pass": ("trek", ["Khunjerab"]), "Moorkhun": ("town", ["Jamalabad"]), "Boibar Valley": ("trek", ["Boibar", "Avgarch"]),
    "Chapursan": ("valley", ["Chapursan Valley"]), "Zood Khun": ("town", []), "Baba Ghundi Shrine": ("sight", ["Baba Ghundi"]),
    "Yishkok Meadow": ("trek", ["Yashkuk", "Yashkuk Yaz Glacier"]), "Baldiyat Meadows": ("trek", ["Baldiyat"]),
    "Irshad Pass": ("trek", []), "Chilinji Pass": ("trek", ["Chillinji Pass", "Chilinji"]), "Karambar Lake": ("trek", ["Karambar"]),
    "Karambar Pass": ("trek", []), "Darkot Pass": ("trek", ["Darkot"]), "Ishkoman": ("valley", ["Ishkoman Valley", "Immit"]),
    "Chatorkhand": ("town", []), "Khukush Lake": ("trek", ["Baha Lake"]), "Hundarap Valley": ("trek", ["Handarap Valley", "Handarap Lake", "Handarap Nallah", "Hundarap"]),
    "Phander": ("town", ["Tehsil Phander"]), "Shishper Glacier": ("trek", ["Shishper"]), "Katchelly Glacier": ("trek", []),
    "Chogo Lungma Glacier": ("trek", ["Chogolungma Glacier", "Chogo Lungma"]), "Miacher Kho Meadows": ("trek", ["Kho Meadows", "Miacher", "Kho Nagar Valley"]),
    "Turgil Meadows": ("trek", []), "Sheesha Lake": ("trek", []),
    # Region 2 Skardu–Baltistan
    "Skardu": ("town", []), "Kharpocho Fort": ("sight", ["Kharpocho"]), "Katpana Cold Desert": ("sight", ["Katpana", "Biama Nakpo", "Cold Desert"]),
    "Kachura Lakes": ("trek", ["Kachura", "Lower Kachura", "Upper Kachura", "Shangrila"]), "Satpara Lake": ("trek", ["Satpara", "Sadpara Lake", "Sadpara"]),
    "Deosai": ("trek", ["Deosai National Park", "Deosai Plains", "Bara Pani", "Kala Pani", "Chilum"]), "Sheosar Lake": ("trek", ["Sheosar"]),
    "Ali Malik Pass": ("trek", []), "Shatung Pass": ("trek", ["Shatung", "Shatung Pani", "Shilla Shatong Peak"]),
    "Shigar": ("valley", ["Shigar Valley", "Shigar Fort", "Amburiq Mosque"]), "Arandu": ("town", ["Arandu Valley", "Aroundu Glacier"]),
    "Askole": ("town", []), "Concordia and K2 Base Camp": ("trek", ["Concordia", "Jhola", "Paiju", "Khoburtse", "Urdukas", "Baltoro"]),
    "Gondogoro La": ("trek", ["Gondogoro"]), "Khaplu": ("town", ["Khaplu Fort", "Khaplu Valley", "Chaqchan Mosque"]),
    "Machlu": ("town", ["Machlu Valley"]), "Hushe": ("valley", ["Hushe Valley", "Husha"]),
    "Charakusa Valley": ("trek", ["Charkusa Valley", "Charakusa Glacier", "Charkusa", "Link Sar", "K6", "K7"]),
    "Laila Peak": ("trek", ["Laila Peak Base Camp"]), "Masherbrum Base Camp": ("trek", ["Masherbrum"]),
    "Kharmang": ("valley", ["Kharmang Valley"]), "Manthoka Waterfall": ("sight", ["Manthoka", "Mantoka", "Mantoka Waterfall"]), "Khamosh Waterfall": ("sight", []),
    "Sogha Lake": ("trek", []), "Kharfaq Lake": ("trek", []), "Thalle La": ("trek", ["Thallay La", "Thallee La", "Thalay Lake"]),
    "Crystal Lake": ("trek", []), "Blue Lake (Baltistan)": ("trek", ["Blue Lake"]), "Bilamik": ("town", []), "Rondu": ("valley", ["Dambudas", "Roundo"]),
    "Thorsay Meadows": ("trek", ["Thorsay"]), "Hiran Bhaag Meadows": ("trek", ["Hareen Bhaag Meadows", "Hiraan Bhaag Meadows"]),
    "Monday Lake": ("trek", []), "Tormik Meadows": ("trek", ["Tormik", "Gamba Tormik", "Pain Tormik", "Dunsa Tormik"]),
    "Banak Pass": ("trek", []), "Tusserpo La": ("trek", []), "Broad Peak": ("trek", []), "Moses Peak": ("trek", []),
    "Prapu": ("town", []), "Traspi Balay": ("town", []), "Gultari and Shingo": ("valley", ["Gultari", "Shingo"]),
    # Region 3 Astore–Nanga Parbat–Fairy Meadows
    "Astore": ("valley", ["Astore Valley"]), "Rama Meadows": ("trek", ["Rama", "Rama Lake"]), "Minimarg": ("valley", ["Minimarg NOC"]),
    "Rainbow Lake": ("trek", []), "Burzil Pass": ("trek", ["Burzil"]), "Fairy Meadows": ("trek", ["Tattu", "Tato"]),
    "Raikot Bridge": ("town", ["Raikot"]), "Nanga Parbat Base Camp": ("trek", ["Beyal", "Reflection Point", "Nanga Parbat"]),
    "Tarashing": ("town", ["Tarishing"]), "Rupal Valley": ("trek", ["Rupal", "Rupal Face"]),
    "Herligkoffer Base Camp": ("trek", ["Rupal Base Camp", "Tarashing Glacier"]), "Mazeno Base Camp": ("trek", ["Mazeno La", "Mazeno"]),
    "Chilas": ("town", []),
    # Region 4 Gilgit–Naltar–Kohistan
    "Gilgit": ("town", ["Gilgit City", "Jutial"]), "Nomal": ("town", []), "Naltar": ("valley", ["Naltar Valley", "Naltar Bala", "Bashkiri Lakes", "Naltar Lakes"]),
    "Satrangi Lake": ("trek", ["Satrangi"]), "Feroza Lake": ("trek", []), "Haramosh": ("valley", ["Haramosh Valley", "Haramosh Peak", "Iskere"]),
    "Kutwal Lake": ("trek", ["Kutwal"]), "Sassi": ("town", []), "Khaltoro Valley": ("trek", ["Khaltoro"]), "Khun Meadows": ("trek", []),
    "Besham": ("town", []), "Pattan": ("town", ["Dobair Bazaar"]), "Dasu": ("town", []), "Palas Valley": ("valley", ["Palas"]),
    "Takhto Lake": ("trek", ["Takhto Sar Lake"]), "Morro Meadows": ("trek", ["Morro", "Morroo Meadows", "Morroo"]), "Shinkiari": ("town", []),
    "Manda Gucha": ("trek", []), "Musa ka Musalla": ("trek", []), "Sheitan Gawt Lake": ("trek", ["Sheitan Gawt", "Kedam"]),
    "Tirich Mir Base Camp": ("trek", ["Tirich Glacier", "Shagrom", "Uthul"]),
    # Region 5 Kaghan–Naran–Kashmir
    "Naran": ("town", ["Naran Bazaar", "Naran Valley"]), "Kaghan Valley": ("valley", ["Kaghan", "Kagan Valley"]), "Balakot": ("town", []),
    "Batakundi": ("town", []), "Shogran": ("town", []), "Siri Paye": ("trek", []), "Saiful Muluk": ("trek", ["Lake Saiful Muluk"]),
    "Ansoo Lake": ("trek", ["Ansoo"]), "Malika Parbat": ("trek", []), "Lulusar Lake": ("trek", ["Lulusar"]), "Babusar Pass": ("trek", ["Babusar Top", "Babusar"]),
    "Dadar Chitta": ("trek", []), "Makra Peak": ("trek", []), "Tiger Peak": ("trek", []), "Chamra Peak": ("trek", ["Shingri Top"]),
    "Muzaffarabad": ("town", []), "Neelum Valley": ("valley", ["Neelum"]), "Athmuqam": ("town", []), "Keran": ("town", []),
    "Sharda": ("town", []), "Kel": ("town", []), "Arang Kel": ("trek", []), "Taobat": ("town", []), "Ratti Gali": ("trek", ["Ratti Gali Lake", "Dowarian", "Ratto Gali"]),
    "Chitta Katta Lake": ("trek", ["Chitta Katta"]), "Shounter Valley": ("valley", ["Shounter"]), "Saral Lake": ("trek", ["Saral Pass"]),
    "Bedori Peak": ("trek", []), "Rawalakot": ("town", []), "Leepa Valley": ("valley", ["Leepa"]), "Neel Fairy Lake (Haveli)": ("trek", ["Neel Fairy Lake", "Neel Ferri", "Haveli"]),
    "Gujjar Sar Pass": ("trek", ["Gujjar Sar", "Gujjar Sar Lake", "Gunnar Sar Pass", "Gunnar Sar"]), "Damni Lake": ("trek", []),
    "Dhiman Lake": ("trek", ["Dhiman Lakes"]), "Dalia Lakes": ("trek", ["Dalia Lake"]), "Adhra Lake": ("trek", ["Adhra"]), "Arwa Lake": ("trek", []),
    # Region 6 Swat–Kalam–Kumrat–Dir
    "Swat": ("valley", ["Swat Valley"]), "Mingora": ("town", []), "Malam Jabba": ("town", []), "Bahrain": ("town", ["Bahrain Valley"]),
    "Kalam": ("town", ["Kalam Bazaar"]), "Utror": ("valley", ["Utror Valley"]), "Gabral": ("valley", []), "Matiltan": ("town", []),
    "Mahodand Lake": ("trek", ["Mahodand"]), "Palogha": ("town", ["Paloga"]), "Falaksar Peak": ("trek", ["Falak Sar", "Jaba", "Jabba"]),
    "Kandol Lake": ("trek", ["Kandol", "Kundol Lake"]), "Spin Khwar Lake": ("trek", ["Spinkhor"]), "Izmis Lake": ("trek", ["Izmis", "Ismis Banda"]),
    "Anakar Valley": ("trek", ["Anakar", "Ankar", "Blue Water Point"]), "Mastij Lake": ("trek", []), "Janshai Meadows": ("trek", ["Janshai"]),
    "Daral Lake": ("trek", []), "Sarbanda Lake": ("trek", []), "Chukail Banda": ("trek", []),
    "Gabin Jaba": ("trek", ["Gabin Jabba"]), "Lalkoo": ("town", []), "Matta": ("town", []), "Chambergai Lake": ("trek", ["Chambergai"]),
    "Mushroom Lake": ("trek", []), "Andrab Lake": ("trek", []), "Kooh Lake": ("trek", []), "Shahi Bagh": ("trek", []),
    "Kala Chashma": ("trek", []), "Zamalo Lake": ("trek", []), "Zaghi Chatt Lake": ("trek", []), "Shahzore Banda": ("trek", []),
    "Thallo Pass": ("trek", ["Thalo Pass"]), "Badgoi Pass": ("trek", []), "Kumrat Valley": ("valley", ["Kumrat"]), "Thal": ("town", []),
    "Jahaz Banda": ("trek", ["Jahaz Banda Meadows", "Jahaz Banda Lake", "Jag Banda", "Jaz Banda"]), "Katora Lake": ("trek", ["Katora"]),
    "Bashkargol Lake": ("trek", ["Bashkargol"]), "Kumrat Waterfall": ("sight", []), "Takki Banda": ("trek", ["Taki Banda", "Taki Top"]),
    "Dir": ("town", []), "Timergara": ("town", []), "Chakdara": ("town", []),
    # Region 7 Chitral & Kalash
    "Chitral": ("town", ["Upper Chitral"]), "Kalash Valleys": ("valley", ["Kalash"]), "Bumburet": ("valley", []), "Rumbur": ("valley", []),
    "Birir": ("valley", []), "Booni": ("town", []), "Qaqlasht Meadows": ("trek", ["Qaqlasht"]), "Mastuj": ("town", []),
    "Shandur Pass": ("trek", ["Shandur", "Shandur Valley"]), "Sor Laspur": ("town", ["Laspur"]), "Golen Gol": ("valley", ["Golen"]),
    "Madaglasht": ("town", ["Shishi Gol"]), "Shishikoh Valley": ("valley", ["Shishikoh"]), "Turikho": ("valley", ["Rich Gol"]),
    "Yarkhun": ("valley", ["Yarkhun Valley"]), "Broghil": ("valley", ["Broghil Valley", "Broghol", "Broghal"]), "Shah Jinali Pass": ("trek", []), "Thui Pass": ("trek", ["Thui An"]),
    "Yasin Valley": ("valley", ["Yasin"]), "Zani Pass": ("trek", ["Zain Pass"]), "Lohigal Pass": ("trek", ["Lohigal An", "Lohigal Gol"]),
    "Ghuchhar Sar": ("trek", ["Ghuchhar Sar An"]), "Golain Valley": ("valley", ["Golain", "Golain Junge"]), "Aghost Bar Glacier": ("trek", []),
    "Lowari Pass": ("trek", ["Lowari", "Lowari Top", "Lowari Tunnel"]), "Roghili An": ("trek", []), "Dok An": ("trek", []),
    # Region 8 Galliyat–Nathiagali
    "Nathiagali": ("town", ["Nathia Gali"]), "Galliyat": ("valley", []), "Murree": ("town", []), "Dunga Gali": ("town", []),
    "Mushkpuri": ("trek", ["Mushkpuri Top"]), "Miranjani": ("trek", ["Miranjani Peak"]), "Thandiani": ("town", []),
    "Ayubia National Park": ("trek", ["Ayubia"]), "Dagri Bangla": ("trek", ["Dagri"]), "Siran Valley": ("valley", ["Siran"]),
    "Kund Bangla": ("trek", []), "Manshi Top": ("trek", ["Mala Meadows", "Sharan Forest", "Naga Forest", "Kamal Ban Forest"]),
    "Lalazar": ("trek", ["Lalazar Park"]), "Mansehra": ("town", []), "Abbottabad": ("town", []), "Ganga Peak": ("trek", []),
}
# On the owner's original list but not found in the guide: scored 0% and researched first. Region is assigned by hand.
NOT_IN_GUIDE = {
    "Kini Chiish (Black Mountain)": ("trek", ["Kini Chiish", "Black Mountain", "Nasirabad"], "1 Hunza–Nagar–Gojal"),
    "Rainbow Bridge": ("sight", ["Rainbow Adventure Bridge"], "1 Hunza–Nagar–Gojal"), "Rush Peak": ("trek", [], "1 Hunza–Nagar–Gojal"),
    "Buskochi Top": ("trek", ["Buskochi", "Baskochi"], "1 Hunza–Nagar–Gojal"),
    "Three Junction Point": ("sight", ["Junction Point", "3 junction point"], "4 Gilgit–Naltar–Kohistan"),
    "Burji La": ("trek", ["Burji"], "2 Skardu–Baltistan"), "Barah Broq": ("trek", [], "2 Skardu–Baltistan"),
    "Bari La Lake": ("trek", ["Bari-La Lake", "Bari La"], "2 Skardu–Baltistan"),
    "Marsour Rock": ("trek", ["Marsour"], "2 Skardu–Baltistan"), "Shagarthang": ("trek", [], "2 Skardu–Baltistan"),
    "Thagas Track": ("trek", ["Thagas"], "2 Skardu–Baltistan"),
    "Maheen Lake": ("trek", ["Suppat Valley", "Suppat"], "5 Kaghan–Naran–Kashmir"),
    "Ladai Peak (Ladi Peak)": ("trek", ["Ladai Peak", "Ladi Peak"], "9 Hazara–Allai–Battagram"),
    "Gittidas Meadows": ("trek", ["Gittidas", "Gitidas", "Gattidas"], "5 Kaghan–Naran–Kashmir"), "Beshai Meadow": ("trek", ["Beshai"], "6 Swat–Kalam–Kumrat–Dir"),
    "Munro Trail": ("trek", ["Munro"], "8 Galliyat–Nathiagali"),
}
# The owner's original list (canonical names): flagged, and first in the research queue.
OWNER_LIST = set(NOT_IN_GUIDE) | {
    "Mushkpuri", "Swat", "Kalam", "Malam Jabba", "Palogha", "Shogran", "Siri Paye", "Katora Lake", "Astore", "Minimarg",
    "Manshi Top", "Arandu", "Leepa Valley", "Makra Peak", "Kumrat Valley", "Chitta Katta Lake", "Neelum Valley", "Jahaz Banda",
    "Skardu", "Rakaposhi Base Camp", "Musa ka Musalla", "Fairy Meadows", "Nanga Parbat Base Camp", "Ratti Gali", "Naran",
    "Malika Parbat", "Tiger Peak", "Thalle La", "Karambar Lake", "Shimshal Pass", "Minglik Sar", "Kalash Valleys",
    "Haramosh", "Kutwal Lake", "Sheitan Gawt Lake", "Chamra Peak", "Concordia and K2 Base Camp", "Gondogoro La",
    "Baldiyat Meadows", "Kharmang", "Boibar Valley", "Gujjar Sar Pass", "Deosai", "Shatung Pass", "Thallo Pass",
    "Laila Peak", "Masherbrum Base Camp", "Snow Lake", "Hispar Pass", "Rupal Valley", "Rush Lake", "Lohigal Pass",
    "Moses Peak", "Zani Pass", "Siran Valley", "Miranjani", "Chilinji Pass", "Gabin Jaba", "Daral Lake", "Golen Gol",
    "Bashkargol Lake", "Zamalo Lake", "Shah Jinali Pass", "Thui Pass", "Mastij Lake", "Charakusa Valley",
    "Hushe", "Hundarap Valley", "Khaplu", "Khukush Lake", "Miacher Kho Meadows", "Diran Peak", "Golden Peak", "Izmis Lake",
    "Patundas Meadows", "Sheerin Maidon Lake", "Batura Glacier", "Karimabad", "Altit Fort", "Naltar", "Attabad Lake",
    "Hussaini", "Khun Meadows", "Khaltoro Valley", "Takhto Lake", "Morro Meadows", "Palas Valley", "Hiran Bhaag Meadows",
    "Rondu", "Monday Lake", "Andrab Lake", "Lowari Pass", "Sheesha Lake", "Dagri Bangla", "Chukail Banda", "Lalazar",
    "Kharfaq Lake", "Turgil Meadows", "Tormik Meadows", "Qaqlasht Meadows", "Sogha Lake", "Crystal Lake",
    "Neel Fairy Lake (Haveli)", "Kandol Lake", "Chambergai Lake", "Sarbanda Lake", "Mushroom Lake", "Golain Valley",
}
# Regions set by hand where the page-majority rule is wrong (a place described inside another region's chapter).
REGION_OVERRIDE = {
    "Arandu": "2 Skardu–Baltistan", "Askole": "2 Skardu–Baltistan", "Concordia and K2 Base Camp": "2 Skardu–Baltistan",
    "Broad Peak": "2 Skardu–Baltistan", "Chogo Lungma Glacier": "2 Skardu–Baltistan", "Dasu": "4 Gilgit–Naltar–Kohistan",
    "Leepa Valley": "5 Kaghan–Naran–Kashmir", "Neel Fairy Lake (Haveli)": "5 Kaghan–Naran–Kashmir",
    "Mushkpuri": "8 Galliyat–Nathiagali", "Miranjani": "8 Galliyat–Nathiagali", "Broghil": "7 Chitral & Kalash",
    "Altit Fort": "1 Hunza–Nagar–Gojal", "Baltit Fort": "1 Hunza–Nagar–Gojal", "Makra Peak": "5 Kaghan–Naran–Kashmir",
    "Manshi Top": "5 Kaghan–Naran–Kashmir", "Hundarap Valley": "4 Gilgit–Naltar–Kohistan",
    "Khukush Lake": "4 Gilgit–Naltar–Kohistan", "Mastuj": "7 Chitral & Kalash", "Kund Bangla": "5 Kaghan–Naran–Kashmir",
    "Ganga Peak": "5 Kaghan–Naran–Kashmir", "Timergara": "6 Swat–Kalam–Kumrat–Dir",
    "Musa ka Musalla": "5 Kaghan–Naran–Kashmir", "Shinkiari": "5 Kaghan–Naran–Kashmir",
    "Manda Gucha": "5 Kaghan–Naran–Kashmir", "Malam Jabba": "6 Swat–Kalam–Kumrat–Dir",
    "Gujjar Sar Pass": "3 Astore–Nanga Parbat–Fairy Meadows", "Siran Valley": "5 Kaghan–Naran–Kashmir",
    "Munro Trail": "5 Kaghan–Naran–Kashmir", "Lohigal Pass": "7 Chitral & Kalash", "Thallo Pass": "7 Chitral & Kalash",
}
# Owner-list places in Indian-administered Kashmir: out of scope for this project.
OUT_OF_SCOPE = ["Kausarnag Lake", "Satsar Mala Lakes", "Mount Harmukh", "Gulmarg", "Durinar Lakes", "Sarbal", "Sonamarg",
                "Gurez Valley", "Tulail Valley"]
# Named in the guide but not destinations for this audit (hubs, ranges, roads, borders, Indian-administered Kashmir).
CONTEXT_ONLY = ["Islamabad", "Rawalpindi", "Lahore", "Multan", "Peshawar", "Karakoram", "Hindu Kush", "Pir Panjal", "Gojal",
                "Kohistan", "Ghizer", "Baltistan", "KKH", "Karakoram Highway", "Hazara Expressway", "Swat Motorway",
                "Line of Control", "Wakhan Corridor", "Srinagar", "Sonamarg", "Gurez Valley", "Gangabal Lake", "Tulail Valley",
                "Razdan Pass", "Mount Harmukh", "Durinar Lakes", "Satsar Mala Lakes", "Jaglot", "Indus River", "Shyok River"]


def sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n{2,}", text) if s.strip()]


def context_for(terms, chunks):
    """Sentences naming the place plus the next two; the whole section when the place heads one."""
    pattern = re.compile(r"\b(?:" + "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True)) + r")\b")
    pieces, pages, mentions = [], set(), 0
    for chunk in chunks:
        text = chunk["text"]
        found = list(pattern.finditer(text))
        if not found:
            continue
        mentions += len(found)
        pages.update(range(chunk["metadata"]["page_start"], chunk["metadata"]["page_end"] + 1))
        for line_match in re.finditer(r"(?m)^(.{0,90})$", text):  # Heading: a short line that names the place.
            line = line_match.group(1).strip()
            if line and pattern.search(line) and not line.endswith((".", ",")) and len(line) < 90:
                pieces.append(text[line_match.start(): line_match.start() + 1500])
        parts = sentences(text)
        for i, part in enumerate(parts):
            if pattern.search(part):
                pieces.append(" ".join(parts[i: i + 3]))
    return " ".join(dict.fromkeys(pieces)), sorted(pages), mentions


def region_of(pages):
    hits = Counter(label for p in pages for (a, b), label in REGIONS if a <= p <= b)
    return hits.most_common(1)[0][0] if hits else "0 Practical/general"


def audit():
    chunks = json.loads(CHUNKS.read_text(encoding="utf-8"))
    rows = []
    entries = [(n, k, v, None) for n, (k, v) in PLACES.items()] + [(n, k, v, r) for n, (k, v, r) in NOT_IN_GUIDE.items()]
    for name, kind, variants, fixed_region in entries:
        terms = [name.split(" (")[0], *variants]
        context, pages, mentions = context_for(terms, chunks)
        applicable = APPLIES[kind]
        covered = [f for f in applicable if re.search(FIELDS[f][2], context, re.IGNORECASE)]
        missing = [f for f in applicable if f not in covered]
        total = sum(FIELDS[f][1] for f in applicable)
        score = sum(FIELDS[f][1] for f in covered) / total
        region = REGION_OVERRIDE.get(name) or (region_of(pages) if mentions else (fixed_region or region_of(pages)))
        rows.append({"place": name, "kind": kind, "region": region,
                     "owner_list": name in OWNER_LIST, "in_guide": mentions > 0, "mentions": mentions,
                     "context_words": len(context.split()), "coverage": round(score * 100),
                     "covered": covered, "missing": missing, "pages": pages})
    # Least covered first; among equals, the places the guide mentions more are the more surprising gaps.
    rows.sort(key=lambda r: (r["coverage"], -r["mentions"], r["place"]))
    return rows


def query_for(row, field):
    area = row["region"].split(" ", 1)[1].split("–")[0]
    area = "" if area.startswith(("Region", "Practical")) else area
    return " ".join(f"{row['place'].split(' (')[0]} {area} Pakistan {SEARCH_HINT[field]}".split())


def write(rows):
    docs = ROOT / "docs"
    with open(docs / "coverage_audit.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["rank", "place", "kind", "region", "owner_list", "in_guide", "coverage_pct", "mentions", "context_words",
                    "missing", "covered", "pages"])
        for i, r in enumerate(rows, 1):
            w.writerow([i, r["place"], r["kind"], r["region"], "yes" if r["owner_list"] else "", "yes" if r["in_guide"] else "no",
                        r["coverage"], r["mentions"], r["context_words"],
                        "; ".join(FIELDS[m][0] for m in r["missing"]), "; ".join(FIELDS[c][0] for c in r["covered"]),
                        " ".join(map(str, r["pages"]))])
    by_region = {}
    for r in rows:
        by_region.setdefault(r["region"], []).append(r["coverage"])
    field_gaps = Counter(m for r in rows for m in r["missing"])
    field_applicable = Counter(f for r in rows for f in APPLIES[r["kind"]])
    bands = Counter("0–39% thin" if r["coverage"] < 40 else "40–69% partial" if r["coverage"] < 70 else "70–100% good" for r in rows)
    out = ["# Guide coverage audit", "",
           "How well the indexed guide (92 pages, 49 chunks) covers each place, from least to most covered, and what to research next.",
           "Generated by `tools/coverage_audit.py`; no model or network calls.", "",
           "## How places are scored", "",
           "- **Context:** every sentence that names the place (or a spelling variant) plus the next two sentences, and "
           "the whole section when the place has its own heading.",
           "- **Fields:** each is a keyword test on that context. Only fields that apply to the place's kind count. "
           "Access, season and highlights are core fields and count double.",
           "- **Coverage** = covered weight ÷ applicable weight. It measures whether a topic is mentioned, not whether it "
           "is correct or complete; a trek with prices for the wrong season still counts as \"Prices\".", "",
           "| Field | Weight | Towns | Valleys | Treks, lakes, passes, peaks | Sights |", "|---|---|---|---|---|---|"]
    for key, (label, weight, _) in FIELDS.items():
        marks = ["✓" if key in APPLIES[k] else "" for k in ("town", "valley", "trek", "sight")]
        out.append(f"| {label} | {weight} | " + " | ".join(marks) + " |")
    out += ["", f"{len(rows)} places scored, {sum(r['owner_list'] for r in rows)} of them from your original list "
            f"({sum(r['owner_list'] and not r['in_guide'] for r in rows)} not in the guide at all).",
            "", "Out of scope (Indian-administered Kashmir, from your list): " + ", ".join(OUT_OF_SCOPE) + ".",
            "", "Named in the guide but not scored (hubs, ranges, roads, borders): " + ", ".join(CONTEXT_ONLY) + ".",
            "", "## Summary", "",
            "| Band | Places |", "|---|---|"] + [f"| {b} | {bands[b]} |" for b in ("0–39% thin", "40–69% partial", "70–100% good")]
    out += ["", "| Region | Places | Average coverage | Thin (<40%) |", "|---|---|---|---|"]
    for region in sorted(by_region):
        values = by_region[region]
        out.append(f"| {region} | {len(values)} | {round(sum(values) / len(values))}% | {sum(v < 40 for v in values)} |")
    out += ["", "**Most often missing fields** (share of places where the field applies but the guide is silent):", "",
            "| Field | Missing in |", "|---|---|"]
    for field, n in field_gaps.most_common():
        out.append(f"| {FIELDS[field][0]} | {n} of {field_applicable[field]} ({round(100 * n / field_applicable[field])}%) |")
    out += ["", "## All places, least covered first", "",
            "★ = on your original list. Places with 0 mentions are not in the guide at all.", "",
            "| # | Place | Kind | Region | Coverage | Mentions | Missing | Pages |", "|---|---|---|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        star = " ★" if r["owner_list"] else ""
        out.append(f"| {i} | {r['place']}{star} | {r['kind']} | {r['region']} | {r['coverage']}% | {r['mentions']} | "
                   f"{', '.join(FIELDS[m][0] for m in r['missing']) or '—'} | {', '.join(map(str, r['pages'][:6]))}"
                   f"{'…' if len(r['pages']) > 6 else ''} |")
    queue = sorted((r for r in rows if r["coverage"] < 70), key=lambda r: (not r["owner_list"], r["coverage"], -r["mentions"]))
    out += ["", "## Research queue", "",
            f"The {len(queue)} places below 70% coverage: your original list first (★), then the rest, least covered first. "
            "Each missing field has a starting search. "
            "Record every new fact with its source URL and date so it can be reviewed before it enters the index.", ""]
    for r in queue:
        note = "" if r["in_guide"] else " · not in the guide"
        out.append(f"### {r['place']}{' ★' if r['owner_list'] else ''} · {r['region']} · {r['coverage']}%{note}")
        for m in r["missing"]:
            q = query_for(r, m)
            out.append(f"- **{FIELDS[m][0]}:** [{q}](https://www.google.com/search?q={quote_plus(q)})")
        out.append("")
    (docs / "COVERAGE_AUDIT.md").write_text("\n".join(out), encoding="utf-8")
    return bands, field_gaps, field_applicable, by_region


if __name__ == "__main__":
    rows = audit()
    bands, gaps, applicable, by_region = write(rows)
    print(len(rows), "places;", dict(bands))
    for region in sorted(by_region):
        v = by_region[region]
        print(f"  {region}: {len(v)} places, avg {round(sum(v) / len(v))}%")
    print("missing:", {FIELDS[f][0]: f"{n}/{applicable[f]}" for f, n in gaps.most_common()})
    print("least covered 40:")
    for r in rows[:40]:
        print(f"  {r['coverage']:>3}% {r['place']} ({r['kind']}, {r['region'][:1]}, {r['mentions']} mentions, {r['context_words']} words) missing: {', '.join(r['missing'])}")
