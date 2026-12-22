"""Draw every raster of the Forja mark: the PWA icons, the notification badge and the iOS launch
screens. The geometry is the one of src/components/brand/Brand.tsx: change both together.

Run:  python scripts/make_icons.py   (writes public/icons, public/splash and the <link> tags of
index.html, between its two «splash» comments)
"""

from __future__ import annotations

import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
SPLASH = ROOT / "public" / "splash"
ICONS.mkdir(parents=True, exist_ok=True)
SPLASH.mkdir(parents=True, exist_ok=True)

GROUND = (10, 10, 10)
INK = (243, 240, 232)

# On a 512 grid.
SLATS = [
    ([(116, 170), (396, 76), (396, 150), (116, 244)], (240, 220, 171)),
    ([(116, 266), (330, 194), (330, 268), (116, 340)], (201, 165, 92)),
    ([(116, 362), (196, 335), (196, 409), (116, 436)], (140, 113, 64)),
]
BOX = (116, 76, 396, 436)

# On a 100-high grid: (offset, outline, hole).
LETTERS = [
    (0, [(0, 0), (54, 0), (47, 20), (20, 20), (20, 40), (46, 40), (39, 60), (20, 60), (20, 100), (0, 100)], None),
    (74, [(14, 0), (42, 0), (56, 14), (56, 86), (42, 100), (14, 100), (0, 86), (0, 14)],
     [(20, 24), (20, 76), (24, 80), (32, 80), (36, 76), (36, 24), (32, 20), (24, 20)]),
    (152, [(0, 0), (42, 0), (56, 14), (56, 48), (45, 60), (56, 100), (35, 100), (25, 64), (20, 64), (20, 100), (0, 100)],
     [(20, 20), (20, 45), (31, 45), (36, 40), (36, 25), (31, 20)]),
    (230, [(36, 0), (56, 0), (56, 86), (42, 100), (14, 100), (0, 86), (0, 66), (20, 66), (20, 76), (24, 80), (32, 80), (36, 76)], None),
    (308, [(14, 0), (42, 0), (56, 14), (56, 100), (36, 100), (36, 68), (20, 68), (20, 100), (0, 100), (0, 14)],
     [(20, 24), (20, 49), (36, 49), (36, 24), (32, 20), (24, 20)]),
]
WORD_W = 364

SUPER = 4  # drawn this many times larger and brought down, for clean diagonals


def mark(height: float, colours: list[tuple[int, ...]] | None = None) -> Image.Image:
    x0, y0, x1, y1 = BOX
    k = height / (y1 - y0)
    size = (round((x1 - x0) * k), round(height))
    img = Image.new("RGBA", (size[0] * SUPER, size[1] * SUPER), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, (points, colour) in enumerate(SLATS):
        fill = (*(colours[i] if colours else colour), 255)
        d.polygon([((x - x0) * k * SUPER, (y - y0) * k * SUPER) for x, y in points], fill=fill)
    return img.resize(size, Image.LANCZOS)


def word(height: float) -> Image.Image:
    k = height / 100
    size = (round(WORD_W * k), round(height))
    alpha = Image.new("L", (size[0] * SUPER, size[1] * SUPER), 0)
    d = ImageDraw.Draw(alpha)
    for dx, outline, hole in LETTERS:
        for points, fill in ((outline, 255), (hole, 0)):
            if points:
                d.polygon([((x + dx) * k * SUPER, y * k * SUPER) for x, y in points], fill=fill)
    img = Image.new("RGBA", size, (*INK, 0))
    img.putalpha(alpha.resize(size, Image.LANCZOS))
    return img


def icon(size: int, share: float) -> Image.Image:
    """`share`: how much of the side the mark takes, from top to bottom."""
    img = Image.new("RGB", (size, size), GROUND)
    m = mark(size * share)
    img.paste(m, ((size - m.width) // 2, (size - m.height) // 2), m)
    return img


for size, name, share in [
    (192, "icon-192.png", 0.66),
    (512, "icon-512.png", 0.66),
    # Android crops a maskable icon to a circle of 80 %.
    (512, "icon-512-maskable.png", 0.52),
    (180, "apple-touch-icon.png", 0.64),
]:
    icon(size, share).save(ICONS / name, optimize=True)

# Android paints the badge of a notification from its alpha alone.
badge = Image.new("RGBA", (96, 96), (255, 255, 255, 0))
m = mark(80, [(255, 255, 255)] * 3)
badge.paste(m, ((96 - m.width) // 2, 8), m)
badge.save(ICONS / "badge-96.png", optimize=True)

paths = "".join(
    '<path fill="#%02x%02x%02x" d="M%s"/>' % (*colour, "L".join(f"{x} {y}" for x, y in points) + "z")
    for points, colour in SLATS
)
(ICONS / "icon.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0a0a0a"/>'
    f'<g transform="translate(256 256) scale(1.12) translate(-256 -256)">{paths}</g></svg>\n',
    encoding="utf-8",
    newline="\n",
)

# (css width, css height, device pixel ratio) of the iPhones in use today.
DEVICES = [
    (440, 956, 3),  # 17 and 16 Pro Max
    (430, 932, 3),  # 15 and 14 Pro Max, 16 and 15 Plus
    (428, 926, 3),  # 14 Plus, 13 and 12 Pro Max
    (420, 912, 3),  # Air
    (414, 896, 3),  # 11 Pro Max, XS Max
    (414, 896, 2),  # 11, XR
    (402, 874, 3),  # 17, 17 Pro and 16 Pro
    (393, 852, 3),  # 16, 15, 15 Pro and 14 Pro
    (390, 844, 3),  # 14, 13, 12
    (375, 812, 3),  # 13 and 12 mini, 11 Pro, X
    (375, 667, 2),  # SE, 8
]


def splash(w: int, h: int, dpr: int) -> Image.Image:
    """The app's own loading screen (Splash.tsx) at the same place, so one turns into the other:
    a 104 px mark, 28 of air and the name 28 px high, centred together."""
    img = Image.new("RGB", (w * dpr, h * dpr), GROUND)
    m, n = mark(104 * dpr), word(28 * dpr)
    top = round((h * dpr - 160 * dpr) / 2)
    img.paste(m, ((img.width - m.width) // 2, top), m)
    img.paste(n, ((img.width - n.width) // 2, top + 132 * dpr), n)
    return img


links = []
for w, h, dpr in DEVICES:
    name = f"splash-{w * dpr}x{h * dpr}.png"
    # A few flat colours: a palette keeps each one in a few kB.
    splash(w, h, dpr).quantize(64).save(SPLASH / name, optimize=True)
    links.append(
        f'    <link\n      rel="apple-touch-startup-image"\n      media="(device-width: {w}px) and (device-height: {h}px) and '
        f'(-webkit-device-pixel-ratio: {dpr}) and (orientation: portrait)"\n      href="./splash/{name}"\n    />'
    )

page = ROOT / "index.html"
html = page.read_text(encoding="utf-8")
block = "<!-- splash -->\n" + "\n".join(links) + "\n    <!-- /splash -->"
page.write_text(re.sub(r"<!-- splash -->.*?<!-- /splash -->", lambda _: block, html, flags=re.S), encoding="utf-8", newline="\n")

print("icons ", sum(f.stat().st_size for f in ICONS.iterdir()) // 1024, "kB")
print("splash", sum(f.stat().st_size for f in SPLASH.iterdir()) // 1024, "kB in", len(DEVICES))
