# Folds the base-colour textures of a multi-material GLB into one atlas so the model draws with one material.
#   python3 -I tools/city/atlas_glb.py in.glb out.glb [tile px=256] [roughness=0.6] [metalness=0.1]
# Each material's base-colour image (or its colour factor) becomes one tile of a grid; every primitive's TEXCOORD_0
# is squeezed into its material's tile (with a half-texel inset), normal maps are dropped, and all primitives point
# at the one new material. UVs must lie in 0..1 (they are wrapped into it first). Float UV accessors only.
import io, json, math, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
TILE = int(sys.argv[3]) if len(sys.argv) > 3 else 256
ROUGH = float(sys.argv[4]) if len(sys.argv) > 4 else 0.6
METAL = float(sys.argv[5]) if len(sys.argv) > 5 else 0.1
raw = open(src, 'rb').read()
assert raw[:4] == b'glTF'
jlen = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20 + jlen])
blen = struct.unpack_from('<I', raw, 20 + jlen)[0]
bin_ = bytearray(raw[28 + jlen:28 + jlen + blen])

def view_bytes(i):
    v = doc['bufferViews'][i]; o = v.get('byteOffset', 0)
    return bytes(bin_[o:o + v['byteLength']])

mats = doc['materials']; n = len(mats)
cols = math.ceil(math.sqrt(n)); rows = math.ceil(n / cols)
atlas = Image.new('RGB', (cols * TILE, rows * TILE))
for i, m in enumerate(mats):
    pbr = m.get('pbrMetallicRoughness', {}); f = pbr.get('baseColorFactor', [1, 1, 1, 1])
    t = pbr.get('baseColorTexture')
    if t is not None:
        img = doc['images'][doc['textures'][t['index']]['source']]
        im = Image.open(io.BytesIO(view_bytes(img['bufferView']))).convert('RGB').resize((TILE, TILE), Image.LANCZOS)
        if f[:3] != [1, 1, 1]: im = Image.merge('RGB', [ch.point(lambda v, k=k: int(v * k)) for ch, k in zip(im.split(), f[:3])])
    else:
        im = Image.new('RGB', (TILE, TILE), tuple(int(255 * (c ** (1 / 2.2))) for c in f[:3]))
    atlas.paste(im, ((i % cols) * TILE, (i // cols) * TILE))

done = set()
for mesh in doc['meshes']:
    for p in mesh['primitives']:
        mi = p.get('material', 0); a = p['attributes'].get('TEXCOORD_0')
        p['material'] = 0
        for k in [k for k in p['attributes'] if k.startswith('TANGENT') or k in ('TEXCOORD_1', 'COLOR_0')]: del p['attributes'][k]
        if a is None or a in done: continue
        done.add(a)
        acc = doc['accessors'][a]; assert acc['componentType'] == 5126 and acc['type'] == 'VEC2'
        bv = doc['bufferViews'][acc['bufferView']]; stride = bv.get('byteStride', 8)
        base = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        tx, ty, inset = mi % cols, mi // cols, 0.5 / TILE
        for j in range(acc['count']):
            u, v = struct.unpack_from('<2f', bin_, base + j * stride)
            u -= math.floor(u); v -= math.floor(v)
            u = (tx + inset + u * (1 - 2 * inset)) / cols; v = (ty + inset + v * (1 - 2 * inset)) / rows
            struct.pack_into('<2f', bin_, base + j * stride, u, v)
        acc.pop('min', None); acc.pop('max', None)

png = io.BytesIO(); atlas.save(png, 'PNG'); png = png.getvalue()
while len(bin_) % 4: bin_.append(0)
doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(png)})
bin_ += png
while len(bin_) % 4: bin_.append(0)
doc['images'] = [{'bufferView': len(doc['bufferViews']) - 1, 'mimeType': 'image/png'}]
doc['textures'] = [{'source': 0, **({'sampler': 0} if doc.get('samplers') else {})}]
doc['materials'] = [{'name': 'atlas', 'doubleSided': any(m.get('doubleSided') for m in mats),
                     'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'roughnessFactor': ROUGH, 'metallicFactor': METAL}}]
doc['buffers'][0]['byteLength'] = len(bin_)
doc.pop('extensionsUsed', None); doc.pop('extensionsRequired', None)
js = json.dumps(doc, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = b'glTF' + struct.pack('<II', 2, 28 + len(js) + len(bin_)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(bin_)) + b'BIN\0' + bytes(bin_)
open(dst, 'wb').write(out)
print('atlas', cols, 'x', rows, 'tiles of', TILE, '->', dst, len(out), 'bytes')
