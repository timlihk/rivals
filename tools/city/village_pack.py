# Packs several small GLB models into one GLB that draws with ONE material: every model becomes one node with one
# primitive, its base-colour and metal-roughness textures become tiles of two shared atlases, node transforms are
# baked into the vertices and normal maps are dropped. So a map that scatters all of them merges them into one
# mesh per square (src/scene_props.js) instead of one per model kind.
#   python3 -I tools/city/village_pack.py out.glb name=in.glb[#node][@units] ...
# #node: only the meshes under the node of that name; @units: tile edge in units of 256 px (default 1).
# Float POSITION / NORMAL / TEXCOORD_0 only (no quantisation, no meshopt); UVs outside 0..1 are wrapped into it.
import io, json, math, struct, sys
import numpy as np
from PIL import Image

UNIT, COLS = 256, 4
DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def load(path):
    raw = open(path, 'rb').read()
    assert raw[:4] == b'glTF', path
    jlen = struct.unpack_from('<I', raw, 12)[0]
    return json.loads(raw[20:20 + jlen]), raw[28 + jlen:]

def accessor(doc, bin_, i):
    a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]; n = NC[a['type']]
    dt = np.dtype(DT[a['componentType']]); off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride') or dt.itemsize * n
    out = np.ndarray((a['count'], n), dt, bin_, off, (stride, dt.itemsize)).astype(np.float64 if dt.kind == 'f' else np.int64)
    return out

def matrix(node):
    if 'matrix' in node: return np.array(node['matrix'], float).reshape(4, 4).T
    t = node.get('translation', [0, 0, 0]); x, y, z, w = node.get('rotation', [0, 0, 0, 1]); s = node.get('scale', [1, 1, 1])
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m = np.eye(4); m[:3, :3] = r * np.array(s); m[:3, 3] = t
    return m

def image(doc, bin_, tex, size, fallback):
    if tex is None: return Image.new('RGB', (size, size), fallback)
    t = doc['textures'][tex['index']]; si = t['source'] if 'source' in t else t['extensions']['EXT_texture_webp']['source']
    v = doc['bufferViews'][doc['images'][si]['bufferView']]; o = v.get('byteOffset', 0)
    return Image.open(io.BytesIO(bin_[o:o + v['byteLength']])).convert('RGB').resize((size, size), Image.LANCZOS)

items, tiles = [], []   # tiles: (units, colour image, metal-roughness image)
for spec in sys.argv[2:]:
    name, src = spec.split('=', 1)
    units = 1
    if '@' in src: src, u = src.rsplit('@', 1); units = int(u)
    want = None
    if '#' in src: src, want = src.split('#', 1)
    doc, bin_ = load(src)
    tile_of, P, N, T, I, base = {}, [], [], [], [], 0
    def walk(ni, m, inside):
        global base
        node = doc['nodes'][ni]; m = m @ matrix(node); inside = inside or want is None or node.get('name') == want
        if inside and 'mesh' in node:
            nm = np.linalg.inv(m[:3, :3]).T
            for p in doc['meshes'][node['mesh']]['primitives']:
                mi = p.get('material', 0)
                if mi not in tile_of:
                    mat = doc['materials'][mi]; pbr = mat.get('pbrMetallicRoughness', {}); f = pbr.get('baseColorFactor', [1, 1, 1, 1])
                    col = image(doc, bin_, pbr.get('baseColorTexture'), units * UNIT, tuple(int(255 * c ** (1 / 2.2)) for c in f[:3]))
                    if pbr.get('baseColorTexture') is not None and f[:3] != [1, 1, 1]:
                        col = Image.merge('RGB', [ch.point(lambda v, k=k: int(v * k)) for ch, k in zip(col.split(), f[:3])])
                    mr = image(doc, bin_, pbr.get('metallicRoughnessTexture'), units * UNIT, (255, int(255 * pbr.get('roughnessFactor', 1)), int(255 * pbr.get('metallicFactor', 1))))
                    tile_of[mi] = len(tiles); tiles.append((units, col, mr))
                a = p['attributes']
                pos = accessor(doc, bin_, a['POSITION']); nor = accessor(doc, bin_, a['NORMAL']); uv = accessor(doc, bin_, a['TEXCOORD_0'])
                idx = accessor(doc, bin_, p['indices'])[:, 0] if 'indices' in p else np.arange(len(pos))
                pos = pos @ m[:3, :3].T + m[:3, 3]; nor = nor @ nm.T; nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
                uv = np.clip(uv, 0, 1) if uv.min() > -0.02 and uv.max() < 1.02 else uv - np.floor(uv)  # 1.0 stays 1.0
                P.append(pos); N.append(nor); T.append((tile_of[mi], uv)); I.append(idx + base); base += len(pos)
        for c in node.get('children', []): walk(c, m, inside)
    for root in doc['scenes'][doc.get('scene', 0)]['nodes']: walk(root, np.eye(4), False)
    assert P, 'nothing found for ' + spec
    items.append((name, np.vstack(P), np.vstack(N), T, np.concatenate(I)))

