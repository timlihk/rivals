"""Packs the CC0 Unity Labs Paris explosion sequences into the one sheet src/fx_fireball.js draws.

  python3 -I tools/fx-sheet.py --src=<dir> --out=assets/fx/blast.webp

<dir> holds the unpacked downloads (URLs in the root CREDITS.md):
  Explosion00/explosion00-frameNNN.tga, Explosion01-light/explosion01-light-frameNNN.tga (100 frames each)
  Explosion02HD_5x5.tga (25 frames)
Sheet: 8 x 6 cells of 256 px. Cells 0-19 book A, 20-39 book B (time order), 40-41 smoke stills.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

CELL, COLS, ROWS, FRAMES = 256, 8, 6, 20
SMOKE_FRAMES = (58, 76)      # of Explosion01-light: dense billow, thinner vapour
SMOKE_TONE = (105, 140)      # darkest grey of a smoke still and its range: the recipe colour sets the tone
SMOKE_DENSITY = 0.62         # below 1 thickens the thin parts: one still stands in for a volume
QUALITY = 74


def square_box(images):
    """The smallest centred-on-content square that holds every frame."""
    alpha = np.max([np.asarray(i)[..., 3] for i in images], axis=0) > 6
    ys, xs = np.where(alpha)
    side = max(np.ptp(xs), np.ptp(ys)) + 10
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    return tuple(int(v) for v in (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2))


def fit(images, box=None):
    box = box or square_box(images)
    return [i.crop(box).resize((CELL - 4, CELL - 4), Image.LANCZOS) for i in images]


def smoke_still(image):
    a = np.asarray(fit([image])[0]).astype(float)
    grey = a[..., :3].mean(axis=2)
    top = np.percentile(grey[a[..., 3] > 60], 97)
    a[..., :3] = (SMOKE_TONE[0] + SMOKE_TONE[1] * np.clip(grey / top, 0, 1))[..., None]
    a[..., 3] = 255 * (a[..., 3] / 255) ** SMOKE_DENSITY
    return Image.fromarray(a.astype(np.uint8))


def main():
    args = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--") and "=" in a)
    src, out = Path(args["src"]), Path(args["out"])
    frame = lambda name, n: Image.open(src / name / f"{name.lower()}-frame{n:03d}.tga").convert("RGBA")
    steps = np.linspace(0, 1, FRAMES)
    book_a = [frame("Explosion00", int(round(7 + 84 * s ** 1.25))) for s in steps]
    hd = Image.open(src / "Explosion02HD_5x5.tga").convert("RGBA")
    side = int(hd.width / 5)
    corner = lambda n: (int(hd.width / 5 * (n % 5)), int(hd.width / 5 * (n // 5)))
    cells = [hd.crop((x, y, x + side, y + side)) for x, y in map(corner, range(FRAMES))]
    stills = [smoke_still(frame("Explosion01-light", n)) for n in SMOKE_FRAMES]
    sheet = Image.new("RGBA", (CELL * COLS, CELL * ROWS))
    for i, im in enumerate([*fit(book_a), *fit(cells), *stills]):
        sheet.paste(im, ((i % COLS) * CELL + 2, (i // COLS) * CELL + 2))
    sheet.save(out, quality=QUALITY, alpha_quality=80, method=6)
    print(out, sheet.size, out.stat().st_size)


main()
