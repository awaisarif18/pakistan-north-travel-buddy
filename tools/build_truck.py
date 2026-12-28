"""Paints the trucks of the site, and the roadside they stop at, the way Pakistani truck painters do. Everything here is drawn by
this file and truck_paintings.py; on the landing page six paintings of places show through its windows.

    python tools/build_truck.py            # all of it, about a minute
    python tools/build_truck.py back wide  # only some: back, wide, tall, board, frame, scene, stall, stone, dusk, stall-dusk, stone-dusk, horn

Writes web/public/truck/*.webp, web/content/truck.json with their addresses, and web/app/truck.css, which holds where each
window, sign, name and fringe is. The Urdu on the
stall and the milestone needs the site built once, because its font comes from there.
"""
from dataclasses import dataclass
import hashlib
import json
from math import atan2, cos, degrees, pi, sin
from pathlib import Path
import re
import sys

from paint_finish import finish, pixels, save
from truck_paintings import HIGH, WIDE, paintings, peacock

WEB = Path(__file__).resolve().parent.parent / "web"
OUT = WEB / "public/truck"


@dataclass
class Drawing:
    """`places` are where the page puts photos and words; the fringe is a picture of its own, so that it can sway."""
    name: str
    width: int
    height: int
    scale: float
    art: str
    places: dict
    fringe: str
    bow: dict | None
    down: float
    finish: dict


def n(value):
    return f"{value:.1f}".removesuffix(".0")


def shape(points, fill):
    return f'<path d="M{"L".join(f"{n(x)},{n(y)}" for x, y in points)}Z" fill="{fill}"/>'


def box(x, y, w, h, fill, round_=0):
    return f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}" fill="{fill}"' + (f' rx="{n(round_)}"' if round_ else "") + "/>"


RED, DEEP, ROSE, MAGENTA, YELLOW, ORANGE = "#d81e27", "#9c1019", "#ef4a5c", "#b52a7c", "#ffd21f", "#f5831f"
GREEN, LEAF, LIME, BLUE, SKY, NAVY, WHITE, CREAM, DARK = "#0d8a45", "#0a6a38", "#8ed14a", "#1277d4", "#35a4ee", "#0f2350", "#fbf7ec", "#f6e3b8", "#0a0f18"
# Light on petals and leaves: every flower of a drawing shares these.
SHADES = (f'<defs><linearGradient id="outer"><stop offset="0" stop-color="{DEEP}"/><stop offset=".55" stop-color="{RED}"/><stop offset="1" stop-color="#f0444b"/></linearGradient>'
          f'<linearGradient id="inner"><stop offset="0" stop-color="#a5121b"/><stop offset=".6" stop-color="#e52c36"/><stop offset="1" stop-color="#ff7a78"/></linearGradient>'
          f'<linearGradient id="leaf"><stop offset="0" stop-color="#064d28"/><stop offset="1" stop-color="{GREEN}"/></linearGradient>'
          f'<radialGradient id="heart"><stop offset="0" stop-color="#7c0b13"/><stop offset="1" stop-color="{RED}"/></radialGradient></defs>')


def line(points, colour, width, extra=""):
    return f'<path d="M{"L".join(f"{n(x)},{n(y)}" for x, y in points)}" fill="none" stroke="{colour}" stroke-width="{n(width)}" stroke-linecap="round"{extra}/>'


def dot(x, y, r, fill, extra=""):
    return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{fill}"{extra}/>'


def turned(x, y, angle, art):
    return f'<g transform="translate({n(x)} {n(y)}) rotate({n(angle)})">{art}</g>'


def petal(length, width, fill, edge, stroke):
    """One petal pointing right from 0,0, notched at its tip, with a few strokes of the brush."""
    l, w = length, width
    out = (f'<path d="M0,0C{n(l * 0.18)},{n(-w)} {n(l * 0.92)},{n(-w * 1.08)} {n(l)},{n(-w * 0.28)}Q{n(l * 0.9)},0 {n(l)},{n(w * 0.28)}'
           f'C{n(l * 0.92)},{n(w * 1.08)} {n(l * 0.18)},{n(w)} 0,0Z" fill="{fill}" stroke="{edge}" stroke-width="{n(stroke)}"/>')
    for side in (-0.5, 0, 0.5):
        out += f'<path d="M{n(l * 0.42)},{n(w * side * 0.7)}Q{n(l * 0.65)},{n(w * side)} {n(l * 0.84)},{n(w * side * 0.92)}" fill="none" stroke="{DEEP}" stroke-width="{n(stroke * 0.9)}" stroke-linecap="round" opacity=".75"/>'
    return out


def leaf(length, width, strokes=5):
    l, w = length, width
    out = f'<path d="M0,0C{n(l * 0.25)},{n(-w)} {n(l * 0.75)},{n(-w)} {n(l)},0C{n(l * 0.75)},{n(w)} {n(l * 0.25)},{n(w)} 0,0Z" fill="url(#leaf)"/>'
    for i in range(strokes):
        a = 0.3 + 0.55 * i / strokes
        for side in (-1, 1):
            out += f'<path d="M{n(l * a)},0Q{n(l * (a + 0.1))},{n(side * w * 0.42)} {n(l * (a + 0.17))},{n(side * w * 0.6 * (1.15 - a))}" fill="none" stroke="{LIME if i % 2 else GREEN}" stroke-width="{n(max(1, w * 0.13))}" stroke-linecap="round"/>'
    return out + f'<path d="M{n(l * 0.15)},0H{n(l * 0.92)}" stroke="{LIME}" stroke-width="{n(max(0.8, w * 0.07))}"/>'


def big_rose(x, y, r):
    out = "".join(turned(x, y, i * 40 - 90, leaf(r * 1.62, r * 0.37)) for i in range(9))
    out += "".join(turned(x, y, i * 60 - 60, petal(r * 1.12, r * 0.52, "url(#outer)", WHITE, r * 0.032)) for i in range(6))
    out += "".join(turned(x, y, i * 72 - 90, petal(r * 0.8, r * 0.42, "url(#inner)", WHITE, r * 0.03)) for i in range(5))
    out += dot(x, y, r * 0.46, "url(#heart)", f' stroke="{WHITE}" stroke-width="{n(r * 0.03)}"')
    for i, size in enumerate((0.38, 0.3, 0.22, 0.14)):  # The heart of the rose, turning inwards.
        a, s = i * 70 - 100, r * size
        out += turned(x, y, a, f'<path d="M{n(-s)},0A{n(s)},{n(s)} 0 1,1 {n(s * 0.7)},{n(s * 0.7)}" fill="none" stroke="{WHITE}" stroke-width="{n(r * 0.035)}" stroke-linecap="round"/><path d="M{n(-s * 0.86)},0A{n(s * 0.86)},{n(s * 0.86)} 0 0,1 {n(s * 0.5)},{n(-s * 0.7)}" fill="none" stroke="{DEEP}" stroke-width="{n(r * 0.045)}" stroke-linecap="round"/>')
    return out + dot(x, y, r * 0.06, DEEP)


def small_rose(x, y, r, colour=ROSE):
    out = "".join(dot(x + cos(i * 2 * pi / 5 - pi / 2) * r * 0.5, y + sin(i * 2 * pi / 5 - pi / 2) * r * 0.5, r * 0.55, colour, f' stroke="{DEEP}" stroke-width="{n(r * 0.07)}"') for i in range(5))
    out += dot(x, y, r * 0.52, "url(#heart)")
    for i, s in enumerate((0.42, 0.27, 0.13)):
        out += turned(x, y, i * 95 - 60, f'<path d="M{n(-r * s)},0A{n(r * s)},{n(r * s)} 0 1,1 0,{n(r * s)}" fill="none" stroke="{WHITE}" stroke-width="{n(r * 0.09)}" stroke-linecap="round"/>')
    return out


