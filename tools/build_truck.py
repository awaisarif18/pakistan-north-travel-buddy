"""Draws the painted truck of the landing page: cut reflective tape, flowers and signs, with real holes where the photos show through.

    python tools/build_truck.py

Writes web/public/truck/{wide,tall,frame,tape,board}.svg and web/app/truck.css, which holds where each window, sign and the bumper is.
"""
from math import cos, pi, sin
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
RED, YELLOW, GREEN, BLUE, ORANGE, WHITE, PINK, NIGHT = "#e02229", "#ffc814", "#0a9a55", "#1a58d6", "#ff6f1a", "#f4f7f8", "#ee3a8c", "#0f2350"


def n(value):
    return f"{value:.1f}".removesuffix(".0")


def shape(points, fill):
    return f'<path d="M{"L".join(f"{n(x)},{n(y)}" for x, y in points)}Z" fill="{fill}"/>'


def box(x, y, w, h, fill, round_=0):
    return f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}" fill="{fill}"' + (f' rx="{n(round_)}"' if round_ else "") + "/>"


def tape(kind, x, y, w, h, colours):
    """A strip of cut reflective tape, laid along its longer side."""
    tall, long, wide = h > w, max(w, h), min(w, h)
    count = max(2, round(long / wide / (0.7 if kind == "tooth" else 1.15)))
    unit, (ground, *cut) = long / count, colours
    at = (lambda a, b: (x + b, y + a)) if tall else (lambda a, b: (x + a, y + b))
    out = box(x, y, w, h, ground)
    for i in range(count):
        a, mid, end, ink, other = i * unit, (i + 0.5) * unit, (i + 1) * unit, cut[i % len(cut)], cut[(i + 1) % len(cut)]
        if kind == "tooth":
            out += shape([at(a, wide), at(mid, 0), at(end, wide)], ink)
        elif kind == "gem":
            out += shape([at(a, wide / 2), at(mid, 0), at(end, wide / 2), at(mid, wide)], ink)
            out += shape([at(a + unit * 0.27, wide / 2), at(mid, wide * 0.24), at(end - unit * 0.27, wide / 2), at(mid, wide * 0.76)], other)
        elif kind == "arrow":
            out += shape([at(a, 0), at(a + unit * 0.45, 0), at(end - unit * 0.05, wide / 2), at(a + unit * 0.45, wide), at(a, wide), at(a + unit * 0.5, wide / 2)], ink)
        elif kind == "leaf":
            (ax, ay), (bx, by), (cx, cy), (dx, dy) = at(a + unit * 0.06, wide / 2), at(end - unit * 0.06, wide / 2), at(mid, -wide * 0.35), at(mid, wide * 1.35)
            ox, oy = at(mid, wide / 2)
            out += f'<path d="M{n(ax)},{n(ay)}Q{n(cx)},{n(cy)} {n(bx)},{n(by)}Q{n(dx)},{n(dy)} {n(ax)},{n(ay)}Z" fill="{ink}"/><circle cx="{n(ox)}" cy="{n(oy)}" r="{n(wide * 0.15)}" fill="{other}"/>'
    return out


def flower(x, y, size, colours):
    out = ""
    for ring, colour in enumerate(colours):
        petals, r = (12 if ring == 0 else 8), size * (1 - ring * 0.3)
        for i in range(petals):
            out += f'<ellipse cx="{n(x)}" cy="{n(y - r * 0.62)}" rx="{n(r * (0.2 if ring else 0.17))}" ry="{n(r * 0.38)}" fill="{WHITE if ring == 0 and i % 2 else colour}" transform="rotate({n(i * 360 / petals + ring * 15)} {n(x)} {n(y)})"/>'
    return out + f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(size * 0.17)}" fill="{YELLOW}"/><circle cx="{n(x)}" cy="{n(y)}" r="{n(size * 0.08)}" fill="{RED}"/>'


def arch(x, y, w, h):
    """A cusped arch, as over the windows of forts and on the panels of trucks."""
    rise, steps = min(h * 0.34, w * 0.2), 4
    points = [(x + w / 2 * i / steps, y + rise * (1 - (i / steps) ** 0.8)) for i in range(steps + 1)]
    d, over = f"M{n(x)},{n(y + h)}V{n(y + rise)}", lambda px: 2 * x + w - px
    for (px, py), (qx, qy) in zip(points, points[1:]):
        d += f"Q{n(px + (qx - px) * 0.12)},{n(qy)} {n(qx)},{n(qy)}"
    for (px, py), (qx, qy) in zip(points[::-1], points[-2::-1]):
        d += f"Q{n(over(qx + (px - qx) * 0.12))},{n(py)} {n(over(qx))},{n(qy)}"
    return d + f"V{n(y + h)}Z"


def hole(x, y, w, h, fill, cut):
    return f'<path fill-rule="evenodd" d="M{n(x)},{n(y)}h{n(w)}v{n(h)}h{n(-w)}Z{cut}" fill="{fill}"/>'


def ring(x, y, r):
    return f"M{n(x - r)},{n(y)}a{n(r)},{n(r)} 0 1,0 {n(2 * r)},0a{n(r)},{n(r)} 0 1,0 {n(-2 * r)},0Z"


