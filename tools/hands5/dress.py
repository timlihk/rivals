"""Dresses the first-person arm (assets/hands/arm_mesh.js and its three maps) below the glove: a bare wrist, a
shirt cuff with its adjusting tab, and a sleeve with folds, seams and an elbow patch, in place of the sleeve tube that
tools/handsnew/prep.py puts there. The glove (vertices with cloth = 0, atlas rows above SPLIT) is kept as it is.

    python3 tools/hands5/dress.py [repo]      (numpy and Pillow; run after prep.py, it can be run again)

Everything here is made by this script (no third-party picture or model): the folds are one height field h(angle,
length), used both to move the sleeve's vertices and, with the small creases and stitching added, for the normal map.
Vertex attribute `cloth`: 0 glove, 1 cloth, 0.5 skin (src/viewmodel_glove.js).
Hand frame: wrist at the origin, +Y to the knuckles, +Z out of the back of the hand, thumb on +X (left arm).
"""
import base64, gzip, os, re, sys
import numpy as np
from PIL import Image

ATLAS, SPLIT = 2048, .66                    # the maps' size, and the row share where the glove's islands end
ELBOW = .254672                             # forearm length of the rig (m)
GLOVE_END, CUFF, CUFF_W = -.029, -.046, .026  # y where the glove's strap ends, where the cuff starts, its width
FORE_END, ARM_END = -.344, -.95             # the sleeve's well-resolved part ends / the sleeve ends
SKIN_TOP, SKIN_END = -.010, -.098           # the bare wrist, from inside the glove to inside the sleeve
SEAM = 1.42 * np.pi                         # angle of the sleeve's seam (palm side, toward the little finger) = v 0
TAU = 2 * np.pi
# blocks of the atlas below SPLIT: [u0, u1] and the y range each covers
BLOCK = {'fore': (.004, .700, CUFF, FORE_END), 'upper': (.704, .868, FORE_END, ARM_END), 'skin': (.874, .996, SKIN_TOP, SKIN_END)}
SKIN_V = (SPLIT + .004, .832)               # the wrist's rows; the sleeve blocks use SPLIT + .004 .. .998
V0, V1 = SPLIT + .004, .998
RINGS = 32                                  # faces round the sleeve: with the rings 8 mm apart the arm stays near the old one's triangle count
rng = np.random.default_rng(5)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ridge(c, p):
    """A fold's profile from a cosine: narrow crest, broad trough."""
    return ((c + 1) / 2) ** p


# ---- shape -----------------------------------------------------------------------------------------------
def centre(y):
    """Middle line of the arm (x, z): from the wrist toward the little-finger side at the elbow, as the old sleeve ran."""
    t = smooth(-.03, -ELBOW, y)
    return .003 - .016 * t, -.002 + .009 * t


def skin_axes(y):
    """Half-axes (across, through) of the bare forearm."""
    t = smooth(-.02, -.12, y)
    return .0268 + .0045 * t, .0192 + .0062 * t


def sleeve_axes(y):
    """Half-axes of the sleeve at rest: close at the cuff, full over the forearm, loose at the elbow."""
    s = CUFF - y
    a = .0325 + .0095 * smooth(.02, .06, s) + .0065 * smooth(.05, .2, s) + .003 * smooth(.2, .32, s)
    b = .0262 + .0100 * smooth(.02, .06, s) + .0085 * smooth(.05, .2, s) + .003 * smooth(.2, .32, s)
    return a, b


