#!/usr/bin/env python3
"""Branch and grass cards of the shared vegetation (src/namwai_flora.js), built from photo-scanned leaves, twigs and
grass clumps of Poly Haven models (all CC0 1.0; sources and pages in SOURCES, credited in CREDITS.md).
   python3 tools/flora-bake.py [--maps=namwai,school] [--preview=DIR]
Per map and tier it writes assets/real<map>/<tier>/leaves_<key>.ktx2:
   broad, shrub    a spray: a scanned twig from the middle of the lower edge, its leaves set alternately along it
   broadn, shrubn  the same card's leaf normals: x, y in RG (the leaf's own scan plus its tilt), light let through in B;
                   stored through the sRGB curve because the leaf loader reads every leaf texture as sRGB
   grass           four sorts side by side (fine blades, broad tuft, seeded dry stalks, leafy weed), as leafTexture()
Raw scans are cached in ~/.cache/realflora (or $REAL_CACHE). Run with: uv run --with numpy,scipy,pillow python3 tools/flora-bake.py (needs basisu on the path)."""
import os, sys, json, subprocess, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.environ.get('REAL_CACHE') or os.path.expanduser('~/.cache/realflora')
SOURCES = {  # asset id: maps at 2k
    'island_tree_02': ['leaves_diff', 'leaves_alpha', 'leaves_nor_gl'],
    'searsia_lucida': ['Diffuse', 'Alpha', 'nor_gl'],
    'grass_medium_01': ['Diffuse', 'Alpha', 'dry_diff'],
    'grass_bermuda_01': ['Diffuse', 'Alpha'],
    'weed_plant_02': ['Diffuse', 'Alpha'],
}
# mean leaf colour (linear) each card is brought to, with `hue` of the scan's own kept: the painted cards' colour
TARGET = {
    'school': {'broad': (.034, .070, .016), 'shrub': (.038, .078, .018), 'grass': (.060, .102, .025)},
    'namwai': {'broad': (.024, .054, .012), 'shrub': (.028, .062, .014), 'grass': (.050, .088, .020)},
    'hkcentral': {'broad': (.022, .056, .012)},  # one spray for its street trees and planter shrubs (src/hk_leaf_scan.js); a card with no target is not written
}
HUE = .45
# plants inside the scans' sheets (x0, y0, x1, y1 as fractions); round them the sheets hold smeared fill, not plants
CLUMPS = [(.205, .745, .495, .873), (.590, .748, .798, .852), (.030, .868, .190, .975), (.238, .890, .497, .982), (.578, .862, .782, .990)]
SEED_HEADS = [(.838, .008, .915, .162), (.940, .225, .994, .555), (.482, .305, .578, .578), (.678, .288, .708, .535)]
WEED_LEAVES = [(.262, .305, .632, .448), (.238, .006, .690, .290), (.142, .487, .668, .778), (.338, .760, .908, .995)]
TIERS = {'full': 1.0, 'tablet': .5}

lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)

def curl(url, out=None):
    args = ['curl', '-sfL', '-A', 'Mozilla/5.0', url] + (['-o', out] if out else [])
    return subprocess.run(args, check=True, capture_output=True).stdout

def fetch(asset, name):
    os.makedirs(CACHE, exist_ok=True)
    have = [f for f in os.listdir(CACHE) if f.startswith(f'{asset}__{name}.')]
    if not have:
        if b'CC0 1.0 Universal' not in curl('https://polyhaven.com/a/' + asset): raise SystemExit(asset + ': its page does not state CC0')
        e = json.loads(curl('https://api.polyhaven.com/files/' + asset))[name]['2k']
        url = (e.get('png') if 'lpha' in name else e.get('jpg') or e['png'])['url']
        have = [f'{asset}__{name}.' + url.split('.')[-1]]
        curl(url, os.path.join(CACHE, have[0]))
    return np.asarray(Image.open(os.path.join(CACHE, have[0])).convert('RGB'), dtype=np.float32) / 255

def load(asset, col, alpha, nor=None):
    a = fetch(asset, alpha)[..., 0]
    n = fetch(asset, nor)[..., :2] * 2 - 1 if nor else np.zeros(a.shape + (2,), np.float32)
    return {'rgb': lin(fetch(asset, col)).astype(np.float32), 'a': a, 'n': n}

