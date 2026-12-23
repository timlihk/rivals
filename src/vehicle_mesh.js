// Vehicle modelling kit, geometry side: turns a loft grid (vehicle_loft.js) into per-material pieces
// (inset glass with rubber seals, shut-line grooves), sweeps cross-sections along paths (bumpers,
// mouldings, rails) and gives every piece the shared vehicle vertex layout:
//   position, normal, color (linear rgb), aux (vec3: paint = dirt, metal, -; trim = rough, metal, glow;
//   glass = crazing, -, -), always indexed, so all pieces of one material batch together.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellTag, cellTris, capFan, gridIndex } from './vehicle_loft.js';

const _c = new THREE.Color();
// sRGB [r, g, b] -> linear [r, g, b] (vertex colours are linear).
export function lin(rgb) { _c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; }

// A three.js geometry in the vehicle layout: uv dropped, constant colour and aux, indexed.
export function vgeo(geo, rgb, aux = [0.6, 0, 0]) {
  const g = geo.index ? geo : withIndex(geo);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c.set(rgb, i * 3); a.set(aux, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aux', new THREE.BufferAttribute(a, 3));
  return g;
}
export function withIndex(g) {
  if (g.index) return g;
  const n = g.attributes.position.count, idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(idx);
  return g;
}

// Geometry from flat arrays; colorFn(p, n, k) -> { c: [r, g, b], a: [x, y, z] } per vertex.
export function fromArrays(pos, nor, idx, colorFn) {
  const n = pos.length / 3, c = new Float32Array(n * 3), a = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const r = colorFn([pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]], [nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]], k);
    c.set(r.c, k * 3); a.set(r.a, k * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aux', new THREE.BufferAttribute(a, 3));
  g.setIndex(idx);
  return g;
}

class Bucket {
  constructor() { this.pos = []; this.nor = []; this.idx = []; this.map = new Map(); }
  vert(key, p, n) {
    if (key !== null && this.map.has(key)) return this.map.get(key);
    const v = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    if (key !== null) this.map.set(key, v);
    return v;
  }
}

// Splits the closed grid into material classes. classify(i, j, info) -> class name, or null for a hole
// (info = { tag, hj, side, xa, xb }). opts.inset[cls] pushes that class in along the normal (m) and
// walls the step with class opts.seal[cls]; classes in opts.skip get the walls but no faces (an empty
// window frame); opts.cap = [rearClass, frontClass] (null = open end).
// Returns { cls: { pos, nor, idx } }.
export function gridMeshes(g, classify, opts = {}) {
  const inset = opts.inset || {}, seal = opts.seal || {}, skip = new Set(opts.skip || []), out = {};
  const B = (cls) => out[cls] || (out[cls] = new Bucket());
  const cls = [];
  for (let i = 0; i < g.S - 1; i++) {
    const row = [];
    for (let j = 0; j < g.R; j++) { const t = cellTag(g, j); row.push(classify(i, j, { ...t, xa: g.xs[i], xb: g.xs[i + 1] })); }
    cls.push(row);
  }
  const at = (k) => [g.pos[k * 3], g.pos[k * 3 + 1], g.pos[k * 3 + 2]];
  const nn = (k) => [g.nor[k * 3], g.nor[k * 3 + 1], g.nor[k * 3 + 2]];
  const moved = (k, d) => { const p = at(k), n = nn(k); return [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d]; };
  for (let i = 0; i < g.S - 1; i++) for (let j = 0; j < g.R; j++) {
    const c = cls[i][j];
    if (!c) continue;
    const b = B(c), d = inset[c] || 0;
    if (!skip.has(c)) for (const t of cellTris(g, i, j)) b.idx.push(...t.map((k) => b.vert(k, d ? moved(k, d) : at(k), nn(k))));
    if (!d || !seal[c]) continue;
    const nb = [[i - 1, j, [gridIndex(g, i, j + 1), gridIndex(g, i, j)]], [i + 1, j, [gridIndex(g, i + 1, j), gridIndex(g, i + 1, j + 1)]],
      [i, j - 1, [gridIndex(g, i, j), gridIndex(g, i + 1, j)]], [i, j + 1, [gridIndex(g, i + 1, j + 1), gridIndex(g, i, j + 1)]]];
    for (const [ni, nj, [k0, k1]] of nb) {
      const other = ni < 0 || ni >= g.S - 1 ? null : cls[ni][((nj % g.R) + g.R) % g.R];
      if (other === c) continue;
      wall(B(seal[c]), at(k0), at(k1), moved(k1, d), moved(k0, d), nn(k0));
    }
  }
  const cap = opts.cap || [];
  [0, g.S - 1].forEach((i, e) => {
    if (!cap[e]) return;
    const { tris, normal } = capFan(g, i), b = B(cap[e]);
    for (const t of tris) b.idx.push(...t.map((p) => b.vert(null, p, normal)));
  });
  for (const k of Object.keys(out)) delete out[k].map;
  return out;
}

