// Geometry helpers for tools/vehicle-asset-prep.mjs: flattening a glTF scene into plain parts in
// vehicle space, texture sampling, per-part simplification and the output-document writer.
// A part: { name, mat, pos: Float32Array (xyz), nrm, uv (Float32Array xy or null), idx: Uint32Array,
//           col (Float32Array rgba linear, optional), aux (Float32Array 4, optional) }.
import { core, meshopt, sharp } from './vehicle-asset-lib.mjs';

const { MeshoptSimplifier } = meshopt;

// Every triangle primitive of the scene with its node's world matrix applied, then the uniform
// scale s and offset [ox, oy, oz] (vehicle space = (world + o) * s ... see place()).
export function flatten(doc) {
  const parts = [];
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const m = node.getWorldMatrix();
    const nm = normalMatrix(m);
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0');
      const n = P.getCount(), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = T ? new Float32Array(n * 2) : null;
      const e = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        P.getElement(i, e); xform(m, e, pos, i * 3, 1);
        if (N) { N.getElement(i, e); xform(nm, e, nrm, i * 3, 0); normalize(nrm, i * 3); }
        if (uv) { T.getElement(i, e); uv[i * 2] = e[0]; uv[i * 2 + 1] = e[1]; }
      }
      const I = p.getIndices();
      const idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
      if (det3(m) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      parts.push({ name: node.getName(), mat: p.getMaterial(), pos, nrm, uv, idx });
    }
  });
  return parts;
}
function xform(m, v, out, o, w) {
  out[o] = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * w;
  out[o + 1] = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * w;
  out[o + 2] = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * w;
}
function normalize(a, o) { const l = Math.hypot(a[o], a[o + 1], a[o + 2]) || 1; a[o] /= l; a[o + 1] /= l; a[o + 2] /= l; }
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
// inverse-transpose of the upper 3x3, as a 4x4 column-major matrix without translation
function normalMatrix(m) {
  const a = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], d = det3(m) || 1;
  const c = [a[4] * a[8] - a[5] * a[7], a[5] * a[6] - a[3] * a[8], a[3] * a[7] - a[4] * a[6],
    a[2] * a[7] - a[1] * a[8], a[0] * a[8] - a[2] * a[6], a[1] * a[6] - a[0] * a[7],
    a[1] * a[5] - a[2] * a[4], a[2] * a[3] - a[0] * a[5], a[0] * a[4] - a[1] * a[3]];
  return [c[0] / d, c[1] / d, c[2] / d, 0, c[3] / d, c[4] / d, c[5] / d, 0, c[6] / d, c[7] / d, c[8] / d, 0, 0, 0, 0, 1];
}

// Uniform scale about the origin, then translate.
export function place(part, s, [tx, ty, tz]) {
  const p = part.pos;
  for (let i = 0; i < p.length; i += 3) { p[i] = p[i] * s + tx; p[i + 1] = p[i + 1] * s + ty; p[i + 2] = p[i + 2] * s + tz; }
}
export function bounds(parts) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const pt of parts) for (let i = 0; i < pt.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pt.pos[i + k]); mx[k] = Math.max(mx[k], pt.pos[i + k]); }
  return { min: mn, max: mx };
}

// Decoded texture (RGBA8, sRGB as stored) for bilinear sampling, cached per glTF texture.
const TEX = new Map();
export async function decode(tex) {
  if (!tex) return null;
  if (TEX.has(tex)) return TEX.get(tex);
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const t = { data, w: info.width, h: info.height };
  TEX.set(tex, t);
  return t;
}
// Average of a small box around (u, v): the vertex colour stands for the texels around it.
export function sample(t, u, v, r = 2) {
  const out = [0, 0, 0, 0];
  let n = 0;
  const x0 = Math.round(((u % 1) + 1) % 1 * (t.w - 1)), y0 = Math.round(((v % 1) + 1) % 1 * (t.h - 1));
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = Math.min(t.w - 1, Math.max(0, x0 + dx)), y = Math.min(t.h - 1, Math.max(0, y0 + dy)), o = (y * t.w + x) * 4;
    for (let k = 0; k < 4; k++) out[k] += t.data[o + k];
    n++;
  }
  return out.map((c) => c / n / 255);
}
export const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// Keeps only the triangles for which keep(cx, cy, cz) is true (centroid test), as a new part.
export function splitPart(part, keep, name) {
  const idx = [];
  const p = part.pos;
  for (let i = 0; i < part.idx.length; i += 3) {
    let c = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const v = part.idx[i + k] * 3; c = [c[0] + p[v], c[1] + p[v + 1], c[2] + p[v + 2]]; }
    if (keep(c[0] / 3, c[1] / 3, c[2] / 3)) idx.push(part.idx[i], part.idx[i + 1], part.idx[i + 2]);
  }
  return idx.length ? compact({ ...part, name: name ?? part.name, idx: Uint32Array.from(idx) }) : null;
}