def window(x, y, w, h, r, fill):
    """A sunburst around a round hole."""
    cx, cy = x + w / 2, y + h / 2
    out = hole(x, y, w, h, fill, ring(cx, cy, r))
    for j in range(16):
        a = j * pi / 8
        out += shape([(cx + cos(a) * r * 1.42, cy + sin(a) * r * 1.42)] + [(cx + cos(a + s) * r * 1.02, cy + sin(a + s) * r * 1.02) for s in (0.165, -0.165)], WHITE if j % 2 else YELLOW)
    return out + f'<circle cx="{n(cx)}" cy="{n(cy)}" r="{n(r * 1.02)}" fill="none" stroke="{RED}" stroke-width="{n(r * 0.09)}"/>', (cx - r, cy - r, 2 * r, 2 * r)


def crown(width, height, scallops, tape_height):
    """The board above the cab that leans out over the road."""
    unit, hump, d = width / scallops, height * 0.24, f"M8,{n(height)}L3,{n(height * 0.44)}"
    top = lambda i: 4 + height * 0.16 + hump * (1 - sin(pi * i / scallops) * 0.98)
    for i in range(scallops):
        a, b, high = i * unit, (i + 1) * unit, (top(i) + top(i + 1)) / 2 - height * 0.16
        d += f"L{n(max(3, a))},{n(top(i))}Q{n(max(3, a))},{n(high)} {n((a + b) / 2)},{n(high)}Q{n(min(width - 3, b))},{n(high)} {n(min(width - 3, b))},{n(top(i + 1))}"
    out = f'<path d="{d}L{n(width - 8)},{n(height)}Z" fill="{RED}" stroke="{YELLOW}" stroke-width="5" stroke-linejoin="round"/>'
    for i in range(scallops):
        out += flower((i + 0.5) * unit, top(i + 0.5) - height * 0.005, min(height * 0.13, unit * 0.34), [BLUE, YELLOW, GREEN])
    return out + tape("gem", 8, height - tape_height, width - 16, tape_height, [WHITE, RED, BLUE, YELLOW, GREEN])


def sign(x, y, w, h):
    return box(x, y, w, h, GREEN, h * 0.16) + box(x + 4, y + 4, w - 8, h - 8, NIGHT, h * 0.12)


def bumper(x, y, w, h):
    return box(x, y, w, h, "#20262e") + tape("arrow", x, y, w, 15, [WHITE, RED, GREEN]) + tape("tooth", x, y + h - 9, w, 9, [RED, YELLOW])


def flaps(x, y, w, h, size):
    out = ""
    for left in (x + w * 0.05, x + w * 0.95 - size):
        out += box(left, y - 2, size, h, "#05080f", 4) + box(left + size * 0.18, y + h * 0.18, size * 0.64, h * 0.4, "#ff2a1f", h * 0.2) + box(left + size * 0.18, y + h * 0.18, size * 0.64, h * 0.16, "#ff8a6b", h * 0.08)
    return out


def painting(x, y, w, h, tape_height, frame):
    ax, ay, aw, ah = x + 24, y + tape_height + 14, w - 48, h - tape_height - 20
    cut = arch(ax, ay, aw, ah)
    out = hole(x, y, w, h, RED, cut) + tape("gem", x, y, w, tape_height, [NIGHT, YELLOW, WHITE, ORANGE])
    size = min(ah * 0.13, 42)
    for cx in (x + size * 1.5, x + w - size * 1.5):
        out += flower(cx, y + tape_height + size * 1.35, size, [YELLOW, GREEN, WHITE])
    return out + f'<path d="{cut}" fill="none" stroke="{YELLOW}" stroke-width="{frame}"/><path d="{cut}" fill="none" stroke="{NIGHT}" stroke-width="{frame * 0.28:.1f}" stroke-dasharray="{frame} {frame}"/>', (ax, ay - 4, aw, ah + 4)


def wide():
    width, height, left, right, top, end = 1200, 760, 36, 1164, 152, 628
    side, places, t = 190, {}, 24
    out = flaps(left, 712, right - left, 46, 150)
    out += tape("tooth", left, top, t, end - top, [YELLOW, RED]) + tape("tooth", right - t, top, t, end - top, [YELLOW, RED])
    row = (end - top) / 3
    for k, x in enumerate((left + t, right - side + t)):
        for i in range(3):
            art, places[f"window-{k * 3 + i}"] = window(x, top + row * i, side - 2 * t, row, 56, [ORANGE, GREEN, PINK][(i + k) % 3])
            out += art + (tape("arrow", x, top + row * i - 8, side - 2 * t, 16, [NIGHT, YELLOW, WHITE]) if i else "")
        out += tape("leaf", (left + side - t) if k == 0 else right - side, top, t, end - top, [WHITE, GREEN, ORANGE, PINK])
    x, w = left + side, right - left - 2 * side
    art, places["painting"] = painting(x, top, w, 332, 24, 10)
    out += art + box(x, top + 332, w, end - top - 332, BLUE) + tape("tooth", x, top + 332, w, 15, [BLUE, WHITE])
    places["board"] = (x + 12, top + 350, w - 24, end - top - 354)
    out += crown(width, top, 11, 26) + sign(340, 46, 520, 78) + flower(296, 86, 25, [PINK, YELLOW, ORANGE]) + flower(904, 86, 25, [PINK, YELLOW, ORANGE])
    places["crown"] = (340, 46, 520, 78)
    out += bumper(18, end, 1164, 84) + flower(130, end + 46, 25, [RED, YELLOW, RED]) + flower(1070, end + 46, 25, [RED, YELLOW, RED])
    places["plate"], places["chains"] = (230, end + 20, 740, 50), (left, 712, right - left, 46)
    return width, height, out, places