def pieces(s, box, min_area, want=lambda w, h, n: True, close=0):
    """Separate cut-outs inside box (fractions x0, y0, x1, y1), as crops with only their own coverage."""
    H, W = s['a'].shape
    x0, y0, x1, y1 = int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)
    a = s['a'][y0:y1, x0:x1]
    m = a > .5
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=close) if close else m, np.ones((3, 3)))
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        own = (lab[sl] == i + 1)
        area = int((own & m[sl]).sum()); h, w = own.shape
        if area < min_area or not want(w, h, area): continue
        g = tuple(slice(q.start + o, q.stop + o) for q, o in zip(sl, (y0, x0)))
        out.append({'rgb': s['rgb'][g], 'a': s['a'][g] * own, 'n': s['n'][g], 'at': (g[1].start / W, g[0].start / H)})
    return out

def cut(s, box, grow=3, dark=.004):
    """The largest connected plant inside `box`, cropped to its own outline."""
    H, W = s['a'].shape
    g = (slice(int(box[1] * H), int(box[3] * H)), slice(int(box[0] * W), int(box[2] * W)))
    a = s['a'][g] * (s['rgb'][g].sum(2) > dark); lab, n = ndimage.label(ndimage.binary_dilation(a > .5, iterations=grow), np.ones((3, 3)))
    own = lab == 1 + int(np.argmax(ndimage.sum_labels(np.ones_like(a), lab, np.arange(1, n + 1))))
    a = a * own; ys, xs = np.nonzero(a > .4)
    c = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    return {'rgb': s['rgb'][g][c], 'a': a[c], 'n': s['n'][g][c]}

def bleed(rgb, a):
    """Colour carried out over the transparent texels, so a minified edge does not turn dark."""
    idx = ndimage.distance_transform_edt(a < .35, return_distances=False, return_indices=True)
    return rgb[tuple(idx)]

class Card:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.rgb = np.zeros((h, w, 3), np.float32); self.a = np.zeros((h, w), np.float32)
        self.n = np.zeros((h, w, 2), np.float32); self.t = np.zeros((h, w), np.float32)

    def stamp(self, p, foot, ang, length, tilt=(0, 0), tone=(1, 1, 1), through=1., squeeze=1., anchor=.5, flip=False, clip=None):
        """p stood on `foot` (pixels, y down) with its lower end there, pointing along ang (radians, 0 = right, up positive)."""
        ph, pw = p['a'].shape; k = length / ph; wid = pw * k * squeeze
        R = int(np.hypot(length, wid)) + 2
        cx0, cx1 = clip or (0, self.w)
        X0, X1 = max(cx0, int(foot[0]) - R), min(cx1, int(foot[0]) + R + 1); Y0, Y1 = max(0, int(foot[1]) - R), min(self.h, int(foot[1]) + R + 1)
        if X0 >= X1 or Y0 >= Y1: return
        yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32) + .5
        dx, dy = xx - foot[0], foot[1] - yy  # up positive
        c, s = np.cos(ang), np.sin(ang)
        along, across = dx * c + dy * s, dx * s - dy * c  # across: to the right of the pointing direction
        if flip: across = -across
        v = ph - along / k; u = across / (k * squeeze) + pw * anchor
        blur = max(0., .5 / k - .5)
        src = p.setdefault('mips', {}).get(round(blur, 1))
        if src is None:
            a = ndimage.gaussian_filter(p['a'], blur) if blur > .3 else p['a']
            rgb = p.setdefault('bled', bleed(p['rgb'], p['a']))
            if blur > .3: rgb = np.dstack([ndimage.gaussian_filter(rgb[..., i], blur) for i in range(3)])
            src = p['mips'][round(blur, 1)] = (rgb, a)
        inside = (u >= 0) & (u < pw) & (v >= 0) & (v < ph)
        co = [v - .5, u - .5]
        a = ndimage.map_coordinates(src[1], co, order=1, mode='constant') * inside
        a = np.clip((a - .5) * 1.6 + .5, 0, 1) if blur > .3 else a
        m = a > .02
        if not m.any(): return
        S = (slice(Y0, Y1), slice(X0, X1)); A = a[..., None]
        rgb = np.dstack([ndimage.map_coordinates(src[0][..., i], co, order=1, mode='nearest') for i in range(3)]) * np.asarray(tone, np.float32)
        nx = ndimage.map_coordinates(p['n'][..., 0], co, order=1, mode='nearest') * (-1 if flip else 1); ny = ndimage.map_coordinates(p['n'][..., 1], co, order=1, mode='nearest')
        # leaf frame (x across, y along) -> card frame, plus the leaf's own tilt
        n = np.dstack([nx * s + ny * c + tilt[0], -nx * c + ny * s + tilt[1]])
        self.rgb[S] = self.rgb[S] * (1 - A) + rgb * A; self.n[S] = self.n[S] * (1 - A) + n * A
        self.t[S] = self.t[S] * (1 - a) + through * a; self.a[S] = np.maximum(self.a[S], a)

    def shade(self, foot, ang, length, wid, k):
        """Soft contact shadow of the leaf about to be laid here."""
        yy, xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        cx, cy = foot[0] + np.cos(ang) * length * .5 + 2, foot[1] - np.sin(ang) * length * .5 + 3
        dx, dy = xx - cx, cy - yy; c, s = np.cos(ang), np.sin(ang)
        d = ((dx * c + dy * s) / (length * .62)) ** 2 + ((dx * s - dy * c) / (wid * .8)) ** 2
        self.rgb *= (1 - k * np.clip(1 - d, 0, 1))[..., None]