// Quad a-b-c-d (a-b on the outer surface, c-d inset) facing roughly along `hint` x (b - a).
function wall(b, p0, p1, p2, p3, n) {
  const e = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  let w = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
  const l = Math.hypot(w[0], w[1], w[2]) || 1;
  w = w.map((v) => v / l);
  const v = [p0, p1, p2, p3].map((p) => b.vert(null, p, w));
  const fn = triNormal(p0, p1, p2);
  if (fn[0] * w[0] + fn[1] * w[1] + fn[2] * w[2] >= 0) b.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  else b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
}
function triNormal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

// Grid of rows (each a list of [x, y, z], all the same length) skinned into a smooth geometry; rings
// closed when `closed`, flat end caps when `caps`. Winding is fixed outward by the signed volume (closed
// shapes) or towards `outHint` ([x, y, z] direction) for open strips.
export function gridGeo(rows, closed = true, caps = true, outHint = null) {
  const S = rows.length, R = rows[0].length, pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  const cols = closed ? R : R - 1;
  for (let i = 0; i < S - 1; i++) for (let j = 0; j < cols; j++) {
    const a = i * R + j, b = (i + 1) * R + j, c = (i + 1) * R + ((j + 1) % R), d = i * R + ((j + 1) % R);
    idx.push(a, b, c, a, c, d);
  }
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setIndex(idx);
  base.computeVertexNormals();
  const parts = [base];
  if (closed && caps) for (const [i, s] of [[0, -1], [S - 1, 1]]) {
    const r = rows[i], c = r.reduce((m, p) => [m[0] + p[0] / R, m[1] + p[1] / R, m[2] + p[2] / R], [0, 0, 0]);
    const cp = [...c];
    for (const p of r) cp.push(p[0], p[1], p[2]);
    const ci = [];
    for (let j = 0; j < R; j++) ci.push(0, 1 + j, 1 + ((j + 1) % R));
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    cg.setIndex(ci);
    cg.computeVertexNormals();
    // a cap faces away from its neighbouring ring
    const nb = rows[i === 0 ? 1 : S - 2], dn = nb[0], dir = [c[0] - dn[0], c[1] - dn[1], c[2] - dn[2]];
    const n0 = [cg.attributes.normal.getX(0), cg.attributes.normal.getY(0), cg.attributes.normal.getZ(0)];
    if (n0[0] * dir[0] + n0[1] * dir[1] + n0[2] * dir[2] < 0) flip(cg);
    parts.push(cg);
    void s;
  }
  const g = mergeGeometries(parts, false);
  const vol = closed ? outwardness(base, rows) : 0;
  if (closed ? vol < 0 : outHint && dotNormal(base, outHint) < 0) flip(g, parts.length > 1 ? base.index.count : g.index.count);
  return g;
}
// Sum of normal . (vertex - its ring centre): positive when the tube faces outward.
function outwardness(g, rows) {
  const n = g.attributes.normal, R = rows[0].length;
  let s = 0;
  rows.forEach((r, i) => {
    const c = r.reduce((m, p) => [m[0] + p[0] / R, m[1] + p[1] / R, m[2] + p[2] / R], [0, 0, 0]);
    r.forEach((p, j) => { const k = i * R + j; s += n.getX(k) * (p[0] - c[0]) + n.getY(k) * (p[1] - c[1]) + n.getZ(k) * (p[2] - c[2]); });
  });
  return s;
}
function dotNormal(g, h) {
  const n = g.attributes.normal;
  let s = 0;
  for (let i = 0; i < n.count; i++) s += n.getX(i) * h[0] + n.getY(i) * h[1] + n.getZ(i) * h[2];
  return s;
}
// Reverses the winding of the first `count` indices (all by default) and their normals.
export function flip(g, count) {
  const ix = g.index.array, n = count ?? ix.length;
  for (let t = 0; t < n; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  g.index.needsUpdate = true;
  const nor = g.attributes.normal;
  const used = new Set(Array.from(ix.slice(0, n)));
  for (const i of used) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
}

// Sweeps a closed cross-section ([[u, v]...], u outward from the path in plan, v up) along a path of
// [x, y, z] points; the plan outward side is +right of the direction of travel when side = 1.
export function sweep(path, section, side = 1, caps = true) {
  const rows = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[2] - a[2];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz * side, nz = tx * side; // horizontal normal
    return section.map(([u, v]) => [p[0] + nx * u, p[1] + v, p[2] + nz * u]);
  });
  return gridGeo(rows, true, caps);
}

