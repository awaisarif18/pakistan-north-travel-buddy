"""The pictures in the badges, drawn here as flat shapes in a 200 x 200 square and painted by tools/build_safarnama.py.
Four of them show one of the truck paintings instead (`PAINTINGS`)."""
from math import cos, pi, sin

NAVY = "#0f2350"
INK = f'stroke="{NAVY}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"'
PAINTINGS = {"lakes": "mahodand", "bears": "deosai", "bridge": "passu", "fairy": "fairy-meadows"}


def p(d, fill="none", extra=INK):
    return f'<path d="{d}" fill="{fill}" {extra}/>'


def dot(x, y, r, fill, extra=""):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" {extra}/>'


def sky(colour):
    return f'<rect width="200" height="200" fill="{colour}"/>'


def peak(x, top, half, foot, colour="#8b93c9", snow="#fff"):
    """A mountain with a lit and a shaded side, and a cap of snow."""
    h = foot - top
    return (p(f"M{x - half},{foot}L{x},{top}L{x + half},{foot}Z", colour, "") + p(f"M{x},{top}L{x + half},{foot}H{x + half * 0.1}Z", "#0f2350", 'opacity=".18"')
            + p(f"M{x},{top}L{x - half * 0.34},{top + h * 0.34}L{x - half * 0.14},{top + h * 0.27}L{x},{top + h * 0.38}L{x + half * 0.16},{top + h * 0.26}L{x + half * 0.34},{top + h * 0.34}Z", snow, ""))


def pine(x, foot, h, dark="#0b5a34", light="#178a4c"):
    out = p(f"M{x},{foot}V{foot - h * 0.2}", "none", f'stroke="#6b4424" stroke-width="{h * 0.09:.1f}"')
    for i in range(3):
        y, half = foot - h * (0.14 + 0.24 * i), h * 0.26 * (1 - 0.24 * i)
        out += p(f"M{x - half},{y}L{x},{y - h * 0.4}L{x + half},{y}Z", dark, "") + p(f"M{x - half},{y}L{x},{y - h * 0.4}L{x - half * 0.1},{y}Z", light, "")
    return out


def rays(x, y, colour, count=14):
    return "".join(p(f"M{x},{y}L{x + cos(a) * 220:.0f},{y + sin(a) * 220:.0f}L{x + cos(a + pi / count / 1.1) * 220:.0f},{y + sin(a + pi / count / 1.1) * 220:.0f}Z", colour, 'opacity=".45"') for a in (pi + k * pi * 1.05 / count for k in range(count)))


def flower(x, y, r, colour="#ff9fc0", edge="#d8427a"):
    return "".join(dot(x + r * 0.62 * cos(a * 1.2566 - 1.57), y + r * 0.62 * sin(a * 1.2566 - 1.57), r * 0.5, colour, f'stroke="{edge}" stroke-width="1.6"') for a in range(5)) + dot(x, y, r * 0.28, "#ffd21f")


def flake(x, y, k):
    arm = '<path d="M0,0V-52M0,-34L-13,-46M0,-34L13,-46"/>'
    return f'<g transform="translate({x} {y}) scale({k})" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none">' + "".join(f'<g transform="rotate({a * 60})">{arm}</g>' for a in range(6)) + "</g>"


def water(y, colour="#1f8fc0", lines="#bfe6f5"):
    return f'<rect y="{y}" width="200" height="{200 - y}" fill="{colour}"/>' + "".join(p(f"M{x},{yy}q7,-5 14,0t14,0", "none", f'stroke="{lines}" stroke-width="3" stroke-linecap="round"') for x, yy in ((20, y + 16), (96, y + 24), (146, y + 12), (52, y + 38), (118, y + 46), (20, y + 56)) if yy < 196)


def hills(y, colour):
    return p(f"M0,{y}Q50,{y - 22} 104,{y - 4}T200,{y - 12}V200H0Z", colour, "")


