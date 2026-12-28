"""The six places on the landing truck, as truck painters would do them: a landscape on planks with one creature or thing as its star.
All drawn here, from no photo and nobody's artwork. Painted by tools/build_truck.py."""
from math import cos, pi, sin

WIDE, HIGH = 960, 600  # The middle 2:1 shows on a wide truck, the middle 4:3 on a tall one.


def paintings(kit):
    """`kit` is the drawing helpers of build_truck. Gives {name: (drawing, square for its round window)}."""
    n, shape, box, line, dot, turned, leaf = kit.n, kit.shape, kit.box, kit.line, kit.dot, kit.turned, kit.leaf
    small_rose, peak, cloud = kit.small_rose, kit.peak, kit.cloud
    RED, DEEP, YELLOW, ORANGE, GREEN, LIME, BLUE, SKY, NAVY, WHITE, CREAM, MAGENTA, ROSE = (getattr(kit, k) for k in "RED DEEP YELLOW ORANGE GREEN LIME BLUE SKY NAVY WHITE CREAM MAGENTA ROSE".split())
    INK = f'stroke="{NAVY}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"'

    def path(d, fill="none", extra=""):
        return f'<path d="{d}" fill="{fill}" {extra}/>'

    def at(x, y, size, art, flip=1):
        return f'<g transform="translate({n(x)} {n(y)}) scale({size * flip:.3f} {size:.3f})">{art}</g>'

    def sky(name, top, low, rays=None, sun=None):
        out = f'<defs><linearGradient id="{name}" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{low}"/></linearGradient></defs><rect x="-10" y="-10" width="{WIDE + 20}" height="400" fill="url(#{name})"/>'
        if rays:  # Broad beams from behind the mountains, which no truck landscape goes without.
            cx, cy, colour = rays
            for i in range(15):
                a, b = pi + i * pi / 14.5, pi + (i + 0.5) * pi / 14.5
                out += f'<path d="M{cx},{cy}L{n(cx + cos(a) * 900)},{n(cy + sin(a) * 900)}L{n(cx + cos(b) * 900)},{n(cy + sin(b) * 900)}Z" fill="{colour}" opacity=".38"/>'
        if sun:
            x, y, r = sun
            out += "".join(turned(x, y, i * 20, shape([(r * 1.15, -r * 0.13), (r * 1.7, 0), (r * 1.15, r * 0.13)], ORANGE)) for i in range(18)) + dot(x, y, r, YELLOW, f' stroke="{ORANGE}" stroke-width="4"') + dot(x, y, r * 0.66, "#ffe88a")
        return out

    def pine(x, foot, h, dark="#0b5a34"):
        w, out = h * 0.36, box(x - h * 0.03, foot - h * 0.14, h * 0.06, h * 0.14, "#6b4424")
        for i in range(4):
            y, half = foot - h * (0.12 + 0.2 * i), w * (1 - 0.21 * i)
            out += shape([(x - half, y), (x, y - h * 0.34), (x + half, y)], dark) + shape([(x - half, y), (x, y - h * 0.34), (x - half * 0.12, y)], "#178a4c")
            out += "".join(line([(x - half * 0.7 + k * half * 0.46, y - 2), (x - half * 0.7 + k * half * 0.46 + 3, y - h * 0.05)], LIME, h * 0.012) for k in range(4))
        return out

    def ripples(y0, y1, colour, left=20, right=940, seed=1):
        out = ""
        for i in range(34):
            y = y0 + (y1 - y0) * ((i * 37 + seed * 11) % 100) / 100
            x, long = left + (right - left) * ((i * 61 + seed * 29) % 100) / 100, 16 + (y - y0) / max(1, y1 - y0) * 46
            out += path(f"M{n(x)},{n(y)}q{n(long / 4)},{n(-long * 0.09)} {n(long / 2)},0t{n(long / 2)},0", "none", f'stroke="{colour}" stroke-width="{n(1.6 + long * 0.035)}" stroke-linecap="round" opacity=".85"')
        return out

    def bloom(x, y, r, colour, stem=True):
        out = (line([(x, y), (x + r * 0.2, y + r * 3.1)], "#0f7a3e", r * 0.26) + turned(x + r * 0.12, y + r * 2.1, -35, leaf(r * 1.7, r * 0.42, 2)) + turned(x + r * 0.1, y + r * 2.5, 215, leaf(r * 1.6, r * 0.42, 2))) if stem else ""
        out += "".join(dot(x + cos(i * pi / 3) * r * 0.62, y + sin(i * pi / 3) * r * 0.62, r * 0.5, colour, f' stroke="{DEEP if colour == RED else NAVY}" stroke-width="{n(r * 0.09)}"') for i in range(6))
        return out + dot(x, y, r * 0.4, YELLOW, f' stroke="{ORANGE}" stroke-width="{n(r * 0.12)}"')

    def bank(y, colours, seed=1, flowers=(RED,), r=13, count=15):
        """The near shore, full of flowers."""
        out = path(f"M-10,{y}Q180,{y - 34} 400,{y + 8}T760,{y - 4}T{WIDE + 10},{y - 22}V{HIGH + 10}H-10Z", colours[0]) + path(f"M-10,{y + 40}Q240,{y + 6} 480,{y + 44}T{WIDE + 10},{y + 26}V{HIGH + 10}H-10Z", colours[1])
        for i in range(70):
            x, gy = (i * 97 + seed * 31) % 960, y + 24 + (i * 53) % max(20, HIGH - y - 20)
            out += line([(x, gy), (x + (i % 3 - 1) * 4, gy - 13)], LIME if i % 2 else "#0f7a3e", 2.4)
        for i in range(count):
            x = (i + 0.5) * 960 / count + ((i * 37) % 26 - 13)
            out += bloom(x, y + 26 + (i * 41 + seed * 17) % 58, r * (0.8 + (i * 29 % 10) / 22), flowers[i % len(flowers)])
        return out

    def giant(x, foot, w, h, rock, shade, snow="#fdfaf4", cold="#b9d2ef", seed=2):
        out = peak(x, foot, w, h, seed, rock, shade, snow, cold)
        return out + "".join(line([(x - w * 0.3 + i * w * 0.075, foot - h * 0.1), (x - w * 0.26 + i * w * 0.07, foot - h * (0.24 + 0.05 * (i % 3)))], NAVY, 2) .replace("/>", ' opacity=".45"/>') for i in range(8))

    def feather(long, wide, fill, mark):
        d = f"M0,0C{n(long * 0.25)},{n(-wide)} {n(long * 0.85)},{n(-wide * 0.9)} {n(long)},0C{n(long * 0.85)},{n(wide * 0.8)} {n(long * 0.25)},{n(wide)} 0,0Z"
        return path(d, fill, INK) + line([(long * 0.3, 0), (long * 0.9, 0)], mark, 2.6) + dot(long * 0.72, 0, wide * 0.4, mark)

    def eagle():
        """Spread wide, each feather in its own colour."""
        wing, colours = "", [(RED, YELLOW), (YELLOW, RED), (GREEN, YELLOW), (ORANGE, WHITE), (BLUE, YELLOW), (RED, WHITE), (YELLOW, GREEN), (MAGENTA, YELLOW), (GREEN, WHITE)]
        for i, (fill, mark) in enumerate(colours):
            wing += turned(16 + i * 1.5, -12 + i * 3.4, -27 + i * 9.6, feather(182 - i * 12.5, 13.5, fill, mark))
        for i in range(6):
            wing += turned(12 + i * 1.5, -14 + i * 4.6, -26 + i * 13, feather(86 - i * 6, 11, ["#8a5426", "#b9772f"][i % 2], CREAM))
        out = "".join(turned(0, 34, 90 + k * 15, feather(62 - abs(k) * 5, 9.5, [RED, YELLOW, GREEN][abs(k)], WHITE)) for k in (-2, 2, -1, 1, 0))
        out += "".join(f'<g transform="scale({side} 1)">{wing}</g>' for side in (1, -1)) + path("M-18,-20C-24,14 -14,40 0,50C14,40 24,14 18,-20Z", "#7a4520", INK)
        out += "".join(path(f"M{-11 + (i % 2) * 5 + k * 9},{-4 + i * 10}q4.500,7 9,0", "none", f'stroke="{YELLOW}" stroke-width="2.4" stroke-linecap="round"') for i in range(4) for k in range(2))
        out += path("M-17,-16C-20,-44 -8,-60 10,-58C24,-56 28,-44 24,-34C20,-26 20,-20 18,-14Q0,-4 -17,-16Z", WHITE, INK) + path("M22,-50C36,-52 44,-44 41,-31C36,-38 28,-38 23,-37Z", YELLOW, INK) + dot(13, -45, 4, NAVY) + dot(14, -46, 1.4, WHITE) + path("M4,-53L20,-50", "none", INK)
        return out + "".join(line([(-10 + k * 7, -18), (-12 + k * 7, -28)], "#c9bfa8", 2.4) for k in range(4))

    def trout():
        body = "M-104,6C-70,-40 20,-52 84,-18C98,-10 106,0 108,6C92,24 40,40 -12,34C-50,30 -80,20 -104,6Z"
        out = path("M-96,6L-146,-34C-132,-10 -132,18 -148,48Z", ORANGE, INK) + path("M-28,-40L4,-70L34,-42Z", ORANGE, INK) + path("M-20,32L-8,58L20,34Z", ORANGE, INK) + path("M40,28L54,48L70,22Z", ORANGE, INK)
        out += path(body, "#2ea39b", INK) + path("M-100,8C-60,16 50,20 104,8C90,24 40,38 -12,32C-50,28 -80,20 -100,8Z", "#fbe3a2") + path("M-92,2C-40,-8 40,-10 74,-2", "none", f'stroke="{ROSE}" stroke-width="9" stroke-linecap="round"')
        out += "".join(dot(x, y, 5.4, WHITE) + dot(x, y, 3.4, RED if i % 2 else NAVY) for i, (x, y) in enumerate(((-66, -14), (-46, -24), (-24, -20), (-6, -34), (14, -22), (34, -34), (50, -20), (-78, -2))))
        out += "".join(path(f"M{-60 + i * 22},14q8,6 0,12", "none", f'stroke="{ORANGE}" stroke-width="2.6" stroke-linecap="round"') for i in range(6))
        out += path("M70,-24C60,-8 60,10 70,24", "none", INK) + "".join(line([(-134, -14 + i * 12), (-112, -4 + i * 6)], YELLOW, 3) for i in range(4)) + "".join(line([(-8 + i * 11, -46), (2 + i * 8, -60)], YELLOW, 3) for i in range(3))
        return out + dot(86, -8, 8, WHITE, f" {INK}") + dot(88, -8, 3.6, NAVY) + path("M106,8L92,10", "none", INK)

    def boat():
        out = path("M-150,-6Q-128,-14 -118,0Q0,34 118,0Q128,-14 150,-6Q128,54 60,60H-60Q-128,54 -150,-6Z", RED, INK) + path("M-134,16Q0,60 134,16L126,32Q0,72 -126,32Z", YELLOW)
        out += "".join(shape([(x - 9, 38 - abs(x) * 0.12), (x, 29 - abs(x) * 0.12), (x + 9, 38 - abs(x) * 0.12), (x, 47 - abs(x) * 0.12)], [BLUE, GREEN, MAGENTA][i % 3]) for i, x in enumerate(range(-100, 101, 25)))
        out += "".join(line([(x, 6), (x, -66)], [BLUE, WHITE][i % 2], 7) for i, x in enumerate((-78, -26, 26, 78)))
        out += path("M-104,-62Q0,-118 104,-62Z", MAGENTA, INK) + path("M-60,-76Q0,-104 60,-76", "none", f'stroke="{YELLOW}" stroke-width="6"')
        out += "".join(path(f"M{-104 + i * 26},-64a13,13 0 0,0 26,0Z", [YELLOW, WHITE, SKY, ORANGE][i % 4], INK) for i in range(8)) + small_rose(0, -80, 13)
        out += line([(0, -98), (0, -140)], NAVY, 4) + path("M2,-140H50Q42,-128 50,-114H2Z", GREEN, INK) + box(4, -138, 10, 23, WHITE) + dot(31, -127, 6.5, WHITE) + dot(33.5, -128.5, 5.4, GREEN)
        return out + "".join(dot(x, 2, 8, CREAM, f" {INK}") + path(f"M{x - 12},24Q{x},6 {x + 12},24Z", c, INK) + path(f"M{x - 9},-3Q{x},-14 {x + 9},-3Z", c2, INK) for x, c, c2 in ((-52, BLUE, RED), (0, ORANGE, WHITE), (52, GREEN, YELLOW)))

    def cabin():
        out = box(-62, -46, 124, 66, "#a8642e") + "".join(line([(-62, -40 + i * 11), (62, -40 + i * 11)], "#6d3c17", 3) for i in range(6)) + path("M-62,-46H62V20H-62Z", "none", INK)
        out += path("M-82,-40L0,-104L82,-40L70,-34L0,-86L-70,-34Z", RED, INK) + path("M-60,-46L0,-88L60,-46Z", "#c98040") + dot(0, -62, 10, SKY, f" {INK}")
        return out + box(-14, -20, 28, 40, BLUE) + dot(8, 0, 2.6, YELLOW) + "".join(box(x, -28, 22, 22, "#ffe07a") + path(f"M{x},-28h22v22h-22ZM{x + 11},-28v22M{x},-17h22", "none", INK) for x in (-48, 26))

    def sheep(face="#3a2a24"):
        legs = "".join(line([(x, 14), (x, 36)], face, 6) for x in (-22, -8, 12, 24))
        wool = "".join(dot(x, y, r, WHITE) for x, y, r in ((-24, 0, 16), (-8, -10, 18), (12, -9, 18), (26, 2, 16), (2, 6, 20), (-14, 10, 15), (16, 11, 15)))
        curls = "".join(path(f"M{x},{y}q6,-7 11,0", "none", 'stroke="#c4b9a4" stroke-width="2.6" stroke-linecap="round"') for x, y in ((-28, -2), (-10, -12), (8, -10), (-12, 6), (10, 7), (22, 0)))
        return legs + wool + curls + path("M30,-14C44,-22 58,-10 54,4C50,12 38,10 34,2Z", face, INK) + path("M36,-12L24,-18L32,-4Z", face) + dot(45, -6, 2.4, WHITE) + path("M22,8Q34,20 46,10", "none", f'stroke="{RED}" stroke-width="5" stroke-linecap="round"') + dot(34, 17, 4, YELLOW)

    def ibex():
        coat, dark, pale = "#b8743a", "#74431d", "#f0d3a4"
        out = "".join(path(f"M{x},4L{x + 3},44L{x},78H{x + 11}L{x + 13},44L{x + 17},4Z", dark, INK) for x in (-40, 42))
        horn = "M66,-96C50,-150 0,-176 -48,-150C-12,-154 26,-136 48,-90Z"
        out += path(horn, "#8d6a45", INK) + "".join(path(f"M{n(62 - i * 13)},{n(-112 - i * 9 + i * i * 1.0)}l{n(-13 + i * 0.6)},{n(9 + i * 0.4)}", "none", f'stroke="{CREAM}" stroke-width="4" stroke-linecap="round"') for i in range(7))
        out += path("M-66,-22C-56,-46 10,-50 40,-42C48,-58 50,-80 58,-94C66,-106 84,-104 94,-94L114,-76C118,-68 110,-62 100,-64L90,-64C88,-44 82,-20 74,-4C70,10 56,14 44,14H-46C-64,12 -74,-2 -66,-22Z", coat, INK)
        out += path("M-58,4C-20,14 20,14 60,4C56,12 50,14 44,14H-46Z", pale) + path("M96,-62C96,-46 90,-36 84,-24L80,-60Z", dark, INK) + path("M-66,-20L-80,-30L-70,-6Z", dark, INK) + path("M62,-98L46,-104L56,-88Z", coat, INK)
        out += "".join(path(f"M{x},4L{x + 3},44L{x},80H{x + 12}L{x + 14},44L{x + 20},4Z", coat, INK) + box(x, 74, 13, 9, NAVY) for x in (-58, 26))
        out += dot(88, -84, 3.6, NAVY) + dot(89, -85, 1.2, WHITE) + path("M48,-46Q66,-32 84,-42", "none", f'stroke="{RED}" stroke-width="8" stroke-linecap="round"') + "".join(dot(52 + i * 9, -40 + (2 - abs(i - 1.6)) * 3, 3.2, YELLOW) for i in range(4))
        return out + "".join(small_rose(x, -18, 8.5, c) for x, c in ((-36, ROSE), (-12, ORANGE), (12, ROSE)))

    def bear():
        coat, dark, pale = "#8a4f25", "#5c3114", "#c98d4f"
        out = "".join(path(f"M{x},10V62Q{x},72 {x + 10},72H{x + 30}V10Z", dark, INK) for x in (-46, 66))
        out += path("M-92,14C-104,-34 -64,-66 -18,-62C-2,-78 44,-74 74,-54C106,-38 114,4 104,34C100,42 40,46 -8,42C-50,44 -84,40 -92,14Z", coat, INK)
        out += "".join(path(f"M{x},8V64Q{x},76 {x + 12},76H{x + 34}V8Z", coat, INK) + "".join(line([(x + 10 + k * 8, 76), (x + 9 + k * 8, 68)], CREAM, 3) for k in range(3)) for x in (-86, 28))
        out += dot(-118, -56, 11, dark, f" {INK}") + dot(-76, -64, 11, dark, f" {INK}") + dot(-118, -55, 5, pale) + dot(-76, -63, 5, pale)
        out += f'<ellipse cx="-98" cy="-32" rx="36" ry="32" fill="{coat}" {INK}/><ellipse cx="-110" cy="-18" rx="20" ry="15" fill="{pale}" {INK}/><ellipse cx="-116" cy="-25" rx="8" ry="5.500" fill="{NAVY}"/>'
        out += dot(-112, -42, 3.8, NAVY) + dot(-86, -44, 3.8, NAVY) + dot(-111, -43, 1.2, WHITE) + dot(-85, -45, 1.2, WHITE) + path("M-120,-12Q-112,-6 -104,-12", "none", INK)
        out += "".join(path(f"M{x},{y}q-3,8 -9,11", "none", f'stroke="{pale}" stroke-width="3" stroke-linecap="round"') for x, y in ((-40, -40), (-20, -46), (4, -52), (30, -50), (54, -40), (76, -22), (-10, -26), (20, -30), (48, -18), (86, 4), (62, 8)))
        out += small_rose(-26, -8, 12) + small_rose(6, -14, 13, ORANGE) + small_rose(68, -8, 12) + turned(-10, -12, 20, leaf(20, 5, 2)) + turned(24, -12, 10, leaf(30, 6, 2))
        return out + path("M-66,-20Q-58,2 -70,18", "none", f'stroke="{RED}" stroke-width="8" stroke-linecap="round"') + "".join(dot(-64 - abs(i - 1) * 2, -10 + i * 11, 3.4, YELLOW) for i in range(3))

    def corners():
        return "".join("".join(turned(x, 532, a, leaf(74, 17, 5)) for a in ((-100, -62, -24, 8, -140) if x < 480 else (-80, -118, -156, -188, -40))) + small_rose(x - 30 * f, 566, 20, ORANGE) + kit.big_rose(x, 532, 31) for x, f in ((96, 1), (864, -1)))

    def boards():
        return "".join(f'<path d="M-10,{y}H{WIDE + 10}" stroke="#0a0f18" stroke-width="2" opacity=".3"/>' for y in (120, 240, 360, 480))

    def ratti():
        out = sky("s1", "#1f7fd0", "#bfe6f5", (480, 330, "#ffffff")) + cloud(170, 110, 54) + cloud(800, 90, 50) + cloud(610, 150, 34)
        for args in ((90, 330, 420, 200, 3), (890, 330, 460, 215, 4), (300, 330, 380, 235, 1), (690, 330, 400, 250, 2)):
            out += giant(*args[:4], "#6f86b8", "#43598f", seed=args[4])
        out += giant(490, 330, 360, 200, "#7d93c4", "#4c639a", seed=6)
        out += box(-10, 322, 980, 300, "#0f9fae") + f'<g transform="translate(0 652) scale(1 -1)" opacity=".42">' + "".join(giant(*a, "#4f8fb5", "#2f6e97", "#eafaff", "#bfe6ee") for a in ((300, 330, 380, 190), (690, 330, 400, 205), (490, 330, 360, 160))) + "</g>"
        out += "".join(path(f"M{x},{y}q{w / 2},{-w * 0.13} {w},0q{-w / 2},{w * 0.12} {-w},0Z", "#eefbff") for x, y, w in ((210, 372, 74), (560, 392, 92), (700, 360, 60), (380, 430, 66))) + ripples(340, 500, "#c9f6f2") + line([(-10, 322), (970, 322)], WHITE, 4)
        out += bank(494, ("#3f9b3c", "#23793a"), 3, (RED, RED, "#ff4d6d"), 17, 17)
        return out + at(478, 236, 1.34, eagle())

    def mahodand():
        out = sky("s2", "#2b93dd", "#ffe9b0", None, (770, 110, 44)) + cloud(250, 100, 56) + cloud(520, 130, 38)
        for args in ((150, 320, 460, 230, 2), (820, 320, 480, 210, 3), (490, 320, 420, 250, 5)):
            out += giant(*args[:4], "#7a8a5e", "#4c6146", seed=args[4])
        out += path("M-10,330Q120,262 250,312T480,308T720,300T970,316V350H-10Z", "#2f8a42") + "".join(pine(x, f, h) for x, f, h in ((30, 340, 120), (90, 334, 96), (150, 338, 126), (215, 330, 84), (275, 332, 100), (690, 330, 92), (748, 336, 124), (812, 332, 98), (872, 340, 134), (935, 336, 110), (345, 326, 66), (630, 326, 68)))
        out += box(-10, 334, 980, 290, "#1583b8") + path("M-10,334H970V372Q480,400 -10,372Z", "#2f9fc9") + ripples(346, 540, "#a8e4f3", seed=4)
        out += "".join(f'<ellipse cx="470" cy="{y}" rx="{rx}" ry="{rx * 0.17:.0f}" fill="none" stroke="{WHITE}" stroke-width="{w}"/>' for y, rx, w in ((462, 92, 6), (464, 142, 4), (466, 196, 3)))
        out += "".join(turned(470 + dx, 446, a, path(f"M0,0C{l * 0.4},-6 {l * 0.8},-4 {l},0C{l * 0.8},5 {l * 0.4},6 0,0Z", "#dff8ff")) for dx, a, l in ((-34, -118, 56), (-12, -100, 74), (14, -84, 62), (38, -62, 52), (-56, -140, 44), (60, -40, 44)))
        out += f'<g transform="translate(478 300) rotate(-32) scale(1.24)">{trout()}</g>'
        return out + bank(536, ("#3f9b3c", "#23793a"), 5, (YELLOW, WHITE, MAGENTA), 13, 14)

    def attabad():
        out = sky("s3", "#2487d6", "#d9f1f4", (480, 330, "#fff6c9")) + cloud(480, 90, 46) + giant(480, 330, 460, 240, "#8f9bc4", "#5a6798", seed=3)
        for s in (-1, 1):  # Bare cliffs on both sides, laid in bands.
            m = lambda x: 480 + s * x
            out += shape([(m(495), 20), (m(400), 60), (m(330), 130), (m(286), 190), (m(214), 262), (m(150), 334), (m(495), 334)], "#b5793f") + shape([(m(495), 90), (m(420), 130), (m(360), 210), (m(300), 262), (m(262), 334), (m(495), 334)], "#8a5328")
            out += "".join(line([(m(495), y), (m(495 - 150 + i * 14), y + 34), (m(330 - i * 26), y + 78)], "#e0ab68", 4) for i, y in enumerate((70, 120, 170, 220)))
        out += box(-10, 330, 980, 290, "#12b3c4") + path("M-10,330H970V360Q480,384 -10,360Z", "#47d0d6") + ripples(344, 590, "#d4fbf8", seed=2) + line([(-10, 331), (970, 331)], WHITE, 4)
        out += at(790, 372, 0.4, boat()) + at(170, 366, 0.34, boat(), -1)
        out += f'<ellipse cx="470" cy="500" rx="200" ry="24" fill="#0b7f92" opacity=".6"/>' + at(470, 440, 1.24, boat())
        return out + "".join(path(f"M{x},{y}q{w / 2},9 {w},0", "none", f'stroke="{WHITE}" stroke-width="5" stroke-linecap="round"') for x, y, w in ((250, 522, 120), (420, 540, 150), (600, 520, 110)))

    def meadows():
        out = sky("s4", "#2a8bdc", "#d8effa", (500, 260, "#ffffff")) + cloud(140, 120, 50) + cloud(850, 130, 54)
        out += giant(160, 340, 460, 210, "#7f92c2", "#4d639c", seed=4) + giant(840, 340, 440, 220, "#7f92c2", "#4d639c", seed=1) + giant(500, 345, 660, 318, "#8fa3d2", "#56699f", "#ffffff", "#c5daf3", seed=2)
        out += path("M-10,352Q200,300 470,340T970,322V620H-10Z", "#4fae3d") + path("M-10,430Q260,372 520,420T970,396V620H-10Z", "#3a9a38")
        out += "".join(pine(x, f, h) for x, f, h in ((26, 382, 158), (92, 372, 128), (152, 378, 150), (212, 364, 104), (930, 372, 160), (866, 366, 130), (806, 372, 146), (752, 358, 100)))
        out += at(356, 412, 1.12, cabin()) + path("M364,436C392,480 470,500 520,600H410C400,530 366,480 344,436Z", "#e2c083")
        out += at(600, 440, 0.98, sheep()) + at(706, 466, 1.16, sheep("#6b4a35"), -1) + at(566, 512, 1.28, sheep())
        return out + bank(552, ("#2f8a35", "#1f6f30"), 2, (RED, YELLOW, WHITE, MAGENTA), 14, 16)

    def passu():
        out = sky("s5", "#2f86d8", "#ffe2a6", (470, 330, "#fff2b8")) + cloud(150, 96, 48) + cloud(840, 110, 44)
        spires = ((40, 170, 96), (100, 240, 90), (165, 210, 84), (222, 282, 96), (286, 246, 84), (346, 318, 104), (412, 262, 88), (470, 336, 108), (536, 284, 90), (596, 312, 100), (660, 236, 86), (720, 278, 92), (784, 214, 86), (846, 250, 94), (912, 184, 96))
        for i, (x, h, w) in enumerate(spires):  # The Cones: gold where the evening catches them.
            out += shape([(x - w * 0.72, 350), (x - w * 0.24, 350 - h * 0.62), (x, 350 - h), (x + w * 0.2, 350 - h * 0.66), (x + w * 0.72, 350)], ["#d99a3c", "#e6ad4e", "#cf8c34"][i % 3]) + shape([(x, 350 - h), (x + w * 0.2, 350 - h * 0.66), (x + w * 0.72, 350), (x + w * 0.1, 350), (x - w * 0.03, 350 - h * 0.5)], "#935522")
            out += path(f"M{x},{350 - h}l{n(-w * 0.1)},{n(h * 0.17)}l{n(w * 0.07)},{n(-h * 0.03)}l{n(w * 0.05)},{n(h * 0.08)}l{n(w * 0.07)},{n(-h * 0.06)}Z", WHITE) + "".join(line([(x - w * 0.3 + k * w * 0.13, 350 - h * (0.12 + 0.07 * k)), (x - w * 0.2 + k * w * 0.11, 350 - h * (0.32 + 0.08 * k))], "#ffd98a", 3) for k in range(3))
        out += box(-10, 344, 980, 270, "#c39a5e") + path("M-10,372Q240,346 480,376T970,366V470Q700,506 480,470T-10,482Z", "#3aa6c4") + ripples(384, 462, "#d8f5fb", seed=7)
        out += "".join(path(f"M-10,{y0}Q440,{y1} 700,{y0 - 6}", "none", f'stroke="{c}" stroke-width="{w}"') for y0, y1, c, w in ((352, 436, NAVY, 5), (392, 474, NAVY, 5)))  # A rope bridge, with gaps for the brave.
        for i in range(24):
            t = i / 24
            x, y = (1 - t) ** 2 * -10 + 2 * t * (1 - t) * 440 + t * t * 700, (1 - t) ** 2 * 392 + 2 * t * (1 - t) * 474 + t * t * 386
            out += box(x - 8, y - 4, 13, 9, [RED, YELLOW, "#8a5a33"][i % 3], 2) + line([(x, y), (x, y - 40 - 3 * (1 - abs(2 * t - 1)))], NAVY, 2)
        out += path("M600,470Q640,404 742,398T970,380V620H560Q570,520 600,470Z", "#8f6034") + path("M640,470Q700,420 790,424T970,412V620H610Z", "#a9763f")
        return out + at(770, 408, 1.0, ibex(), -1).replace("scale(-1.000 1.000)", "scale(-1.35 1.35)") + bank(540, ("#8fae3f", "#5f8d35"), 6, (MAGENTA, YELLOW, WHITE), 13, 13)

    def deosai():
        out = sky("s6", "#1f78cf", "#cfeefb", None, (180, 116, 42)) + "".join(cloud(x, y, s) for x, y, s in ((420, 90, 60), (720, 130, 74), (560, 200, 44), (900, 70, 46)))
        out += "".join(giant(x, 330, w, h, "#93a3cf", "#64769f", seed=i + 1) for i, (x, w, h) in enumerate(((120, 420, 110), (400, 460, 128), (700, 480, 118), (920, 380, 100))))
        out += path("M-10,340Q240,300 500,332T970,318V620H-10Z", "#86b53f") + path("M-10,392Q300,356 560,388T970,372V620H-10Z", "#5fa23a") + path("M-10,384C180,392 250,430 420,424S700,398 970,420V452C720,432 600,458 420,462S170,430 -10,424Z", "#3aa8d2") + ripples(396, 446, "#e2f8fd", seed=9)
        out += path("M-10,470Q260,436 520,468T970,456V620H-10Z", "#4a9437")
        out += f'<ellipse cx="490" cy="512" rx="190" ry="20" fill="#1f5f28" opacity=".6"/>' + at(492, 414, 1.34, bear())
        return out + bank(536, ("#3b8a34", "#23702f"), 8, (MAGENTA, YELLOW, WHITE, RED, "#8f6be0"), 15, 19)

    subjects = {"ratti-gali": (ratti, (478, 236, 380)), "mahodand": (mahodand, (478, 310, 360)), "attabad": (attabad, (470, 398, 390)), "fairy-meadows": (meadows, (430, 300, 440)), "passu": (passu, (740, 330, 380)), "deosai": (deosai, (470, 400, 380))}
    return {name: (draw() + corners() + boards(), window) for name, (draw, window) in subjects.items()}