def folds(th, y, fine=True):
    """Height (m) of the sleeve's folds at angle th, length y: shared by the vertices and the normal map. fine: with
    the folds too narrow for the mesh (the normal map alone carries those)."""
    s = CUFF - y
    warp = .5 * np.sin(2 * th + 31 * y + 1.3) + .35 * np.sin(3 * th - 47 * y + .4) + .3 * np.sin(th + 83 * y + 2.2)
    body = smooth(CUFF_W + .004, CUFF_W + .05, s)
    # long folds winding down the forearm, deeper where the cloth is loose
    h = .0058 * body * ridge(np.cos(th * 1 + 52 * y + 1.6 * warp + .7), 2.2)
    h += .0036 * body * ridge(np.cos(th * 2 - 71 * y + 1.2 * warp + 2.9), 2.6)
    h += .0021 * body * ridge(np.cos(th * 3 + 118 * y + 1.9 * warp + 4.4), 2.0)
    # the cloth gathered behind the cuff: pleats along the arm that die out
    gather = smooth(CUFF_W, CUFF_W + .008, s) * np.exp(-np.maximum(0, s - CUFF_W) / .032)
    h += .0042 * gather * ridge(np.cos(th * 9 + 1.4 * warp + 16 * y), 1.7)
    if fine:
        h += .0016 * gather * ridge(np.cos(th * 15 - 2.3 * warp + .8), 1.5)
    # pushed-up rings where the elbow bends, strongest on the inside of the bend (thumb side, palm side)
    bend = np.exp(-((y + ELBOW + .012) / .05) ** 2) * (.55 + .45 * np.cos(th - 1.75 * np.pi))
    h += .0075 * bend * ridge(np.cos(285 * y + 1.5 * np.sin(th + 2 * warp) + .8 * warp), 2.4)
    if fine:
        h += .003 * bend * ridge(np.cos(470 * y - 2 * th + 2.1 * warp), 2.0)
    # the upper arm: a few broad folds
    h += .0022 * smooth(.3, .4, s) * ridge(np.cos(th * 2 + 34 * y + warp), 2.0)
    return h


def patch_mask(th, y):
    """The elbow patch: 1 inside (rounded rectangle over the point of the elbow, little-finger side), and distance (m) to its edge."""
    arc = (np.mod(th - 1.02 * np.pi + np.pi, TAU) - np.pi) * .05
    dx, dy = np.abs(arc) - .046, np.abs(y + ELBOW + .006) - .07
    r = .014
    d = np.hypot(np.maximum(dx + r, 0), np.maximum(dy + r, 0)) + np.minimum(np.maximum(dx, dy) + r, 0) - r
    return (d < 0).astype(float), d


def tab_mask(th, y):
    """The cuff's adjusting tab: a strap over the back of the wrist; returns (strap, loop patch it closes on)."""
    s = CUFF - y
    arc = np.mod(th - .1 * np.pi, TAU)
    along = (s > .004) & (s < .020)
    return (along & (arc > .25) & (arc < 1.85)).astype(float), (along & (arc >= 1.85) & (arc < 2.75)).astype(float)


def sleeve_relief(th, y):
    """Everything that stands off the folded cloth: hems, the tab, the patch (m)."""
    s = CUFF - y
    h = .0022 * (smooth(0, .0015, s) - smooth(CUFF_W - .0015, CUFF_W + .0005, s))          # the cuff band, doubled cloth
    strap, loop = tab_mask(th, y)
    h += .0014 * strap + .0004 * loop
    inside, _ = patch_mask(th, y)
    return h + .0009 * inside


def ring(th, y, a, b, h=0.):
    cx, cz = centre(y)
    # push along the ellipse's normal
    nx, nz = np.cos(th) / a, np.sin(th) / b
    l = np.hypot(nx, nz)
    return np.stack([cx + a * np.cos(th) + h * nx / l, np.broadcast_to(y, th.shape) + 0., cz + b * np.sin(th) + h * nz / l], -1)


def weights(y, bones):
    """Skin weights of an arm point by its length: forearm, the elbow's half-turn helper, upper arm."""
    w = np.zeros((len(y), bones))
    t = smooth(-ELBOW + .055, -ELBOW - .055, y)
    mid = 1 - np.abs(2 * t - 1)
    helper = .9 * mid
    w[:, 4] = helper
    w[:, 1] = (1 - t) * (1 - helper)
    w[:, 2] = t * (1 - helper)
    return w


def tube(ys, n, pos_at, block, vrange, th0=SEAM):
    """A tube of rings at lengths ys, n faces round, unwrapped into its block. Returns pos, uv, tri, y of every vertex."""
    u0, u1, ya, yb = block
    th = th0 + TAU * np.arange(n + 1) / n
    pos = np.concatenate([pos_at(th, y) for y in ys])
    uu = u0 + (u1 - u0) * (np.repeat(ys, n + 1) - ya) / (yb - ya)
    vv = vrange[0] + (vrange[1] - vrange[0]) * np.tile(np.arange(n + 1) / n, len(ys))
    i = np.arange(len(ys) - 1)[:, None] * (n + 1) + np.arange(n)[None, :]
    i = i.ravel()
    tri = np.concatenate([np.stack([i, i + 1, i + n + 1], 1), np.stack([i + 1, i + n + 2, i + n + 1], 1)])
    return pos, np.stack([uu, vv], 1), tri, np.repeat(ys, n + 1)


