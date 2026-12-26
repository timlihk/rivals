"""Two-tone finish for the KR-7 carbine (the CC BY "FN Scar-L Assault Rifle" model, see CREDITS.md): repaints the
base-colour and ORM textures of a copy of the model without meshopt compression. No geometry changes.

  (the input is the atlas as first prepared by tools/weapon-asset-prep.mjs, before any repaint; not included here)
  python3 tools/scarl-repaint.py scarl-orig.glb assets/weapons_real [--preview=out.png]
Always paint from that original: the tool re-tints the mustard coat it finds, so it is not meant to run twice.

What it paints, decided per texel from the point of the rifle the texel covers:
  - furniture and fittings black: pistol grip, the folding stock, top rail, lower hand-guard rail, charging handle,
    selector, trigger (the barrel, sights and magazine already are)
  - the mustard receiver and stock a flat dark earth: less yellow, less saturated, a little darker
  - edge wear on convex edges of the mesh, broken up by noise: bare alloy under the earth coat, grey under black
Needs numpy and Pillow with WebP."""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class Glb:
    def __init__(s,path):
        b=open(path,'rb').read()
        jl=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+jl])
        bl=struct.unpack('<I',b[20+jl:24+jl])[0]; s.bin=b[28+jl:28+jl+bl]
    def acc(s,i):
        a=s.j['accessors'][i]; bv=s.j['bufferViews'][a['bufferView']]
        dt=CT[a['componentType']]; n=NC[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0); stride=bv.get('byteStride',0)
        size=np.dtype(dt).itemsize*n
        if stride and stride!=size:
            raw=np.frombuffer(s.bin,dtype=np.uint8,count=stride*(a['count']-1)+size,offset=off)
            idx=(np.arange(a['count'])[:,None]*stride+np.arange(size)[None,:]).ravel()
            arr=np.frombuffer(raw[idx].tobytes(),dtype=dt).reshape(a['count'],n)
        else: arr=np.frombuffer(s.bin,dtype=dt,count=a['count']*n,offset=off).reshape(a['count'],n)
        arr=arr.astype(np.float64)
        if a.get('normalized'):
            arr=arr/{np.int8:127,np.uint8:255,np.int16:32767,np.uint16:65535}[dt]
        return arr
    def node_matrix(s,n):
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        m=np.eye(4); t=n.get('translation',[0,0,0]); sc=n.get('scale',[1,1,1]); q=n.get('rotation',[0,0,0,1])
        x,y,z,w=q; R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
        m[:3,:3]=R*np.array(sc)[None,:]; m[:3,3]=t; return m
    def parts(s):
        out={}
        for n in s.j['nodes']:
            if 'mesh' not in n: continue
            M=s.node_matrix(n); p=s.j['meshes'][n['mesh']]['primitives'][0]
            pos=s.acc(p['attributes']['POSITION']); pos=pos@M[:3,:3].T+M[:3,3]
            uv=s.acc(p['attributes']['TEXCOORD_0'])
            tt=s.j.get('materials',[{}])[p.get('material',0)]
            idx=s.acc(p['indices']).astype(np.int64).reshape(-1,3)
            out[n['name']]=(pos,uv,idx,p)
        return out
    def image_bytes(s,i):
        bv=s.j['bufferViews'][s.j['images'][i]['bufferView']]; o=bv.get('byteOffset',0)
        return s.bin[o:o+bv['byteLength']]
    def replace_image(s,i,data):
        k=s.j['images'][i]['bufferView']; bv=s.j['bufferViews'][k]; o=bv.get('byteOffset',0); old=bv['byteLength']
        pad=(-len(data))%4; oldpad_end=o+old+((-old)%4)
        # keep alignment of what follows: replace [o, o+old padded) with data padded
        s.bin=s.bin[:o]+data+b'\0'*pad+s.bin[oldpad_end:]
        delta=len(data)+pad-(oldpad_end-o)
        bv['byteLength']=len(data)
        for q in s.j['bufferViews']:
            if q is not bv and q.get('byteOffset',0)>o: q['byteOffset']=q['byteOffset']+delta
            m=q.get('extensions',{}).get('EXT_meshopt_compression')
            if m and m.get('buffer',0)==bv.get('buffer',0) and m.get('byteOffset',0)>o: m['byteOffset']=m['byteOffset']+delta
        s.j['buffers'][0]['byteLength']=len(s.bin)
    def save(s,path):
        js=json.dumps(s.j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
        bn=s.bin+b'\0'*((-len(s.bin))%4)
        s.j['buffers'][0]['byteLength']=len(bn)
        js=json.dumps(s.j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
        tot=12+8+len(js)+8+len(bn)
        open(path,'wb').write(b'glTF'+struct.pack('<II',2,tot)+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(bn))+b'BIN\0'+bn)

SIZE = 1024
EARTH = np.array([0.68, 0.61, 0.50])     # tint applied to the receiver's own luminance (sRGB multiply)
BLACK = np.array([0.150, 0.152, 0.158])  # furniture, at the texture's mean luminance
WEAR_EARTH = np.array([0.56, 0.55, 0.53])  # bare alloy
WEAR_BLACK = np.array([0.36, 0.36, 0.37])


def is_black_zone(p, part):
    """Which points of the rifle are black furniture. Frame: muzzle -Z, +Y up, bore on y = 0, trigger at z = 0, metres."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    grip = (y < -0.052) & (z > 0.012) & (z < 0.14)
    stock = z > 0.098   # everything behind the hinge: the folding stock, its cheek piece and butt pad
    top_rail = (y > 0.0462) & (z > -0.33) & (z < 0.10)
    lower_rail = (y < -0.0165) & (z < -0.128) & (z > -0.33)
    return grip | stock | top_rail | lower_rail | (part > 0)


def rasterise(parts):
    """Per texel: the 3D point it covers, which part, and whether anything covers it."""
    pos = np.zeros((SIZE, SIZE, 3)); part = np.zeros((SIZE, SIZE), np.int32); cover = np.zeros((SIZE, SIZE), bool)
    for pi, name in enumerate(['body', 'mag', 'bolt', 'trigger', 'selector']):
        if name not in parts: continue
        P, UV, IDX, _ = parts[name]
        uv = UV * SIZE
        for t in IDX:
            a, b, c = uv[t]
            x0, x1 = int(np.floor(min(a[0], b[0], c[0]))) - 1, int(np.ceil(max(a[0], b[0], c[0]))) + 1
            y0, y1 = int(np.floor(min(a[1], b[1], c[1]))) - 1, int(np.ceil(max(a[1], b[1], c[1]))) + 1
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, SIZE - 1), min(y1, SIZE - 1)
            if x1 < x0 or y1 < y0: continue
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-12: continue
            xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
            w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
            w2 = 1 - w0 - w1
            eps = -0.75 / max(1.0, np.sqrt(abs(den)))  # a texel of padding round every triangle
            m = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
            if not m.any(): continue
            pt = w0[..., None] * P[t[0]] + w1[..., None] * P[t[1]] + w2[..., None] * P[t[2]]
            yy, xx = (ys[m] - 0.5).astype(int), (xs[m] - 0.5).astype(int)
            pos[yy, xx] = pt[m]; part[yy, xx] = 0 if name == 'body' else 2 if name == 'mag' else 1; cover[yy, xx] = True
    return pos, part, cover


def convex_edges(parts):
    """UV segments of the mesh's sharp convex edges: where a coat wears through first."""
    segs = []
    for name, (P, UV, IDX, _) in parts.items():
        key = np.round(P * 20000).astype(np.int64)
        ids = {}
        vid = np.array([ids.setdefault(tuple(k), len(ids)) for k in key])
        n = np.cross(P[IDX[:, 1]] - P[IDX[:, 0]], P[IDX[:, 2]] - P[IDX[:, 0]])
        ln = np.linalg.norm(n, axis=1); ok = ln > 1e-12; n[ok] /= ln[ok][:, None]
        cen = P[IDX].mean(1)
        edges = {}
        for f, t in enumerate(IDX):
            if not ok[f]: continue
            for i in range(3):
                a, b = t[i], t[(i + 1) % 3]
                edges.setdefault((min(vid[a], vid[b]), max(vid[a], vid[b])), []).append((f, a, b))
        for fl in edges.values():
            if len(fl) != 2: continue
            (f0, a0, b0), (f1, a1, b1) = fl
            if n[f0] @ n[f1] > 0.80: continue                      # under about 37 degrees: not an edge
            if (cen[f1] - cen[f0]) @ n[f0] > 0: continue           # concave: dirt lives there, not wear
            segs.append((UV[a0], UV[b0])); segs.append((UV[a1], UV[b1]))
    return segs


def value_noise(size, cell, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((size // cell + 2, size // cell + 2))
    im = Image.fromarray((g * 255).astype(np.uint8)).resize(((size // cell + 2) * cell, (size // cell + 2) * cell), Image.BICUBIC)
    return np.asarray(im).astype(float)[:size, :size] / 255


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    preview = next((a.split('=', 1)[1] for a in sys.argv[3:] if a.startswith('--preview=')), None)
    g = Glb(src)
    names = [im.get('name') for im in g.j['images']]
    base = np.asarray(Image.open(io.BytesIO(g.image_bytes(names.index('base')))).convert('RGB')).astype(float) / 255
    orm_im = Image.open(io.BytesIO(g.image_bytes(names.index('orm')))).convert('RGB')
    parts = g.parts()
    pos, part, cover = rasterise(parts)

    lum = base @ np.array([0.2126, 0.7152, 0.0722])
    sat = (base.max(2) - base.min(2)) / np.maximum(base.max(2), 1e-3)
    tan = cover & (sat > 0.22) & (base[..., 0] > base[..., 2] + 0.06)   # the mustard coat
    black = cover & is_black_zone(pos, part)

    # wear: the mesh's convex edges drawn into the atlas, softened, then broken up
    mask = Image.new('L', (SIZE, SIZE), 0); d = ImageDraw.Draw(mask)
    for a, b in convex_edges(parts): d.line([(a[0] * SIZE, a[1] * SIZE), (b[0] * SIZE, b[1] * SIZE)], fill=255, width=3)
    edge = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.3))).astype(float) / 255
    noise = 0.55 * value_noise(SIZE, 24, 7) + 0.30 * value_noise(SIZE, 9, 8) + 0.15 * value_noise(SIZE, 3, 9)
    wear = np.clip((edge * 1.5 - 0.25) * np.clip((noise - 0.34) * 3.2, 0, 1), 0, 1) * cover
    scuff = np.clip((value_noise(SIZE, 5, 11) * value_noise(SIZE, 40, 12) - 0.50) * 5, 0, 1) * 0.35 * cover  # flat-face rubs

    out = base.copy()
    # dark earth: the coat's own shading, re-tinted, with a slow drift of tone so it is not one flat colour
    drift = 0.90 + 0.20 * value_noise(SIZE, 64, 3)
    earth = (lum / max(lum[tan].mean(), 1e-3))[..., None] * EARTH[None, None, :] * 0.60 * drift[..., None]
    out[tan] = np.clip(earth, 0, 1)[tan]
    # black furniture keeps the texture's light and dark, compressed
    rel = np.clip(lum / max(lum[black].mean(), 1e-3), 0.55, 1.6) if black.any() else lum
    out[black] = np.clip(rel[..., None] * BLACK[None, None, :], 0, 1)[black]
    w_e = (np.maximum(wear, scuff) * (tan & ~black))[..., None]
    out = out * (1 - w_e * 0.9) + WEAR_EARTH * w_e * 0.9
    w_b = (np.maximum(wear, scuff * 0.6) * black)[..., None]
    out = out * (1 - w_b * 0.7) + WEAR_BLACK * w_b * 0.7

    # ORM (512): worn alloy is smoother and metallic; black furniture is matt polymer or rubber
    orm = np.asarray(orm_im).astype(float) / 255
    half = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize(orm_im.size, Image.BILINEAR)).astype(float) / 255
    we, bz, furn = half((w_e[..., 0])), half(black.astype(float)), half((black & (part == 0) & ((pos[..., 1] < -0.052) | (pos[..., 2] > 0.098))).astype(float))
    orm[..., 1] = orm[..., 1] * (1 - we * 0.45)
    orm[..., 2] = np.clip(orm[..., 2] + we * 0.7, 0, 1)
    orm[..., 1] = orm[..., 1] * (1 - furn) + 0.80 * furn
    orm[..., 2] = orm[..., 2] * (1 - furn)

    def webp(arr, quality):
        buf = io.BytesIO(); Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(buf, 'WEBP', quality=quality, method=6); return buf.getvalue()
    base_bytes, orm_bytes = webp(out, 88), webp(orm, 88)
    for rel_path in ['scarl.glb', 'quantized/scarl.glb']:
        t = Glb(out_dir + '/' + rel_path)
        tn = [im.get('name') for im in t.j['images']]
        t.replace_image(tn.index('base'), base_bytes); t.replace_image(tn.index('orm'), orm_bytes)
        t.save(out_dir + '/' + rel_path)
        print(rel_path, 'base', len(base_bytes), 'orm', len(orm_bytes))
    if preview:
        Image.fromarray((np.clip(np.concatenate([out, np.repeat(wear[..., None], 3, 2)], 1), 0, 1) * 255).astype(np.uint8)).save(preview)
    print('texels: covered %d, earth %d, black %d, worn %.1f%%' % (cover.sum(), (tan & ~black).sum(), black.sum(), 100 * (wear > 0.3).sum() / max(cover.sum(), 1)))


if __name__ == '__main__':
    main()