def heart(x, y, s, fill, extra=""):
    return f'<path d="M{n(x)},{n(y + s)}C{n(x - s * 1.7)},{n(y - s * 0.1)} {n(x - s * 0.8)},{n(y - s * 1.2)} {n(x)},{n(y - s * 0.35)}C{n(x + s * 0.8)},{n(y - s * 1.2)} {n(x + s * 1.7)},{n(y - s * 0.1)} {n(x)},{n(y + s)}Z" fill="{fill}"{extra}/>'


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


def arc(left, right, foot, top, share):
    """A point on an arch, from its left foot (0) to its right foot (1)."""
    a = pi * (1 - share)
    return (left + right) / 2 + cos(a) * (right - left) / 2, foot - sin(a) * (foot - top)


def hoop(left, right, foot, top, width, colours, parts=44):
    out = ""
    for i in range(parts):
        out += line([arc(left, right, foot, top, (i + j / 3) / parts) for j in range(4)], colours[i % len(colours)], width, ' style="stroke-linecap:butt"')
    return out


def hoops(left, right, foot, top, gap, width, parts=44):
    """Two hoops over the cargo, bound in coloured cloth, with scrollwork between them."""
    inner = (left + gap * 1.25, right - gap * 1.25, foot, top + gap)
    out = hoop(left, right, foot, top, width, [BLUE, YELLOW, RED, WHITE], parts) + hoop(*inner, width * 0.7, [ORANGE, WHITE, BLUE, YELLOW], parts)
    for i in range(1, parts // 2):
        (ax, ay), (bx, by) = arc(left, right, foot, top, i * 2 / parts), arc(*inner, i * 2 / parts)
        size = gap * 0.21
        out += dot((ax + bx) / 2, (ay + by) / 2, size, "none", f' stroke="{[RED, SKY][i % 2]}" stroke-width="{n(size * 0.38)}"') + dot((ax + bx) / 2, (ay + by) / 2, size * 0.38, YELLOW)
    return out


def plume(x, foot=142, size=1.0):
    """A tasselled cone on a pole."""
    out = line([(0, -82), (0, 0)], GREEN, 6)
    for row, (y, wide, tall, colours) in enumerate(((-92, 25, 40, [DARK, "#26334a"]), (-108, 19, 32, [MAGENTA, RED]), (-122, 13, 26, [YELLOW, ORANGE]))):
        for i in range(8):
            a, b = -wide + 2 * wide * i / 8, -wide + 2 * wide * (i + 1) / 8
            out += shape([(a * 0.35, y), (b * 0.35, y), (b, y + tall), ((a + b) / 2, y + tall + 5), (a, y + tall)], colours[i % 2])
        out += line([(-wide * 0.9, y + tall - 5), (wide * 0.9, y + tall - 5)], [WHITE, YELLOW, WHITE][row], 2.5)
    return f'<g transform="translate({n(x)} {n(foot)}) scale({size:.2f})">{out}{dot(0, -124, 7, RED)}{dot(0, -124, 3, YELLOW)}</g>'


def crest(x, y, w, h):
    """The sign between the hoops, for the line of Urdu."""
    d = f"M{n(x)},{n(y + h)}V{n(y + 14)}Q{n(x + w * 0.14)},{n(y + 12)} {n(x + w * 0.2)},{n(y)}H{n(x + w * 0.8)}Q{n(x + w * 0.86)},{n(y + 12)} {n(x + w)},{n(y + 14)}V{n(y + h)}Z"
    return f'<path d="{d}" fill="{NAVY}" stroke="{YELLOW}" stroke-width="5" stroke-linejoin="round"/><path d="{d}" fill="none" stroke="{RED}" stroke-width="1.6" stroke-linejoin="round" stroke-dasharray="5 4"/>'


def sides(near, far, top, foot, lean, middle):
    """The striped boards at both edges, leaning out a little towards the top. `near` and `far` count from the middle."""
    out, colours = "", (RED, WHITE, ORANGE, YELLOW, BLUE, SKY)
    unit = (far - near) / len(colours)
    for sign in (-1, 1):
        at = lambda gap, more: middle + sign * (gap + more)
        for i, colour in enumerate(colours):
            a, b = near + i * unit, near + (i + 1) * unit
            out += shape([(at(a, lean * i / 5), top), (at(b, lean * (i + 1) / 5), top), (at(b, 0), foot), (at(a, 0), foot)], colour)
        for y in range(round(top + 26), round(foot) - 8, 62):
            out += dot(at(far - unit * 1.6, lean * 0.5), y, unit * 0.55, NAVY)
    return out


def flourish(x, y, size, flip=1):
    """A painter's scroll with a bud, for the corner beside a name."""
    s = size
    art = f'<path d="M0,0C{n(s * 0.5)},{n(-s * 0.05)} {n(s * 0.95)},{n(-s * 0.2)} {n(s * 0.9)},{n(-s * 0.55)}C{n(s * 0.86)},{n(-s * 0.8)} {n(s * 0.5)},{n(-s * 0.75)} {n(s * 0.55)},{n(-s * 0.5)}M{n(s * 0.2)},{n(-s * 0.03)}C{n(s * 0.2)},{n(-s * 0.3)} {n(s * 0.05)},{n(-s * 0.5)} {n(-s * 0.02)},{n(-s * 0.62)}" fill="none" stroke="{YELLOW}" stroke-width="{n(s * 0.085)}" stroke-linecap="round"/>'
    art += turned(s * 0.42, -s * 0.08, -35, leaf(s * 0.34, s * 0.09, 2)) + turned(s * 0.12, -s * 0.2, -150, leaf(s * 0.26, s * 0.07, 2)) + small_rose(0, -s * 0.72, s * 0.17) + dot(s * 0.56, -s * 0.5, s * 0.07, RED)
    return f'<g transform="translate({n(x)} {n(y)}) scale({flip} 1)">{art}</g>'


def studs(x, y, w, h, edge, across, down):
    """Alternating dots along a painted frame."""
    out = ""
    for i in range(down):
        for bx in (x + edge / 2, x + w - edge / 2):
            out += dot(bx, y + h * (i + 0.5) / down, edge * (0.16 if i % 2 else 0.23), [YELLOW, WHITE][i % 2])
    for i in range(across):
        for by in (y + edge / 2, y + h - edge / 2):
            out += dot(x + edge + (w - 2 * edge) * (i + 0.5) / across, by, edge * (0.16 if i % 2 else 0.23), [YELLOW, WHITE][i % 2])
    return out


def planks(x, y, w, h):
    """The painted boards: a magenta frame, blue brushwork spreading out from the rose, and room below it for a name."""
    out, edge, cx, cy = box(x, y, w, h, MAGENTA), 22, x + w / 2, y + 126
    ix, iy, iw, ih = x + edge, y + edge, w - 2 * edge, h - 2 * edge
    out += f'<clipPath id="field"><rect x="{n(ix)}" y="{n(iy)}" width="{n(iw)}" height="{n(ih)}"/></clipPath><g clip-path="url(#field)">' + box(ix, iy, iw, ih, BLUE)
    for ring, colour in ((262, "#0f69c0"), (214, BLUE), (178, "#1b86e0"), (146, SKY), (124, "#8fd0f8")):  # Clouds of lighter blue, one inside the other.
        points = [(cx + cos(a) * ring * (1 + 0.075 * abs(cos(4.5 * a))), cy + sin(a) * ring * 0.86 * (1 + 0.075 * abs(cos(4.5 * a)))) for a in (i * pi / 60 for i in range(120))]
        out += shape(points, colour)
    for i in range(72):
        a, start = i * pi / 36 + 0.02, 128 + (i * 37 % 23)
        out += line([(cx + cos(a) * start, cy + sin(a) * start * 0.86), (cx + cos(a) * (start + 34 + i * 13 % 25), cy + sin(a) * (start + 34 + i * 13 % 25) * 0.86)], ["#0f5fb2", "#66bdf5"][i % 2], 2.2, ' opacity=".7"')
    out += box(ix, y + h - edge - 116, iw, 116, "#0e5db0") + line([(ix, y + h - edge - 116), (ix + iw, y + h - edge - 116)], YELLOW, 4)
    out += flourish(ix + 7, y + h - edge - 7, 36) + flourish(ix + iw - 7, y + h - edge - 7, 36, -1)
    out += big_rose(cx, cy, 65)
    for sign in (-1, 1):  # A bud in each upper corner, and a leafy branch beside the rose.
        bx = cx + sign * 146
        out += turned(bx, y + 62, 90 - sign * 28, leaf(34, 9, 3)) + turned(bx, y + 62, 90 + sign * 34, leaf(34, 9, 3)) + small_rose(bx, y + 56, 17)
        out += turned(bx + sign * 6, y + 196, -90 - sign * 30, leaf(40, 10, 3)) + turned(bx + sign * 6, y + 196, -90 + sign * 22, leaf(36, 9, 3)) + small_rose(bx + sign * 6, y + 194, 14, ORANGE)
    out += "</g>" + f'<rect x="{n(ix)}" y="{n(iy)}" width="{n(iw)}" height="{n(ih)}" fill="none" stroke="{WHITE}" stroke-width="2.5"/>'
    for i in range(1, 6):  # The gaps between the boards.
        out += f'<path d="M{n(x)},{n(y + h * i / 6)}h{n(w)}" stroke="{DARK}" stroke-width="1.4" opacity=".38"/>'
    out += studs(x, y, w, h, edge, 16, 12)
    return out


def vase(x, y, w, h):
    """Flowers in a bowl, pressed into tin."""
    cx, out = x + w / 2, ""
    for a in (-62, -28, 28, 62):
        out += turned(cx, y + h * 0.66, a - 90, leaf(h * (0.36 if abs(a) > 40 else 0.44), 6.5, 3))
    for dx, dy, r in ((0, 0.24, 13), (-w * 0.27, 0.42, 8), (w * 0.27, 0.42, 8)):
        out += line([(cx, y + h * 0.66), (cx + dx, y + h * dy)], GREEN, 2) + small_rose(cx + dx, y + h * dy, r)
    b = w * 0.27
    return out + f'<path d="M{n(cx - b)},{n(y + h * 0.63)}H{n(cx + b)}Q{n(cx + b * 0.9)},{n(y + h * 0.84)} {n(cx + b * 0.35)},{n(y + h * 0.86)}L{n(cx + b * 0.6)},{n(y + h * 0.94)}H{n(cx - b * 0.6)}L{n(cx - b * 0.35)},{n(y + h * 0.86)}Q{n(cx - b * 0.9)},{n(y + h * 0.84)} {n(cx - b)},{n(y + h * 0.63)}Z" fill="{BLUE}" stroke="{YELLOW}" stroke-width="2"/>' + "".join(dot(cx + b * k * 0.5, y + h * 0.71, 2.2, WHITE) for k in (-1, 0, 1))


def partridge(x, y, w, h, flip):
    """A chakor, the bird of these mountains and an old favourite of truck painters."""
    s = w / 60
    art = f'<path d="M-20,8C-22,-8 -6,-14 4,-10C8,-22 16,-25 21,-19C25,-14 21,-9 16,-6C18,10 6,20 -6,19C-14,19 -19,15 -20,8Z" fill="{CREAM}" stroke="{NAVY}" stroke-width="1.8"/>'
    art += f'<path d="M-20,8L-33,3L-31,10L-34,16L-17,14Z" fill="{RED}" stroke="{NAVY}" stroke-width="1.4"/><path d="M22,-19L30,-16L22,-13Z" fill="{RED}"/><path d="M7,-22Q20,-20 17,-6Q12,-1 5,-7" fill="none" stroke="{NAVY}" stroke-width="2.6"/>'
    art += "".join(f'<path d="M{-13 + i * 6},-3Q{-9 + i * 6},6 {-12 + i * 6},14" fill="none" stroke="{[BLUE, RED][i % 2]}" stroke-width="2.6" stroke-linecap="round"/>' for i in range(4))
    art += dot(17, -17, 2, NAVY) + f'<path d="M-6,19V28M2,18V28M-10,28H-2M-2,28H6" stroke="{RED}" stroke-width="2.2" stroke-linecap="round"/>'
    out = f'<g transform="translate({n(x + w / 2)} {n(y + h * 0.42)}) scale({n(-s if flip else s) if abs(s) >= 1 else f"{-s if flip else s:.2f}"} {s:.2f})">{art}</g>'
    for k in (-1, 0, 1):
        out += turned(x + w / 2 + k * w * 0.26, y + h * 0.94, -90 + k * 14, leaf(h * 0.2, 5, 2))
    return out


def tin(x, y, w, h, kind, ground):
    out = box(x, y, w, h, ground) + f'<rect x="{n(x + 3)}" y="{n(y + 3)}" width="{n(w - 6)}" height="{n(h - 6)}" fill="none" stroke="{WHITE}" stroke-width="1.6" stroke-dasharray="1 4.2" stroke-linecap="round"/>'
    ay = y + 26  # A pointed arch, as in a doorway.
    door = f"M{n(x + 9)},{n(y + h - 8)}V{n(ay)}Q{n(x + 12)},{n(y + 14)} {n(x + w / 2)},{n(y + 8)}Q{n(x + w - 12)},{n(y + 14)} {n(x + w - 9)},{n(ay)}V{n(y + h - 8)}Z"
    out += f'<path d="{door}" fill="{CREAM if kind != "bird" else SKY}" stroke="{YELLOW}" stroke-width="2.6"/>'
    out += vase(x + 9, y + 14, w - 18, h - 22) if kind == "vase" else partridge(x + 9, y + 14, w - 18, h - 22, kind == "flip")
    return out


def tins(x, y, w, h):
    """Five pressed panels between bolted posts."""
    out, post, count = box(x, y, w, h, NAVY), 17, 5
    each = (w - post * (count + 1)) / count
    for i in range(count):
        out += tin(x + post + i * (each + post), y + 5, each, h - 10, ["vase", "bird", "vase", "flip", "vase"][i], [RED, GREEN, MAGENTA, GREEN, RED][i])
    for i in range(count + 1):
        px = x + i * (each + post)
        out += box(px, y - 4, post, h + 16, SKY) + box(px, y - 4, 4, h + 16, BLUE) + shape([(px - 2, y + h + 2), (px + post + 2, y + h + 2), (px + post + 2, y + h + 12), (px + post / 2, y + h + 19), (px - 2, y + h + 12)], [RED, YELLOW, MAGENTA][i % 3])
        for by in range(int(y) + 12, int(y + h), 27):
            out += dot(px + post / 2 + 1, by, 3.4, NAVY) + dot(px + post / 2, by - 0.8, 2.4, YELLOW)
    return out


def diamonds(x, y, w, h):
    out, count = box(x, y, w, h, RED), 9
    unit = w / count
    for i in range(count):
        cx, cy, colour = x + (i + 0.5) * unit, y + h / 2, [MAGENTA, GREEN, BLUE][i % 3]
        out += shape([(cx - unit / 2, cy), (cx, y), (cx + unit / 2, cy), (cx, y + h)], colour)
        out += "".join(dot(cx + a * unit * 0.16, cy + b * h * 0.2, 2.1, WHITE) for a, b in ((0, 0), (-1, 0), (1, 0), (0, -1), (0, 1), (-2, 0), (2, 0)))
        out += "".join(dot(x + i * unit, cy + b * h * 0.33, 2.1, YELLOW) for b in (-1, 1) if i)
    return out + box(x, y - 3, w, 5, YELLOW) + box(x, y + h - 2, w, 5, YELLOW)


def under(y):
    """Below the boards: wheels, lamps, the chains that hold the bumper, and the step with its cut-out hearts."""
    out = box(78, y, 444, 120, DARK)
    for x in (92, 440):
        out += box(x, y + 90, 68, 148, "#11161f", 14) + "".join(box(x + 4, y + 100 + i * 15, 60, 6, "#262e3b", 3) for i in range(9))
    for i in range(9):  # Tight chains from the corners down to the step.
        for sign in (-1, 1):
            out += line([(300 + sign * 218, y + 4 + i * 1.5), (300 + sign * 128, y + 8 + i * 7)], "#93a0b2", 1.3, ' stroke-dasharray="3 1.6"')
    for x in (152, 412):
        out += box(x, y + 20, 36, 42, "#330708", 6) + box(x + 5, y + 25, 26, 14, "#ff3226", 5) + box(x + 5, y + 44, 26, 12, ORANGE, 5)
    for i, colour in enumerate((MAGENTA, BLUE, ORANGE, GREEN)):
        x = 196 + i * 52
        out += box(x, y + 14, 52, 50, colour) + "".join(dot(x + dx, y + dy, 2.2, WHITE) for dx in (7, 26, 45) for dy in (21, 57)) + heart(x + 26, y + 38, 11, DARK, f' stroke="{YELLOW}" stroke-width="2"')
    return out + box(194, y + 10, 212, 5, YELLOW) + box(194, y + 63, 212, 5, YELLOW)


def bow(share, left, right, high, low):
    """The hanging bumper: a shallow curve from corner to corner. Gives a point on its upper edge and its slope in degrees."""
    x, t = left + (right - left) * share, 2 * share - 1
    return x, low - (low - high) * t * t, degrees(atan2(-4 * (low - high) * t / (right - left), 1))


def bumper(left, right, high, low, deep, narrow, roses, size):
    """A yellow band of roses over a blue band of cut tape."""
    def band(a, b, fill):
        top, foot = [bow(i / 40, left, right, high, low) for i in range(41)], [bow(i / 40, left, right, high, low) for i in range(40, -1, -1)]
        return shape([(x, y + a) for x, y, _ in top] + [(x, y + b) for x, y, _ in foot], fill)
    out = band(0, deep, YELLOW) + band(deep, deep + narrow, BLUE) + band(-3, 3, RED) + band(deep - 2.5, deep + 2.5, RED) + band(deep + narrow - 3, deep + narrow + 2, RED)
    for i in range(roses):
        x, y, tilt = bow((i + 0.5) / roses, left, right, high, low)
        out += turned(x, y + deep / 2, tilt, "".join(turned(0, 0, a, leaf(size * 1.72, size * 0.58, 3)) for a in (18, -18, 162, 198)) + small_rose(0, 0, size, [ROSE, ORANGE][i % 2]))
    gems = round((right - left) / (narrow * 0.66))
    for i in range(1, gems):
        x, y, tilt = bow(i / gems, left, right, high, low)
        out += turned(x, y + deep + narrow / 2, tilt, shape([(-narrow * 0.27, 0), (0, -narrow * 0.27), (narrow * 0.27, 0), (0, narrow * 0.27)], [WHITE, YELLOW][i % 2]) + dot(0, 0, narrow * 0.09, RED))
    return out


def fringe(left, right, high, low, down, strings, long, bead):
    """Strings of beads that end in hearts. `down` is how far below the bow they hang from."""
    out, colours = "", [SKY, MAGENTA, GREEN, YELLOW, ROSE, ORANGE, SKY, MAGENTA]
    for i in range(strings):
        x, y, _ = bow((i + 0.5) / strings, left, right, high, low)
        colour, end = colours[i * 8 // strings], y + down + long * (1 if i % 2 else 0.88)
        out += line([(x, y + down), (x, end)], colour, bead * 0.62)
        out += "".join(dot(x, y + down + bead * 2 + k * long * 0.2, bead, [colour, WHITE][k % 2]) for k in range(4)) + heart(x, end, bead * 1.6, colour)
    return out


BACK = dict(left=58, right=542, high=706, low=798)


def back():
    """A whole truck back for one name: the sign-up pages and the drive after joining."""
    places = {"crown": (170, 66, 260, 60), "board": (118, 378, 364, 106), "plate": (206, 756, 188, 44), "lamp-0": (152, 710, 36, 42), "lamp-1": (412, 710, 36, 42)}
    out = hoops(88, 512, 150, 14, 26, 13) + plume(140) + plume(460) + crest(*places["crown"])
    out += box(80, 500, 440, 200, DARK) + under(690) + sides(212, 245, 118, 510, 6, 300) + planks(88, 130, 424, 378) + tins(76, 512, 448, 122) + diamonds(72, 650, 456, 42)
    out += bumper(**BACK, deep=62, narrow=26, roses=11, size=14.5)
    doors = [(93 + i * 86.2 + 4, 520, 61, 106) for i in range(5)]
    return Drawing("back", 600, 934, 1.6, out, places, fringe(**BACK, down=84, strings=64, long=48, bead=2.9), BACK, 84, dict(wood=[(88, 130, 424, 378)], tin=doors, dust=640)), doors


def porthole(x, y, w, h, r, ground, petals):
    """A round window as the heart of a flower."""
    cx, cy = x + w / 2, y + h / 2
    out = hole(x, y, w, h, ground, ring(cx, cy, r))
    size = min(w, h)
    out += f'<path fill-rule="evenodd" d="M{n(x + 4)},{n(y + 4)}h{n(w - 8)}v{n(h - 8)}h{n(8 - w)}Z{ring(cx, cy, r)}" fill="none" stroke="{WHITE}" stroke-width="{n(size * 0.013)}" stroke-dasharray="{n(size * 0.008)} {n(size * 0.034)}" stroke-linecap="round"/>'
    for sx in (-1, 1):
        for sy in (-1, 1):
            out += turned(cx + sx * w * 0.44, cy + sy * h * 0.44, degrees(atan2(-sy, -sx)), leaf(size * 0.21, size * 0.06, 3))
    for i in range(14):
        a = i * 360 / 14
        out += turned(cx + cos(a * pi / 180) * r * 0.94, cy + sin(a * pi / 180) * r * 0.94, a, petal(r * 0.3, r * 0.2, petals[i % 2], WHITE, r * 0.025))
    out += f'<circle cx="{n(cx)}" cy="{n(cy)}" r="{n(r * 1.02)}" fill="none" stroke="{YELLOW}" stroke-width="{n(r * 0.11)}"/><circle cx="{n(cx)}" cy="{n(cy)}" r="{n(r * 1.02)}" fill="none" stroke="{RED}" stroke-width="{n(r * 0.03)}" stroke-dasharray="{n(r * 0.07)} {n(r * 0.07)}"/>'
    return out, (cx - r, cy - r, 2 * r, 2 * r)


def photo_frame(x, y, w, h, edge, opening, line_width, horn=True):
    """A magenta frame round a cusped opening for a photo, with roses in its corners."""
    ax, ay, aw, ah = opening
    cut = arch(ax, ay, aw, ah)
    out = hole(x, y, w, h, MAGENTA, cut) + f'<path fill-rule="evenodd" d="M{n(x + edge)},{n(y + edge)}h{n(w - 2 * edge)}v{n(h - 2 * edge)}h{n(2 * edge - w)}Z{cut}" fill="{BLUE}" stroke="{WHITE}" stroke-width="{n(line_width * 0.3)}"/>'
    rise = min(ah * 0.34, aw * 0.2)
    for sign, corner in ((1, x + edge), (-1, x + w - edge)):
        if horn and sign < 0:  # The brass horn hangs in this corner (horn below).
            out += small_rose(corner + sign * aw * 0.27, y + edge + rise * 0.16, rise * 0.105, ORANGE)
            continue
        rx, ry, r = corner + sign * rise * 0.5, y + edge + rise * 0.42, rise * 0.25
        out += "".join(turned(rx, ry, a if sign > 0 else 180 - a, leaf(r * k, r * 0.42, 3)) for a, k in ((-12, 2.9), (62, 2.1), (-70, 1.5), (120, 1.5), (18, 2.2))) + small_rose(rx, ry, r)
        out += small_rose(corner + sign * aw * 0.27, y + edge + rise * 0.16, r * 0.42, ORANGE)
    out += studs(x, y, w, h, edge, max(8, round(w / edge / 1.7)), max(6, round(h / edge / 1.7)))
    return out + f'<path d="{cut}" fill="none" stroke="{YELLOW}" stroke-width="{n(line_width)}"/><path d="{cut}" fill="none" stroke="{RED}" stroke-width="{n(line_width * 0.28)}" stroke-dasharray="{n(line_width * 0.7)} {n(line_width * 0.7)}"/>', (ax, ay - 4, aw, ah + 4)


def name_planks(x, y, w, h, rows):
    out = box(x, y, w, h, "#0e5db0") + box(x, y, w, 5, YELLOW)
    return out + "".join(f'<path d="M{n(x)},{n(y + h * i / rows)}h{n(w)}" stroke="{DARK}" stroke-width="1.4" opacity=".4"/>' for i in range(1, rows))


def wheel(x, y, w, h):
    return box(x, y, w, h, "#11161f", w * 0.16) + "".join(box(x + 4, y + 8 + i * 13, w - 8, 5, "#262e3b", 2.5) for i in range(int(h // 13)))


HORN = {800: (664, 144, 78, 66), 400: (321, 108, 44, 38)}  # Where it hangs on each landing truck.


def windows(places, x, y, each, count, high, r, label, grounds):
    """A row of round windows for photos, each over a dark strip for the name of its place."""
    out, tin_boxes = "", []
    for i in range(count):
        left = x + each * i
        art, places[f"window-{i}"] = porthole(left, y, each, high, r, grounds[i], [(YELLOW, ORANGE), (WHITE, ROSE), (YELLOW, WHITE)][i % 3])
        out += art + box(left, y + high, each, label, NAVY) + box(left, y + high, each, label * 0.09, YELLOW)
        places[f"name-{i}"], places[f"pick-{i}"] = (left, y + high, each, label), (left, y, each, high + label)
        tin_boxes.append((left, y, each, high))
    post = each * 0.07
    return out + "".join(box(x + each * i - post / 2, y - 2, post, high + label + 2, SKY) for i in range(1, count)), tin_boxes


def wide():
    """The landing truck on a computer: as tall as a real one, with the owner's photo and six round windows."""
    width, height, places = 800, 960, {}
    bow_ = dict(left=8, right=792, high=786, low=800)
    out = hoops(50, 750, 128, 8, 27, 13, 60) + plume(90, 126, 0.98) + plume(710, 126, 0.98) + crest(166, 34, 468, 82)
    places["crown"] = (178, 42, 444, 68)
    out += wheel(96, 868, 90, 90) + wheel(614, 868, 90, 90) + box(40, 780, 720, 60, DARK) + sides(366, 392, 112, 792, 9, 400)
    art, places["painting"] = photo_frame(34, 122, 732, 392, 19, (64, 168, 672, 334), 8.5)
    out += art
    places["horn"] = HORN[width]
    art, tin_boxes = windows(places, 34, 514, 122, 6, 106, 43, 28, [RED, GREEN, MAGENTA, GREEN, MAGENTA, RED])
    out += art + name_planks(34, 648, 732, 144, 3)
    places["board"] = (44, 656, 712, 132)
    for x, flip in ((90, 1), (710, -1)):  # A peacock on each side of the title.
        out += f'<g transform="translate({x} 726) scale({flip * 0.98} .98)">{peacock(sys.modules[__name__])}</g>'
    out += bumper(**bow_, deep=74, narrow=22, roses=17, size=15)
    places["plate"], places["lamp-0"], places["lamp-1"] = (92, 806, 616, 58), (26, 812, 44, 38), (730, 812, 44, 38)
    return Drawing("wide", width, height, 1.7, out, places, fringe(**bow_, down=97, strings=72, long=46, bead=3.3), bow_, 97, dict(wood=[(34, 648, 732, 144)], tin=tin_boxes, dust=700)), None


def tall():
    """The landing truck on a phone."""
    width, height, places = 400, 712, {}
    bow_ = dict(left=3, right=397, high=583, low=594)
    out = hoops(26, 374, 100, 6, 19, 8, 40) + plume(46, 98, 0.62) + plume(354, 98, 0.62) + crest(66, 26, 268, 58)
    places["crown"] = (72, 30, 256, 48)
    out += wheel(38, 634, 54, 74) + wheel(308, 634, 54, 74) + box(20, 575, 360, 50, DARK) + sides(178, 190, 86, 588, 4, 200)
    art, places["painting"] = photo_frame(22, 94, 356, 262, 13, (52, 126, 296, 220), 6)
    out += art
    places["horn"] = HORN[width]
    art, tin_boxes = windows(places, 22, 356, 71.2, 5, 62, 24, 24, [RED, GREEN, MAGENTA, GREEN, RED])
    out += art + name_planks(22, 442, 356, 144, 3)
    places["board"] = (34, 448, 332, 134)
    out += bumper(**bow_, deep=50, narrow=16, roses=11, size=11)
    places["plate"], places["lamp-0"], places["lamp-1"] = (20, 606, 360, 50), (100, 664, 30, 16), (270, 664, 30, 16)
    return Drawing("tall", width, height, 2.4, out, places, fringe(**bow_, down=62, strings=48, long=40, bead=2.3), bow_, 62, dict(wood=[(22, 442, 356, 144)], tin=tin_boxes, dust=520)), None


def frame():
    """The same painted frame by itself, for the trip's picture on the landing page to land in."""
    art, _ = photo_frame(0, 0, 640, 380, 17, (24, 38, 592, 320), 8, horn=False)
    return Drawing("frame", 640, 380, 1.9, art, {}, "", None, 0, dict())


def board():
    """The name board by itself, for narrow places: the top of the sign-up page on a phone, and the invitations."""
    width, height = 400, 92
    out = box(-5, -5, width + 10, height + 10, MAGENTA) + box(-5, 11, width + 10, height - 22, BLUE)
    for x in (34, 366):
        out += "".join(turned(x, 46, i * 60 + 30, leaf(33, 9, 3)) for i in range(6)) + small_rose(x, 46, 18)
    out += box(66, 18, 268, 56, YELLOW, 9) + box(70, 22, 260, 48, NAVY, 6)
    for i in range(28):
        for y in (5.5, height - 5.5):
            out += dot((i + 0.5) * width / 28, y, 2.2 if i % 2 else 3.2, [YELLOW, WHITE][i % 2])
    return Drawing("board", width, height, 2.4, out, {}, "", None, 0, dict(wood=[(0, 11, 400, 70)], wobble=0.5, worn=0))


GONE = (800, 540)  # Where the road disappears: 50% and 54%, as in the photo behind the landing truck, so both can be driven down.


def peak(x, foot, width, height, seed, rock, shade, snow, cold="#b9cdeb"):
    """A mountain in three flat paints: the lit side, the side in shadow, and snow that runs down in tongues."""
    top, half = (x, foot - height), width / 2
    ridge = (x + width * (0.05 if seed % 2 else -0.04), foot)
    out = shape([(x - half, foot), (x - half * 0.52, foot - height * 0.42), (x - half * 0.36, foot - height * 0.52), top, (x + half * 0.3, foot - height * 0.62), (x + half * 0.46, foot - height * 0.44), (x + half, foot)], rock)
    out += shape([top, (x + half * 0.3, foot - height * 0.62), (x + half * 0.46, foot - height * 0.44), (x + half, foot), ridge, (x - width * 0.03, foot - height * 0.45), (x + width * 0.04, foot - height * 0.7)], shade)
    line_ = [(x - half * 0.36, foot - height * 0.52)]
    for i in range(1, 8):
        line_.append((x - half * 0.36 + half * 0.7 * i / 8, foot - height * (0.52 + (0.16 if i % 2 else 0.02) + 0.02 * ((seed * i) % 4))))
    out += shape([top, *line_, (x + half * 0.3, foot - height * 0.62)], snow)
    return out + shape([top, (x + half * 0.3, foot - height * 0.62), (x + half * 0.16, foot - height * 0.66), (x + half * 0.1, foot - height * 0.78), (x + half * 0.03, foot - height * 0.74)], cold)


DUSK = '<filter id="dusk" color-interpolation-filters="sRGB"><feColorMatrix values=".50 .04 0 0 .01  .02 .45 0 0 .015  .04 .06 .56 0 .11  0 0 0 1 0"/></filter>'  # What colours do when the sun has gone.


def cloud(x, y, size, colour="#ffffff", edge="#9cc3e6"):
    out = "".join(f'<ellipse cx="{n(x + dx * size)}" cy="{n(y + dy * size)}" rx="{n(rx * size)}" ry="{n(rx * size * 0.62)}" fill="{colour}"/>' for dx, dy, rx in ((-0.9, 0.1, 0.5), (-0.35, -0.18, 0.62), (0.35, -0.08, 0.6), (0.95, 0.12, 0.45), (0, 0.2, 0.9)))
    return out + "".join(f'<path d="M{n(x + dx * size)},{n(y + 0.12 * size)}a{n(size * 0.3)},{n(size * 0.24)} 0 0,1 {n(size * 0.5)},0" fill="none" stroke="{edge}" stroke-width="{n(size * 0.045)}" stroke-linecap="round"/>' for dx in (-0.75, -0.1, 0.45))


def poplar(x, foot, height):
    w = height * 0.15
    out = line([(x, foot), (x, foot - height * 0.3)], "#6b4a2c", height * 0.03) + f'<path d="M{n(x)},{n(foot - height)}C{n(x + w)},{n(foot - height * 0.7)} {n(x + w)},{n(foot - height * 0.2)} {n(x)},{n(foot - height * 0.1)}C{n(x - w)},{n(foot - height * 0.2)} {n(x - w)},{n(foot - height * 0.7)} {n(x)},{n(foot - height)}Z" fill="#d9a21b"/>'
    return out + "".join(line([(x + side * w * 0.12, foot - height * (0.2 + 0.1 * i)), (x + side * w * 0.5, foot - height * (0.27 + 0.1 * i))], ["#f3c93a", "#a97612"][side > 0], height * 0.022) for i in range(6) for side in (-1, 1))


def scene(dusk=False):
    """The Karakoram Highway above Hunza in autumn, painted: the road runs from the viewer to GONE. At dusk the last sun is on the snow."""
    width, height, (gx, gy) = 1600, 1000, GONE
    stops = (("0", "#121a45"), (".42", "#4a3a7d"), (".74", "#c65f74"), ("1", "#ffb765")) if dusk else (("0", "#2f8fd6"), (".6", "#9bd3ee"), ("1", "#ffe2b4"))
    sky = f'<defs>{DUSK}<linearGradient id="sky" x2="0" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + f'</linearGradient></defs><rect x="-20" y="-20" width="{width + 40}" height="{gy + 60}" fill="url(#sky)"/>'
    if dusk:
        for i in range(150):  # Stars, fewer and fainter towards the light.
            x, y = (i * 733) % 1600, (i * i * 37 + i * 91) % 380
            sky += dot(x, y, 1 + (i * 7 % 5) * 0.42, "#fff4d6", f' opacity="{0.95 - y / 480:.2f}"')
        sky += '<path d="M1184,222A46,46 0 1,0 1216,276A38,38 0 1,1 1184,222Z" fill="#fff0c2"/>'
        sky += "".join(cloud(x, y, size, "#8d4f86", "#ff9d7a") for x, y, size in ((250, 235, 66), (1010, 250, 48), (1480, 300, 62), (660, 300, 38)))
    else:
        sky += "".join(turned(1190, 170, i * 15, shape([(66, -7), (112, 0), (66, 7)], ["#ffd21f", "#f5a01f"][i % 2])) for i in range(24)) + dot(1190, 170, 56, "#ffd21f") + dot(1190, 170, 44, "#ffe573")
        sky += cloud(300, 130, 78) + cloud(960, 110, 56) + cloud(1450, 260, 66) + cloud(620, 230, 44, "#fff3e6") + cloud(60, 300, 60, "#fff3e6")
    for i, (x, w, h) in enumerate(((60, 520, 250), (330, 460, 330), (1330, 520, 340), (1590, 460, 250), (610, 420, 260), (1050, 400, 270), (830, 420, 210))):
        sky += peak(x, gy + 14, w, h, i + 1, *(("#54508f", "#332f69", "#ffb08c", "#9a75b5") if dusk else ("#8b93c9", "#5f69a8", "#fdfaf4", "#b9cdeb")))
    out = ""
    for i, (x, w, h) in enumerate(((180, 560, 150), (1470, 620, 170), (520, 420, 90), (1130, 460, 100))):  # Bare brown slopes in front.
        out += shape([(x - w / 2, gy + 30), (x - w * 0.2, gy + 30 - h * 0.8), (x, gy + 30 - h), (x + w * 0.24, gy + 30 - h * 0.6), (x + w / 2, gy + 30)], ["#b07a4e", "#a56d45"][i % 2]) + shape([(x, gy + 30 - h), (x + w * 0.24, gy + 30 - h * 0.6), (x + w / 2, gy + 30), (x + w * 0.1, gy + 30)], "#7f5236")
    out += box(-20, gy, width + 40, height - gy + 20, "#c9a35c")
    bands = ["#7fae3d", "#e0b63a", "#5d9a3a", "#c98f35", "#8fbb48", "#d8a53c", "#b98a4a"]  # Terraced fields, wider towards the viewer.
    y = gy
    for i, colour in enumerate(bands):
        deep = 10 + i * i * 4.2
        out += f'<path d="M-20,{n(y)}Q{n(gx * 0.5)},{n(y + deep * 0.35)} {n(gx)},{n(y)}T{width + 20},{n(y)}V{n(y + deep + 60)}H-20Z" fill="{colour}"/>' + f'<path d="M-20,{n(y)}Q{n(gx * 0.5)},{n(y + deep * 0.35)} {n(gx)},{n(y)}T{width + 20},{n(y)}" fill="none" stroke="#6d4b26" stroke-width="{n(1.5 + i * 0.7)}" opacity=".6"/>'
        y += deep
    out += box(-20, y, width + 40, height - y + 20, "#c39a63")
    for x, foot, h in ((520, 556, 74), (560, 560, 90), (604, 558, 70), (1010, 558, 80), (1052, 562, 98), (1100, 558, 72), (400, 590, 150), (1220, 592, 160), (1290, 598, 130), (300, 600, 130), (150, 640, 230), (1450, 640, 240)):
        out += poplar(x, foot, h)
    side = lambda t, wide_: gx + wide_ * t  # A line that ends where the road does; t grows to 1 at the viewer.
    at = lambda t: gy + (height + 20 - gy) * t
    out += shape([(gx, gy), (side(1, -600), at(1)), (side(1, 600), at(1))], "#b48a5a") + shape([(gx, gy), (side(1, -430), at(1)), (side(1, 430), at(1))], "#4a5262")
    for a, b, colour in ((-404, -380, YELLOW), (380, 404, YELLOW)):
        out += shape([(gx, gy), (side(1, a), at(1)), (side(1, b), at(1))], colour)
    for a, b in ((0.03, 0.05), (0.075, 0.115), (0.16, 0.24), (0.33, 0.48), (0.64, 0.92)):
        out += shape([(gx - 13 * a, at(a)), (gx + 13 * a, at(a)), (gx + 13 * b, at(b)), (gx - 13 * b, at(b))], WHITE)
    for sign in (-1, 1):  # Painted kerb stones, black and white, as on every bend of the highway.
        for t in (0.06, 0.09, 0.13, 0.19, 0.27, 0.39, 0.56, 0.8):
            x, y_, s = side(t, sign * 520), at(t), 70 * t
            out += box(x - s / 2, y_ - s * 0.95, s, s, WHITE, s * 0.12) + box(x - s / 2, y_ - s * 0.55, s, s * 0.3, DARK) + box(x - s / 2, y_ - s * 0.1, s, s * 0.14, "#8d6a40")
    if dusk:
        return Drawing("dusk", width, height, 1.25, f'{sky}<g filter="url(#dusk)">{out}</g>', {}, "", None, 0, dict(wobble=1.5, brush=1.1, worn=0, sideways=True))
    return Drawing("scene", width, height, 1, sky + out, {}, "", None, 0, dict(wobble=1.7, brush=1.1, worn=0, sideways=True))


def kettle(x, y, s):
    art = f'<path d="M-20,0C-24,-26 -14,-34 0,-34C14,-34 24,-26 20,0Z" fill="#cfd8e3" stroke="{NAVY}" stroke-width="2"/><path d="M18,-10C30,-12 30,-24 38,-28" fill="none" stroke="#cfd8e3" stroke-width="6" stroke-linecap="round"/><path d="M-13,-33C-13,-54 13,-54 13,-33" fill="none" stroke="{NAVY}" stroke-width="3"/>' + dot(0, -37, 3.5, RED) + line([(-19, -8), (19, -8)], BLUE, 3) + "".join(dot(-12 + i * 8, -18, 2.4, [RED, GREEN][i % 2]) for i in range(4))
    return f'<g transform="translate({n(x)} {n(y)}) scale({s})">{art}</g>'


def stall(dusk=False):
    """A tea stall: چائے on its sign, a kettle on the stove, and a rope bed to sit on."""
    out = f'<ellipse cx="150" cy="286" rx="146" ry="13" fill="#6d4b26" opacity=".45"/>'
    out += box(24, 96, 236, 188, "#d98b4a") + box(24, 96, 236, 14, "#a8602b") + "".join(box(24 + (i % 2) * 14 + i // 2 * 47, 122 + (i % 4) * 34, 30, 3, "#b96f35") for i in range(10))
    wall, out = out, ""
    out += box(44, 128, 130, 92, "#ffc65a" if dusk else "#3a2418") + box(44, 166, 130, 5, "#8a5a33")  # The shelf, with cups and glasses.
    for i in range(5):
        out += f'<path d="M{54 + i * 24},148h15l-2.500,17h-10Z" fill="{[WHITE, SKY, ROSE, YELLOW, WHITE][i]}" stroke="{NAVY}" stroke-width="1.5"/>'
    out += "".join(f'<path d="M{54 + i * 24},204h13l-2,15h-9Z" fill="#c67a33" stroke="{WHITE}" stroke-width="1.8"/>' for i in range(2)) + kettle(144, 219, 0.72)
    out += "".join(f'<path d="M{140 + dx},180q-7,-10 0,-19t0,-18" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".75"/>' for dx in (0, 13))
    shelf, out = out, ""
    out += box(34, 220, 150, 64, GREEN) + diamonds(38, 226, 142, 26) + box(34, 258, 150, 26, MAGENTA) + "".join(small_rose(52 + i * 28.5, 271, 9, [ROSE, ORANGE][i % 2]) for i in range(5))
    out += box(196, 134, 46, 150, SKY) + box(201, 140, 36, 62, BLUE) + box(201, 210, 36, 68, BLUE) + dot(207, 206, 3, YELLOW)
    for i in range(12):  # The awning.
        x, colour = 12 + i * 21.5, [RED, WHITE, ORANGE, WHITE][i % 4]
        out += shape([(26 + i * 19.2, 78), (26 + (i + 1) * 19.2, 78), (x + 21.5, 114), (x, 114)], colour) + f'<path d="M{n(x)},114a10.75,10.75 0 0,0 21.5,0Z" fill="{colour}" stroke="{DEEP}" stroke-width=".8"/>'
    front, out = out, ""
    out += box(58, 22, 168, 58, YELLOW, 6) + box(63, 27, 158, 48, NAVY, 4) + '<text x="142" y="59" font-family="Urdu" font-size="29" text-anchor="middle" fill="#ffd21f" direction="rtl">چائے</text>'
    out += small_rose(84, 51, 11) + small_rose(200, 51, 11)
    lit, out = out, ""
    out += box(182, 262, 112, 7, "#8a5a33", 3) + "".join(box(x, 254, 7, 38, [RED, YELLOW][k % 2], 3) for k, x in enumerate((184, 285))) + "".join(line([(192 + i * 9, 262), (201 + i * 9, 269)], CREAM, 2) for i in range(10))
    if dusk:  # Lamplight from inside, on the ground, and from a string of bulbs.
        halo = '<defs><radialGradient id="halo"><stop offset="0" stop-color="#ffb347" stop-opacity=".55"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient></defs>'
        bulbs = "".join(dot(20 + i * 29, 122 + 5 * (i % 2), 10, "#ffd873", ' opacity=".35"') + dot(20 + i * 29, 122 + 5 * (i % 2), 4, "#fff6cf") for i in range(9))
        art = f'{DUSK}{halo}<ellipse cx="150" cy="158" rx="149" ry="144" fill="url(#halo)"/><g filter="url(#dusk)">{wall}{front}{out}</g>{shelf}{lit}<ellipse cx="130" cy="287" rx="128" ry="16" fill="url(#halo)"/>{box(201, 140, 36, 62, "#ffb84d")}{line([(219, 140), (219, 202)], BLUE, 3)}{bulbs}'
        return Drawing("stall-dusk", 300, 304, 2, art, {}, "", None, 0, dict(wobble=0.8, worn=0))
    return Drawing("stall", 300, 304, 2, wall + shelf + front + lit + out, {}, "", None, 0, dict(wood=[(34, 220, 150, 64)], wobble=0.8, worn=0.3, dust=230))


def stone(dusk=False):
    """A milestone. From Hunza it is 166 km to Khunjerab Pass (web/content/road.json)."""
    body = "M14,158V52C14,16 106,16 106,52V158Z"
    out = f'<ellipse cx="60" cy="158" rx="58" ry="9" fill="#6d4b26" opacity=".45"/><path d="{body}" fill="{WHITE}" stroke="#b9ad97" stroke-width="2"/><clipPath id="s"><path d="{body}"/></clipPath><g clip-path="url(#s)">{box(0, 0, 120, 64, YELLOW)}{box(0, 62, 120, 4, DARK)}{box(0, 146, 120, 14, "#a98a5c")}</g>'
    words = f'<text x="58" y="54" font-family="Urdu" font-size="17" text-anchor="middle" fill="{DARK}" direction="rtl">خنجراب</text><text x="60" y="88" font-family="Mona" font-size="13" font-weight="800" text-anchor="middle" fill="{DARK}">Khunjerab</text><text x="60" y="124" font-family="Mona" font-size="33" font-weight="900" text-anchor="middle" fill="{DARK}">166</text><text x="60" y="140" font-family="Mona" font-size="13" font-weight="800" text-anchor="middle" fill="{DARK}">km</text>'
    grass = "".join(turned(x, 160, a, leaf(size, 4, 2)) for x, a, size in ((16, -110, 26), (22, -80, 32), (28, -58, 24), (96, -122, 24), (102, -92, 34), (108, -66, 26)))
    if dusk:
        return Drawing("stone-dusk", 120, 170, 3, f'{DUSK}<g filter="url(#dusk)">{out}{words}{grass}</g>', {}, "", None, 0, dict(wobble=0.35, brush=0.8, worn=0.5))
    return Drawing("stone", 120, 170, 3, out + words + grass, {}, "", None, 0, dict(wobble=0.35, brush=0.8, worn=0.5, dust=110))


def horn():
    """A pair of brass trumpets, as on the roof of every truck."""
    brass = '<defs><linearGradient id="brass" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#ffc928"/><stop offset="1" stop-color="#a8640f"/></linearGradient></defs>'
    pipe = lambda y, long: f'<path d="M104,{y - 5}L{104 - long},{y - 8}C{82 - long},{y - 10} {74 - long},{y - 20} {66 - long},{y - 24}V{y + 24}C{74 - long},{y + 20} {82 - long},{y + 10} {104 - long},{y + 8}L104,{y + 5}Z" fill="url(#brass)" stroke="{DEEP}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="{66 - long}" cy="{y}" rx="7" ry="24" fill="#7a3d0a" stroke="#ffd95a" stroke-width="3"/><path d="M{96 - long},{y - 4}H96" stroke="#fff8d4" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>'
    out = brass + pipe(32, 46) + pipe(72, 30) + box(98, 18, 12, 68, RED, 4) + "".join(dot(104, y, 2.6, YELLOW) for y in (26, 52, 78))
    return Drawing("horn", 118, 100, 2, out, {}, "", None, 0, dict(tin=[(8, 4, 100, 92)], wobble=0.4, worn=0))


def fonts():
    """The fonts of the last build of the site, for the words that are part of a picture."""
    css = "".join(p.read_text(encoding="utf-8") for p in (WEB / ".next/static").rglob("*.css"))
    rules = []
    for name, family, mark in (("Urdu", "Noto Nastaliq Urdu", "U+6"), ("Mona", "Mona Sans", "U+")):
        found = [m for m in re.findall(r"@font-face\{[^}]*\}", css) if f"font-family:{family};" in m and mark in m and "url(" in m]
        if not found:
            raise SystemExit("Build the site once first: the Urdu on the signs uses its font.")
        file = re.search(r"media/([^)]+)", next((m for m in found if "U+6??" in m or "U+??" in m), found[-1]))[1]
        rules.append(f'@font-face{{font-family:{name};src:url({(WEB / ".next/static/media" / file).as_uri()});font-weight:200 900}}')
    return "".join(rules)


def svg(width, height, art):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">{SHADES}{art}</svg>'


def paint_places(asked):
    """The paintings in the middle of the landing truck, and the round pieces of them in its windows."""
    for name, (art, (cx, cy, size)) in paintings(sys.modules[__name__]).items():
        if asked and name not in asked and "paintings" not in asked:
            continue
        picture = finish(pixels(svg(WIDE, HIGH, art), WIDE, HIGH, 1.25), 1.25, wood=[(0, 0, WIDE, HIGH)], wobble=1.1, brush=1.0, worn=0.35, seed=len(name))
        save(picture, OUT / f"art-{name}.webp", 82)
        k = 1.25
        save(picture.crop((round((cx - size / 2) * k), round((cy - size / 2) * k), round((cx + size / 2) * k), round((cy + size / 2) * k))).resize((220, 220)), OUT / f"art-{name}-small.webp", 82)


def strip(d):
    """The part of the drawing that the picture of the fringe covers: its top, and its height."""
    top = int(d.bow["high"] + d.down - 3)
    return top, d.height - top


def paint(d):
    picture = finish(pixels(svg(d.width, d.height, d.art), d.width, d.height, d.scale, fonts() if "<text" in d.art else ""), d.scale, **d.finish)
    save(picture, OUT / f"{d.name}.webp")
    if d.name in ("wide", "tall"):  # The marker that climbs the ruler on the landing page.
        save(picture.resize((170 if d.name == "wide" else 90, round((120 if d.name == "wide" else 90) * d.height / d.width))), OUT / f"{d.name}-small.webp")
    if d.fringe:
        top, high = strip(d)
        hanging = f'<g transform="translate(0 {n(-top)})">{d.fringe}</g>'
        save(finish(pixels(svg(d.width, high, hanging), d.width, high, d.scale), d.scale, wobble=0.5, brush=0.6, worn=0), OUT / f"{d.name}-fringe.webp")


def at(selector, x, y, w, h, d):
    return f"{selector} {{ left: {x / d.width:.3%}; top: {y / d.height:.3%}; width: {w / d.width:.3%}; height: {h / d.height:.3%}; }}"


def address(name):
    """Where a picture is served, with a mark of its content: browsers keep these for a week, so a repainted one needs a new address."""
    return f"/truck/{name}.webp?v={hashlib.sha256((OUT / f'{name}.webp').read_bytes()).hexdigest()[:8]}"


def rules(d, scope=""):
    """Where the page puts things on this truck. The fringe hangs in eight pieces, each swinging from its own knots."""
    out = [at(f"{scope}.truck-{key}", *place, d) for key, place in d.places.items()]
    top, high = strip(d)
    out.append(at(f"{scope}.truck-fringe", 0, top, d.width, high, d))
    left, right = d.bow["left"], d.bow["right"]
    each = (right - left) / 8
    out.append(f"{scope}.truck-fringe i {{ width: {each / d.width:.3%}; background-image: url({address(d.name + '-fringe')}); background-size: {d.width / each:.3%} 100%; }}")
    for i in range(8):
        x, y = left + each * i, bow((i + 0.5) / 8, **d.bow)[1]
        out.append(f"{scope}.truck-fringe i:nth-child({i + 1}) {{ left: {x / d.width:.3%}; background-position: {x / (d.width - each):.3%} 0; transform-origin: 50% {(y + d.down - top) / high:.2%}; }}")
    return out


def main():
    asked = set(sys.argv[1:])
    (back_, doors), (wide_, _), (tall_, _) = back(), wide(), tall()
    for d in (back_, wide_, tall_, board(), frame(), scene(), stall(), stone(), scene(True), stall(True), stone(True), horn()):
        if not asked or d.name in asked:
            paint(d)
    paint_places(asked)
    css = ["/* Written by tools/build_truck.py: where each window, sign, name, lamp and fringe is on the painted trucks. */"]
    for d in (wide_, tall_):
        x, y, w, h = d.places["plate"]
        block = [f".journey {{ --truck: {d.width / d.height:.4f}; --plate-top: {y / d.height:.4f}; --plate-width: {w / d.width:.4f}; --plate-height: {h / d.height:.4f}; }}", *rules(d)]
        css += block if d is wide_ else ["@media (max-aspect-ratio: 1/1) {", *("  " + line_ for line_ in block), "  .truck .truck-window-5, .truck .truck-name-5, .truck .truck-pick-5 { display: none; }", "}"]
    css += [f".truck-parked, .aboard, .truck-back {{ --truck: {back_.width / back_.height:.4f}; }}", *rules(back_, ".truck-back ")]
    for i, (x, y, w, h) in enumerate(doors):  # Each tin panel shows its own part of one sheen that slides across them all.
        css += [at(f".truck-tin-{i}", x, y, w, h, back_), f".truck-tin-{i} i {{ left: {-x / back_.width * 100:.3f}cqw; }}"]
    css.append(f":root {{ --name-board: url({address('board')}); --marker: url({address('wide-small')}); }}")
    css.append(f"@media (max-aspect-ratio: 1/1) {{ :root {{ --marker: url({address('tall-small')}); }} }}")
    names = sorted(p.stem for p in OUT.glob("*.webp"))
    (WEB / "content/truck.json").write_text(json.dumps({name: address(name) for name in names}, indent=2) + "\n", encoding="utf-8")
    (WEB / "app/truck.css").write_text("\n".join(css) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
