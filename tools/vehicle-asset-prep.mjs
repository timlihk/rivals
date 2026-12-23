// Real-vehicle asset preparation: Sketchfab sources (DanielZhabotinsky's "Low poly model" series,
// CC-BY 4.0, all sharing one "UCB" texture library) -> assets/vehicles/<key>.glb (near + far LOD,
// no textures, meshopt-compressed + quantised) + assets/vehicles/atlas.webp (the shared UCB textures)
// + assets/vehicles/vehicles.json (dimensions, axles, glass / lamp / wheel node names, sources).
//   RIVALS_VEHICLE_TK=<tool dir> node tools/vehicle-asset-prep.mjs --src=<download cache> [--keys=sedan,van]
// The cache holds <uid>/model.glb + info.json written by tools/vehicle-asset-fetch.mjs.
// Vehicle space as the procedural kit: x forward (nose at +x), y up, z to the right, metres, ground at
// y = 0, centred on the body's length and width.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io, fn, meshopt } from './vehicle-asset-lib.mjs';
import { flatten, place, bounds, simplify, merge, compact, splitPart, triCount, writeDoc } from './vehicle-asset-geo.mjs';
import { bake, wheelOf, plateQuad, ATLAS_TILES, buildAtlas, MATS } from './vehicle-asset-roles.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'assets/vehicles');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const SRC = opt('src');
if (!SRC) { console.error('usage: --src=<download cache dir>'); process.exit(2); }

// scale: uniform; near / far: triangle targets; box: [fromX] splits a truck's paint into cab / box.
// fit: the game's collider box [L, W, H] the type has to sit in (report only).
export const VEHICLES = [
  { key: 'sedan', uid: '7fd6e15785fa4aa9bfd6e31eb7c97ba6', scale: 0.986, near: 12000, far: 1400, fit: [4.40, 1.84, 1.46] },
  { key: 'hatch', uid: '055ff8a21b8d4d279debca089e2fafcd', scale: 1.0, near: 12000, far: 1400, fit: [4.40, 1.84, 1.46] },
  { key: 'estate', uid: '22abe5284d4c4b55920b8462eb24a8c1', scale: 1.0, near: 12000, far: 1400, fit: [4.40, 1.84, 1.46] },
  { key: 'pickup', uid: '6c48c94be8974dc7a5932f697c0ba68f', scale: 0.843, near: 12000, far: 1450, fit: [4.40, 1.84, 1.46] },
  { key: 'van', uid: '09d718c9cf72401b8534d265a06a803f', scale: 0.96, near: 12000, far: 1450, fit: [4.70, 1.80, 1.90] },
  { key: 'boxtruck', uid: '3be03b6a43aa41898c9ca806b8787052', scale: 1.0, near: 12000, far: 1500, fit: [6.06, 2.44, 2.59], box: 1.3 },
];

// Near-LOD budget: non-paint groups give way first, then the paint.
// _AUX.w ids (stored as id / 8): which window, wheel or plate a vertex belongs to.
export const IDS = {
  glass: { lens: 0, glass_ws: 1, glass_rs: 2, glass_door_L: 3, glass_door_R: 4, glass_side_L: 5, glass_side_R: 6 },
  plate: { plate_front: 0, plate_rear: 1 },
};
function stamp(p, id) {
  const n = p.pos.length / 3, aux = p.aux ? Float32Array.from(p.aux) : new Float32Array(n * 4);
  for (let i = 0; i < n; i++) aux[i * 4 + 3] = id / 8;
  return { ...p, aux };
}
const SHARE = { interior: 0.45, bottom: 0.55, susp: 0.35, wheel: 0.7, lamp: 1, lens: 1, glass: 1, trim: 0.6, plate: 1, paint: 1 };

