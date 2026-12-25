// Cuts a scanned tree (a Poly Haven glTF of several hundred thousand triangles) down to something a map can
// place a few dozen times: the leaf sprays are thinned (one spray in `1/keep` stays, grown by `grow` about its
// own middle so the crown stays as full), trunk and branches are welded and simplified.
//   node tools/f4-tree-reduce.mjs <in.gltf> <out.glb> --keep=0.008 --grow=6 --wood=0.01 --limbs=0.5 [--leaf=leaves]
// keep: share of leaf sprays kept; grow: their enlargement; limbs: share of the branch triangles kept (largest
// pieces first); wood: simplify target as a share of what is left.
// Needs @gltf-transform/core, /functions, /extensions and meshoptimizer; they are not project dependencies:
//   npm i --prefix <dir> @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer
//   RIVALS_GLTF_MODULES=<dir>/node_modules node tools/f4-tree-reduce.mjs ...
import { createRequire } from 'node:module';
import path from 'node:path';

const mods = process.env.RIVALS_GLTF_MODULES;
if (!mods) throw new Error('set RIVALS_GLTF_MODULES to a node_modules directory holding @gltf-transform (see the file head)');
const req = createRequire(path.join(path.resolve(mods), 'x.js'));
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const { weld, prune, dedup } = req('@gltf-transform/functions');
const { MeshoptSimplifier } = req('meshoptimizer');

const [src, dest] = process.argv.slice(2);
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const KEEP = Number(opt('keep', 0.06)), GROW = Number(opt('grow', 2.4)), WOOD = Number(opt('wood', 0.02)), LEAF = opt('leaf', 'leaves'), LIMBS = Number(opt('limbs', 0.5));

// Deterministic 0..1 from an integer.
export const hash01 = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Triangles of an indexed mesh grouped into connected pieces (shared vertices). -> piece id per vertex
export function pieces(index, count) {
  const parent = new Uint32Array(count).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let i = 0; i < index.length; i += 3) { const a = find(index[i]); parent[find(index[i + 1])] = a; parent[find(index[i + 2])] = a; }
  return Uint32Array.from(parent, (_, i) => find(i));
}

// Keeps a share `keep` of the connected pieces (leaf sprays) and grows each about its centroid, so fewer, larger
// leaves fill the crown. Moves `pos` in place. -> { index, pieces, kept }
export function thin(index, pos, keep, grow) {
  const id = pieces(index, pos.length / 3), sum = new Map();
  for (let v = 0; v < id.length; v++) {
    let s = sum.get(id[v]); if (!s) sum.set(id[v], s = [0, 0, 0, 0]);
    s[0] += pos[v * 3]; s[1] += pos[v * 3 + 1]; s[2] += pos[v * 3 + 2]; s[3]++;
  }
  const kept = new Set([...sum.keys()].filter((k) => hash01(k) < keep));
  for (let v = 0; v < id.length; v++) {
    if (!kept.has(id[v])) continue;
    const s = sum.get(id[v]);
    for (let k = 0; k < 3; k++) { const c = s[k] / s[3]; pos[v * 3 + k] = c + (pos[v * 3 + k] - c) * grow; }
  }
  const out = [];
  for (let i = 0; i < index.length; i += 3) if (kept.has(id[index[i]])) out.push(index[i], index[i + 1], index[i + 2]);
  return { index: Uint32Array.from(out), pieces: sum.size, kept: kept.size };
}

// The largest connected pieces of a mesh, until they hold `share` of its triangles (twigs go, limbs stay).
export function biggest(index, count, share) {
  const id = pieces(index, count), n = new Map();
  for (let i = 0; i < index.length; i += 3) n.set(id[index[i]], (n.get(id[index[i]]) || 0) + 1);
  const order = [...n.entries()].sort((a, b) => b[1] - a[1]), keep = new Set();
  let got = 0;
  for (const [k, c] of order) { if (got >= share * index.length / 3) break; keep.add(k); got += c; }
  const out = [];
  for (let i = 0; i < index.length; i += 3) if (keep.has(id[index[i]])) out.push(index[i], index[i + 1], index[i + 2]);
  return Uint32Array.from(out);
}