// Drops unreferenced vertices.
export function compact(part) {
  const n = part.pos.length / 3, map = new Int32Array(n).fill(-1);
  let k = 0;
  for (const i of part.idx) if (map[i] < 0) map[i] = k++;
  const pick = (a, w) => { if (!a) return a; const o = new Float32Array(k * w); for (let i = 0; i < n; i++) if (map[i] >= 0) for (let j = 0; j < w; j++) o[map[i] * w + j] = a[i * w + j]; return o; };
  return { ...part, pos: pick(part.pos, 3), nrm: pick(part.nrm, 3), uv: pick(part.uv, 2), col: pick(part.col, 4), aux: pick(part.aux, 4),
    idx: Uint32Array.from(part.idx, (i) => map[i]) };
}

// Simplifies a part to about ratio of its triangles, keeping UV and normal seams (attribute-aware),
// borders locked unless o.free (open borders between separate panels must not open gaps).
export function simplify(part, ratio, o = {}) {
  if (ratio >= 1) return part;
  const target = Math.max(3, Math.floor(part.idx.length * ratio / 3) * 3);
  const n = part.pos.length / 3, stride = 5, attr = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    attr.set(part.nrm.subarray(i * 3, i * 3 + 3), i * stride);
    if (part.uv) attr.set(part.uv.subarray(i * 2, i * 2 + 2), i * stride + 3);
  }
  const flags = o.free ? [] : ['LockBorder'];
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(part.idx, part.pos, 3, attr, stride,
    [o.nw ?? 0.5, o.nw ?? 0.5, o.nw ?? 0.5, part.uv ? 0.3 : 0, part.uv ? 0.3 : 0], null, target, o.error ?? 0.02, flags);
  return compact({ ...part, idx });
}

// Concatenates parts (same attribute layout) into one.
export function merge(parts, name) {
  parts = parts.filter(Boolean);
  if (!parts.length) return null;
  const has = (k) => parts.every((p) => p[k]);
  const cat = (k, w) => { if (!has(k)) return null; const o = new Float32Array(parts.reduce((s, p) => s + p.pos.length / 3, 0) * w); let at = 0; for (const p of parts) { o.set(p[k], at); at += p[k].length; } return o; };
  const idx = [];
  let base = 0;
  for (const p of parts) { for (const i of p.idx) idx.push(i + base); base += p.pos.length / 3; }
  return { name, mat: parts[0].mat, pos: cat('pos', 3), nrm: cat('nrm', 3), uv: cat('uv', 2), col: cat('col', 4), aux: cat('aux', 4), idx: Uint32Array.from(idx) };
}
export const triCount = (parts) => parts.filter(Boolean).reduce((s, p) => s + p.idx.length / 3, 0);

// Writes groups [{ lod: 'near'|'far', name, mat, part, at: [x,y,z] translation }] into a new document:
// scene root 'vehicle' > 'near' / 'far' > one node per group. Materials are plain named placeholders.
export function writeDoc(groups, matDefs, extras) {
  const doc = new core.Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene('vehicle');
  const root = doc.createNode('vehicle').setExtras(extras);
  scene.addChild(root);
  const mats = new Map();
  for (const [k, d] of Object.entries(matDefs)) {
    const m = doc.createMaterial(k).setBaseColorFactor(d.color).setRoughnessFactor(d.rough).setMetallicFactor(d.metal);
    if (d.blend) m.setAlphaMode('BLEND');
    if (d.vcol) m.setExtras({ vertexColors: true });
    mats.set(k, m);
  }
  const lods = {};
  for (const g of groups) {
    if (!g.part) continue;
    lods[g.lod] ??= doc.createNode(g.lod);
    const p = g.part, prim = doc.createPrimitive().setMaterial(mats.get(g.mat));
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
    prim.setAttribute('POSITION', acc('VEC3', p.pos)).setAttribute('NORMAL', acc('VEC3', p.nrm));
    if (p.uv && g.uv !== false) prim.setAttribute('TEXCOORD_0', acc('VEC2', p.uv));
    if (p.col) prim.setAttribute('COLOR_0', acc('VEC4', p.col));
    if (p.aux) prim.setAttribute('_AUX', acc('VEC4', p.aux));
    prim.setIndices(acc('SCALAR', p.idx.length / 3 * 3 && (p.pos.length / 3 < 65536 ? Uint16Array.from(p.idx) : p.idx)));
    const node = doc.createNode(g.name).setMesh(doc.createMesh(g.name).addPrimitive(prim));
    if (g.at) node.setTranslation(g.at);
    if (g.extras) node.setExtras(g.extras);
    lods[g.lod].addChild(node);
  }
  for (const k of ['near', 'far']) if (lods[k]) root.addChild(lods[k]);
  return doc;
}
