"""Turns the CC BY 4.0 model "Gloves for fps game" (bobeer, see CREDITS.md) into the game's first-person arm.

  python3 -I tools/handsreal/prep.py <unpacked model folder> <repo root>

The left arm is subdivided once, scaled segment by segment onto the game's hand proportions (HAND in
src/viewmodel_hand_pose.js, so every fitted grip keeps its contact points) and given new skin weights for the
skeleton of src/viewmodel_hand.js. The right arm is its mirror image, made at load time.
Writes assets/hands/arm_mesh.js (gzipped, base64) and assets/hands/arm_{color,normal,orm}.webp.
"""
import base64
import gzip
import importlib.util
import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('gltf_read', os.path.join(HERE, 'gltf_read.py'))
gltf_read = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gltf_read)

# HAND in src/viewmodel_hand_pose.js (test/hand_mesh.test.mjs checks the mesh against the live values)
FINGERS = [
    dict(k=[.0325, .086, -.002], len=[.041, .024, .021], chain=['joint5', 'joint18', 'joint19', 'joint20'],
         line=[[3.95, 37.9, 0], [4.2, 40, -.45], [4.42, 42.2, -1.2], [4.64, 44.4, -2.0], [4.85, 46.1, -2.65]]),
    dict(k=[.011, .0895, -.0005], len=[.045, .0275, .022], chain=['joint6', 'joint7', 'joint8', 'joint9'],
         line=[[1.4, 38.3, .35], [1.38, 40.5, .1], [1.38, 42.6, -.45], [1.4, 45, -1.25], [1.45, 47.2, -1.95]]),
    dict(k=[-.0103, .086, -.002], len=[.0415, .026, .0215], chain=['joint10', 'joint11', 'joint12', 'joint13'],
         line=[[-1.35, 37.9, .4], [-1.52, 40, .25], [-1.77, 42, -.05], [-2.08, 44.5, -.7], [-2.35, 46.4, -1.4]]),
    dict(k=[-.03, .0775, -.005], len=[.0325, .019, .0188], chain=['joint14', 'joint15', 'joint16', 'joint17'],
         line=[[-4.0, 36.8, .35], [-4.15, 38.8, .2], [-4.45, 41, -.2], [-4.9, 42.8, -.75], [-5.2, 44, -1.05]]),
]
THUMB = dict(p=[.031, .021, -.011], len=[.044, .03, .0255], chain=['joint21', 'joint22', 'joint23'],
             base=[4.78, 32.58, -3.17], tip=[8.68, 37.91, -6.97], start=-3.1, end=6.6, flex=[-.6, -.13, -.78])
WRIST_Y, ELBOW_Y, SHOULDER_Y = 29.2, .26, -24.75   # model units along the arm
S_ALONG, S_WIDE, S_DEEP, S_FINGER, S_ARM = .0098, .00855, .0072, .0082, .0088  # metres per model unit
PALM_LIFT = .3                                       # units toward the back: puts the palm on HAND.palm.zPalm
S_WRIST, S_CUFF, S_SLEEVE = .0066, .0058, .0055      # across the glove's wrist, the cuff and the sleeve (the model's are bulky)
GAUNTLET = 32., 1.9                                  # the glove below this y is drawn out by this factor: a wrist of its own
CUFF_BACK = 3.3, 8., 20.                             # the cuff sits this far up the forearm; the shift fades in between these y
SEAM_WEAR = 1.5, .6, 1.45                            # gain, lowest and highest shade of the wear drawn from the normal map
TAIL = (-6., 2.4)                                    # the upper arm below this y is drawn out, so its open end stays off screen
CUFF_RIM = (.893, .925, .62, .985)                  # u0, u1, v0, v1 of the cuff's edge in the maps
PALE = .33, 2.2                                      # luminance knee and slope for the glove's pale leather
HALF = dict(mcp=1.6, pip=1.35, dip=1.0, thumb=1.0, wrist=2.1, elbow=4.0)  # half-width of a joint's blend (units)
ROOT, FORE, UPPER, WRIST, ELBOW = range(5)
FIRST_FINGER, PER_DIGIT = 5, 6                       # digit bones: P, M, D, then the half-turn helpers of each
THUMB_BONE = FIRST_FINGER + 4 * PER_DIGIT


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def weld(pos):
    _, ids = np.unique(np.round(pos, 3), axis=0, return_inverse=True)
    return ids.ravel()


