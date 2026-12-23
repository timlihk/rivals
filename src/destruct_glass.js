// Which drawn geometry is breakable glass, and what shape each piece of it has (pure: works on a
// BufferGeometry's arrays, no scene). The registry (src/destruct_registry.js) runs this over every batch
// of a glass material just before the world is merged, so glass is found however a map made it: b.box
// (axis-aligned or turned), b.add with its own geometry, fixtures turned by a yaw, merged prebuilt batches.
//   isGlassMat(mat, M)     the shared window glass, a material flagged breakablePane / userData.glass, or a
//                          material named "... glass" / "... glazing"; userData.glass === false opts out
//   glassPieces(geo, max)  the connected pieces of a geometry (triangles that share corners) as oriented
//                          boxes: { tri: [first, count], runs: [[first, count], ...] (its triangles as a few
//                          consecutive runs; null when scattered over more than DESTRUCT.glassRuns), contiguous,
//                          kind: 'pane' | 'ware', c, n, u, v, w, h, t, box,
//                          fill (share of its rectangle it covers), rect (fill >= DESTRUCT.paneFill: the card fits) }
//                          a pane is flat (thinner than DESTRUCT.paneThin, wider and taller than paneMin);
//                          glassware is any other piece up to DESTRUCT.glassware.maxSize (bottles, lamp
//                          globes, display cases); larger curved shells give null for that piece
import { DESTRUCT as D } from './config_world.js';

const NAME = /(^|[^a-z])(glass|glazing)([^a-z]|$)/i;
const NOT_GLASS = /fibre ?glass|fiberglass/i;

export function isGlassMat(mat, M = {}) {
  if (!mat || typeof mat !== 'object' && typeof mat !== 'function') return false;
  const u = mat.userData || {};
  if (u.glass === false || u.dxTwin) return false;
  if (u.glass === true || u.breakablePane === true) return true;
  if (M && (mat === M.glass || mat === M.windowGlass)) return true;
  const name = typeof mat.name === 'string' ? mat.name : '';
  return NAME.test(name) && !NOT_GLASS.test(name);
}

// Glass you can already see through: breaking it opens a hole (its triangles leave the batch) instead of the
// opaque shattered card, which belongs to facade glass with a painted room behind it.
export function glassSeeThrough(mat) {
  if (!mat || !mat.userData) return false;
  if (mat.userData.seeThroughPane === true) return true;
  if (mat.userData.seeThroughPane === false) return false;
  return mat.transparent === true && typeof mat.opacity === 'number' && mat.opacity < 0.95;
}

// ------------------------------------------------------------------ connected pieces
const Q = 2000; // vertices closer than 0.5 mm are the same corner
function find(p, i) { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; }

function triangles(geo) {
  const pos = geo.attributes && geo.attributes.position;
  if (!pos) return null;
  const idx = geo.index ? geo.index.array : null;
  const n = Math.floor((idx ? idx.length : pos.count) / 3);
  return { a: pos.array, s: pos.itemSize || 3, idx, n, at: (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k) };
}

function components(T) {
  const parent = new Int32Array(T.n);
  for (let t = 0; t < T.n; t++) parent[t] = t;
  const seen = new Map();
  for (let t = 0; t < T.n; t++) {
    for (let k = 0; k < 3; k++) {
      const v = T.at(t, k) * T.s;
      const key = Math.round(T.a[v] * Q) + ',' + Math.round(T.a[v + 1] * Q) + ',' + Math.round(T.a[v + 2] * Q);
      const o = seen.get(key);
      if (o === undefined) seen.set(key, t);
      else { const ra = find(parent, o), rb = find(parent, t); if (ra !== rb) parent[ra] = rb; }
    }
  }
  const groups = new Map();
  for (let t = 0; t < T.n; t++) {
    const r = find(parent, t);
    let g = groups.get(r);
    if (!g) groups.set(r, g = { first: t, last: t, count: 0, tris: [] });
    g.last = t; g.count++; g.tris.push(t);
  }
  return [...groups.values()].sort((x, y) => x.first - y.first);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// the frame of a flat piece: n across it (the normal of its largest triangle), u level along it, v up it
function frameOf(T, tris) {
  let best = -1, n = [0, 0, 1];
  for (const t of tris) {
    const p = [0, 1, 2].map((k) => { const v = T.at(t, k) * T.s; return [T.a[v], T.a[v + 1], T.a[v + 2]]; });
    const c = cross(sub(p[1], p[0]), sub(p[2], p[0])), area = Math.hypot(c[0], c[1], c[2]);
    if (area > best) { best = area; n = c; }
  }
  n = norm(n);
  // one sign for every client and both faces of a pane: the larger component points positive
  const big = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  if (n[big] < 0) n = [-n[0], -n[1], -n[2]];
  const u = Math.abs(n[1]) > 0.98 ? norm(cross([0, 0, 1], n)) : norm(cross([0, 1, 0], n));
  const v = cross(n, u);
  return { n, u, v };
}

// how much of the pane's rectangle its broad face covers (1: a rectangle; a car's side glass is less)
function fillOf(T, tris, f, w, h) {
  let pos = 0, neg = 0;
  for (const t of tris) {
    const p = [0, 1, 2].map((k) => { const v = T.at(t, k) * T.s; return [T.a[v], T.a[v + 1], T.a[v + 2]]; });
    const c = cross(sub(p[1], p[0]), sub(p[2], p[0])), area = Math.hypot(c[0], c[1], c[2]) / 2;
    if (!area) continue;
    const d = dot(c, f.n) / (area * 2);
    if (d > 0.99) pos += area; else if (d < -0.99) neg += area;
  }
  return Math.max(pos, neg) / Math.max(w * h, 1e-9);
}

function measure(T, tris, f) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const blo = [Infinity, Infinity, Infinity], bhi = [-Infinity, -Infinity, -Infinity];
  const axes = [f.u, f.v, f.n];
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const i = T.at(t, k) * T.s, p = [T.a[i], T.a[i + 1], T.a[i + 2]];
    for (let a = 0; a < 3; a++) {
      const d = dot(p, axes[a]);
      if (d < lo[a]) lo[a] = d; if (d > hi[a]) hi[a] = d;
      if (p[a] < blo[a]) blo[a] = p[a]; if (p[a] > bhi[a]) bhi[a] = p[a];
    }
  }
  const mid = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
  const c = [0, 1, 2].map((k) => f.u[k] * mid[0] + f.v[k] * mid[1] + f.n[k] * mid[2]);
  return { c, ext: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    box: { minX: blo[0], minY: blo[1], minZ: blo[2], maxX: bhi[0], maxY: bhi[1], maxZ: bhi[2] } };
}

