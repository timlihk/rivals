"""Builds the game's first-person arm from the CC BY 4.0 model "Military gloves - Tan - Metahuman - Gameready"
(Karnaval / amadions, see CREDITS.md): a fitted tactical glove modelled on a real pair, in a relaxed pose.

  python3 -I tools/handsnew/prep.py <unpacked model folder> <repo root> [--debug=<folder>]

The left glove is kept at its real size and put in the hand frame of src/viewmodel_hand_pose.js (wrist at the origin,
+Y to the knuckles, +Z out of the back, thumb on +X). Its joints are found on the mesh itself (centre lines of the
digits from rings of equal distance to each fingertip), the body is subdivided once, and every vertex gets weights
for the skeleton of src/viewmodel_hand.js. The sleeve and cuff are the ones of the arm shipped before
(tools/handsnew/sleeve/, cut from it once), moved up to the glove's strap. The right arm is the mirror image, made at
load time. Writes assets/hands/arm_mesh.js and assets/hands/arm_{color,normal,orm}.webp, and prints the HAND table.
"""
import base64
import gzip
import heapq
import json
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gltf_mesh  # noqa: E402

Image.MAX_IMAGE_PIXELS = None

PARTS = {1524: 'body', 580: 'strap', 327: 'pad', 350: 'tab', 145: 'stud'}   # by vertex count of the connected piece
NAMES = ['index', 'middle', 'ring', 'little', 'thumb']
# Fingertips in the first frame (strap centre at the origin, +Y to the furthest fingertip): seeds of the distance fields
TIPS = [(.0281, .1824, -.0079), (-.0002, .1867, -.0044), (-.0284, .18, .006), (-.0519, .1587, .0101), (.054, .128, -.03)]
# Phalanx lengths looked for along each centre line (m): proximal, middle, distal; thumb: metacarpal, proximal, distal
LEN = [[.041, .024, .021], [.045, .0275, .022], [.0415, .026, .0215], [.0325, .019, .0188], [.044, .03, .0255]]
TIP_PAD = .002                                        # glove and flesh beyond the end of the last bone
TRUST = [.066, .066, .060, .050, .0575]              # a centre line is a finger's own up to this far from its tip
WRIST_FIRST = (-.005, .012, .003)                     # wrist joint in the first frame
CMC_FIRST = (.022, .034, -.004)                       # base joint of the thumb in the first frame
KNUCKLES = [[.0325, .086, -.002], [.011, .0895, -.0005], [-.0103, .086, -.002], [-.03, .0775, -.005]]  # frame fit targets
THUMB_FLEX = (-.6, -.13, -.78)                        # the way the thumb closes (hand frame, before squaring to each bone)
HALF = dict(mcp=.013, pip=.010, dip=.008, thumb=.010, wrist=.016)  # half-width of a joint's blend (m)
WRIST_AT = -.004                                      # centre of the wrist blend (y)
STRAIGHT = (-.004, .03)                               # the wrist is straightened below / untouched above these y
WRIST_SLIM = (.9, .86)                                # across / through the glove's wrist, against the model's
SOFT = .004                                           # softness of the border between two fingers on the palm (m)
THENAR = (.012, .03, .004, .03)                       # thumb metacarpal: full inside / none beyond this distance from its axis; fades in along it
ROOT, FORE, UPPER, WRIST, ELBOW = range(5)
FIRST_FINGER, PER_DIGIT = 5, 6                        # digit bones: P, M, D, then the half-turn helpers of each
THUMB_BONE = FIRST_FINGER + 4 * PER_DIGIT
BONES = THUMB_BONE + PER_DIGIT
# Sleeve of the previous arm: moved toward the hand by CUFF[0] at the cuff (nothing below CUFF[1]), widened to take the strap
CUFF = (.019, -.25, -.05)
CUFF_WIDE = (1.06, 1.16, -.17, -.06)                  # across, through; from / to these y
# Atlas: the glove's islands in the rows above ATLAS_SPLIT, the old sleeve strip (its rows from SLEEVE_FROM down) below
ATLAS, ATLAS_SPLIT, SLEEVE_FROM, ISLAND_PAD = 2048, .66, .44, 10


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def weld(pos):
    _, ids = np.unique(np.round(pos, 5), axis=0, return_inverse=True)
    return ids.ravel()