def build_parts(bones):
    def sleeve_at(th, y):
        a, b = sleeve_axes(y)
        return ring(th, y, a, b, folds(th, y, False) + sleeve_relief(th, y))

    def lip_at(k):   # the cuff's edge, turned in to the skin so the sleeve is not seen to be hollow
        def at(th, y):
            a, b = sleeve_axes(CUFF)
            sa, sb = skin_axes(CUFF)
            return ring(th, y, a + (sa + .0006 - a) * k, b + (sb + .0006 - b) * k, sleeve_relief(th, CUFF - .001) * (1 - k))
        return at
    ys = np.concatenate([[CUFF, CUFF - .002, CUFF - .012, CUFF - CUFF_W + .002, CUFF - CUFF_W - .002], np.arange(CUFF - CUFF_W - .009, FORE_END + .003, -.008), [FORE_END]])
    fore = tube(ys, RINGS, sleeve_at, BLOCK['fore'], (V0, V1))
    upper = tube(np.linspace(FORE_END, ARM_END, 10), RINGS, sleeve_at, BLOCK['upper'], (V0, V1))
    # the lip uses the first texels of the forearm block
    u0, u1, ya, yb = BLOCK['fore']
    lp, luv, lt, ly = [], [], [], []
    th = SEAM + TAU * np.arange(RINGS + 1) / RINGS
    for j, (k, y) in enumerate([(0, CUFF), (.55, CUFF + .0012), (1, CUFF - .0035)]):
        lp.append(lip_at(k)(th, y)); ly.append(np.full(RINGS + 1, CUFF))
        luv.append(np.stack([np.full(RINGS + 1, u0 + .0006 * j), V0 + (V1 - V0) * np.arange(RINGS + 1) / RINGS], 1))
    i = (np.arange(2)[:, None] * (RINGS + 1) + np.arange(RINGS)[None, :]).ravel()
    n = RINGS
    lip = (np.concatenate(lp), np.concatenate(luv), np.concatenate([np.stack([i, i + n + 1, i + 1], 1), np.stack([i + 1, i + n + 1, i + n + 2], 1)]), np.concatenate(ly))

    def skin_at(th, y):
        a, b = skin_axes(y)
        # the end of the ulna: the knob on the back of the wrist, little-finger side; and the two cords on the palm side
        knob = .0034 * np.exp(-(((np.mod(th - .78 * np.pi + np.pi, TAU) - np.pi) * .024) ** 2 + (y + .041) ** 2) / .0095 ** 2)
        cords = .0011 * smooth(-.03, -.045, y) * (np.exp(-((np.mod(th - 1.46 * np.pi + np.pi, TAU) - np.pi) / .13) ** 2) + .8 * np.exp(-((np.mod(th - 1.62 * np.pi + np.pi, TAU) - np.pi) / .11) ** 2))
        return ring(th, y, a, b, knob + cords)
    skin = tube(np.arange(SKIN_TOP, SKIN_END - .001, -.0063), 20, skin_at, BLOCK['skin'], SKIN_V)
    parts = []
    for (pos, uv, tri, y), cloth in ((fore, 1.), (upper, 1.), (lip, 1.), (skin, .5)):
        w = weights(y, bones)
        parts.append({'pos': pos, 'uv': uv, 'tri': tri, 'w': w, 'cloth': np.full(len(pos), cloth)})
    return parts