def peacock(kit):
    """A peacock with its fan up, 100 wide, looking to the right."""
    n, dot, turned, line = kit.n, kit.dot, kit.turned, kit.line
    out = ""
    for ring, (long, count, colour) in enumerate(((56, 13, kit.GREEN), (43, 11, kit.LEAF))):
        for i in range(count):
            a = -180 + 180 * (i + 0.5) / count
            out += turned(0, 14, a, f'<path d="M0,0C{long * 0.4},-3 {long * 0.7},-9 {long},0C{long * 0.7},9 {long * 0.4},3 0,0Z" fill="{colour}" stroke="{kit.YELLOW}" stroke-width="1.2"/>' + dot(long * 0.8, 0, 4.6, kit.ORANGE) + dot(long * 0.8, 0, 2.9, kit.BLUE) + dot(long * 0.8, 0, 1.3, kit.NAVY))
    out += f'<path d="M-16,30C-24,10 -8,2 -2,-8C2,-18 -2,-30 8,-34C18,-36 22,-28 18,-22C12,-12 20,0 18,14C16,30 4,38 -6,38C-12,38 -15,34 -16,30Z" fill="{kit.BLUE}" stroke="{kit.WHITE}" stroke-width="1.8"/><path d="M19,-29L29,-26L19,-23Z" fill="{kit.YELLOW}"/>'
    out += dot(12, -28, 2, kit.WHITE) + "".join(line([(9, -34), (4 + k * 5, -46)], kit.SKY, 1.5) + dot(4 + k * 5, -47, 2.2, kit.YELLOW) for k in range(3))
    out += "".join(f'<path d="M{-9 + (i % 3) * 7},{8 + i // 3 * 9}q3,4 6,0" fill="none" stroke="{kit.SKY}" stroke-width="1.8" stroke-linecap="round"/>' for i in range(9))
    return out + f'<path d="M-3,38V48M6,37V48M-8,48H0M2,48H10" stroke="{kit.ORANGE}" stroke-width="2.4" stroke-linecap="round"/>'
