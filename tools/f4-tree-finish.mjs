// Finishes a tree cut down by tools/f4-tree-reduce.mjs (or a modelled palm) as a prop the maps can place: only
// the colour pictures stay (WebP), the leaves become an alpha cut-out drawn from both sides, the tree is stood
// with its trunk on the origin and its foot on y = 0 at `--h` metres, and its box is made even about the trunk
// (src/assets_props.js centres a prop's box on the place it is given).
//   node tools/f4-tree-finish.mjs <in.glb> <out.glb> --h=7 [--leaf=leaves --tex=512 --bark=256 --cut=0.4 --tint=1,1,1 --drop=name]
//     [--keep=1 --grow=1 --run=2]  share of the leaf cards kept (a card: `run` triangles in file order), and how much each
//                          is enlarged about its middle to fill the crown
//     [--wood=0]           triangles the trunk and limbs are simplified to (0: as they are)
//     [--fronds=0]         triangles the leaves are simplified to as surfaces (a palm's fronds; 0: as they are)
// Needs RIVALS_GLTF_MODULES (see tools/f4-tree-reduce.mjs; sharp comes with it).
import { createRequire } from 'node:module';
import path from 'node:path';

const mods = process.env.RIVALS_GLTF_MODULES;
if (!mods) throw new Error('set RIVALS_GLTF_MODULES to a node_modules directory holding @gltf-transform (see tools/f4-tree-reduce.mjs)');
const req = createRequire(path.join(path.resolve(mods), 'x.js'));
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const { prune, dedup, join, flatten, quantize, textureCompress, transformMesh, unpartition } = req('@gltf-transform/functions');
const sharp = req('sharp');
const { MeshoptSimplifier } = req('meshoptimizer');

const [src, dest] = process.argv.slice(2);
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const H = Number(opt('h', 7)), LEAF = opt('leaf', 'leaves').toLowerCase(), TEX = Number(opt('tex', 512)), BARK = Number(opt('bark', 256));
const RUN = Number(opt('run', 2));
const KEEP = Number(opt('keep', 1)), GROW = Number(opt('grow', 1)), WOOD = Number(opt('wood', 0)), FRONDS = Number(opt('fronds', 0));
const CUT = Number(opt('cut', 0.4)), TINT = opt('tint', '1,1,1').split(',').map(Number), DROP = opt('drop', '');

// Where the trunk stands: the middle of the lowest `share` of a list of points [x, y, z, ...]. -> [x, z]
export function footOf(points, share = 0.04) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < points.length; i += 3) { lo = Math.min(lo, points[i]); hi = Math.max(hi, points[i]); }
  let x = 0, z = 0, n = 0;
  for (let i = 0; i < points.length; i += 3) if (points[i + 1] <= lo + (hi - lo) * share) { x += points[i]; z += points[i + 2]; n++; }
  return n ? [x / n, z / n] : [0, 0];
}