def vertex_normals(pos, tri):
    """Smooth normals; vertices at the same place (the unwrap's seam) share one."""
    key = np.round(pos / 2e-5).astype(np.int64)
    _, ids = np.unique(key, axis=0, return_inverse=True)
    ids = ids.ravel()
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    acc = np.zeros((ids.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, ids[tri[:, k]], fn)
    n = acc[ids]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# ---- pictures --------------------------------------------------------------------------------------------
def noise(shape, wave, px, stretch=1.):
    """Smooth noise, periodic on the grid, about one feature per `wave` m (px: texels per m along rows / columns)."""
    fy = np.fft.fftfreq(shape[0])[:, None] * px[0] * wave * stretch
    fx = np.fft.fftfreq(shape[1])[None, :] * px[1] * wave
    f = np.hypot(fy, fx)
    spec = np.exp(-((f - 1) / .45) ** 2) + .25 * np.exp(-((f - 2.2) / .9) ** 2)
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal(shape)) * spec).real
    return n / n.std()


def camo(shape, px):
    """A woodland / arid disruptive pattern in six colours (sRGB 0..1), blobs lying across the arm."""
    def lay(img, colour, field, level, soft):
        k = smooth(level - soft, level + soft, field)[..., None]
        return img * (1 - k) + np.array(colour) / 255. * k
    n = lambda wave, st=1.6: noise(shape, wave, px, st)
    img = np.broadcast_to(np.array([150, 134, 100]) / 255., shape + (3,)).copy()
    img = lay(img, (124, 108, 80), n(.11), .1, .7)
    img = lay(img, (166, 154, 120), n(.05), .55, .3)
    green = n(.06)
    img = lay(img, (94, 104, 70), green, .5, .2)
    img = lay(img, (108, 120, 82), green + .5 * n(.04), 1.3, .12)
    img = lay(img, (76, 68, 54), n(.034) + .35 * n(.014), 1.3, .04)
    img = lay(img, (188, 180, 150), n(.026) + .3 * n(.011), 1.55, .04)
    img = lay(img, (70, 62, 50), n(.012, 1.2), 2.1, .05)
    return img


def grids(block, vrange, size):
    """Texel grid of a block: rows, columns in the picture, and the angle / length of every texel."""
    u0, u1, ya, yb = block
    c0, c1 = int(round(u0 * size)), int(round(u1 * size))
    r0, r1 = int(round(vrange[0] * size)), int(round(vrange[1] * size))
    y = ya + (yb - ya) * (np.arange(c0, c1) + .5 - u0 * size) / ((u1 - u0) * size)
    th = SEAM + TAU * (np.arange(r0, r1) + .5 - vrange[0] * size) / ((vrange[1] - vrange[0]) * size)
    return (r0, r1, c0, c1), np.meshgrid(th, y, indexing='ij')