export function mergeAll(list) {
  const geos = list.filter(Boolean);
  if (!geos.length) return null;
  return geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
}

// Applies a 4x4 matrix to every geometry of a parts map ({ kind: [geo...] }).
export function transformParts(parts, m) {
  for (const list of Object.values(parts)) if (Array.isArray(list)) for (const g of list) g.applyMatrix4(m);
  return parts;
}

// Open grid patch split into classes, like gridMeshes for a panel laid on a body. P[i][j] = point,
// N[i][j] = unit outward normal (i up the rows, j along them); cls[i][j] = class of the cell between
// rows i, i + 1 and columns j, j + 1 (null = hole). opts.inset[cls] sinks a class along the normals
// (negative = proud); steps between neighbours at different depths get flat walls of class
// opts.wall[deeper class] (default: the deeper class); the patch border gets a return lip opts.lip
// deep in the border cell's own class; opts.over[cls] = [class, depth] adds a second skin over a class
// (a lens over a lamp well). Returns { cls: { pos, nor, idx } }.
export function patchMeshes(P, N, cls, opts = {}) {
  const inset = opts.inset || {}, wallCls = opts.wall || {}, over = opts.over || {}, out = {};
  const S = P.length, C = P[0].length;
  const B = (c) => out[c] || (out[c] = new Bucket());
  const at = (i, j, d) => { const p = P[i][j], n = N[i][j]; return [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d]; };
  const cell = (i, j) => (i < 0 || j < 0 || i >= S - 1 || j >= C - 1 ? undefined : cls[i][j]);
  const quad = (b, k, i, j, d) => {
    const v = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, c]) => b.vert(k + '|' + (a * C + c), at(a, c, d), N[a][c]));
    const fn = triNormal(at(i, j, d), at(i, j + 1, d), at(i + 1, j + 1, d)), n = N[i][j];
    if (fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2] >= 0) b.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
  };
  // flat wall along the edge (a, b) from depth d0 to d1, facing towards `to` (a point) or away from it
  const step = (b, a, c, d0, d1, to, away) => {
    const q = [at(a[0], a[1], d0), at(c[0], c[1], d0), at(c[0], c[1], d1), at(a[0], a[1], d1)];
    let n = triNormal(q[0], q[1], q[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1, m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, (q[0][2] + q[2][2]) / 2];
    n = n.map((v) => v / l);
    const facing = n[0] * (to[0] - m[0]) + n[1] * (to[1] - m[1]) + n[2] * (to[2] - m[2]) > 0;
    if (facing === away) n = n.map((v) => -v);
    const v = q.map((p) => b.vert(null, p, n));
    if (facing !== away) b.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
  };
  for (let i = 0; i < S - 1; i++) for (let j = 0; j < C - 1; j++) {
    const c = cls[i][j];
    if (!c) continue;
    const d = inset[c] || 0, mid = at(i, j, d).map((v, k) => (v + at(i + 1, j + 1, d)[k]) / 2);
    quad(B(c), c, i, j, d);
    if (over[c]) quad(B(over[c][0]), over[c][0], i, j, over[c][1]);
    const edges = [[i - 1, j, [i, j], [i, j + 1]], [i + 1, j, [i + 1, j], [i + 1, j + 1]], [i, j - 1, [i, j], [i + 1, j]], [i, j + 1, [i, j + 1], [i + 1, j + 1]]];
    for (const [ni, nj, a, b2] of edges) {
      const o = cell(ni, nj);
      if (o === undefined || o === null) { if (opts.lip) step(B(c), a, b2, d, d + opts.lip, mid, true); continue; }
      const od = inset[o] || 0;
      if (od < d - 1e-6) step(B(wallCls[c] || c), a, b2, od, d, mid, false); // the deeper cell owns the wall
    }
  }
  for (const k of Object.keys(out)) delete out[k].map;
  return out;
}