async function prepVehicle(v, I) {
  const info = JSON.parse(fs.readFileSync(path.join(SRC, v.uid, 'info.json'), 'utf8'));
  const doc = await I.read(path.join(SRC, v.uid, 'model.glb'));
  const src = flatten(doc);
  const srcTris = triCount(src);
  // classify, bake colours / material inputs from the source textures, remap UVs into the atlas
  let parts = [];
  for (const p of src) parts.push(...(await bake(p)));
  // place: scale, centre on length / width, wheels on the ground
  for (const p of parts) place(p, v.scale, [0, 0, 0]);
  const wb = bounds(parts.filter((p) => p.role === 'wheel')), bb = bounds(parts.filter((p) => p.role !== 'plate'));
  const off = [-(bb.min[0] + bb.max[0]) / 2, -wb.min[1], -(bb.min[2] + bb.max[2]) / 2];
  for (const p of parts) place(p, 1, off);
  const box = bounds(parts);
  parts = parts.map(compact);
  const near = nearGroups(parts, v), far = farGroups(parts, v);
  const wheels = parts.filter((p) => p.role === 'wheel').map(wheelOf);
  const extras = meta(v, info, box, wheels, near, far, srcTris, parts);
  const out = writeDoc([...near, ...far], MATS, { key: v.key, meta: 'vehicles.json' });
  await finish(out, I, path.join(OUT, v.key + '.glb'));
  extras.bytes = fs.statSync(path.join(OUT, v.key + '.glb')).size;
  return extras;
}

function byRole(parts, ...roles) { return parts.filter((p) => roles.includes(p.role)); }

function nearGroups(parts, v) {
  const raw = triCount(parts);
  // first pass: shares for everything but the paint; then the paint takes what is left
  let k = Math.min(1, Math.max(0.2, (v.near - triCount(byRole(parts, 'paint', 'glass', 'lens', 'lamp', 'plate'))) /
    Math.max(1, triCount(parts.filter((p) => !['paint', 'glass', 'lens', 'lamp', 'plate'].includes(p.role))))));
  const s = (p) => (raw <= v.near ? p : simplify(p, Math.min(1, (SHARE[p.role] ?? 1) * k * 1.6), { error: 0.01 }));
  let rest = parts.filter((p) => p.role !== 'paint').map(s);
  const paintBudget = v.near - triCount(rest), paintRaw = triCount(byRole(parts, 'paint'));
  const paint = byRole(parts, 'paint').map((p) => simplify(p, Math.min(1, paintBudget / paintRaw), { error: 0.004, nw: 1 }));
  const g = [];
  const paintM = merge(paint, 'paint');
  if (v.box) {
    g.push({ lod: 'near', name: 'paint', mat: 'paint', part: splitPart(paintM, (x) => x > v.box), uv: false });
    g.push({ lod: 'near', name: 'paint_box', mat: 'paint', part: splitPart(paintM, (x) => x <= v.box), uv: false });
  } else g.push({ lod: 'near', name: 'paint', mat: 'paint', part: paintM, uv: false });
  // one mesh per material; windows, wheels and plates keep their identity in _AUX.w (id / 8, see IDS)
  g.push({ lod: 'near', name: 'trim', mat: 'trim', part: merge(byRole(rest, 'interior', 'bottom', 'susp', 'trim', 'lamp'), 'trim') });
  const glass = [...byRole(rest, 'lens').map((p) => stamp(p, IDS.glass.lens)), ...byRole(rest, 'glass').map((p) => stamp(p, IDS.glass[p.glassName]))];
  g.push({ lod: 'near', name: 'glass', mat: 'glass', part: merge(glass, 'glass') });
  g.push({ lod: 'near', name: 'plates', mat: 'plate', part: merge(byRole(rest, 'plate').map((p) => stamp(plateQuad(p), IDS.plate[p.plateName])), 'plates') });
  // wheels stay separate nodes around their centres: identical wheels then share one mesh (dedup)
  for (const p of byRole(rest, 'wheel')) { const w = wheelOf(p); g.push({ lod: 'near', name: w.name, mat: 'tyre', part: w.part, at: w.center }); }
  return g;
}
function farGroups(parts, v) {
  const sloppy = (p, tris) => {
    if (!p) return null;
    const target = Math.max(3, Math.floor(tris) * 3);
    if (p.idx.length <= target) return p;
    const [idx] = meshopt.MeshoptSimplifier.simplifySloppy(p.idx, p.pos, 3, null, target, 1);
    return compact({ ...p, idx });
  };
  const fine = (p, tris, err = 0.05) => (p ? simplify(p, tris / (p.idx.length / 3), { free: true, error: err, nw: 0.2 }) : null);
  const T = v.far;
  const paint = fine(merge(byRole(parts, 'paint'), 'paint'), T * 0.5, 0.2);
  const out = [];
  if (v.box) {
    out.push({ lod: 'far', name: 'paint', mat: 'paint', part: splitPart(paint, (x) => x > v.box), uv: false });
    out.push({ lod: 'far', name: 'paint_box', mat: 'paint', part: splitPart(paint, (x) => x <= v.box), uv: false });
  } else out.push({ lod: 'far', name: 'paint', mat: 'paint', part: paint, uv: false });
  out.push({ lod: 'far', name: 'trim', mat: 'trim', part: sloppy(merge([...byRole(parts, 'bottom', 'trim'), ...byRole(parts, 'lamp')], 'trim'), T * 0.17), uv: false });
  out.push({ lod: 'far', name: 'glass', mat: 'glass', part: fine(merge(byRole(parts, 'glass'), 'glass'), T * 0.08, 0.1), uv: false });
  out.push({ lod: 'far', name: 'wheels', mat: 'tyre', part: merge(byRole(parts, 'wheel').map((w) => sloppy(w, T * 0.06)), 'wheels'), uv: false });
  if (process.env.VEH_DEBUG) console.log('far', out.map((g) => g.name + ':' + (g.part ? g.part.idx.length / 3 : 0)).join(' '));
  return out;
}