def tall():
    width, height, left, right, top, end = 400, 712, 10, 390, 98, 586
    places = {}
    out = flaps(left, 670, right - left, 40, 58)
    for x, inner in ((left, left + 12), (right - 12, right - 28)):
        out += tape("tooth", x, top, 12, end - top, [YELLOW, RED]) + tape("leaf", inner, top, 16, end - top, [WHITE, GREEN, ORANGE, PINK])
    x, w = left + 28, right - left - 56
    art, places["painting"] = painting(x, top, w, 272, 14, 6)
    out += art
    for i in range(5):
        art, places[f"window-{i}"] = window(x + w / 5 * i, top + 272, w / 5, 70, 25, [ORANGE, GREEN, PINK, BLUE, GREEN][i])
        out += art
    y = top + 342
    out += box(x, y, w, end - y, BLUE) + tape("tooth", x, y, w, 9, [BLUE, WHITE])
    places["board"] = (x + 8, y + 11, w - 16, end - y - 13)
    out += crown(width, top, 7, 15) + sign(72, 32, 256, 46)
    places["crown"] = (72, 32, 256, 46)
    out += bumper(3, end, 394, 84)
    places["plate"], places["chains"] = (20, end + 20, 360, 50), (left, 670, right - left, 40)
    return width, height, out, places


def board():
    """The name board by itself, for narrow places: the top of the sign-up page on a phone, and the invitations."""
    width, height = 400, 92
    out = box(0, 0, width, height, BLUE) + tape("gem", 0, 0, width, 13, [NIGHT, YELLOW, RED, GREEN, WHITE]) + tape("tooth", 0, height - 9, width, 9, [YELLOW, RED])
    out += sign(62, 20, 276, 56)
    for x in (31, 369):
        out += flower(x, 48, 24, [PINK, YELLOW, ORANGE])
    return width, height, out


def main():
    (WEB / "public/truck").mkdir(parents=True, exist_ok=True)
    rules = ["/* Written by tools/build_truck.py: where each window, sign and the bumper is on the drawn truck. */"]
    for name, (width, height, art, places) in (("wide", wide()), ("tall", tall())):
        (WEB / f"public/truck/{name}.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">{art}</svg>\n', encoding="utf-8")
        x, y, w, h = places["plate"]
        scope = ".journey, .aboard"
        block = [f"{scope} {{ --truck: {width / height:.4f}; --plate-top: {y / height:.4f}; --plate-width: {w / width:.4f}; --plate-height: {h / height:.4f}; }}"]
        block += [f".truck-{key} {{ left: {x / width:.3%}; top: {y / height:.3%}; width: {w / width:.3%}; height: {h / height:.3%}; }}" for key, (x, y, w, h) in places.items()]
        rules += block if name == "wide" else ["@media (max-aspect-ratio: 1/1) {", *("  " + line for line in block), "  .truck-window-5 { display: none; }", "}"]
        if name == "tall":  # The tall truck wherever it is asked for, whatever the shape of the screen.
            rules += [".truck-tall" + line.removeprefix(scope) if line.startswith(scope) else f".truck-tall {line}" for line in block] + [".truck-tall .truck-window-5 { display: none; }"]
        print(name, (WEB / f"public/truck/{name}.svg").stat().st_size // 1024, "KB")
    (WEB / "app/truck.css").write_text("\n".join(rules) + "\n", encoding="utf-8")
    art, _ = painting(18, 0, 604, 362, 20, 9)  # The same painted frame by itself, for the trip's picture to land in.
    art += tape("leaf", 0, 0, 18, 380, [WHITE, GREEN, ORANGE, PINK]) + tape("leaf", 622, 0, 18, 380, [WHITE, GREEN, ORANGE, PINK]) + tape("arrow", 18, 362, 604, 18, [NIGHT, YELLOW, WHITE])
    (WEB / "public/truck/frame.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 380" preserveAspectRatio="none">{art}</svg>\n', encoding="utf-8")
    (WEB / "public/truck/tape.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 14" width="64" height="14">{tape("gem", 0, 0, 64, 14, [NIGHT, YELLOW, RED, GREEN, WHITE])}</svg>\n', encoding="utf-8")
    width, height, art = board()
    (WEB / "public/truck/board.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">{art}</svg>\n', encoding="utf-8")


if __name__ == "__main__":
    main()