def grade(card, target):
    m = (card.a > .6) & (card.t > .5)
    mean = card.rgb[m].mean(0); W = np.array([.2126, .7152, .0722]); t = np.array(target)
    card.rgb *= (t / mean) * (1 - HUE) + (t @ W) / (mean @ W) * HUE

def spray(leaves, twig, size, rng, o):
    """A branch: a stem from the lower edge that forks, with leaves along every shoot, oldest at the back."""
    c = Card(size, size); shoots = []
    def shoot(x, y, ang, length, depth):
        pts, n = [(x, y, ang)], 14
        bend = rng.uniform(-.035, .035)
        for i in range(n):
            ang += bend + rng.normal(0, .03); x += np.cos(ang) * length / n; y -= np.sin(ang) * length / n
            pts.append((x, y, ang))
        shoots.append((pts, length, depth))
        if depth < o['fork']:
            for f in o['at'][depth]:
                i = int(f * n); side = -1 if (len(shoots) % 2) else 1
                shoot(pts[i][0], pts[i][1], pts[i][2] + side * rng.uniform(.6, 1.05), length * rng.uniform(.5, .62) * (1.05 - .5 * f if depth == 0 else .8), depth + 1)
    shoot(size * .5, size - 1, np.pi / 2 + rng.uniform(-.06, .06), size * o['stem'], 0)
    wood = np.array([.075, .055, .035], np.float32)
    lay = []
    for pts, length, depth in shoots:  # the wood first
        for i in range(len(pts) - 1):
            r = size * .0075 * (1 - .75 * i / len(pts)) * (.62 ** depth)
            for q in np.linspace(0, 1, 10):
                x, y = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * q, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * q
                X0, X1, Y0, Y1 = int(max(0, x - r - 2)), int(min(size, x + r + 3)), int(max(0, y - r - 2)), int(min(size, y + r + 3))
                if X0 >= X1 or Y0 >= Y1: continue
                yy, xx = np.mgrid[Y0:Y1, X0:X1] + .5
                a = np.clip(r + .6 - np.hypot(xx - x, yy - y), 0, 1).astype(np.float32); S = (slice(Y0, Y1), slice(X0, X1))
                c.rgb[S] = c.rgb[S] * (1 - a[..., None]) + wood * a[..., None]; c.a[S] = np.maximum(c.a[S], a); c.t[S] *= 1 - a
        step = o['gap'] * size / length * len(pts); s = 1; i = len(pts) * (.14 if depth == 0 else .10)
        while i < len(pts):
            j = min(len(pts) - 1, int(i)); lay.append((pts[j], s, depth, i / len(pts))); s = -s; i += step
        lay.append((pts[-1], 0, depth, 1.))
    order = rng.permutation(len(lay))
    for q in order:
        (x, y, ang), s, depth, f = lay[q]
        p = leaves[rng.integers(len(leaves))]
        L = o['leaf'] * size * rng.uniform(.72, 1.18) * (1 - .25 * f)
        a = ang + s * rng.uniform(.55, 1.15) + rng.normal(0, .12)
        tone = rng.uniform(.72, 1.22); warm = rng.normal(0, .07)
        tilt = (rng.normal(0, .38), rng.normal(0, .38)); sq = rng.uniform(.62, 1.)
        c.shade((x, y), a, L, L * .4, .34)
        c.stamp(p, (x, y), a, L, tilt, (tone * (1 + warm), tone, tone * (1 - warm)), 1., sq, flip=bool(rng.integers(2)))
    # nothing may touch the side and upper edges: a clipped leaf shows the card
    yy, xx = np.mgrid[0:size, 0:size]
    e = np.minimum(np.minimum(xx, size - 1 - xx), yy) / (size * .012)
    c.a *= np.clip(e, 0, 1)
    return c