if (src && dest) {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(src), root = doc.getRoot();
  // node transforms into the vertices, nodes left plain
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const own = mesh.clone();
    for (const prim of own.listPrimitives()) for (const sem of prim.listSemantics()) prim.setAttribute(sem, prim.getAttribute(sem).clone());
    transformMesh(own, node.getWorldMatrix());
    node.setMesh(own);
  }
  for (const node of root.listNodes()) node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  await doc.transform(flatten(), prune());
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives().map((p) => [m, p]));
  for (const [mesh, prim] of prims) if (DROP && (prim.getMaterial()?.getName() || '').toLowerCase().includes(DROP)) mesh.removePrimitive(prim);
  const isLeaf = (prim) => (prim.getMaterial()?.getName() || '').toLowerCase().includes(LEAF);
  const wood = [], all = [];
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const a = Array.from(prim.getAttribute('POSITION').getArray());
    all.push(...a); if (!isLeaf(prim)) wood.push(...a);
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < all.length; i += 3) { lo = Math.min(lo, all[i]); hi = Math.max(hi, all[i]); }
  const [fx, fz] = footOf(wood.length ? wood : all), k = H / (hi - lo);
  let ex = 0, ez = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const at = prim.getAttribute('POSITION'), a = Float32Array.from(at.getArray());
    for (let i = 0; i < a.length; i += 3) {
      a[i] = (a[i] - fx) * k; a[i + 1] = (a[i + 1] - lo) * k; a[i + 2] = (a[i + 2] - fz) * k;
      ex = Math.max(ex, Math.abs(a[i])); ez = Math.max(ez, Math.abs(a[i + 2]));
    }
    prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(a).setBuffer(root.listBuffers()[0]));
    for (const sem of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(sem)) prim.setAttribute(sem, null);
  }
  // one flat triangle from corner to corner on the ground: the box is then even about the trunk
  const first = root.listMeshes()[0].listPrimitives().find((p) => !isLeaf(p)) || root.listMeshes()[0].listPrimitives()[0];
  {
    const count = first.getAttribute('POSITION').getCount(), idx = Array.from(first.getIndices().getArray());
    const extra = { POSITION: [-ex, 0, -ez, ex, 0, ez, ex, 0, ez], NORMAL: [0, 1, 0, 0, 1, 0, 0, 1, 0], TEXCOORD_0: [0, 0, 0, 0, 0, 0] };
    for (const sem of first.listSemantics()) {
      const at = first.getAttribute(sem), a = Float32Array.from([...at.getArray(), ...extra[sem]]);
      first.setAttribute(sem, doc.createAccessor().setType(at.getType()).setArray(a).setBuffer(root.listBuffers()[0]));
    }
    first.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from([...idx, count, count + 1, count + 2])).setBuffer(root.listBuffers()[0]));
  }
  // fewer triangles: leaf sprays thinned (or a palm's fronds simplified), trunk and limbs simplified
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const idx = Uint32Array.from(prim.getIndices().getArray()), at = prim.getAttribute('POSITION'), pos = Float32Array.from(at.getArray());
    const leaf = isLeaf(prim), target = leaf ? FRONDS : WOOD;
    let next = idx;
    if (leaf && KEEP < 1) {
      // every kept card gets corners of its own (cards of one spray share corners), enlarged about its middle
      const h = (i) => { const t = Math.sin(i * 127.1 + 311.7) * 43758.5453; return t - Math.floor(t); };
      const sems = prim.listSemantics(), from = sems.map((sem) => prim.getAttribute(sem)), to = sems.map(() => []), out = [];
      for (let g = 0; g * RUN * 3 < idx.length; g++) {
        if (h(g) >= KEEP) continue;
        const tri = idx.subarray(g * RUN * 3, Math.min(idx.length, (g + 1) * RUN * 3)), own = new Map(), c = [0, 0, 0];
        for (const v of new Set(tri)) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / new Set(tri).size;
        for (const v of tri) {
          if (!own.has(v)) {
            own.set(v, to[0].length / from[0].getElementSize()); // every list grows by one corner at a time
            sems.forEach((sem, a) => {
              const n = from[a].getElementSize(), arr = from[a].getArray();
              for (let k = 0; k < n; k++) to[a].push(sem === 'POSITION' ? c[k] + (pos[v * 3 + k] - c[k]) * GROW : arr[v * n + k]);
            });
          }
          out.push(own.get(v));
        }
      }
      sems.forEach((sem, a) => prim.setAttribute(sem, doc.createAccessor().setType(from[a].getType()).setNormalized(from[a].getNormalized()).setArray(new (from[a].getArray().constructor)(to[a])).setBuffer(root.listBuffers()[0])));
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(out)).setBuffer(root.listBuffers()[0]));
      continue;
    } else if (target && idx.length / 3 > target) {
      // corners split by a texture seam are joined by place for the collapse, as tools/f4-tree-reduce.mjs does
      const first = new Map(), rep = new Uint32Array(pos.length / 3);
      for (let v = 0; v < rep.length; v++) { const k = `${Math.round(pos[v * 3] * 2e3)},${Math.round(pos[v * 3 + 1] * 2e3)},${Math.round(pos[v * 3 + 2] * 2e3)}`; if (!first.has(k)) first.set(k, v); rep[v] = first.get(k); }
      [next] = MeshoptSimplifier.simplify(idx.map((v) => rep[v]), pos, 3, target * 3, leaf ? 0.06 : 1);
      // a surface that refuses to collapse that far: the grid-based pass takes it the rest of the way
      if (next.length > target * 4.5) [next] = MeshoptSimplifier.simplifySloppy(idx.map((v) => rep[v]), pos, 3, null, target * 3, 1);
    }
    if (next === idx) continue;
    prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(root.listBuffers()[0]));
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(next).setBuffer(root.listBuffers()[0]));
  }
  for (const mat of root.listMaterials()) {
    const leaf = mat.getName().toLowerCase().includes(LEAF);
    // an older material form (specular / glossiness): its colour picture becomes the base colour
    const sg = mat.getExtension('KHR_materials_pbrSpecularGlossiness');
    if (sg) { if (sg.getDiffuseTexture()) mat.setBaseColorTexture(sg.getDiffuseTexture()); mat.setExtension('KHR_materials_pbrSpecularGlossiness', null); }
    mat.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
    mat.setMetallicFactor(0).setRoughnessFactor(leaf ? 0.62 : 0.9);
    if (leaf) mat.setAlphaMode('MASK').setAlphaCutoff(CUT).setDoubleSided(true).setBaseColorFactor([...TINT, 1]);
    else mat.setAlphaMode('OPAQUE').setDoubleSided(false);
  }
  for (const ext of root.listExtensionsUsed()) if (ext.extensionName === 'KHR_materials_pbrSpecularGlossiness') ext.dispose();
  await doc.transform(prune({ keepAttributes: true }), unpartition(), join(), dedup());
  for (const tex of root.listTextures()) {
    const leaf = tex.listParents().some((p) => p.getName && p.getName().toLowerCase().includes(LEAF));
    const size = leaf ? TEX : BARK, img = sharp(Buffer.from(tex.getImage())).resize(size, size, { fit: 'inside' });
    tex.setImage(new Uint8Array(await img.webp({ quality: 84, alphaQuality: 90 }).toBuffer())).setMimeType('image/webp');
  }
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }), prune(), dedup());
  let tris = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) tris += prim.getIndices().getCount() / 3;
  await io.write(dest, doc);
  process.stdout.write(`${path.basename(dest)}: ${tris} triangles, ${root.listMaterials().length} materials, ${H} m, reach ${ex.toFixed(2)} x ${ez.toFixed(2)} m\n`);
}