// The vertices an index array uses, renumbered. -> { index, used } (used[i]: old number of new vertex i)
export function compact(index) {
  const map = new Map(), used = [], out = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) { let n = map.get(index[i]); if (n === undefined) { n = used.length; map.set(index[i], n); used.push(index[i]); } out[i] = n; }
  return { index: out, used };
}

if (src && dest) {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(src);
  await doc.transform(weld());
  const root = doc.getRoot(), report = [];
  // gives a primitive the index array `next` and only the vertices it uses
  const repack = (prim, next) => {
    const c = compact(next), buffer = root.listBuffers()[0];
    for (const sem of prim.listSemantics()) {
      const at = prim.getAttribute(sem), n = at.getElementSize(), from = at.getArray(), to = new from.constructor(c.used.length * n);
      c.used.forEach((o, i) => { for (let k = 0; k < n; k++) to[i * n + k] = from[o * n + k]; });
      prim.setAttribute(sem, doc.createAccessor().setType(at.getType()).setNormalized(at.getNormalized()).setArray(to).setBuffer(buffer));
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(c.index).setBuffer(buffer));
  };
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const colour = prim.getAttribute('COLOR_0'); if (colour) prim.setAttribute('COLOR_0', null);
    const name = prim.getMaterial()?.getName() || '';
    if (!name.includes(LEAF)) continue;
    const before = prim.getIndices().getCount() / 3, pos = prim.getAttribute('POSITION'), arr = pos.getArray();
    const last = thin(Uint32Array.from(prim.getIndices().getArray()), arr, KEEP, GROW), next = last.index;
    pos.setArray(arr);
    repack(prim, next);
    prim.getMaterial().setDoubleSided(true);
    report.push(`${name}: ${before} -> ${next.length / 3} triangles, ${last.kept} of ${last.pieces} sprays`);
  }
  // wood: every primitive that is not leaves, simplified on its own (the leaf sprays must not be collapsed)
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial()?.getName() || '';
    if (name.includes(LEAF)) continue;
    const all = Uint32Array.from(prim.getIndices().getArray()), pos = prim.getAttribute('POSITION').getArray();
    const idx = name.includes('trunk') ? all : biggest(all, pos.length / 3, LIMBS);
    const target = Math.max(300, Math.floor(idx.length * WOOD / 3) * 3);
    // vertices split by texture seams are joined by position for the collapse (a seam would stop it), each
    // position standing for the first vertex found there
    const first = new Map(), rep = new Uint32Array(pos.length / 3);
    for (let v = 0; v < rep.length; v++) {
      const k = `${Math.round(pos[v * 3] * 2e3)},${Math.round(pos[v * 3 + 1] * 2e3)},${Math.round(pos[v * 3 + 2] * 2e3)}`;
      if (!first.has(k)) first.set(k, v);
      rep[v] = first.get(k);
    }
    const joined = idx.map((v) => rep[v]);
    let [next] = MeshoptSimplifier.simplify(joined, pos, 3, target, 1);
    // a scan's surface can refuse to collapse that far: the grid-based pass takes it the rest of the way
    if (next.length > target * 1.5) [next] = MeshoptSimplifier.simplifySloppy(joined, pos, 3, null, target, 1);
    repack(prim, next);
    report.push(`${name}: ${all.length / 3} -> ${next.length / 3} triangles`);
  }
  await doc.transform(prune({ keepAttributes: false }), dedup());
  let tris = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) tris += prim.getIndices().getCount() / 3;
  await io.write(dest, doc);
  process.stdout.write(report.join('\n') + `\n${path.basename(dest)}: ${tris} triangles\n`);
}