def normal_from(h, px):
    """Tangent-space normal picture of height h (m): x along the columns (u), y along the rows (v)."""
    du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * px[1]
    du[:, 0], du[:, -1] = du[:, 1], du[:, -2]
    dv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * px[0]
    n = np.stack([-du, -dv, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.clip(n * .5 + .5, 0, 1)


def blur(a, r):
    """Box blur, periodic, radius r texels (twice: near enough a Gaussian)."""
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([a.take(range(-r - 1, 0), ax), a, a.take(range(0, r), ax)], ax), ax)
            a = (c.take(range(2 * r + 1, 2 * r + 1 + a.shape[ax]), ax) - c.take(range(0, a.shape[ax]), ax)) / (2 * r + 1)
    return a


def stitches(d, gap, px_m, along):
    """A row of stitches on the line where distance d (m) is zero: thread dashes of 2.6 mm, 0.9 mm apart."""
    line = np.exp(-(d / gap) ** 2)
    return line * (np.mod(along, .0035) < .0026)


def sleeve_pictures(block, size, fine):
    box, (th, y) = grids(block, (V0, V1), size)
    r0, r1, c0, c1 = box
    shape = th.shape
    a, b = sleeve_axes(y)
    girth = TAU * np.sqrt((a * a + b * b) / 2)
    px = ((r1 - r0) / girth.mean(), (c1 - c0) / abs(block[3] - block[2]))   # texels per m round / along
    arc = (th - SEAM) * girth / TAU
    s = CUFF - y
    col = camo(shape, px)
    inside, pd = patch_mask(th, y)
    strap, loop = tab_mask(th, y)
    if fine:
        # the patch is cut from another part of the cloth
        other = np.roll(col, (shape[0] // 3, shape[1] // 2), (0, 1))
        col = np.where(inside[..., None] > 0, other, col)
    h = folds(th, y)
    relief = sleeve_relief(th, y)
    crease = .00015 * noise(shape, .008, px, .5)
    crease *= smooth(0, .01, s - CUFF_W) * .7 + .3
    # seams: the long one under the arm (felled: two rows of stitches), hems of the cuff, the patch's border, the tab's edge
    seam_d = np.minimum(arc, girth - arc)
    seam_h = .0007 * np.exp(-(seam_d / .0045) ** 4)
    thread = stitches(seam_d - .0036, .00042, px, y)
    for edge in (.002, CUFF_W - .0025):
        thread = np.maximum(thread, stitches(s - edge, .00042, px, arc))
    if fine:
        for off in (-.003, -.0065):
            thread = np.maximum(thread, stitches(pd - off, .00042, px, arc + y) * (pd < 0))
        tab_edge = np.abs(blur(strap, 1) - .5) < .3
        thread = np.maximum(thread, .8 * blur(tab_edge.astype(float), 1) * (np.mod(arc + y, .0035) < .0026) * strap)
    height = h + relief + crease + seam_h + .00022 * thread - .00012 * blur(thread, 2)
    # hooks-and-loop patch: fuzzy, darker
    fuzz = noise(shape, .0012, px)
    height += loop * .00012 * blur(fuzz, 1)
    normal = normal_from(height, px)
    # light held in the folds: darker in the troughs, a little worn and paler on the crests
    low = h - blur(h, max(2, int(.012 * px[1])))
    cavity = np.clip(1 + low / .0045, .45, 1.12)
    edge = np.clip(1 - 40 * np.abs(relief - blur(relief, 3)) / .0012 * .02, .7, 1)
    print_noise = 1 + .035 * noise(shape, .0018, px) + .03 * noise(shape, .03, px)
    col = col * (cavity * edge * print_noise)[..., None]
    col = col * (1 - .22 * loop[..., None]) * (1 - .1 * strap[..., None] * (fuzz[..., None] * .2 + .2))
    col = col * (1 - .5 * thread[..., None]) + np.array([.42, .38, .28]) * .5 * thread[..., None]
    col *= (1 - .3 * np.exp(-((s - CUFF_W - .0012) / .0014) ** 2))[..., None]
    grime = smooth(.012, 0, s) * .12 + .1 * smooth(.6, 1.4, noise(shape, .05, px)) * inside
    col *= (1 - grime)[..., None]
    ao = np.clip(.55 + .45 * (cavity - .45) / .6, 0, 1)
    rough = np.clip(.9 + .04 * fuzz * loop - .06 * (cavity > 1.02), 0, 1)
    return box, np.clip(col, 0, 1), normal, np.stack([ao, rough, np.zeros(shape)], -1)


def skin_pictures(size):
    box, (th, y) = grids(BLOCK['skin'], SKIN_V, size)
    r0, r1, c0, c1 = box
    shape = th.shape
    px = ((r1 - r0) / .152, (c1 - c0) / abs(SKIN_END - SKIN_TOP))
    back = .5 + .5 * np.sin(th)                          # 1 on the back of the wrist, 0 on the palm side
    base = np.array([176, 134, 104]) / 255.
    pale = np.array([190, 152, 124]) / 255.              # the palm side is paler and pinker
    col = base * back[..., None] + pale * (1 - back[..., None])
    blotch = noise(shape, .018, px)
    col *= 1 + .035 * blotch[..., None] * np.array([1.2, .9, .8])
    col[..., 0] *= 1 + .02 * noise(shape, .006, px)
    # veins under the palm-side skin, faint and bluish
    vein = np.exp(-((np.mod(th - 1.5 * np.pi + .22 * np.sin(55 * y) + np.pi, TAU) - np.pi) / .05) ** 2) + np.exp(-((np.mod(th - 1.72 * np.pi - .18 * np.sin(70 * y + 1) + np.pi, TAU) - np.pi) / .04) ** 2)
    col -= .05 * vein[..., None] * np.array([1.0, .45, .25])
    # hairs on the back of the forearm: short dark strokes lying toward the little finger and the elbow
    hair = np.zeros(shape)
    n = 420
    rr, cc = rng.integers(0, shape[0], n), rng.integers(0, shape[1], n)
    ln = rng.integers(6, 13, n)
    for r, c, l in zip(rr, cc, ln):
        if back[r, c] < .45 or rng.random() > back[r, c] ** 2:
            continue
        t = np.arange(l)
        bend = rng.normal(0, .12)
        hr = np.clip((r + t * (.55 + bend) + .012 * t * t).astype(int), 0, shape[0] - 1)
        hc = np.clip((c + t * .85).astype(int), 0, shape[1] - 1)
        hair[hr, hc] = np.maximum(hair[hr, hc], .75 * (1 - t / l) ** .5)
    hair = np.maximum(hair, .5 * blur(hair, 1) * 1.6)
    col = col * (1 - .42 * hair[..., None]) + np.array([.16, .11, .08]) * .42 * hair[..., None]
    # the skin's own grain: fine crossed lines, deeper creases where the wrist bends
    grain = .00004 * noise(shape, .0022, px, 2.5)
    wrist_crease = .00025 * np.exp(-((y + .024) / .0011) ** 2) * (1 - back) + .00018 * np.exp(-((y + .029) / .0009) ** 2) * (1 - back)
    normal = normal_from(grain - wrist_crease + .00008 * hair, px)
    col *= (1 - 700 * wrist_crease)[..., None]
    # shaded where the glove and the cuff stand over it
    shade = 1 - .45 * smooth(GLOVE_END - .006, GLOVE_END + .001, y) - .5 * smooth(CUFF + .007, CUFF - .002, y)
    col *= shade[..., None]
    ao = shade
    rough = np.clip(.56 + .05 * blotch + .2 * hair, 0, 1)
    return box, np.clip(col, 0, 1), normal, np.stack([ao, rough, np.zeros(shape)], -1)


def paint(repo):
    out = os.path.join(repo, 'assets/hands')
    files = {'color': ('arm_color.webp', 88), 'normal': ('arm_normal.webp', 74), 'orm': ('arm_orm.webp', 84)}
    pics = {k: np.asarray(Image.open(os.path.join(out, f)).convert('RGB')).astype(float) / 255. for k, (f, _) in files.items()}
    top = int(round(SPLIT * ATLAS))
    fills = {'color': [.5, .44, .33], 'normal': [.5, .5, 1.], 'orm': [1., .9, 0.]}
    for k in pics:
        pics[k] = pics[k].copy()
        pics[k][int(round(SPLIT * pics[k].shape[0])):] = fills[k]
    made = [sleeve_pictures(BLOCK['fore'], ATLAS, True), sleeve_pictures(BLOCK['upper'], ATLAS, False), skin_pictures(ATLAS)]
    for box, col, nrm, orm in made:
        r0, r1, c0, c1 = box
        for k, img in (('color', col), ('normal', nrm)):
            # two texels of margin round every block, so mip levels do not bleed the fill in
            pad = np.pad(img, ((3, 3), (3, 3), (0, 0)), mode='edge')
            pics[k][r0 - 3:r1 + 3, c0 - 3:c1 + 3] = pad[:min(r1 + 3, ATLAS) - (r0 - 3), :min(c1 + 3, ATLAS) - (c0 - 3)]
        half = np.asarray(Image.fromarray((np.pad(orm, ((4, 4), (4, 4), (0, 0)), mode='edge') * 255).astype(np.uint8)).resize(((c1 - c0 + 8) // 2, (r1 - r0 + 8) // 2), Image.LANCZOS)).astype(float) / 255.
        a, b = (r0 - 4) // 2, (c0 - 4) // 2
        hh, ww = min(half.shape[0], pics['orm'].shape[0] - a), min(half.shape[1], pics['orm'].shape[1] - b)
        pics['orm'][a:a + hh, b:b + ww] = half[:hh, :ww]
    assert top > 0
    for k, (f, q) in files.items():
        Image.fromarray((pics[k] * 255 + .5).astype(np.uint8)).save(os.path.join(out, f), quality=q, method=6)
        print(f, os.path.getsize(os.path.join(out, f)))


# ---- the mesh file ---------------------------------------------------------------------------------------
def read_mesh(path):
    src = open(path, encoding='utf8').read()
    V, T = int(re.search(r'verts: (\d+)', src).group(1)), int(re.search(r'tris: (\d+)', src).group(1))
    span = float(re.search(r'span: ([\d.eE+-]+)', src).group(1))
    raw = gzip.decompress(base64.b64decode(re.search(r"data: '([^']+)'", src).group(1)))
    at = [0]

    def take(dt, n, w):
        a = np.frombuffer(raw, dt, n * w, at[0]).reshape(w, n).T
        at[0] += a.nbytes
        return a
    m = {'pos': take('<i2', V, 3) * span / 32767, 'nrm': take('<i2', V, 3) / 32767., 'uv': take('<u2', V, 2) / 65535., 'tri': take('<u2', T, 3).astype(int),
         'bone': take('u1', V, 4).astype(int), 'wgt': take('u1', V, 4).astype(int), 'cloth': take('u1', V, 1)[:, 0] / 255.}
    return src, m


def top4(w):
    idx = np.argsort(-w, 1)[:, :4]
    wt = np.take_along_axis(w, idx, 1)
    return idx, wt / wt.sum(1, keepdims=True)


def dress(repo):
    path = os.path.join(repo, 'assets/hands/arm_mesh.js')
    src, m = read_mesh(path)
    keep = m['cloth'] == 0
    old = np.cumsum(keep) - 1
    tri = m['tri'][keep[m['tri']].all(1)]
    tri = old[tri]
    pos, nrm, uv = [m['pos'][keep]], [m['nrm'][keep]], [m['uv'][keep]]
    bone, wgt, cloth, tris = [m['bone'][keep]], [m['wgt'][keep]], [m['cloth'][keep]], [tri]
    n = int(keep.sum())
    bones = int(m['bone'].max()) + 1
    for p in build_parts(max(bones, 5)):
        nn = vertex_normals(p['pos'], p['tri'])
        # faces must look outward: away from the arm's middle line
        cx, cz = centre(p['pos'][:, 1])
        out = np.stack([p['pos'][:, 0] - cx, np.zeros(len(nn)), p['pos'][:, 2] - cz], 1)
        if (np.einsum('ij,ij->i', nn, out) > 0).mean() < .5:
            p['tri'] = p['tri'][:, [0, 2, 1]]
            nn = -nn
        idx, wt = top4(p['w'])
        q8 = np.floor(wt * 255 + .5).astype(int)
        q8[:, 0] += 255 - q8.sum(1)
        pos.append(p['pos']); nrm.append(nn); uv.append(p['uv']); bone.append(idx); wgt.append(q8); cloth.append(p['cloth']); tris.append(p['tri'] + n)
        n += len(p['pos'])
    pos, nrm, uv, bone, wgt, cloth, tri = (np.concatenate(a) for a in (pos, nrm, uv, bone, wgt, cloth, tris))
    assert n < 65536
    span = float(np.abs(pos).max())
    parts = [np.round(pos / span * 32767).astype('<i2'), np.round(nrm * 32767).astype('<i2'), np.round(np.clip(uv, 0, 1) * 65535).astype('<u2'),
             tri.astype('<u2'), bone.astype('u1'), wgt.astype('u1'), np.round(cloth * 255).astype('u1')]
    raw = b''.join(np.ascontiguousarray(p.T if p.ndim > 1 else p).tobytes() for p in parts)
    data = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
    src = re.sub(r'verts: \d+', f'verts: {n}', src, count=1)
    src = re.sub(r'tris: \d+', f'tris: {len(tri)}', src, count=1)
    src = re.sub(r'span: [\d.eE+-]+', f'span: {span!r}', src, count=1)
    src = re.sub(r"data: '[^']+'", lambda _: f"data: '{data}'", src, count=1)
    note = '// Wrist, cuff and sleeve below the glove: made by tools/hands5/dress.py (cloth attribute: 0 glove, 1 cloth, 0.5 skin).\n'
    if note not in src:
        src = src.replace('export const ARM_MESH', note + 'export const ARM_MESH', 1)
    open(path, 'w', encoding='utf8').write(src)
    print('arm_mesh.js', n, 'verts', len(tri), 'tris', os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    repo = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
    if '--pictures' not in sys.argv:
        dress(repo)
    if '--mesh' not in sys.argv:
        paint(repo)
