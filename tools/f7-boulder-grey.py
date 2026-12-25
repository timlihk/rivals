"""Pulls the colour picture of a boulder .glb towards the cool grey of weathered Hong Kong granite (the scans are
a warm desert granite). Rewrites the file in place; run once after tools/fetch-props.mjs.
  python3 -I tools/f7-boulder-grey.py assets/props/f7_boulder_a.glb assets/props/f7_boulder_b.glb
"""
import io, json, struct, sys
from PIL import Image, ImageEnhance

KEEP = 0.22               # share of the scan's own colour kept
TONE = (0.80, 0.86, 0.90)  # multiplied in after the colour is taken out
MARK = 'f7-grey'

def grey(data):
    im = Image.open(io.BytesIO(data)).convert('RGB')
    im = ImageEnhance.Color(im).enhance(KEEP)
    im = Image.merge('RGB', [band.point(lambda v, k=k: min(255, round(v * k))) for band, k in zip(im.split(), TONE)])
    out = io.BytesIO(); im.save(out, 'WEBP', quality=86, method=6)
    return out.getvalue()

def run(path):
    raw = open(path, 'rb').read()
    magic, version, _ = struct.unpack_from('<4sII', raw, 0)
    if magic != b'glTF' or version != 2: raise SystemExit(f'{path}: not a glTF 2 binary')
    jlen, _ = struct.unpack_from('<II', raw, 12)
    doc = json.loads(raw[20:20 + jlen])
    blen, _ = struct.unpack_from('<II', raw, 20 + jlen)
    binary = raw[28 + jlen:28 + jlen + blen]
    if doc.get('asset', {}).get('extras', {}).get(MARK): return print(path, 'already done')
    colour = set()
    for m in doc.get('materials', []):
        t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if t is None: continue
        tex = doc['textures'][t['index']]
        colour.add(tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source', tex.get('source')))
    views, parts, at = doc['bufferViews'], [], 0
    swap = {doc['images'][i]['bufferView']: i for i in colour}
    for k, v in enumerate(views):
        chunk = binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        if k in swap:
            chunk = grey(chunk); doc['images'][swap[k]]['mimeType'] = 'image/webp'
        pad = (-at) % 4
        parts.append(b'\0' * pad + chunk); at += pad
        v['byteOffset'], v['byteLength'] = at, len(chunk); at += len(chunk)
    binary = b''.join(parts); binary += b'\0' * ((-len(binary)) % 4)
    doc['buffers'][0]['byteLength'] = len(binary)
    doc.setdefault('asset', {}).setdefault('extras', {})[MARK] = True
    js = json.dumps(doc, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    out = struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(binary)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binary), 0x004E4942) + binary
    open(path, 'wb').write(out)
    print(path, len(raw), '->', len(out), 'bytes;', len(colour), 'colour picture(s)')

for p in sys.argv[1:]: run(p)
