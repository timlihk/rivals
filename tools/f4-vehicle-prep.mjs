// Prepares a downloaded vehicle model (Sketchfab, CC-BY: CREDITS.md) as a prop glb for the pack-only group
// `f4vehicles`: unwanted parts dropped (maker's badges, cabin fittings behind dark glass), number plates and operator
// marks painted out, plain-colour materials gathered on one palette texture, the mesh simplified, the car laid
// along +x at life size with its wheels on y = 0, textures as WebP, attributes quantised.
// Round 6 (tools/p6-vehicle-lib.mjs): the window glass leaves the model and is written as panes to
// src/vpanes_<key>.js (the game draws and breaks them, src/vehicle_model_panes.js), a dark lining goes inside the
// glass line, doors are shut, and the double-deck bus is painted in a livery of its own.
//   RIVALS_GLTF_MODULES=<dir>/node_modules node tools/f4-vehicle-prep.mjs <taxi|minibus|bus|coach> <in.glb> <out.glb>
// The module directory is the one tools/f4-tree-reduce.mjs describes (sharp comes with it).
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { splitByTexel, takeGlass, doorLeaves, linerTris, paintLivery, addTriangles, boxTris, paneRecord } from './p6-vehicle-lib.mjs';
import { atlasModel, stretchX } from './p6-atlas.mjs';
import { LIVERY } from './p6-livery.mjs';

const mods = process.env.RIVALS_GLTF_MODULES;
if (!mods) throw new Error('set RIVALS_GLTF_MODULES (see tools/f4-tree-reduce.mjs)');
const req = createRequire(path.join(path.resolve(mods), 'x.js'));
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const { weld, prune, dedup, flatten, join, simplify, palette, quantize, textureCompress, getBounds, transformMesh, unpartition } = req('@gltf-transform/functions');
const { MeshoptSimplifier } = req('meshoptimizer');
const sharp = req('sharp');

// Finish by material class: [roughness, metalness]. A glTF exported from a game rip of roughness 1 reads as chalk.
const FIN = { paint: [0.32, 0.0], glass: [0.06, 0.0], tyre: [0.9, 0], trim: [0.55, 0], chrome: [0.22, 1], lamp: [0.2, 0], steel: [0.45, 0.8] };

// Paints rectangles of a texture: rects [[x0, y0, x1, y1, [r, g, b, a]] ...] in 0..1 of the image (y down).
async function paint(tex, rects, size) {
  const base = sharp(Buffer.from(tex.getImage())).ensureAlpha();
  const meta = await base.metadata(), W = size || meta.width, H = size ? Math.round(meta.height * size / meta.width) : meta.height;
  const over = rects.map(([x0, y0, x1, y1, c]) => ({
    input: { create: { width: Math.max(1, Math.round((x1 - x0) * W)), height: Math.max(1, Math.round((y1 - y0) * H)), channels: 4, background: { r: c[0], g: c[1], b: c[2], alpha: c[3] ?? 1 } } },
    left: Math.round(x0 * W), top: Math.round(y0 * H), blend: (c[3] ?? 1) < 1 ? 'dest-in' : 'over',
  }));
  // 'dest-in' with a clear patch would clear everything else: clear patches are cut by hand below
  const img = await base.resize(W, H).raw().toBuffer({ resolveWithObject: true });
  for (const [x0, y0, x1, y1, c] of rects) {
    for (let y = Math.round(y0 * H); y < Math.round(y1 * H); y++) for (let x = Math.round(x0 * W); x < Math.round(x1 * W); x++) {
      const i = (y * W + x) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = Math.round((c[3] ?? 1) * 255);
    }
  }
  void over;
  tex.setImage(new Uint8Array(await sharp(img.data, { raw: img.info }).png().toBuffer())).setMimeType('image/png');
}

// Every pixel through fn(r, g, b, a) -> [r, g, b, a].
async function remap(tex, fn) {
  const img = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < img.data.length; i += 4) { const o = fn(img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]); img.data[i] = o[0]; img.data[i + 1] = o[1]; img.data[i + 2] = o[2]; img.data[i + 3] = o[3]; }
  tex.setImage(new Uint8Array(await sharp(img.data, { raw: img.info }).png().toBuffer())).setMimeType('image/png');
}