// a sorted triangle list as runs of consecutive triangles, or null when there are too many runs
function runsOf(tris) {
  const out = [];
  for (const t of tris) {
    const r = out[out.length - 1];
    if (r && r[0] + r[1] === t) r[1]++;
    else { if (out.length >= D.glassRuns) return null; out.push([t, 1]); }
  }
  return out;
}

// the pieces of one geometry; null when it has more triangles than maxTris (a whole merged city block)
export function glassPieces(geo, maxTris = D.glassMaxTris) {
  const T = triangles(geo);
  if (!T || !T.n || T.n > maxTris) return null;
  const out = [];
  for (const g of components(T)) {
    const f = frameOf(T, g.tris), m = measure(T, g.tris, f);
    const [w, h, th] = m.ext;
    const tri = [g.first, g.count], contiguous = g.last - g.first + 1 === g.count, runs = runsOf(g.tris);
    if (th <= D.paneThin && Math.min(w, h) >= D.paneMin) {
      const fill = Math.min(1, fillOf(T, g.tris, f, w, h)), rect = fill >= D.paneFill;
      out.push({ kind: 'pane', tri, runs, contiguous, rect, fill, c: m.c, n: f.n, u: f.u, v: f.v, w, h, t: Math.max(th, 0.004) / 2, box: m.box });
    } else if (Math.max(m.box.maxX - m.box.minX, m.box.maxY - m.box.minY, m.box.maxZ - m.box.minZ) <= D.glassware.maxSize) {
      out.push({ kind: 'ware', tri, runs, contiguous, c: m.c, box: m.box });
    } else out.push(null);
  }
  return out;
}

// The oriented frame of a pane def: built ones carry n / u / v; hand-made ones (tests, old maps) give an axis.
export function paneFrame(def) {
  if (!def.n) {
    const x = def.axis === 'x';
    def.n = x ? [1, 0, 0] : [0, 0, 1];
    def.u = x ? [0, 0, -1] : [1, 0, 0];
    def.v = [0, 1, 0];
    def.t = x ? (def.box.maxX - def.box.minX) / 2 : (def.box.maxZ - def.box.minZ) / 2;
  }
  return def;
}

// entry distance of a segment into a pane's oriented box within [0, maxT], or -1 (no allocation)
export function paneSlab(def, ox, oy, oz, dx, dy, dz, maxT) {
  const c = def.c, rx = ox - c[0], ry = oy - c[1], rz = oz - c[2];
  let t0 = 0, t1 = maxT;
  const ax = [def.u, def.v, def.n], half = [def.w / 2, def.h / 2, def.t];
  for (let a = 0; a < 3; a++) {
    const e = ax[a], o = rx * e[0] + ry * e[1] + rz * e[2], d = dx * e[0] + dy * e[1] + dz * e[2], hw = half[a];
    if (Math.abs(d) < 1e-9) { if (o < -hw || o > hw) return -1; continue; }
    let a0 = (-hw - o) / d, a1 = (hw - o) / d;
    if (a0 > a1) { const s = a0; a0 = a1; a1 = s; }
    if (a0 > t0) t0 = a0;
    if (a1 < t1) t1 = a1;
    if (t0 > t1) return -1;
  }
  return t0;
}