def pieces(ids, tri):
    par = np.arange(ids.max() + 1)

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for t in ids[tri]:
        par[find(t[0])] = find(t[2])
        par[find(t[1])] = find(t[2])
    return np.array([find(a) for a in range(len(par))])[ids]


def vertex_normals(pos, tri, ids):
    f = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    acc = np.zeros((ids.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, ids[tri[:, k]], f)
    return unit(acc)[ids]


def load_glove(src):
    """The left glove, metres, in the first frame; `part` names the piece every vertex belongs to."""
    m = gltf_mesh.read_mesh(src)
    keep = m['pos'][m['tri'][:, 0], 0] > 0
    tri = m['tri'][keep]
    used = np.unique(tri)
    remap = -np.ones(len(m['pos']), int)
    remap[used] = np.arange(len(used))
    pos, uv, tri = m['pos'][used] * .01, m['uv'][used], remap[tri]
    comp = pieces(weld(pos), tri)
    sizes = {c: int((comp == c).sum()) for c in np.unique(comp)}
    assert sorted(sizes.values()) == [145, 145, 145, 145, 327, 350, 580, 1524], 'not the model this script was written for'
    part = np.array([PARTS[sizes[c]] for c in comp])
    o = pos[part == 'strap'].mean(0)
    body = pos[part == 'body']
    y = unit(body[np.argmax(np.linalg.norm(body - o, axis=1))] - o)
    z = pos[part == 'pad'].mean(0) - body.mean(0)
    z = unit(z - y * z.dot(y))
    frame = np.stack([np.cross(y, z), y, z])
    return {'pos': (pos - o) @ frame.T, 'uv': uv, 'tri': tri, 'part': part, 'comp': comp}


def surface_distance(pos, tri, src):
    """Shortest path over the mesh edges from vertex src to every vertex (welded mesh)."""
    n = len(pos)
    adj = [[] for _ in range(n)]
    for a, b in np.unique(np.sort(np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1), axis=0):
        d = float(np.linalg.norm(pos[a] - pos[b]))
        adj[a].append((b, d))
        adj[b].append((a, d))
    dist = np.full(n, np.inf)
    dist[src] = 0
    heap = [(0., src)]
    while heap:
        d, a = heapq.heappop(heap)
        if d > dist[a]:
            continue
        for b, w in adj[a]:
            if d + w < dist[b]:
                dist[b] = d + w
                heapq.heappush(heap, (d + w, b))
    return dist


def centre_lines(g):
    """Per digit: the distance of every body vertex to its tip over the surface, and the centre line from the tip
    inward (centroids of the rings of equal distance) with the ring radius."""
    body = g['part'] == 'body'
    tri = g['tri'][body[g['tri']].all(1)]
    ids = weld(g['pos'])
    used, inv = np.unique(ids[tri], return_inverse=True)
    wt = inv.reshape(-1, 3)
    first = np.zeros(ids.max() + 1, int)
    first[ids[::-1]] = np.arange(len(ids))[::-1]
    wp = g['pos'][first[used]]
    rng = np.random.default_rng(3)
    a, b, c = wp[wt[:, 0]], wp[wt[:, 1]], wp[wt[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(wt), 300000, p=area / area.sum())
    u, v = rng.random(len(pick)), rng.random(len(pick))
    flip = u + v > 1
    u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
    pts = a[pick] + (b[pick] - a[pick]) * u[:, None] + (c[pick] - a[pick]) * v[:, None]
    slot = -np.ones(ids.max() + 1, int)
    slot[used] = np.arange(len(used))
    dist, lines = np.full((len(g['pos']), 5), 1.), []
    for k, tip in enumerate(TIPS):
        d = surface_distance(wp, wt, int(np.argmin(np.linalg.norm(wp - np.array(tip), axis=1))))
        dist[body, k] = d[slot[ids[body]]]
        dp = d[wt[pick, 0]] * (1 - u - v) + d[wt[pick, 1]] * u + d[wt[pick, 2]] * v
        line, rad = [wp[np.argmin(d)]], [0.]
        for lo in np.arange(.004, .08, .002):
            ring = pts[(dp >= lo) & (dp < lo + .004)]
            if len(ring) < 50:
                continue
            line.append(ring.mean(0))
            rad.append(float(np.linalg.norm(ring - line[-1], axis=1).mean()))
        lines.append({'line': np.array(line), 'rad': np.array(rad)})
    return dist, lines


def along(line, s):
    acc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    return np.array([np.interp(s, acc, line[:, k]) for k in range(3)])


def find_joints(lines):
    """Joint positions of every digit in the first frame: [base, second, third, end of the last bone], and radii."""
    out = []
    for k, ln in enumerate(lines):
        line, want = ln['line'], LEN[k]
        acc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        end, third = along(line, TIP_PAD), along(line, TIP_PAD + want[2])
        second = along(line, TIP_PAD + want[2] + want[1])
        if k == 4:
            base = second + want[0] * unit(np.array(CMC_FIRST) - second)
        else:
            full, got = TIP_PAD + sum(want), TRUST[k]
            d = along(line, got) - along(line, got - .015)
            d[2] *= .5                                         # the line dives into the palm there; the bone does not
            base = along(line, got) + unit(d) * (full - got)
        rad = [float(np.interp(s, acc, ln['rad'])) for s in (TIP_PAD + want[2] + want[1], TIP_PAD + want[2] * .5)]
        out.append({'pts': np.array([base, second, third, end]), 'rad': rad})
    return out


def kabsch(src, dst):
    a, b = src - src.mean(0), dst - dst.mean(0)
    u, _, vt = np.linalg.svd(a.T @ b)
    d = np.sign(np.linalg.det(vt.T @ u.T))
    r = vt.T @ np.diag([1, 1, d]) @ u.T
    return r, dst.mean(0) - src.mean(0) @ r.T


def turn_about(points, axis, angle):
    """Rodrigues, one angle per point, about a unit axis through the origin."""
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    return points * c + np.cross(axis, points) * s + axis * (points @ axis)[:, None] * (1 - c)


def straighten(pos, strap):
    """The model's wrist is bent back a little: turn what lies below it so the forearm runs along -Y."""
    c = strap.mean(0)
    _, _, vt = np.linalg.svd(strap - c)
    axis = vt[2] if vt[2][1] < 0 else -vt[2]                   # the band's own axis, pointing up the arm
    k = np.cross(axis, [0, -1., 0])
    angle = np.arcsin(min(1., np.linalg.norm(k)))
    w = 1 - smooth(STRAIGHT[0], STRAIGHT[1], pos[:, 1])
    out = turn_about(pos, unit(k), angle * w)
    low = 1 - smooth(-.002, .02, out[:, 1])                     # a wrist of human width inside the cuff
    rows = out[:, 1] < -.004
    cx, cz = out[rows, 0].mean(), out[rows, 2].mean()
    out[:, 0] = cx + (out[:, 0] - cx) * (1 + (WRIST_SLIM[0] - 1) * low)
    out[:, 2] = cz + (out[:, 2] - cz) * (1 + (WRIST_SLIM[1] - 1) * low)
    return out, float(np.degrees(angle))


def subdivide(m, rows):
    """One Phong-tessellation step of the triangles in `rows`: new edge points are pulled onto the smooth surface."""
    ids, pos, tri = weld(m['pos']), m['pos'], m['tri']
    nrm, edge, new = vertex_normals(pos, tri, ids), {}, []

    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in edge:
            edge[key] = len(pos) + len(new)
            c = (pos[a] + pos[b]) / 2
            lift = sum(c - n * np.dot(c - p, n) for p, n in ((pos[a], nrm[a]), (pos[b], nrm[b]))) / 2
            new.append((c + .75 * (lift - c), (m['uv'][a] + m['uv'][b]) / 2, (m['dist'][a] + m['dist'][b]) / 2, a))
        return edge[key]

    out = [t for t, r in zip(tri.tolist(), rows) if not r]
    for a, b, c in tri[rows]:
        ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
        out += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
    src = np.array([n[3] for n in new])
    return {'pos': np.vstack([pos, [n[0] for n in new]]), 'uv': np.vstack([m['uv'], [n[1] for n in new]]),
            'dist': np.vstack([m['dist'], [n[2] for n in new]]), 'tri': np.array(out),
            'part': np.concatenate([m['part'], m['part'][src]]), 'comp': np.concatenate([m['comp'], m['comp'][src]])}


def joint_blend(s, half):
    """Weights before, at (half-turn helper) and after a joint at s = 0."""
    t = np.clip((s + half) / (2 * half), 0, 1)
    a, c = smooth(0, 1, 1 - 2 * t), smooth(0, 1, 2 * t - 1)
    return a, 1 - a - c, c


def diffuse(w, tri, ids, steps):
    n = ids.max() + 1
    v = np.zeros((n, w.shape[1]))
    v[ids] = w
    t = ids[tri]
    e = np.unique(np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0)
    deg = np.maximum(1, np.bincount(e.ravel(), minlength=n))[:, None]
    for _ in range(steps):
        acc = np.zeros_like(v)
        np.add.at(acc, e[:, 0], v[e[:, 1]])
        np.add.at(acc, e[:, 1], v[e[:, 0]])
        v = v * .5 + acc / deg * .5
    return v[ids]


def digit_frames(joints):
    """Per digit: joint points, unit directions and flex sides of the three bones (hand frame)."""
    out = []
    for k, j in enumerate(joints):
        pts = j['pts']
        dirs = unit(np.diff(pts, axis=0))
        curl = np.array(THUMB_FLEX) if k == 4 else unit(dirs[2] - dirs[0])   # a relaxed finger curls toward its own palm side
        flex = np.array([unit(curl - d * np.dot(curl, d)) for d in dirs])
        out.append({'pts': pts, 'dir': dirs, 'flex': flex, 'len': np.linalg.norm(np.diff(pts, axis=0), axis=1), 'rad': j['rad']})
    return out


def skin_glove(m, ids, digits):
    """Bone weights of the glove's vertices (all BONES columns)."""
    pos, n, part = m['pos'], len(m['pos']), m['part']
    w = np.zeros((n, BONES))
    reach = np.array([TIP_PAD + sum(LEN[k]) for k in range(4)] + [TIP_PAD + LEN[4][1] + LEN[4][2]])
    over = m['dist'] - reach                                    # < 0 inside a digit, grows over the palm
    soft = np.exp(-(over - over.min(1, keepdims=True)) / SOFT)
    soft[:, 4] *= 1 - smooth(0, .012, over[:, 4])               # the thumb's own tube only; its base follows below
    th = soft[:, 4] / soft.sum(1)
    share = soft[:, :4] / soft[:, :4].sum(1, keepdims=True)
    t = digits[4]
    run = (pos - t['pts'][0]) @ t['dir'][0]
    off = np.linalg.norm(pos - t['pts'][0] - run[:, None] * t['dir'][0], axis=1)
    meta = (1 - smooth(THENAR[0], THENAR[1], off)) * smooth(THENAR[2], THENAR[3], run) * (run < t['len'][0] + .01)
    th = np.clip(diffuse(np.maximum(th, meta)[:, None], m['tri'], ids, 4)[:, 0], 0, 1)
    th[part != 'body'] = 0

    def fill(first, dg, amount, half0):
        s = [(pos - dg['pts'][j]) @ dg['dir'][j] for j in range(3)]
        a, h, c = joint_blend(s[0], half0)
        pa, ph, pc = joint_blend(s[1], HALF['pip'])
        da, dh, dc = joint_blend(s[2], HALF['dip'])
        w[:, first + 3] += amount * h
        w[:, first] += amount * c * pa
        w[:, first + 4] += amount * c * ph
        w[:, first + 1] += amount * c * pc * da
        w[:, first + 5] += amount * c * pc * dh
        w[:, first + 2] += amount * c * pc * dc
        return a * amount

    rest = np.zeros(n)
    for i in range(4):
        rest += fill(FIRST_FINGER + i * PER_DIGIT, digits[i], share[:, i] * (1 - th), HALF['mcp'])
    s = [(pos - t['pts'][j]) @ t['dir'][j] for j in range(3)]
    pa, ph, pc = joint_blend(s[1], HALF['thumb'])
    da, dh, dc = joint_blend(s[2], HALF['dip'])
    for bone, v in ((0, pa), (4, ph), (1, pc * da), (5, pc * dh), (2, pc * dc)):
        w[:, THUMB_BONE + bone] += th * v
    fore, wrist, root = joint_blend(pos[:, 1] - WRIST_AT, HALF['wrist'])
    for bone, v in ((ROOT, root), (WRIST, wrist), (FORE, fore)):
        w[:, bone] += rest * v
    # the knuckle guard is moulded rubber: it bends with the skin under it; each stud is hard and moves as one piece
    skin_rows = np.flatnonzero(part == 'body')

    def under(points):
        d = np.linalg.norm(pos[skin_rows][None] - points[:, None], axis=2)
        return skin_rows[np.argmin(d, 1)]
    rows = np.flatnonzero(part == 'pad')
    w[rows] = w[under(pos[rows])]
    for c in np.unique(m['comp'][part == 'stud']):
        rows = m['comp'] == c
        w[rows] = w[under(pos[rows].mean(0)[None])[0]]
    return w


def top4(w):
    keep = np.argsort(-w, 1)[:, :4]
    top = np.take_along_axis(w, keep, 1)
    return keep, top / top.sum(1, keepdims=True)


def uv_islands(m):
    """Islands of the texture layout: vertices joined by triangles (seams are split vertices)."""
    par = np.arange(len(m['pos']))

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for a, b, c in m['tri']:
        par[find(a)] = find(c)
        par[find(b)] = find(c)
    return np.array([find(a) for a in range(len(par))])


def pack_islands(uv, island):
    """Shelf packing of the islands into the atlas rows above ATLAS_SPLIT. Returns the new uv and the copy list
    [(source box in uv), (target box in uv)], at the largest scale that fits."""
    keys = np.unique(island)
    boxes = {k: (uv[island == k].min(0), uv[island == k].max(0)) for k in keys}
    pad = ISLAND_PAD / ATLAS
    order = sorted(keys, key=lambda k: -(boxes[k][1][1] - boxes[k][0][1]))

    def place(scale):
        x = y = row = 0.
        at = {}
        for k in order:
            w, h = (boxes[k][1] - boxes[k][0]) * scale + 2 * pad
            if x + w > 1:
                x, y, row = 0., y + row, 0.
            if w > 1 or y + h > ATLAS_SPLIT:
                return None
            at[k] = (x, y)
            x, row = x + w, max(row, h)
        return at
    lo, hi = .1, 4.
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if place(mid) else (lo, mid)
    at, out, copies = place(lo), uv.copy(), []
    for k in keys:
        rows = island == k
        out[rows] = (uv[rows] - boxes[k][0]) * lo + np.array(at[k]) + pad
        size = (boxes[k][1] - boxes[k][0]) * lo
        copies.append((boxes[k][0] - pad / lo, boxes[k][1] + pad / lo, np.array(at[k]), np.array(at[k]) + size + 2 * pad))
    return out, copies, lo


def bake(src_img, strip, copies, size, fill):
    """One atlas picture: the glove's islands copied to their new places, the sleeve strip below."""
    out = Image.new('RGB', (size, size), fill)
    w, h = src_img.size
    for a, b, c, d in copies:
        box = (max(0, a[0] * w), max(0, a[1] * h), min(w, b[0] * w), min(h, b[1] * h))   # an island on the edge has no margin there
        x0, y0, x1, y1 = (int(round(v * size)) for v in (c[0], c[1], d[0], d[1]))
        if x1 > x0 and y1 > y0:
            out.paste(src_img.resize((x1 - x0, y1 - y0), Image.LANCZOS, box=box), (x0, y0))
    top = int(round(ATLAS_SPLIT * size))
    out.paste(strip.resize((size, size - top), Image.LANCZOS), (0, top))
    return out


def textures(src, out, copies):
    def load(name):
        return Image.open(os.path.join(src, 'textures', name)).convert('RGB')

    def strip(name):
        return Image.open(os.path.join(HERE, 'sleeve', name)).convert('RGB')
    colour = load('Glove_Fabric_baseColor.jpeg')
    mean = tuple(int(v) for v in np.asarray(colour.resize((8, 8))).reshape(-1, 3).mean(0))
    bake(colour, strip('sleeve_color.webp'), copies, ATLAS, mean).save(os.path.join(out, 'arm_color.webp'), quality=88, method=6)
    bake(load('Glove_Fabric_normal.png'), strip('sleeve_normal.webp'), copies, ATLAS, (128, 128, 255)).save(os.path.join(out, 'arm_normal.webp'), quality=78, method=6)
    # occlusion (none in the model: white), roughness, metal (the game draws the glove as a non-metal)
    rough = np.asarray(load('Glove_Fabric_metallicRoughness.png').resize((2048, 2048), Image.LANCZOS))
    orm = Image.fromarray(np.stack([np.full(rough.shape[:2], 255, np.uint8), rough[:, :, 1], np.zeros(rough.shape[:2], np.uint8)], 2))
    bake(orm, strip('sleeve_orm.webp'), copies, ATLAS // 2, (255, 200, 0)).save(os.path.join(out, 'arm_orm.webp'), quality=82, method=6)


def sleeve(scale_centre):
    """The cuff and sleeve of the previous arm, moved up to the glove's strap and widened round it."""
    s = np.load(os.path.join(HERE, 'sleeve', 'sleeve_mesh.npz'))
    pos = s['pos'].astype(float)
    y = pos[:, 1]
    wide = smooth(CUFF_WIDE[2], CUFF_WIDE[3], y)
    pos[:, 0] = scale_centre[0] * wide + (pos[:, 0]) * (1 + (CUFF_WIDE[0] - 1) * wide)
    pos[:, 2] = scale_centre[1] * wide + (pos[:, 2]) * (1 + (CUFF_WIDE[1] - 1) * wide)
    pos[:, 1] = y + CUFF[0] * smooth(CUFF[1], CUFF[2], y)
    uv = s['uv'].astype(float)
    uv[:, 1] = ATLAS_SPLIT + (uv[:, 1] - SLEEVE_FROM) * (1 - ATLAS_SPLIT) / (1 - SLEEVE_FROM)
    w = np.zeros((len(pos), BONES))
    np.put_along_axis(w, s['bone'].astype(int), s['weight'] / 255., 1)
    return {'pos': pos, 'uv': uv, 'tri': s['tri'].astype(int), 'w': w, 'fore': float(s['fore']), 'upper': float(s['upper'])}


def pack(pos, nrm, uv, idx, wgt, tri, cloth):
    span = float(np.abs(pos).max())
    q8 = np.floor(wgt * 255 + .5).astype(int)
    q8[:, 0] += 255 - q8.sum(1)
    parts = [np.round(pos / span * 32767).astype('<i2'), np.round(nrm * 32767).astype('<i2'),
             np.round(np.clip(uv, 0, 1) * 65535).astype('<u2'), tri.astype('<u2'),
             idx.astype('u1'), q8.astype('u1'), np.round(cloth * 255).astype('u1')]
    # column by column: neighbouring values of one coordinate compress better than interleaved ones
    raw = b''.join(np.ascontiguousarray(p.T if p.ndim > 1 else p).tobytes() for p in parts)
    return span, gzip.compress(raw, 9, mtime=0)


def build(src):
    g = load_glove(src)
    g['dist'], lines = centre_lines(g)
    joints = find_joints(lines)
    # the hand frame: the wrist joint on the origin and the knuckles where the grips expect them
    first = np.array([WRIST_FIRST] + [j['pts'][0] for j in joints[:4]])
    turn, shift = kabsch(first, np.array([[0, 0, 0.]] + KNUCKLES))

    def to_hand(p):
        return p @ turn.T + shift
    g['pos'] = to_hand(g['pos'])
    for j in joints:
        j['pts'] = to_hand(j['pts'])
    g['pos'], bend = straighten(g['pos'], g['pos'][g['part'] == 'strap'])
    m = subdivide(g, (g['part'] == 'body')[g['tri']].all(1))
    digits = digit_frames(joints)
    ids = weld(m['pos'])
    w = skin_glove(m, ids, digits)
    island = uv_islands(m)
    uv, copies, scale = pack_islands(m['uv'], island)
    low = m['pos'][m['pos'][:, 1] < -.012]
    sl = sleeve(((low[:, 0].min() + low[:, 0].max()) / 2, (low[:, 2].min() + low[:, 2].max()) / 2))
    n = len(m['pos'])
    arm = {'pos': np.vstack([m['pos'], sl['pos']]), 'uv': np.vstack([uv, sl['uv']]), 'tri': np.vstack([m['tri'], sl['tri'] + n]),
           'w': np.vstack([w, sl['w']]), 'cloth': np.concatenate([np.zeros(n), np.ones(len(sl['pos']))]),
           'part': np.concatenate([m['part'], np.full(len(sl['pos']), 'sleeve')])}
    hand = {'k': [d['pts'][0].round(4).tolist() for d in digits[:4]], 'len': [d['len'].round(4).tolist() for d in digits],
            'r': [[round(v, 4) for v in d['rad']] for d in digits], 'thumb': digits[4]['pts'][0].round(4).tolist(),
            'thumbDir': digits[4]['dir'][0].round(3).tolist()}
    rig = {'fore': sl['fore'], 'upper': sl['upper'], 'hand': hand,
           'digits': [[[round(float(x), 5) for x in np.concatenate([d['dir'][j], d['flex'][j]])] for j in range(3)] for d in digits]}
    info = {'bend': bend, 'atlas scale': scale, 'glove verts': n, 'wrist box': [low.min(0).round(3).tolist(), low.max(0).round(3).tolist()]}
    return arm, rig, digits, copies, info


def main(src, repo):
    arm, rig, digits, copies, info = build(src)
    idx, wgt = top4(arm['w'])
    nrm = vertex_normals(arm['pos'], arm['tri'], weld(arm['pos']))
    span, blob = pack(arm['pos'], nrm, arm['uv'], idx, wgt, arm['tri'], arm['cloth'])
    out = os.path.join(repo, 'assets/hands')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'arm_mesh.js'), 'w', encoding='utf8') as fh:
        fh.write('// Generated by tools/handsnew/prep.py from "Military gloves - Tan - Metahuman - Gameready" by Karnaval (amadions) and the sleeve of\n')
        fh.write('// "Gloves for fps game" by bobeer (both CC BY 4.0, CREDITS.md). Do not edit.\n')
        fh.write('// rig.digits: per phalanx the bind direction and flex side; rig.hand: the joints the mesh was skinned on (HAND in\n')
        fh.write('// src/viewmodel_hand_pose.js must agree); data: gzipped columns, read by src/viewmodel_arm_mesh.js.\n')
        fh.write(f'export const ARM_MESH = {{ verts: {len(arm["pos"])}, tris: {len(arm["tri"])}, span: {span!r},\n  rig: {json.dumps(rig)},\n  data: \'{base64.b64encode(blob).decode()}\' }};\n')
    textures(src, out, copies)
    print(json.dumps(info))
    print(json.dumps(rig['hand']))
    print('verts', len(arm['pos']), 'tris', len(arm['tri']), 'mesh gz', len(blob), {f: os.path.getsize(os.path.join(out, f)) for f in sorted(os.listdir(out))})


if __name__ == '__main__':
    main(os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]))