const MODELS = {
  // Saloon taxi. Kept: the roof lamp, the TAXI door lettering and the seat badge. Gone: maker's badge and model name, the plate's
  // number, a booking-app sticker and a phone number.
  taxi: {
    length: 4.7, tris: 9000, error: 0.006, drop: ['Toyota_logo_bull', 'vehicle_brakes0', 'vehicle_brakes1', 'vehicle_brakes2_var0', 'crown_com_exhaust0'],
    set: {
      crown_com_paint0_new0: { c: [0.42, 0.015, 0.012], f: 'paint' }, crown_com_paint0_new1: { c: [0.62, 0.63, 0.64], f: 'paint' },
      crown_com_glass2: { c: [0.015, 0.03, 0.045], f: 'glass' }, crown_com_glass0: { c: [0.5, 0.52, 0.5], f: 'lamp', opaque: true },
      crown_com_misc0: { c: [0.02, 0.02, 0.022], f: 'trim' }, crown_com_misc1: { c: [0.55, 0.56, 0.57], f: 'chrome' },
      crown_com_tire0: { c: [0.02, 0.02, 0.02], f: 'tyre' }, crown_com_bbs0: { c: [0.42, 0.43, 0.44], f: 'steel' },
      crown_com_emission0a: { c: [0.8, 0.3, 0.03], f: 'lamp' }, crown_com_emission0: { c: [0.75, 0.75, 0.72], f: 'lamp' }, crown_com_emission1: { c: [0.4, 0.01, 0.01], f: 'lamp' },
    },
    glass: { mats: ['crown_com_glass2'], minArea: 0.03 },
    tex: { crown_com_decal0: (t) => paint(t, [[0, 0, 0.5, 0.5, [0, 0, 0, 0]], [0.5, 0, 1, 0.12, [0, 0, 0, 0]], [0.5, 0.12, 1, 0.5, [0, 0, 0, 0]]], 512) },
    specks: { box: [-2.45, 0.8, -0.8, -2.1, 1.05, 0.8], max: 0.34 }, // the model name in raised letters on the boot lid
  },
  // Light bus. White body to cream, the roof above the windows to green (the public light bus livery).
  minibus: {
    length: 6.99, tris: 8000, error: 0.006, drop: [],
    set: { 'Material_-4': { c: [0.03, 0.03, 0.035], f: 'trim' }, Material_0: { f: 'paint' } },
    tex: { Material_0: (t) => remap(t, (r, g, b, a) => (r > 225 && g > 225 && b > 225 ? [226, 214, 178, a] : r < 60 && g < 60 && b < 80 ? [10, 13, 17, a] : [r, g, b, a])) },
    roof: { mat: 'Material_0', above: 0.795, c: [0.035, 0.2, 0.09] },
    cut: [[3.1, 0.7, -0.3, 3.6, 1.0, 0.3]], // the maker's badge on the nose
    behind: 0.25, dark: { mat: 'Material_0', test: (r, g, b) => r < 60 && g < 60 && b < 80 }, glass: { mats: ['glass_cut'], minArea: 0.12, keep: (q) => q[1] < 1.0 || q[5] - q[2] < 0.3 && q[3] - q[0] < 0.3 }, // not glass: dark trim low on the body, the mirror heads
  },
  // Double-deck bus. The cabin fittings behind the dark glass go; the operator's mark and the maker's names are painted out.
  bus: {
    length: 12.0, tris: 10000, error: 0.006, drop: ['Cseat', 'seat', 'tube', 'wheelchair', 'prop1', 'prop2', 'cell', 'stair', 'support', 'inWall', 'wall1', 'floor', 'backbase', 'door'],
    set: { wins: { c: [0.012, 0.016, 0.02], f: 'glass', opaque: true }, door: { opaque: true } },
    tex: { bus_f: (t) => paint(t, [[0.745, 0.285, 0.845, 0.445, [203, 178, 150, 1]], [0.66, 0.355, 0.775, 0.4, [203, 178, 150, 1]], [0.69, 0.715, 0.745, 0.795, [38, 38, 38, 1]]]) },
    texSize: 1024, small: 512, glass: { mats: ['wins'] }, livery: 'bus',
    doors: [{ x0: 0.12, x1: 1.46, y0: 0.54, y1: 2.58, z: -1.225 }, { x0: 4.26, x1: 5.44, y0: 0.54, y1: 2.58, z: -1.225 }],
    // the rear, blank on the model: upper-deck window, engine cover, lamps, a route box and a blank plate
    endPanes: [{ x: -6.035, y0: 3.7, y1: 4.38, z0: -0.88, z1: 0.88 }],
    extras: [
      { box: [-6.03, 3.63, -0.95, -5.98, 4.45, 0.95], c: [0.02, 0.02, 0.022], rough: 0.6 }, { box: [-6.022, 0.78, -0.86, -5.98, 1.5, 0.86], c: [0.035, 0.035, 0.04], rough: 0.7 },
      { box: [-6.03, 1.7, -1.2, -5.98, 2.12, -1.04], c: [0.42, 0.015, 0.015], rough: 0.25 }, { box: [-6.03, 1.7, 1.04, -5.98, 2.12, 1.2], c: [0.42, 0.015, 0.015], rough: 0.25 },
      { box: [-6.03, 2.14, -1.2, -5.98, 2.34, -1.04], c: [0.75, 0.33, 0.02], rough: 0.25 }, { box: [-6.03, 2.14, 1.04, -5.98, 2.34, 1.2], c: [0.75, 0.33, 0.02], rough: 0.25 },
      { box: [-6.03, 2.78, -0.36, -5.98, 3.12, 0.36], c: [0.03, 0.035, 0.04], rough: 0.4 }, { box: [-6.028, 0.42, -0.26, -5.98, 0.56, 0.26], c: [0.78, 0.62, 0.06], rough: 0.5 },
    ],
  },
  // Single-deck coach for the school's bus bay. Seats go (dark glass); the blue wheel paint to grey.
  coach: {
    length: 11.4, tris: 16000, error: 0.007, drop: ['seat', 'wood', '1616862037160'],
    set: { glass: { c: [0.02, 0.035, 0.045], f: 'glass', opaque: true }, chrome: { f: 'chrome', c: [0.6, 0.6, 0.6] }, rezina: { f: 'tyre' }, black: { f: 'trim' }, material: { f: 'paint' }, material_4: { f: 'trim' }, standard: { f: 'paint' }, standard11111: { f: 'chrome', c: [0.6, 0.6, 0.6] } },
    tex: { material_4: (t) => remap(t, (r, g, b, a) => (b > r + 40 && b > 90 ? (() => { const v = Math.round((r + g + b) / 3 * 0.9); return [v, v, v + 4, a]; })() : [r, g, b, a])) },
    texSize: 1024, glass: { mats: ['glass'], minArea: 0.08 },
  },
};
// Round 6: a small 1980s hatchback for Old Town ("Yugo Koral 45", CC-BY, CREDITS.md). One file, one material: its
// textures are tiles of one atlas, the body three times over in three paints (red as made, pale, blue: the red
// read as the paint's shade so dirt and edges stay), and the game picks a paint by shifting u. The maker's name,
// the model name and the bonnet emblem are painted over with the panel beside them. Old Town collides a car as
// a 4.4 m box: the body is drawn 4.3 m long, stretched between and beyond the wheels, which stay round.
const repaint = (to) => (r, g, b, a) => {
  if (!(r > g * 1.7 && r > b * 1.7 && r > 40)) return [r, g, b, a];
  const k = r / 150; return [Math.min(255, to[0] * k), Math.min(255, to[1] * k), Math.min(255, to[2] * k), a].map(Math.round);
};
// patches [x, y, w, h] filled with the paint sampled at [sx, sy] (pixels of the 1024 texture): the maker's name on
// the tail, the model name on the wing, the emblem on the bonnet
const BADGES = [[950, 490, 18, 44, 958, 546], [818, 860, 16, 60, 811, 880], [607, 451, 21, 24, 642, 462]];
async function unbadge(image) {
  const img = await sharp(Buffer.from(image)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), W = img.info.width, f = W / 1024;
  for (const [dx, dy, w, h, sx, sy] of BADGES.map((q) => q.map((v) => Math.round(v * f)))) {
    const c = [0, 0, 0];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (let k = 0; k < 3; k++) c[k] += img.data[((sy + y) * W + sx + x) * 4 + k] / 9;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = ((dy + y) * W + dx + x) * 4; for (let k = 0; k < 3; k++) img.data[d + k] = Math.round(c[k]); }
  }
  return { data: img.data, info: img.info };
}
// the same patches of the normal map laid flat: the letters are pressed into it too
async function unbadgeNormal(image) {
  const img = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), W = img.info.width, f = W / 1024, ch = img.info.channels;
  for (const [dx, dy, w, h] of BADGES.map((q) => q.map((v) => Math.round(v * f)))) for (let y = -2; y < h + 2; y++) for (let x = -2; x < w + 2; x++) {
    const d = ((dy + y) * W + dx + x) * ch; img.data[d] = 128; img.data[d + 1] = 128; img.data[d + 2] = 255;
  }
  return sharp(img.data, { raw: img.info }).png().toBuffer();
}
const bodyPaint = (to) => async (image) => {
  const img = await unbadge(image);
  if (to) { const fn = repaint(to); for (let i = 0; i < img.data.length; i += 4) { const o = fn(img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]); img.data[i] = o[0]; img.data[i + 1] = o[1]; img.data[i + 2] = o[2]; } }
  return sharp(img.data, { raw: img.info }).png().toBuffer();
};
Object.assign(MODELS, {
  hatch: {
    liner: false, // it has an interior
    length: 3.665, tris: 9000, error: 0.006, drop: [],
    set: { M_Yugo45_Dijelovi: { opaque: true }, M_Yugo45_Prozori: { c: [0.02, 0.03, 0.04], f: 'glass', opaque: true } },
    stretch: { keep: [[-1.56, -0.78], [0.82, 1.6]], to: 4.3 },
    cut: [[1.8, 0.78, -0.07, 2.16, 1.0, 0.07]], // the maker's emblem on the nose
    texSize: 4096, small: 4096, glass: { mats: ['M_Yugo45_Prozori'], minArea: 0, rest: false },
    atlas: {
      tile: 768, small: 384, cols: 3, rows: 2,
      tiles: [
        { mat: 'M_Yugo45_Karoserija', col: 0, row: 0, paints: [bodyPaint(null), bodyPaint([186, 178, 150]), bodyPaint([62, 92, 120])], normal: unbadgeNormal, finish: FIN.paint },
        { mat: 'M_Yugo45_Dijelovi', col: 0, row: 1 }, { mat: 'M_Yugo45_Unutrasnjost', col: 1, row: 1, finish: FIN.trim }, { mat: 'M_Yugo45_Gume', col: 2, row: 1 },
      ],
    },
  },
});