function meta(v, info, box, wheels, near, far, srcTris, parts) {
  const r = (x) => +x.toFixed(3);
  const L = box.max[0] - box.min[0], W = box.max[2] - box.min[2], H = box.max[1];
  const axF = Math.max(...wheels.map((w) => w.center[0])), axR = Math.min(...wheels.map((w) => w.center[0]));
  return {
    key: v.key, file: v.key + '.glb', scale: v.scale,
    size: [r(L), r(W), r(H)], min: box.min.map(r), max: box.max.map(r),
    axles: [r(axF), r(axR)], tyre: { r: r(Math.max(...wheels.map((w) => w.r))), rim: r(Math.max(...wheels.map((w) => w.rim))) },
    fit: { box: v.fit, over: [r(L - v.fit[0]), r(W - v.fit[1]), r(H - v.fit[2])] },
    tris: { source: srcTris, near: triCount(near.map((g) => g.part)), far: triCount(far.map((g) => g.part)) },
    nodes: { near: near.map((g) => g.name), far: far.map((g) => g.name) }, ids: IDS,
    wheels: Object.fromEntries(wheels.map((w) => [w.name, { center: w.center, r: w.r, rim: w.rim }])),
    glass: [...new Set(parts.filter((p) => p.role === 'glass').map((p) => p.glassName))],
    source: { name: info.name, author: info.author, displayName: info.displayName, url: info.url, license: info.license?.label, licenseUrl: info.license?.url, uid: info.uid },
  };
}

async function finish(doc, I, file) {
  await doc.transform(fn.dedup(), fn.prune({ keepAttributes: true, keepLeaves: true }),
    fn.quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8, quantizeGeneric: 8 }),
    fn.reorder({ encoder: meshopt.MeshoptEncoder, target: 'size' }));
  doc.createExtension((await import('./vehicle-asset-lib.mjs')).ext.EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: 'filter' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await I.write(file, doc);
}

const I = await io();
const keys = opt('keys')?.split(',');
const metaPath = path.join(OUT, 'vehicles.json');
const all = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
for (const v of VEHICLES.filter((x) => !keys || keys.includes(x.key))) {
  const m = await prepVehicle(v, I);
  all[v.key] = m;
  console.log(v.key, 'tris', JSON.stringify(m.tris), 'size', m.size, 'over', m.fit.over, (m.bytes / 1024).toFixed(1) + ' KB');
}
if (!opt('keys') || args.includes('--atlas')) {
  const bytes = await buildAtlas(SRC, VEHICLES, path.join(OUT, 'atlas.webp'));
  all.atlas = { file: 'atlas.webp', bytes, tiles: ATLAS_TILES };
  console.log('atlas', (bytes / 1024).toFixed(1) + ' KB');
}
fs.writeFileSync(metaPath, JSON.stringify(all, null, 1));