def vertex_normals(pos, tri, ids):
    f = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    acc = np.zeros((ids.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, ids[tri[:, k]], f)
    return unit(acc)[ids]


def subdivide(m):
    """One Phong-tessellation step: new edge points are pulled onto the smooth surface, old points stay."""
    ids, pos, tri = weld(m['pos']), m['pos'], m['tri']
    nrm, edge, new = vertex_normals(pos, tri, ids), {}, []

    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in edge:
            edge[key] = len(pos) + len(new)
            c = (pos[a] + pos[b]) / 2
            lift = sum(c - n * np.dot(c - p, n) for p, n in ((pos[a], nrm[a]), (pos[b], nrm[b]))) / 2
            new.append((c + .75 * (lift - c), (m['uv'][a] + m['uv'][b]) / 2, (m['chain'][a] + m['chain'][b]) / 2))
        return edge[key]

    out = []
    for a, b, c in tri:
        ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
        out += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
    return {'pos': np.vstack([pos, [n[0] for n in new]]), 'uv': np.vstack([m['uv'], [n[1] for n in new]]),
            'chain': np.vstack([m['chain'], [n[2] for n in new]]), 'tri': np.array(out)}


def chain_weights(m):
    """Per vertex: the source weight of each finger chain and of the thumb."""
    out = np.zeros((len(m['pos']), 5))
    for d, spec in enumerate(FINGERS + [THUMB]):
        ids = [m['names'].index(n) for n in spec['chain']]
        out[:, d] = (m['weight'] * np.isin(m['joint'], ids)).sum(1)
    return out


def at_length(line, s):
    line = np.array(line, float)
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    acc = np.concatenate([[0], np.cumsum(seg)])
    return np.array([np.interp(s * acc[-1], acc, line[:, k]) for k in range(3)])


def digit(spec, thumb=False):
    """Joint positions in the model, directions, and the frames the digit's bones are bound in."""
    share = np.concatenate([[0], np.cumsum(spec['len'])]) / sum(spec['len'])
    if thumb:
        a, d = np.array(spec['base']), unit(np.array(spec['tip']) - np.array(spec['base']))
        src = np.array([a + d * (spec['start'] + (spec['end'] - spec['start']) * s) for s in share])
    else:
        src = np.array([at_length(spec['line'], s) for s in share])
    dirs = unit(np.diff(src, axis=0))
    flex = np.array(spec['flex'] if thumb else [0, 0, -1.])
    frames, dst = [], [np.array(spec['p' if thumb else 'k'])]
    for j, d in enumerate(dirs):
        z = -unit(flex - d * np.dot(flex, d))
        frames.append(np.stack([np.cross(d, z), d, z], 1))
        dst.append(dst[-1] + d * spec['len'][j])
    return {'src': src, 'dir': dirs, 'frame': frames, 'dst': np.array(dst), 'len': spec['len']}


def bone_map(dg, j, pos):
    """Model position -> bind pose, for a point carried by phalanx j (scaled along and across it)."""
    f, span = dg['frame'][j], np.linalg.norm(dg['src'][j + 1] - dg['src'][j])
    local = (pos - dg['src'][j]) @ f * np.array([S_FINGER, dg['len'][j] / span, S_FINGER])
    return local @ f.T + dg['dst'][j]


def restyle(pos, cloth):
    """The model's cuff covers the heel of the hand: give the glove a longer wrist and pull the cuff back."""
    y = pos[:, 1]
    glove = np.where(y < GAUNTLET[0], GAUNTLET[0] - (GAUNTLET[0] - y) * GAUNTLET[1], y)
    sleeve = y - CUFF_BACK[0] * smooth(CUFF_BACK[1], CUFF_BACK[2], y)
    return np.stack([pos[:, 0], np.where(cloth > .5, sleeve, glove), pos[:, 2]], 1)


def arm_map(pos, cloth):
    y = np.where(pos[:, 1] < TAIL[0], TAIL[0] + (pos[:, 1] - TAIL[0]) * TAIL[1], pos[:, 1])
    hand = smooth(WRIST_Y + .3, WRIST_Y + 6, y)
    glove = S_WRIST + (S_WIDE - S_WRIST) * hand
    wide = np.where(cloth > .5, S_CUFF + (S_SLEEVE - S_CUFF) * smooth(WRIST_Y - 6, WRIST_Y - 14, y), glove)
    deep = wide + (S_DEEP - S_WIDE) * hand
    along = np.where(y > WRIST_Y, S_ALONG, S_ARM)
    centre = pos[:, 2] + (PALM_LIFT * hand + .7 * (1 - hand)) * smooth(WRIST_Y - 9, WRIST_Y, y)  # the wrist leaves the palm at mid-depth
    return np.stack([pos[:, 0] * wide, (y - WRIST_Y) * along, centre * deep], 1)


def cloth_mask(m):
    """1 on the cuff and sleeve, 0 on the glove, by texture island (their texels never mix)."""
    par = np.arange(len(m['pos']))

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for a, b, c in m['tri']:
        par[find(a)] = find(c)
        par[find(b)] = find(c)
    island = np.array([find(a) for a in range(len(par))])
    out = np.zeros(len(par))
    for k in np.unique(island):
        out[island == k] = float(m['pos'][island == k, 1].mean() < WRIST_Y - .9)
    return out


def joint_blend(s, half):
    """Weights before, at (half-turn helper) and after a joint at s = 0."""
    t = np.clip((s + half) / (2 * half), 0, 1)
    a, c = smooth(0, 1, 1 - 2 * t), smooth(0, 1, 2 * t - 1)
    return a, 1 - a - c, c


def diffuse(w, tri, ids, steps, hold=None):
    n = ids.max() + 1
    v = np.zeros((n, w.shape[1]))
    v[ids] = w
    t = ids[tri]
    e = np.unique(np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0)
    deg = np.bincount(e.ravel(), minlength=n)[:, None]
    for _ in range(steps):
        acc = np.zeros_like(v)
        np.add.at(acc, e[:, 0], v[e[:, 1]])
        np.add.at(acc, e[:, 1], v[e[:, 0]])
        v = v * .5 + acc / deg * .5
    return v[ids]


def membership(m, ids, fingers, thumb):
    """Share of every vertex that belongs to each finger and to the thumb (0..1)."""
    pos, chain = m['pos'], m['chain']
    centre = np.array([f['src'][0][0] for f in fingers])
    tent = np.zeros((len(pos), 4))
    for i in range(4):
        gap = np.where(pos[:, 0] > centre[i], np.abs(np.diff(centre))[max(0, i - 1)], np.abs(np.diff(centre))[min(2, i)])
        tent[:, i] = np.clip(1 - np.abs(pos[:, 0] - centre[i]) / gap, 0, 1)
    tent[pos[:, 0] > centre[0]] = [1, 0, 0, 0]
    tent[pos[:, 0] < centre[3]] = [0, 0, 0, 1]
    own = chain[:, :4].sum(1, keepdims=True)
    k = smooth(.35, .8, own) * smooth(38.6, 39.8, pos[:, 1:2])
    finger = tent * (1 - k) + chain[:, :4] / np.maximum(own, 1e-6) * k
    d = thumb['dir'][0]
    along = (pos - thumb['src'][0]) @ d
    off = np.linalg.norm(pos - thumb['src'][0] - along[:, None] * d, axis=1)
    meta = (1 - smooth(1.5, 3.3, off)) * smooth(.3, 3.2, along) * (pos[:, 1] < 38.6)
    th = np.maximum(smooth(.3, .9, chain[:, 4]), meta * (own[:, 0] < .3))[:, None]
    return finger, diffuse(np.clip(th, 0, 1), m['tri'], ids, 6)[:, 0]


def skin(m, ids, fingers, thumb):
    pos, n = m['pos'], len(m['pos'])
    w = np.zeros((n, THUMB_BONE + PER_DIGIT))
    share, th = membership(m, ids, fingers, thumb)

    def fill(first, dg, amount, half0):
        s = [(pos - dg['src'][j]) @ dg['dir'][j] for j in range(3)]
        a, h, c = joint_blend(s[0], half0)
        pa, ph, pc = joint_blend(s[1], HALF['pip'] if half0 else HALF['thumb'])
        da, dh, dc = joint_blend(s[2], HALF['dip'])
        w[:, first + 3] += amount * h
        w[:, first] += amount * c * pa
        w[:, first + 4] += amount * c * ph
        w[:, first + 1] += amount * c * pc * da
        w[:, first + 5] += amount * c * pc * dh
        w[:, first + 2] += amount * c * pc * dc
        return a * amount

    rest = np.zeros(n)
    for i, dg in enumerate(fingers):
        rest += fill(FIRST_FINGER + i * PER_DIGIT, dg, share[:, i] * (1 - th), HALF['mcp'])
    s = [(pos - thumb['src'][j]) @ thumb['dir'][j] for j in range(3)]
    pa, ph, pc = joint_blend(s[1], HALF['thumb'])
    da, dh, dc = joint_blend(s[2], HALF['dip'])
    for bone, v in ((0, pa), (4, ph), (1, pc * da), (5, pc * dh), (2, pc * dc)):
        w[:, THUMB_BONE + bone] += th * v
    fore, wrist, root = joint_blend(pos[:, 1] - WRIST_Y, HALF['wrist'])
    upper, elbow, low = joint_blend(pos[:, 1] - ELBOW_Y, HALF['elbow'])
    for bone, v in ((ROOT, root), (WRIST, wrist), (FORE, fore * low), (ELBOW, fore * elbow), (UPPER, fore * upper)):
        w[:, bone] += rest * v
    keep = np.argsort(-w, 1)[:, :4]
    top = np.take_along_axis(w, keep, 1)
    return keep, top / top.sum(1, keepdims=True)


def bind_pose(m, idx, wgt, fingers, thumb, cloth):
    base = arm_map(m['pos'], cloth)
    maps = {b: base for b in (ROOT, FORE, UPPER, WRIST, ELBOW)}
    for first, dg in [(FIRST_FINGER + i * PER_DIGIT, f) for i, f in enumerate(fingers)] + [(THUMB_BONE, thumb)]:
        seg = [bone_map(dg, j, m['pos']) for j in range(3)]
        maps.update({first + j: seg[j] for j in range(3)})
        maps.update({first + 3: (base + seg[0]) / 2, first + 4: (seg[0] + seg[1]) / 2, first + 5: (seg[1] + seg[2]) / 2})
    cube = np.stack([maps[b] for b in range(THUMB_BONE + PER_DIGIT)], 1)
    return (np.take_along_axis(cube, idx[:, :, None], 1) * wgt[:, :, None]).sum(1)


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


def glove_area(m, cloth, size):
    """Mask of the glove's texels, grown a little past its islands."""
    img = Image.new('L', (size, size))
    draw = ImageDraw.Draw(img)
    for t in m['tri'][cloth[m['tri'][:, 0]] < .5]:
        draw.polygon([tuple(m['uv'][v] * size) for v in t], fill=255)
    return np.asarray(img.filter(ImageFilter.MaxFilter(9))) > 0


def blur(a, sigma):
    h, w = a.shape
    fall = np.exp(-2 * (np.pi * sigma) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * fall, s=(h, w))


def seam_wear(normal, size):
    """Shade per texel: raised seams and panel edges rubbed light, the stitching beside them dark."""
    a = np.asarray(normal.resize((size, size), Image.LANCZOS)).astype(float) / 127.5 - 1
    curve = np.gradient(a[:, :, 0], axis=1) - np.gradient(a[:, :, 1], axis=0)  # the map's green points up
    edge, broad = blur(curve, 4), blur(curve, 11)  # finer than this is the ribbing, which the normal map shows
    return np.clip(1 + SEAM_WEAR[0] * (edge * 5 + broad * 14), SEAM_WEAR[1], SEAM_WEAR[2])


def mend_colour(img, glove, wear):
    """The source's cuff rim is smeared and its finger sides are nearly white: repaint the rim from the cloth
    beside it, and bring the pale leather of the glove down to the tone of the rest."""
    a = np.asarray(img).astype(float) / 255
    h, w = a.shape[:2]
    rim, end = int(CUFF_RIM[0] * w), int(CUFF_RIM[1] * w)
    top, low = int(CUFF_RIM[2] * h), int(CUFF_RIM[3] * h)
    n = end - rim
    shade = np.linspace(.92, .5, n)[None, :, None]  # the inside of the cuff is dark
    a[top:low, rim:end] = a[top:low, rim - n:rim][:, ::-1] * shade
    lum = a @ np.array([.2126, .7152, .0722])
    a *= np.where(glove, wear / (1 + PALE[1] * np.maximum(0, lum - PALE[0])), 1)[:, :, None]
    return Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype('uint8'))