const [kind, src, dest] = process.argv.slice(2);
const cfg = MODELS[kind];
if (!cfg || !src || !dest) throw new Error('usage: f4-vehicle-prep.mjs <' + Object.keys(MODELS).join('|') + '> <in.glb> <out.glb>');
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src), root = doc.getRoot();

for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  if (cfg.drop.includes(prim.getMaterial()?.getName())) prim.dispose();
  else { prim.setAttribute('COLOR_0', null); prim.setAttribute('TEXCOORD_1', null); }
}
for (const m of root.listMaterials()) {
  const s = cfg.set[m.getName()] || {};
  if (s.c) m.setBaseColorFactor([...s.c, 1]);
  if (s.f) { m.setRoughnessFactor(FIN[s.f][0]).setMetallicFactor(FIN[s.f][1]); m.setMetallicRoughnessTexture(null); }
  if (s.opaque || s.f) m.setAlphaMode(m.getAlphaMode() === 'MASK' ? 'MASK' : 'OPAQUE');
  m.setEmissiveFactor([0, 0, 0]).setEmissiveTexture(null).setOcclusionTexture(null);
  if (cfg.tex?.[m.getName()] && m.getBaseColorTexture()) await cfg.tex[m.getName()](m.getBaseColorTexture());
  // extensions (specular, clearcoat ...) are not read by the game's prop loader
  for (const e of m.listExtensions()) m.setExtension(e.extensionName, null);
}
await doc.transform(prune(), flatten(), unpartition());
// node transforms into the vertices (a mesh used by several nodes gets a copy each), then:
// length along +x, life size, wheels on y = 0, centred
{
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const own = mesh.clone(); for (const prim of mesh.listPrimitives()) own.removePrimitive(prim).addPrimitive(prim.clone());
    for (const prim of own.listPrimitives()) for (const sem of prim.listSemantics()) prim.setAttribute(sem, prim.getAttribute(sem).clone());
    transformMesh(own, node.getWorldMatrix()); node.setMesh(own);
  }
  for (const node of root.listNodes()) node.setMatrix(I);
  const scene = root.listScenes()[0], bb = getBounds(scene), sx = bb.max[0] - bb.min[0], sz = bb.max[2] - bb.min[2];
  const alongZ = sz > sx, k = cfg.length / Math.max(sx, sz), cx = (bb.min[0] + bb.max[0]) / 2, cz = (bb.min[2] + bb.max[2]) / 2;
  // a quarter turn about y when the car lies along z: x' = z, z' = -x
  const mat = alongZ ? [0, 0, -k, 0, 0, k, 0, 0, k, 0, 0, 0, -cz * k, -bb.min[1] * k, cx * k, 1] : [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -cx * k, -bb.min[1] * k, -cz * k, 1];
  for (const node of root.listNodes()) if (node.getMesh()) transformMesh(node.getMesh(), mat);
  if (cfg.mirror) for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    // left to right: z and the normals' z turn over, and so does every triangle's winding
    for (const sem of ['POSITION', 'NORMAL']) { const a = prim.getAttribute(sem); if (!a) continue; const arr = a.getArray().slice(); for (let i = 2; i < arr.length; i += 3) arr[i] = -arr[i]; a.setArray(arr); }
    const n = prim.getAttribute('POSITION').getCount(), idx = prim.getIndices() ? Array.from(prim.getIndices().getArray()) : [...Array(n).keys()];
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(idx)).setBuffer(root.listBuffers()[0]));
  }
}
if (cfg.stretch) {
  const bb = getBounds(root.listScenes()[0]), free = (bb.max[0] - bb.min[0]) - cfg.stretch.keep.reduce((t, k) => t + k[1] - k[0], 0);
  const by = 1 + (cfg.stretch.to - (bb.max[0] - bb.min[0])) / free, done = new Set();
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION'); if (done.has(a)) continue; done.add(a);
    const arr = a.getArray().slice(); for (let i = 0; i < arr.length; i += 3) arr[i] = stretchX(arr[i], cfg.stretch.keep, by); a.setArray(arr);
  }
}
await doc.transform(weld(), join({ keepNamed: false }));
if (cfg.cut) {
  // triangles wholly inside a box [x0, y0, z0, x1, y1, z1] (final metres) are removed
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const idx = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), keep = [];
    const inside = (v) => cfg.cut.some((c) => pos[v * 3] > c[0] && pos[v * 3] < c[3] && pos[v * 3 + 1] > c[1] && pos[v * 3 + 1] < c[4] && pos[v * 3 + 2] > c[2] && pos[v * 3 + 2] < c[5]);
    for (let i = 0; i < idx.length; i += 3) if (!(inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2]))) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(keep)).setBuffer(root.listBuffers()[0]));
  }
}
if (cfg.specks) {
  // small separate pieces (raised lettering) wholly inside a box are removed: pieces are triangles joined through
  // corners at the same place, and a piece goes when it is no larger than `max` metres
  const K = cfg.specks, c = K.box;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const idx = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), n = pos.length / 3;
    const at = new Map(), parent = new Uint32Array(n);
    for (let v = 0; v < n; v++) { const k = `${Math.round(pos[v * 3] * 5e3)},${Math.round(pos[v * 3 + 1] * 5e3)},${Math.round(pos[v * 3 + 2] * 5e3)}`; if (!at.has(k)) at.set(k, v); parent[v] = at.get(k); }
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); parent[find(idx[i + 1])] = a; parent[find(idx[i + 2])] = a; }
    const box = new Map();
    for (let i = 0; i < idx.length; i++) {
      const v = idx[i], id = find(v); let q = box.get(id); if (!q) box.set(id, q = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      for (let k = 0; k < 3; k++) { q[k] = Math.min(q[k], pos[v * 3 + k]); q[k + 3] = Math.max(q[k + 3], pos[v * 3 + k]); }
    }
    const gone = (q) => q[0] > c[0] && q[1] > c[1] && q[2] > c[2] && q[3] < c[3] && q[4] < c[4] && q[5] < c[5] && Math.max(q[3] - q[0], q[4] - q[1], q[5] - q[2]) <= K.max;
    const keep = [];
    for (let i = 0; i < idx.length; i += 3) if (!gone(box.get(find(idx[i])))) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(keep)).setBuffer(root.listBuffers()[0]));
  }
}
if (cfg.roof) {
  // triangles of the body wholly above `above` (share of the height) move to a material of their own colour
  const h = getBounds(root.listScenes()[0]).max[1], src0 = root.listMaterials().find((m) => m.getName() === cfg.roof.mat);
  const green = doc.createMaterial('roof').setBaseColorFactor([...cfg.roof.c, 1]).setRoughnessFactor(FIN.paint[0]).setMetallicFactor(0);
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (prim.getMaterial() !== src0) continue;
    const idx = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), up = [], low = [];
    for (let i = 0; i < idx.length; i += 3) {
      const top = Math.min(pos[idx[i] * 3 + 1], pos[idx[i + 1] * 3 + 1], pos[idx[i + 2] * 3 + 1]) > cfg.roof.above * h;
      (top ? up : low).push(idx[i], idx[i + 1], idx[i + 2]);
    }
    const acc = (a) => doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(a)).setBuffer(root.listBuffers()[0]);
    const roof = prim.clone().setMaterial(green).setIndices(acc(up));
    prim.setIndices(acc(low));
    mesh.addPrimitive(roof);
  }
}
// round 6: glass out as panes, doors shut, a lining inside, the livery
let panes = [];
{
  const host = root.listMeshes()[0], flat = (name, c, rough = 0.9) => doc.createMaterial(name).setBaseColorFactor([...c, 1]).setRoughnessFactor(rough).setMetallicFactor(0);
  if (cfg.dark) process.stdout.write(`dark glass in the picture: ${await splitByTexel(doc, sharp, cfg.dark.mat, 'glass_cut', cfg.dark.test)} triangles\n`);
  if (cfg.glass) panes = takeGlass(doc, cfg.glass);
  // rest: false drops what the glass materials still hold (slivers that made no pane)
  if (cfg.glass?.rest === false) for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) if (cfg.glass.mats.includes(prim.getMaterial()?.getName())) prim.dispose();
  if (panes.some((p) => p.side)) {
    // the body's middle to z = 0 (the box is off-centre where a mirror arm sticks out): model and panes together
    const long = (p) => { const xs = p.tris.flat().map((q) => q[0]); return Math.max(...xs) - Math.min(...xs) > 0.5; };
    const zs = panes.filter((p) => p.side && long(p)).flatMap((p) => p.tris.flat()).map((p) => p[2]), mid = (Math.min(...zs) + Math.max(...zs)) / 2;
    const moved = new Set(); // primitives split off one another share their corners: each list moves once
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) { const a = prim.getAttribute('POSITION'); if (moved.has(a)) continue; moved.add(a); const arr = a.getArray().slice(); for (let i = 2; i < arr.length; i += 3) arr[i] -= mid; a.setArray(arr); }
    for (const p of panes) p.tris = p.tris.map((t) => t.map((q) => [q[0], q[1], q[2] - mid])); // fresh corners: clipped pieces share theirs
    for (const d of cfg.doors || []) d.z -= mid;
  }
  if (cfg.doors) {
    const trim = flat('door_trim', [0.025, 0.025, 0.028], 0.6);
    for (const d of cfg.doors) { const made = doorLeaves(d); addTriangles(doc, host, trim, made.frame); panes.push(...made.panes); }
  }
  // plain parts added to the model (a rear the maker left blank): boxes [x0, y0, z0, x1, y1, z1] in a flat colour,
  // and flat panes across an end { x, y0, y1, z0, z1 }
  (cfg.extras || []).forEach((e, i) => addTriangles(doc, host, flat('extra' + i, e.c, e.rough ?? 0.5), boxTris(e.box)));
  for (const e of cfg.endPanes || []) {
    const q = [[e.x, e.y0, e.z0], [e.x, e.y0, e.z1], [e.x, e.y1, e.z1], [e.x, e.y1, e.z0]];
    panes.push({ side: false, tris: [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] });
  }
  // behind: a model whose body is a closed wall just behind its glass: the light-painted wall up to `behind` m inside each
  // pane's outline turns dark (triangles that cross the outline are cut along it), so a broken pane opens on darkness
  if (cfg.behind) {
    const boxes = panes.map((p) => { const q = p.tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...q.map((v) => v[k]))), hi = [0, 1, 2].map((k) => Math.max(...q.map((v) => v[k]))); return { p, lo, hi }; });
    let gone = 0;
    const dark = flat('behind', [0.012, 0.012, 0.014], 1), moved = [];
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
      const tex = prim.getMaterial()?.getBaseColorTexture(), uv = prim.getAttribute('TEXCOORD_0');
      if (!tex || !uv) continue;
      const img = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const light = (v) => { const e = uv.getElement(v, []), px = Math.min(img.info.width - 1, Math.floor((e[0] - Math.floor(e[0])) * img.info.width)), py = Math.min(img.info.height - 1, Math.floor((e[1] - Math.floor(e[1])) * img.info.height)); return img.data[(py * img.info.width + px) * 3] > 180; };
      const idx = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), keep = [];
      // depth: the corner lies in the band just behind pane bx (and level with it); span: the two axes of its outline
      const depth = (q, { p, lo, hi }) => {
        const [x, y, z] = q, e = 0.02, d = cfg.behind;
        if (y < lo[1] - e || y > hi[1] + e) return false;
        if (p.side) return Math.abs(z) < Math.abs(z > 0 ? hi[2] : lo[2]) + 0.004 && Math.abs(z) > Math.min(Math.abs(lo[2]), Math.abs(hi[2])) - d && Math.sign(z) === Math.sign(lo[2] + hi[2]);
        return Math.abs(x) < Math.max(Math.abs(lo[0]), Math.abs(hi[0])) + 0.004 && Math.abs(x) > Math.min(Math.abs(lo[0]), Math.abs(hi[0])) - d && Math.sign(x) === Math.sign(lo[0] + hi[0]);
      };
      const names = prim.listSemantics(), acc = names.map((n) => prim.getAttribute(n)), sizes = acc.map((a) => a.getElementSize());
      const vert = (v) => acc.map((a) => a.getElement(v, []));
      const mix = (a, b, t) => a.map((ea, n) => ea.map((x, k) => x + (b[n][k] - x) * t));
      const P = names.indexOf('POSITION');
      // the part of a convex polygon where coordinate k is on the `sign` side of `at` (Sutherland-Hodgman)
      const clip = (poly, k, at, sign) => {
        const out = [];
        for (let n = 0; n < poly.length; n++) {
          const a = poly[n], b = poly[(n + 1) % poly.length], da = (a[P][k] - at) * sign, db = (b[P][k] - at) * sign;
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) out.push(mix(a, b, da / (da - db)));
        }
        return out.length >= 3 ? out : null;
      };
      const added = []; // whole new triangles of this primitive: three corners of all attributes each
      for (let i = 0; i < idx.length; i += 3) {
        const tri = [idx[i], idx[i + 1], idx[i + 2]];
        if (!light(tri[0])) { keep.push(...tri); continue; }
        let rest = [tri.map(vert)], cut = false;
        for (const bx of boxes) {
          const k = bx.p.side ? 0 : 2, e = 0.02, next = [];
          for (const poly of rest) {
            if (!poly.every((c) => depth(c[P], bx))) { next.push(poly); continue; }
            // split off what lies outside the outline along k, then above and below it; what is left is behind the pane
            let inPart = poly;
            for (const [kk, at, sign] of [[k, bx.lo[k] - e, 1], [k, bx.hi[k] + e, -1], [1, bx.lo[1] - e, 1], [1, bx.hi[1] + e, -1]]) {
              if (!inPart) break;
              const out = clip(inPart, kk, at, -sign);
              if (out) next.push(out);
              inPart = clip(inPart, kk, at, sign);
            }
            if (inPart) { cut = true; for (let n = 1; n + 1 < inPart.length; n++) moved.push([inPart[0][P], inPart[n][P], inPart[n + 1][P]]); gone++; }
          }
          rest = next;
        }
        if (!cut) { keep.push(...tri); continue; }
        for (const poly of rest) for (let n = 1; n + 1 < poly.length; n++) { const t = [poly[0], poly[n], poly[n + 1]], a = t[0][P], b2 = t[1][P], c = t[2][P];
          const ar = Math.hypot((b2[1] - a[1]) * (c[2] - a[2]) - (b2[2] - a[2]) * (c[1] - a[1]), (b2[2] - a[2]) * (c[0] - a[0]) - (b2[0] - a[0]) * (c[2] - a[2]), (b2[0] - a[0]) * (c[1] - a[1]) - (b2[1] - a[1]) * (c[0] - a[0]));
          if (ar > 1e-8) added.push(t); }
      }
      if (keep.length !== idx.length || added.length) {
        const count = acc[0].getCount(), buf = root.listBuffers()[0];
        if (added.length) names.forEach((n, ai) => {
          const old = acc[ai], norm = old.getNormalized(), arr = new Float32Array((count + added.length * 3) * sizes[ai]);
          for (let v = 0; v < count; v++) arr.set(old.getElement(v, []), v * sizes[ai]);
          added.forEach((t, ti) => t.forEach((c, ci) => arr.set(c[ai], (count + ti * 3 + ci) * sizes[ai])));
          prim.setAttribute(n, doc.createAccessor().setType(old.getType()).setArray(arr).setBuffer(buf));
          void norm;
        });
        for (let n = 0; n < added.length * 3; n++) keep.push(count + n);
        prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(keep)).setBuffer(buf));
      }
    }
    if (moved.length) addTriangles(doc, host, dark, moved);
    process.stdout.write(`wall behind the glass: ${gone} triangles turned dark\n`);
  }
  if (panes.length && cfg.liner !== false) addTriangles(doc, host, flat('liner', [0.012, 0.012, 0.014], 1), linerTris(panes));
  if (cfg.livery) {
    const L = LIVERY[cfg.livery];
    for (const m of L.from) process.stdout.write(`paint of ${m}: ${await splitByTexel(doc, sharp, m, 'paint_cut', L.isPaint)} triangles\n`);
    process.stdout.write(`livery on ${await paintLivery(doc, sharp, { mat: 'paint_cut', svg: L.svg, W: L.W, H: L.H })} triangles\n`);
    for (const [m, fn] of Object.entries(L.tex || {})) { const t = root.listMaterials().find((q) => q.getName() === m)?.getBaseColorTexture(); if (t) await fn(t, sharp); }
  }
}
if (cfg.atlas) process.stdout.write(`atlas: ${await atlasModel(doc, sharp, cfg.atlas)} triangles on one material\n`);
const before = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
await doc.transform(palette({ min: 2 }), prune(), join({ keepNamed: false }), weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, cfg.tris / before), error: cfg.error || 0.004, lockBorder: !!cfg.livery }), prune(), dedup());
if (cfg.both) {
  // panes modelled one-sided and seen from both sides: a second copy turned over, with its own turned normals
  // (after the simplifier, which would fold the two coincident sheets into each other)
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (!cfg.both.includes(prim.getMaterial()?.getName())) continue;
    const idx = Array.from(prim.getIndices().getArray()), n = idx.length, count = prim.getAttribute('POSITION').getCount();
    for (const sem of prim.listSemantics()) {
      const at = prim.getAttribute(sem), size = at.getElementSize(), from = at.getArray(), to = new Float32Array(count * 2 * size);
      for (let i = 0; i < count * size; i++) { to[i] = from[i]; to[count * size + i] = sem === 'NORMAL' ? -from[i] : from[i]; }
      prim.setAttribute(sem, doc.createAccessor().setType(at.getType()).setArray(to).setBuffer(root.listBuffers()[0]));
    }
    for (let i = 0; i < n; i += 3) idx.push(idx[i] + count, idx[i + 2] + count, idx[i + 1] + count);
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(idx)).setBuffer(root.listBuffers()[0]));
  }
}
for (const t of root.listTextures()) if (!t.getName()) t.setName('t' + root.listTextures().indexOf(t));
// the painted livery keeps its own size (lettering): put back after the pass that shrinks every picture
const painted = root.listTextures().filter((t) => t.getName() === 'livery').map((t) => [t, t.getImage()]);
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, resize: [cfg.texSize || 512, cfg.texSize || 512], pattern: /^(?!livery)/, slots: /baseColor/ }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, pattern: /^livery/, slots: /baseColor/ }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [cfg.small || 512, cfg.small || 512], slots: /normal|metallicRoughness/ }),
  quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }), prune(), dedup());