def pictures():
    """Gives {badge: drawing}. The order is the order on the page; lib/badges.ts has the same names."""
    out = {}
    out["first"] = (sky("#fbf3df") + "".join(p(f"M-4,{y}q16,-10 32,0t32,0t32,0t32,0t32,0t32,0t32,0", "none", f'stroke="{c}" stroke-width="2" opacity=".45"') for y, c in ((26, "#b2222a"), (50, "#1c3f8c"), (74, "#146842"), (98, "#b2222a"), (122, "#1c3f8c"), (176, "#146842"), (194, "#b2222a")))
                    + '<g transform="rotate(-9 100 150)">' + p("M38,152H162", "none", 'stroke="#b2222a" stroke-width="9" stroke-linecap="round"') + p("M44,126H156V146H44Z", "#d81e27") + p("M60,102H140L150,126H50Z", "#a8642e") + p("M86,102C92,84 80,74 80,58C80,40 120,40 120,58C120,74 108,84 114,102Z", "#c98d4f") + dot(92, 56, 6, "#fff", 'opacity=".5"') + "</g>")
    out["chai"] = (sky("#f5831f") + rays(100, 150, "#ffd21f") + peak(52, 74, 70, 170, "#c9573a", "#ffe9d2") + peak(156, 60, 74, 170, "#c9573a", "#ffe9d2") + hills(168, "#8e3b2a")
                   + p("M64,76H136L125,164H75Z", "#fbf7ec") + p("M68,96H132L124,158H76Z", "#b5642a", "") + p("M68,96H132L130.500,108H69.500Z", "#d08a4a", "") + p("M82,64q-9,-13 0,-25M102,64q-9,-13 0,-25M121,64q-9,-13 0,-25", "none", 'stroke="#fff" stroke-width="6" stroke-linecap="round"'))
    out["highway"] = (sky("#9bd3ee") + peak(40, 52, 66, 150) + peak(160, 44, 72, 150) + peak(100, 72, 60, 150, "#a3aad6") + hills(150, "#a8875a") + p("M84,128L30,204H170L116,128Z", "#4a5262") + p("M100,136V148M100,160V176M100,188V204", "none", 'stroke="#ffd21f" stroke-width="6"')
                      + p("M62,132V84C62,62 138,62 138,84V132H122V90C122,80 78,80 78,90V132Z", "#fbf7ec") + p("M56,84H144V98H56Z", "#d81e27") + dot(100, 91, 4, "#ffd21f"))
    out["passes"] = (sky("#bfe6f5") + p("M0,64L46,26L100,120L40,200H0Z", "#8b6bb0", "") + p("M200,58L152,22L100,120L160,200H200Z", "#7a5aa2", "") + p("M46,26L24,46L40,44L50,58L62,54ZM152,22L134,56L148,48L160,58L172,38Z", "#fff", "") + hills(172, "#5d4a86")
                     + p("M100,116C128,128 60,136 82,152C108,168 150,160 122,178C104,190 86,192 74,204H150C148,190 176,178 160,164C146,150 104,150 116,140C130,130 116,118 100,116Z", "#4a5262", 'stroke="#ffd21f" stroke-width="4"'))
    out["trek"] = (sky("#ffd21f") + rays(100, 190, "#f5831f") + hills(166, "#0d8a45") + '<g transform="rotate(-8 100 110)">' + p("M62,42H112V98C124,114 160,108 164,138V150H58Z", "#a8642e") + p("M62,42H112V58H62Z", "#7a4320") + p("M54,148H168V166H54Z", "#3a2418") + p("M66,166v8M86,166v8M106,166v8M126,166v8M146,166v8", "none", 'stroke="#3a2418" stroke-width="9"') + "".join(p(f"M84,{70 + i * 13}H116", "none", 'stroke="#d81e27" stroke-width="6" stroke-linecap="round"') for i in range(4)) + "</g>")
    out["giants"] = (sky("#4a3a7d") + dot(156, 42, 15, "#ffd21f") + "".join(dot(x, y, 1.8, "#fff") for x, y in ((30, 30), (58, 46), (84, 22), (124, 30), (182, 74), (20, 70))) + peak(46, 82, 58, 172, "#8b93c9", "#ffd9bf") + peak(158, 74, 60, 172, "#8b93c9", "#ffd9bf") + peak(100, 34, 72, 172, "#5f69a8", "#ffd9bf") + hills(172, "#0d8a45"))
    out["signal"] = (sky("#5d3f8f") + peak(38, 92, 58, 180, "#8b6bb0") + peak(166, 84, 58, 180, "#8b6bb0") + '<g transform="rotate(7 100 104)"><rect x="64" y="34" width="72" height="138" rx="14" fill="#fbf7ec" ' + INK + '/><rect x="73" y="50" width="54" height="98" rx="3" fill="#35a4ee"/>' + "".join(f'<rect x="{80 + i * 11}" y="{118 - i * 13}" width="8" height="{14 + i * 13}" fill="#fff" opacity="{0.9 if i == 0 else 0.4}"/>' for i in range(4)) + p("M78,66L122,136M122,66L78,136", "none", 'stroke="#d81e27" stroke-width="10" stroke-linecap="round"') + dot(100, 160, 5, NAVY) + "</g>")
    out["blossom"] = (sky("#bfe6f5") + peak(150, 70, 70, 170) + hills(168, "#8ed14a") + p("M6,178C58,156 88,112 184,56M90,122C96,94 88,70 68,48M126,92C142,106 152,122 180,126", "none", 'stroke="#6b4424" stroke-width="10" stroke-linecap="round"') + "".join(flower(x, y, r) for x, y, r in ((68, 48, 20), (96, 90, 18), (130, 84, 20), (162, 64, 19), (178, 124, 19), (56, 146, 19), (148, 110, 15), (38, 84, 15), (104, 42, 13))))
    out["snow"] = (sky("#1277d4") + peak(44, 110, 60, 184, "#5f8fd0") + peak(160, 104, 62, 184, "#5f8fd0") + p("M0,174Q60,156 110,172T200,164V200H0Z", "#fff", "") + flake(100, 92, 1.05) + flake(38, 48, 0.34) + flake(164, 142, 0.3) + flake(164, 46, 0.3) + flake(38, 142, 0.28))
    out["alto"] = (sky("#8fd0f8") + peak(44, 46, 62, 120) + peak(150, 36, 74, 120) + hills(118, "#0d8a45") + '<rect y="134" width="200" height="70" fill="#4a5262"/>' + p("M8,182H50M82,182H124M156,182H198", "none", 'stroke="#ffd21f" stroke-width="5"')
                   + p("M52,98L68,62Q100,55 132,62L148,98Z", "#9bd3ee") + p("M100,58V98", "none", INK) + p("M38,98H162Q172,106 169,142H31Q28,106 38,98Z", "#d81e27") + dot(56, 117, 10, "#ffe9a8", INK) + dot(144, 117, 10, "#ffe9a8", INK) + '<rect x="76" y="112" width="48" height="9" rx="4" fill="#0f2350"/><rect x="78" y="126" width="44" height="13" rx="3" fill="#ffd23c" ' + INK + "/>"
                   + '<rect x="40" y="142" width="26" height="19" rx="6" fill="#0f1724"/><rect x="134" y="142" width="26" height="19" rx="6" fill="#0f1724"/>' + p("M62,56H138", "none", 'stroke="#a8642e" stroke-width="7" stroke-linecap="round"') + p("M72,52V36H100V52ZM104,52V42H128V52Z", "#f5831f"))
    # One for each region, when every place of it is painted.
    fort = "".join(p(f"M{x},{y}h{w}v{h}h{-w}Z", c) for x, y, w, h, c in ((58, 92, 84, 46, "#f6e3b8"), (70, 66, 36, 28, "#fbf7ec"), (108, 74, 26, 20, "#f6e3b8"))) + "".join(f'<rect x="{x}" y="{y}" width="9" height="12" fill="{NAVY}"/>' for x, y in ((66, 104), (84, 104), (102, 104), (120, 104), (78, 74), (92, 74), (116, 80))) + p("M58,122H142M70,88H106", "none", 'stroke="#a8642e" stroke-width="4"')
    out["hunza-nagar"] = sky("#ffd27a") + rays(100, 120, "#f5831f") + peak(100, 14, 92, 138, "#a3aad6") + hills(140, "#c98a5a") + fort + p("M0,148Q60,130 120,146T200,140V200H0Z", "#0d8a45", "") + "".join(pine(x, 186, 50, "#c9821c", "#ffc21f") for x in (24, 48, 156, 182))
    out["skardu-baltistan"] = sky("#f7b27c") + dot(146, 50, 18, "#ffd21f") + peak(54, 42, 64, 118, "#b06a7c") + peak(140, 62, 60, 118, "#b06a7c") + p("M0,118Q46,92 96,116T200,104V200H0Z", "#f0cf8e", "") + p("M0,150Q70,112 132,146T200,142V200H0Z", "#dba95c", "") + p("M0,178Q52,152 110,176T200,168V200H0Z", "#1f8fc0", "") + p("M18,146Q70,120 116,142M120,120Q160,108 190,122", "none", 'stroke="#b87f38" stroke-width="3" stroke-linecap="round"')
    out["astore-nanga-parbat"] = sky("#35a4ee") + rays(100, 120, "#bfe6f5") + peak(100, 20, 104, 150, "#8b93c9") + peak(36, 84, 50, 150, "#7079b5") + peak(168, 78, 52, 150, "#7079b5") + hills(150, "#0d8a45") + "".join(pine(x, f, h) for x, f, h in ((26, 182, 62), (52, 192, 50), (176, 184, 64), (150, 194, 48))) + "".join(flower(x, y, 8, "#d81e27", "#9c1019") for x, y in ((84, 178), (104, 188), (122, 174)))
    out["gilgit-kohistan"] = (sky("#8fd0f8") + peak(30, 46, 64, 130) + peak(172, 40, 66, 130) + water(128, "#3aa39a", "#d8f3ec") + p("M0,110H34V160H0ZM166,110H200V160H166Z", "#a8875a") + p("M34,58V122M166,58V122", "none", 'stroke="#a8642e" stroke-width="9" stroke-linecap="round"') + p("M34,60Q100,128 166,60M0,70L34,60M166,60L200,70", "none", 'stroke="#0f2350" stroke-width="4"')
                              + p("M30,118Q100,134 170,118", "none", 'stroke="#a8642e" stroke-width="9"') + "".join(p(f"M{x},{60 + 34 * (1 - ((x - 100) / 66) ** 2):.0f}V{118 + 7 * (1 - ((x - 100) / 66) ** 2):.0f}", "none", 'stroke="#0f2350" stroke-width="2.500"') for x in (52, 68, 84, 100, 116, 132, 148)))
    out["kaghan-neelum"] = sky("#bfe6f5") + peak(100, 22, 84, 112, "#8b93c9") + peak(26, 62, 54, 112, "#7079b5") + peak(178, 58, 52, 112, "#7079b5") + p("M0,112Q60,98 120,110T200,104V130H0Z", "#0d8a45", "") + water(122, "#1f8fc0") + p("M100,166L62,124H138Z", "#8b93c9", 'opacity=".5"') + p("M66,150H136Q128,172 100,172T66,150Z", "#d81e27") + p("M100,150V106L128,142Z", "#ffd21f") + p("M0,188Q50,172 100,188T200,184V200H0Z", "#0d8a45", "") + "".join(flower(x, y, 8, "#d81e27", "#9c1019") for x, y in ((26, 184), (56, 190), (166, 188)))
    out["swat-kumrat"] = sky("#9bd3ee") + peak(100, 40, 76, 120, "#a3aad6") + hills(122, "#5ea843") + p("M92,118C104,134 70,148 92,166C106,180 84,190 76,204H142C136,188 150,178 128,162C108,148 124,134 108,118Z", "#1f8fc0", 'stroke="#d8f3ec" stroke-width="4"') + "".join(pine(x, f, h) for x, f, h in ((24, 150, 78), (52, 164, 66), (30, 194, 72), (176, 150, 80), (148, 166, 64), (172, 196, 74)))
    spiral = "".join(p(f"M{100 + s * 12},84C{100 + s * 40},70 {100 + s * 8},52 {100 + s * 34},42C{100 + s * 60},32 {100 + s * 34},18 {100 + s * 62},6", "none", 'stroke="#3a2418" stroke-width="15" stroke-linecap="round"') + p(f"M{100 + s * 12},84C{100 + s * 40},70 {100 + s * 8},52 {100 + s * 34},42C{100 + s * 60},32 {100 + s * 34},18 {100 + s * 62},6", "none", 'stroke="#c98d4f" stroke-width="8" stroke-linecap="round"') for s in (-1, 1))
    out["chitral-kalash"] = (sky("#f2a7b8") + peak(30, 70, 60, 170, "#9d7fb0") + peak(172, 64, 62, 170, "#9d7fb0") + hills(172, "#0d8a45") + spiral + p("M80,94C58,84 48,92 46,102C58,110 70,108 80,104ZM120,94C142,84 152,92 154,102C142,110 130,108 120,104Z", "#a8642e") + p("M76,92C80,72 120,72 124,92C126,120 118,150 100,158C82,150 74,120 76,92Z", "#c98d4f")
                             + p("M88,140C90,178 110,178 112,140Q100,152 88,140Z", "#fbf7ec") + dot(88, 108, 4.5, NAVY) + dot(112, 108, 4.5, NAVY) + p("M94,140Q100,146 106,140", "none") + "".join(dot(x, y, 4.5, c, 'stroke="#0f2350" stroke-width="1.5"') for x, y, c in ((78, 160, "#d81e27"), (89, 167, "#ffd21f"), (100, 170, "#0d8a45"), (111, 167, "#ffd21f"), (122, 160, "#d81e27"))))
    out["galliyat"] = (sky("#d8ecf2") + p("M0,92Q60,60 120,86T200,72V200H0Z", "#8fb8a8", "") + p("M0,124Q70,94 130,120T200,108V200H0Z", "#4f9468", "") + "".join(pine(x, f, h) for x, f, h in ((30, 134, 58), (58, 128, 50), (150, 126, 56), (178, 130, 60))) + p("M0,164Q60,146 120,160T200,154V200H0Z", "#0d8a45", "")
                       + p("M74,118H130V160H74Z", "#fbf7ec") + p("M64,120L102,88L140,120Z", "#d81e27") + p("M94,136H110V160H94Z", "#1277d4") + '<rect x="80" y="128" width="10" height="12" fill="#ffd21f"/><rect x="115" y="128" width="10" height="12" fill="#ffd21f"/>' + p("M118,98V84H128V106", "#a8642e") + "".join(pine(x, f, h) for x, f, h in ((24, 196, 66), (172, 198, 70))) + p("M0,76q20,-10 40,0t40,0M120,60q16,-9 32,0t32,0", "none", 'stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".8"'))
    return out
