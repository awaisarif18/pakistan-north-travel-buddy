"""Turns a flat drawing into something painted by hand: uneven lines, brush marks, ridges of paint, wood grain, pressed tin and road dust.

Used by tools/build_truck.py. The drawing is an SVG, turned into pixels by an installed Edge or Chrome (BROWSER=path to use another).
"""
import os
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image

BROWSER = next((p for p in (os.getenv("BROWSER"), "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
                            "/usr/bin/chromium", "/usr/bin/google-chrome") if p and Path(p).exists()), None)


def pixels(svg, width, height, scale, style=""):
    """The drawing as an array of 0..1 colours with transparency."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        page, shot = Path(folder, "page.html"), Path(folder, "shot.png")
        page.write_text(f'<!doctype html><meta charset="utf-8"><style>{style} html,body{{margin:0;background:transparent}} svg{{display:block;width:{width}px;height:{height}px}}</style>{svg}', encoding="utf-8")
        subprocess.run([BROWSER, "--headless=new", f"--user-data-dir={folder}/profile", "--allow-file-access-from-files", "--hide-scrollbars", "--default-background-color=00000000",
                        f"--force-device-scale-factor={scale}", f"--window-size={max(width, 520)},{height + 200}", "--virtual-time-budget=4000", f"--screenshot={shot}", page.as_uri()], check=True, capture_output=True, timeout=90)
        image = Image.open(shot).convert("RGBA").crop((0, 0, round(width * scale), round(height * scale)))
    return np.asarray(image, dtype=np.float32) / 255


def noise(height, width, cell_y, cell_x, seed):
    """Smooth random waves between -1 and 1, stretched as asked: brush marks when long and thin."""
    grid = np.random.default_rng(seed).uniform(-1, 1, (max(2, int(height / cell_y) + 2), max(2, int(width / cell_x) + 2))).astype(np.float32)
    return np.asarray(Image.fromarray(grid).resize((width, height), Image.BICUBIC))


def soft(values, radius):
    """A blur: the mean of the neighbours, twice in each direction."""
    r = max(1, round(radius))
    for axis in (0, 1, 0, 1):
        pad = [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)]
        total = np.cumsum(np.pad(values, pad, mode="edge"), axis=axis, dtype=np.float64)
        ahead, behind = np.take(total, range(2 * r + 1, total.shape[axis]), axis), np.take(total, range(0, total.shape[axis] - 2 * r - 1), axis)
        values = ((ahead - behind) / (2 * r + 1)).astype(np.float32)
    return values


def moved(image, dx, dy):
    height, width = image.shape[:2]
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    x, y = np.clip(x + dx, 0, width - 1.001), np.clip(y + dy, 0, height - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    return (image[y0, x0] * (1 - fx) + image[y0, x0 + 1] * fx) * (1 - fy) + (image[y0 + 1, x0] * (1 - fx) + image[y0 + 1, x0 + 1] * fx) * fy


def finish(image, scale, *, wood=(), tin=(), dust=None, wobble=0.75, brush=1.0, worn=0.6, sideways=False, seed=1):
    """`wood` and `tin` are boxes (x, y, w, h) in the drawing's units; `dust` is the height from which the road has reached it."""
    h, w = image.shape[:2]
    s = scale
    painted = np.concatenate([image[..., :3] * image[..., 3:], image[..., 3:]], axis=2)
    painted = moved(painted, (noise(h, w, 30 * s, 30 * s, seed) * 1.0 + noise(h, w, 9 * s, 9 * s, seed + 1) * 0.25) * s * wobble,
                    (noise(h, w, 30 * s, 30 * s, seed + 2) * 1.0 + noise(h, w, 9 * s, 9 * s, seed + 3) * 0.25) * s * wobble)
    alpha = painted[..., 3:]
    colour = painted[..., :3] / np.maximum(alpha, 1e-4)
    light = colour @ np.array([0.3, 0.59, 0.11], dtype=np.float32)

    def area(boxes, feather=2):
        mask = np.zeros((h, w), dtype=np.float32)
        for x, y, bw, bh in boxes:
            mask[int(y * s):int((y + bh) * s), int(x * s):int((x + bw) * s)] = 1
        return soft(mask, feather * s) if len(boxes) else mask
    planks, metal = area(wood), area(tin, 1)

    # The brush: long thin marks, across the planks and down everything else, and paint that is thicker in places.
    across = noise(h, w, 1.5 * s, 46 * s, seed + 4) * 0.6 + noise(h, w, 3.4 * s, 90 * s, seed + 5) * 0.6
    down = noise(h, w, 40 * s, 1.7 * s, seed + 6) * 0.6 + noise(h, w, 80 * s, 4 * s, seed + 7) * 0.5
    marks = across * planks + (across if sideways else down) * (1 - planks)
    body = noise(h, w, 24 * s, 24 * s, seed + 8)
    shade = 1 + brush * (0.055 * marks * (1 - 0.6 * metal) + 0.045 * body)
    # Grain that shows through where the paint has worn thin.
    grain = np.clip(noise(h, w, 1.1 * s, 60 * s, seed + 9) + 0.5 * noise(h, w, 9 * s, 160 * s, seed + 10) - 0.72, 0, 1) * planks
    shade -= grain * 0.42
    # Every colour ends in a small ridge that catches the light from the upper left; tin is pressed much deeper.
    height_map = soft(light, 0.8 * s)
    step = max(1, round(1.2 * s))
    ridge = np.zeros_like(light)
    ridge[step:-step, step:-step] = height_map[2 * step:, 2 * step:] - height_map[:-2 * step, :-2 * step]
    shade += ridge * (0.2 + 0.5 * metal)
    hammered = noise(h, w, 5 * s, 5 * s, seed + 11)
    shade += metal * 0.09 * hammered
    colour = colour * shade[..., None]
    glint = np.clip(hammered + 0.8 * noise(h, w, 60 * s, 34 * s, seed + 12) - 0.75, 0, 1) * metal
    colour += (glint * 0.75)[..., None] * (1 - colour)
    # Chips and dust.
    chips = np.clip((noise(h, w, 2.2 * s, 3.2 * s, seed + 13) + 0.7 * noise(h, w, 50 * s, 50 * s, seed + 14) - 1.28) * 7, 0, 1) * (1 - metal) * worn
    colour = colour * (1 - 0.5 * chips[..., None]) + np.array([0.42, 0.36, 0.31], dtype=np.float32) * 0.5 * chips[..., None]
    if dust is not None:
        low = np.clip((np.arange(h, dtype=np.float32) / s - dust) / (h / s - dust), 0, 1)[:, None]
        amount = low * (0.13 + 0.17 * (noise(h, w, 16 * s, 40 * s, seed + 15) + 1) / 2 + 0.1 * np.clip(noise(h, w, 2 * s, 2 * s, seed + 16), 0, 1))
        colour = colour * (1 - amount[..., None]) + np.array([0.78, 0.66, 0.5], dtype=np.float32) * amount[..., None]
    result = np.concatenate([np.clip(colour, 0, 1), np.clip(alpha, 0, 1)], axis=2)
    return Image.fromarray((result * 255 + 0.5).astype(np.uint8), "RGBA")


def save(image, path, quality=80):
    if image.getextrema()[3][0] == 255:
        image = image.convert("RGB")
    image.save(path, quality=quality, method=6, alpha_quality=85)
    print(f"{path.name:22} {image.width}x{image.height} {path.stat().st_size // 1024} KB")