def mend_normal(img):
    a = np.asarray(img).astype(float)
    h, w = a.shape[:2]
    box = (slice(int(CUFF_RIM[2] * h), int(CUFF_RIM[3] * h)), slice(int(CUFF_RIM[0] * w), int(CUFF_RIM[1] * w)))
    a[box] = a[box] * .3 + np.array([128., 128., 255.]) * .7
    return Image.fromarray(np.round(a).astype('uint8'))


def textures(src, out, m, cloth):
    def load(name):
        return Image.open(os.path.join(src, 'textures', name)).convert('RGB')
    mend_colour(load('hands_baseColor.png').resize((2048, 2048), Image.LANCZOS), glove_area(m, cloth, 2048), seam_wear(load('hands_normal.png'), 2048)).save(os.path.join(out, 'arm_color.webp'), quality=88, method=6)
    mend_normal(load('hands_normal.png')).save(os.path.join(out, 'arm_normal.webp'), quality=72, method=6)
    load('hands_metallicRoughness.png').resize((1024, 1024), Image.LANCZOS).save(os.path.join(out, 'arm_orm.webp'), quality=80, method=6)


def main(src, repo):
    m = gltf_read.read_arm(src)
    m['pos'] = np.stack([m['pos'][:, 2], -m['pos'][:, 1], m['pos'][:, 0] - 25.42], 1)  # thumb +X, knuckles +Y, back +Z
    m['chain'] = chain_weights(m)
    m = subdivide(m)
    cloth = cloth_mask(m)
    m['pos'] = restyle(m['pos'], cloth)
    ids = weld(m['pos'])
    fingers, thumb = [digit(f) for f in FINGERS], digit(THUMB, True)
    idx, wgt = skin(m, ids, fingers, thumb)
    pos = bind_pose(m, idx, wgt, fingers, thumb, cloth)
    nrm = vertex_normals(pos, m['tri'], ids)
    span, blob = pack(pos, nrm, m['uv'], idx, wgt, m['tri'], cloth)
    rig = {'fore': (WRIST_Y - ELBOW_Y) * S_ARM, 'upper': (ELBOW_Y - SHOULDER_Y) * S_ARM,
           'digits': [[[round(float(x), 5) for x in np.concatenate([d['dir'][j], -d['frame'][j][:, 2]])] for j in range(3)] for d in fingers + [thumb]]}
    out = os.path.join(repo, 'assets/hands')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'arm_mesh.js'), 'w', encoding='utf8') as fh:
        fh.write('// Generated by tools/handsreal/prep.py from "Gloves for fps game" by bobeer (CC BY 4.0, CREDITS.md). Do not edit.\n')
        fh.write('// rig.digits: per phalanx the bind direction and flex side; data: gzipped columns, read by src/viewmodel_arm_mesh.js.\n')
        fh.write(f'export const ARM_MESH = {{ verts: {len(pos)}, tris: {len(m["tri"])}, span: {span!r},\n  rig: {json.dumps(rig)},\n  data: \'{base64.b64encode(blob).decode()}\' }};\n')
    textures(src, out, m, cloth)
    print('verts', len(pos), 'tris', len(m['tri']), 'mesh gz', len(blob), {f: os.path.getsize(os.path.join(out, f)) for f in sorted(os.listdir(out))})


if __name__ == '__main__':
    main(os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]))