def grass(src, size, rng):
    """Four strips of `size` x `size`: 0 fine blades, 1 broad tuft, 2 dry stalks over a low base, 3 leafy weed."""
    c = Card(size * 4, size)
    fine, tufts, dry, dryc, weed = src
    base = size - 1
    def lay(strip, plist, n, hmin, hmax, spread, lean, tone=(1, 1, 1), through=1., sq=(.8, 1.1)):
        x0 = strip * size
        for _ in range(n):
            p = plist[rng.integers(len(plist))]; h = rng.uniform(hmin, hmax) * size
            wid = p['a'].shape[1] * h / p['a'].shape[0]
            room = max(.02, .5 - .5 * min(.9, wid / size)); x = x0 + size * (.5 + np.clip(rng.uniform(-spread, spread), -room, room))
            k = rng.uniform(.72, 1.2); w = rng.normal(0, .05)
            c.stamp(p, (x, base + size * .01), np.pi / 2 + rng.normal(0, lean), h, (rng.normal(0, .2), 0), (k * (1 + w) * tone[0], k * tone[1], k * (1 - w) * tone[2]),
                    through, rng.uniform(*sq), flip=bool(rng.integers(2)), clip=(x0 + 3, x0 + size - 3))
    lay(0, fine, 8, .55, .97, .30, .04)
    lay(0, fine, 6, .30, .60, .42, .06)
    lay(1, tufts, 10, .50, .97, .30, .10)
    lay(1, fine, 6, .30, .55, .36, .06)
    lay(2, dryc, 5, .30, .50, .34, .05)
    stalks = rng.uniform(-.38, .38, 11)
    for q in stalks:  # a thin stem with the scanned seed head on it
        h = rng.uniform(.62, .97) * size; x = 2.5 * size + q * size; lean = q * .16 + rng.normal(0, .03); k = rng.uniform(.7, 1.15)
        p = dry[rng.integers(len(dry))]; hl = rng.uniform(.26, .36) * size
        for v in np.linspace(0, h - hl * .75, int(h * 2)):
            X, Y = int(x + np.sin(lean) * v), int(base - v)
            c.rgb[Y, X:X + 3] = np.array([.30, .23, .10]) * k * (.5 + .5 * v / h); c.a[Y, X:X + 3] = 1; c.t[Y, X:X + 3] = 1
        c.stamp(p, (x + 1 + np.sin(lean) * (h - hl), base - (h - hl)), np.pi / 2 - lean, hl, tone=(k, k, k), clip=(2 * size + 3, 3 * size - 3))
    lay(3, fine, 4, .22, .40, .38, .06)
    lay(3, weed, 13, .20, .42, .30, .55, sq=(.5, .85))
    lay(3, weed, 7, .36, .62, .16, .30, sq=(.45, .7))
    return c

def shrink(c, f):
    if f == 1: return c
    w, h = int(c.w * f), int(c.h * f); o = Card(w, h); k = int(round(1 / f))
    box = lambda v: v.reshape(h, k, w, k, -1).mean((1, 3))
    A = box(c.a); o.a = A[..., 0]
    for name in ('rgb', 'n', 't'):
        v = getattr(c, name); v = v if v.ndim == 3 else v[..., None]
        r = box(v * c.a[..., None]) / np.maximum(A, 1e-4); setattr(o, name, r if name != 't' else r[..., 0])
    return o

