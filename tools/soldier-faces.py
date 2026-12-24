"""One-off asset build: assets/soldier_faces.webp, the other men's faces for the soldier (src/soldier_atlas.js).

Every Microsoft Rocketbox avatar shares one head topology and one layout of the head island on its head sheet, so
the face of another avatar fits the soldier's head mesh as it is. This takes the head island (the top 512 x 344 of a
512 px sheet) of five more avatars and writes them as one sheet of 3 x 2 tiles.

    python3 tools/soldier-faces.py [--work=/tmp/rivals-faces] [--quality=90]

Needs network (the first run downloads five 12 MB TGA files into the work directory) and Pillow + numpy.
Three of the donors wear a camouflage collar that is painted where the soldier's sheet has neck: those pixels are
replaced with the skin above them.
"""
import json
import struct
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ARGS = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
WORK = Path(ARGS.get('work', '/tmp/rivals-faces'))
QUALITY = int(ARGS.get('quality', 90))
REPO = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/Professions/'
# tile order = head number - 1 (head 0 is the soldier's own face, in assets/soldier.glb)
DONORS = [
    ('Military_Male_03', 'sm004_head_color', 0.92),
    ('Military_Male_04', 'sm005_head_color', 1.0),
    ('Military_Male_02', 'sm024_head_color_acu', 1.0),
    ('Military_Male_05', 'sm022_head_color_acu', 0.88),
    ('Military_Female_02', 'sf004_head_color', 1.0),
]  # avatar, head sheet, gain: the two palest faces burn out in the game's direct sun without it
TILE = (512, 344)  # the head island's box on a 512 px sheet
COLS = 3


def fetch(avatar, name):
    WORK.mkdir(parents=True, exist_ok=True)
    f = WORK / (name + '.tga')
    if not f.exists() or f.stat().st_size == 0:
        urllib.request.urlretrieve(REPO + avatar + '/Textures/' + name + '.tga', f)
    return f


def island_mask():
    """The soldier's head island on his own head sheet, as a TILE-sized mask (255 inside)."""
    raw = (ROOT / 'assets/soldier.glb').read_bytes()
    n = struct.unpack('<I', raw[12:16])[0]
    doc, base = json.loads(raw[20:20 + n]), 20 + n + 8

    def accessor(i):
        a = doc['accessors'][i]
        view = doc['bufferViews'][a['bufferView']]
        width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        kind = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]
        at = base + view.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(raw, kind, a['count'] * width, at).reshape(-1, width)

    prim = next(p for p in doc['meshes'][0]['primitives'] if doc['materials'][p['material']]['name'] == 'sm002_head')
    uv, index = accessor(prim['attributes']['TEXCOORD_0']), accessor(prim['indices']).reshape(-1, 3)
    mask = Image.new('L', TILE, 0)
    draw = ImageDraw.Draw(mask)
    for tri in index:
        pts = [(uv[v][0] * 512, uv[v][1] * 512) for v in tri]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        goggle = min(xs) > 420 and min(ys) > 270
        mouth = max(xs) < 60 and min(ys) > 320
        if max(ys) < TILE[1] + 1 and not goggle and not mouth:
            draw.polygon(pts, fill=255, outline=255)
    return np.array(mask.filter(ImageFilter.MaxFilter(9))) > 0


def fill_neck(px, inside):
    """Camouflage and empty sheet inside the soldier's island, below the jaw, become the skin above them."""
    rgb = px.astype(np.float32) / 255
    hi, lo = rgb.max(2), rgb.min(2)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    grey = (hi - lo) / np.maximum(hi, 1e-3) < 0.2
    bad = inside & ((lum < 0.07) | (grey & (lum > 0.12)))
    h, w = bad.shape
    bad[: int(h * 0.62)] = False  # only the neck: the hair is grey on some men
    out, filled = px.copy(), np.zeros_like(bad)
    for x in range(w):
        last = None
        for y in range(int(h * 0.5), h):
            if not bad[y, x]:
                if inside[y, x]:
                    last = out[y, x].copy()
            elif last is not None:
                out[y, x] = last
                filled[y, x] = True
    # columns with no skin above take their neighbour's fill
    for x in list(range(w // 2, -1, -1)) + list(range(w // 2, w)):
        step = 1 if x < w // 2 else -1
        col = bad[:, x] & ~filled[:, x]
        if col.any() and 0 <= x + step < w:
            out[col, x] = out[col, x + step]
            filled[col, x] = True
    soft = np.array(Image.fromarray(out).filter(ImageFilter.GaussianBlur(3)))
    grown = np.array(Image.fromarray((filled * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    out[grown & (filled | bad)] = soft[grown & (filled | bad)]
    return out, int(filled.sum())


def main():
    inside = island_mask()
    rows = -(-len(DONORS) // COLS)
    sheet = Image.new('RGB', (TILE[0] * COLS, TILE[1] * rows))
    for i, (avatar, name, gain) in enumerate(DONORS):
        src = Image.open(fetch(avatar, name)).convert('RGB')
        k = src.width // 512
        tile = src.crop((0, 0, TILE[0] * k, TILE[1] * k)).resize(TILE, Image.LANCZOS)
        px, n = fill_neck(np.array(tile), inside)
        px = np.clip(px.astype(np.float32) * gain, 0, 255).astype(np.uint8)
        print(f'{name}: {n} neck pixels filled')
        sheet.paste(Image.fromarray(px), ((i % COLS) * TILE[0], (i // COLS) * TILE[1]))
    out = ROOT / 'assets/soldier_faces.webp'
    sheet.save(out, 'WEBP', quality=QUALITY, method=6)
    print(out, out.stat().st_size, 'bytes')


main()