# shelf layout: big tiles first, rows of COLS units
order = sorted(range(len(tiles)), key=lambda i: -tiles[i][0])
place, x, y, rowh = {}, 0, 0, 0
for i in order:
    u = tiles[i][0]
    if x + u > COLS: x, y, rowh = 0, y + rowh, 0
    place[i] = (x, y); x += u; rowh = max(rowh, u)
ROWS = y + rowh
# a row of big tiles leaves room under the small ones beside it only when they are placed first; fill simply
W, H = COLS * UNIT, ROWS * UNIT
colA, mrA = Image.new('RGB', (W, H)), Image.new('RGB', (W, H), (255, 200, 0))
for i, (u, col, mr) in enumerate(tiles):
    px, py = place[i]; colA.paste(col, (px * UNIT, py * UNIT)); mrA.paste(mr, (px * UNIT, py * UNIT))

bin_out, views, accs, meshes, nodes = bytearray(), [], [], [], []
def push(arr, target=None):
    while len(bin_out) % 4: bin_out.append(0)
    b = arr.tobytes(); v = {'buffer': 0, 'byteOffset': len(bin_out), 'byteLength': len(b)}
    if target: v['target'] = target
    bin_out.extend(b); views.append(v); return len(views) - 1
tris = {}
for name, pos, nor, T, idx in items:
    uvs = []
    for ti, uv in T:
        u = tiles[ti][0]; px, py = place[ti]; inset = 0.5 / (u * UNIT)
        uvs.append(np.column_stack([(px + u * (inset + uv[:, 0] * (1 - 2 * inset))) / COLS, (py + u * (inset + uv[:, 1] * (1 - 2 * inset))) / ROWS]))
    uv = np.vstack(uvs)
    a0 = len(accs)
    accs.append({'bufferView': push(pos.astype('<f4'), 34962), 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()})
    accs.append({'bufferView': push(nor.astype('<f4'), 34962), 'componentType': 5126, 'count': len(nor), 'type': 'VEC3'})
    accs.append({'bufferView': push(uv.astype('<f4'), 34962), 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'})
    accs.append({'bufferView': push(idx.astype('<u4'), 34963), 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'})
    meshes.append({'name': name, 'primitives': [{'attributes': {'POSITION': a0, 'NORMAL': a0 + 1, 'TEXCOORD_0': a0 + 2}, 'indices': a0 + 3, 'material': 0}]})
    nodes.append({'name': name, 'mesh': len(meshes) - 1}); tris[name] = len(idx) // 3
imgs = []
for im in (colA, mrA):
    b = io.BytesIO(); im.save(b, 'PNG')
    imgs.append({'bufferView': push(np.frombuffer(b.getvalue(), 'u1')), 'mimeType': 'image/png'})
while len(bin_out) % 4: bin_out.append(0)
doc = {'asset': {'version': '2.0', 'generator': 'village_pack.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
       'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_out)}], 'images': imgs,
       'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
       'textures': [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}],
       'materials': [{'name': 'village', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}}}]}
js = json.dumps(doc, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = b'glTF' + struct.pack('<II', 2, 28 + len(js) + len(bin_out)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(bin_out)) + b'BIN\0' + bytes(bin_out)
open(sys.argv[1], 'wb').write(out)
print('atlas', W, 'x', H, len(tiles), 'tiles;', len(out), 'bytes;', tris, 'total', sum(tris.values()))