def save(c, out, normal, preview=None):
    a = np.clip(c.a * 1.0, 0, 1)
    if normal:
        n = np.where(a[..., None] > .1, np.clip(c.n, -.85, .85), 0)
        v = srgb(np.dstack([n * .5 + .5, np.clip(c.t, 0, 1)])); al = np.ones_like(a)
    else: v, al = srgb(np.clip(bleed(c.rgb, a), 0, 1)), a
    img = Image.fromarray((np.dstack([v, al]) * 255 + .5).astype(np.uint8), 'RGBA')
    if preview: img.save(preview)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        png = os.path.join(t, 'a.png'); (img.convert('RGB') if normal else img).transpose(Image.FLIP_TOP_BOTTOM).save(png)
        subprocess.run(['basisu', '-ktx2', '-mipmap', '-max_threads', '3', '-uastc', '-uastc_level', '2', '-uastc_rdo_l', '2.0' if normal else '1.5', '-srgb', '-file', png, '-output_file', out], check=True, stdout=subprocess.DEVNULL)
    return os.path.getsize(out)

def main():
    opt = lambda k, d: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
    prev = opt('preview', None)
    if prev: os.makedirs(prev, exist_ok=True)
    big = pieces(load('island_tree_02', 'leaves_diff', 'leaves_alpha', 'leaves_nor_gl'), (0, 0, 1, 1), 9000, lambda w, h, n: h > w)
    small = pieces(load('searsia_lucida', 'Diffuse', 'Alpha', 'nor_gl'), (.02, .02, .58, .40), 9000)
    # the scan's oval leaves lie at an angle: stand them up on their stalk end
    up = []
    for p in small:
        ys, xs = np.nonzero(p['a'] > .5); cov = np.cov(np.vstack([xs, ys])); w, v = np.linalg.eigh(cov); d = v[:, 1]
        rot = np.degrees(np.arctan2(d[0], d[1]))
        r = {k: ndimage.rotate(p[k], -rot, axes=(0, 1), order=1) for k in ('rgb', 'a', 'n')}
        yy, xx = np.nonzero(r['a'] > .5); g = (slice(yy.min(), yy.max() + 1), slice(xx.min(), xx.max() + 1))
        up.append({k: r[k][g] for k in r})
    gm = load('grass_medium_01', 'Diffuse', 'Alpha'); gd = load('grass_medium_01', 'dry_diff', 'Alpha')
    gb = load('grass_bermuda_01', 'Diffuse', 'Alpha'); wp = load('weed_plant_02', 'Diffuse', 'Alpha')
    fine, dryc = [cut(gm, b) for b in CLUMPS], [cut(gd, b) for b in CLUMPS]
    tufts = pieces(gb, (0, .32, .86, .60), 6000, lambda w, h, n: h > w * .55) + pieces(gb, (0, .62, .86, 1), 1200, lambda w, h, n: h > w * .8)
    dry = [cut(gd, b, 2, .05) for b in SEED_HEADS]
    weed = [{k: np.rot90(v, -1) for k, v in cut(wp, b, 1, .06).items() if k in ('rgb', 'a', 'n')} for b in WEED_LEAVES] # tips lie to the left: stand them up
    print('cut-outs: leaves', len(big), 'ovals', len(up), 'fine', len(fine), 'tufts', len(tufts), 'dry', len(dry), 'weed', len(weed))
    for mp in opt('maps', 'namwai,school').split(','):
        T = TARGET[mp]; cards = {}
        cards['broad'] = spray(big, None, 1024, np.random.default_rng(11), {'stem': .84, 'fork': 2, 'at': [[.08, .18, .28, .38, .48, .58, .68, .80], [.35, .62]], 'gap': .044, 'leaf': .150})
        cards['shrub'] = spray(up, None, 1024, np.random.default_rng(5), {'stem': .84, 'fork': 2, 'at': [[.06, .14, .22, .30, .38, .47, .56, .66, .78], [.35, .62]], 'gap': .034, 'leaf': .100})
        cards['grass'] = grass((fine, tufts, dry or tufts, dryc, weed), 1024, np.random.default_rng(3))
        for key, c in cards.items():
            if key not in T: continue
            grade(c, T[key]); full = shrink(c, .5)
            for tier, f in TIERS.items():
                t = shrink(full, f); d = os.path.join(ROOT, 'assets', 'real' + mp, tier)
                pv = os.path.join(prev, f'{mp}_{key}.png') if prev and tier == 'full' else None
                b = save(t, os.path.join(d, f'leaves_{key}.ktx2'), False, pv)
                if key != 'grass': b += save(t, os.path.join(d, f'leaves_{key}n.ktx2'), True, pv and pv.replace('.png', 'n.png'))
                print(mp, key, tier, f'{t.w}x{t.h}', b, 'coverage', round(float((t.a > .4).mean()), 2))

if __name__ == '__main__': main()