for (const [t, image] of painted) t.setImage(new Uint8Array(await sharp(Buffer.from(image)).resize({ width: 2048, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer())).setMimeType('image/webp');
const after = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
// the prop loader keeps a part only if it has position, normal and uv: an untextured part gets a plain uv
// (last of all: pruning drops a uv no texture reads)
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  if (prim.getAttribute('TEXCOORD_0')) continue;
  const n = prim.getAttribute('POSITION').getCount();
  prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(n * 2)).setBuffer(root.listBuffers()[0]));
}
await io.write(dest, doc);
const bb = getBounds(root.listScenes()[0]);
if (panes.length && !cfg.samePanes) {
  // the panes, and the box of the finished model (the game centres that box on the placement, as it does the model)
  const key = path.basename(dest, '.glb'), r = (v) => Math.round(v * 1000);
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', `vpanes_${key}.js`);
  fs.writeFileSync(file, `// Generated by tools/f4-vehicle-prep.mjs: the window glass of assets/props/${key}.glb in millimetres (model space:\n// nose to +x, wheels on y = 0), nine numbers a triangle, one list a pane; box: the model's bounds.\nexport default ${JSON.stringify({ box: [...bb.min.map(r), ...bb.max.map(r)], panes: paneRecord(panes) })};\n`);
  process.stdout.write(`${panes.length} panes, ${panes.reduce((s, p) => s + p.tris.length, 0)} triangles -> ${path.basename(file)}\n`);
}
process.stdout.write(`${path.basename(dest)}: ${before} -> ${after} triangles, ${root.listMaterials().length} materials, ${root.listTextures().length} textures, ` +
  `${(bb.max[0] - bb.min[0]).toFixed(2)} x ${(bb.max[1] - bb.min[1]).toFixed(2)} x ${(bb.max[2] - bb.min[2]).toFixed(2)} m\n`);
