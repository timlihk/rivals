// The skin: where the world is actually drawn (pure: no THREE / DOM; tests in test/damage_skin.test.mjs).
// A collider's face is not always the visible surface: a facade stands proud of its collider or sits behind
// it, a window is an opening or a glass pane inside one big collider box, a panel or a plinth stands out of
// it. The skin keeps every axis-facing triangle of the static world (src/damage_skin_three.js collects them
// when a map loads) in a grid per face direction, so that
//   fitMark  moves a new mark onto the front-most drawn surface near its collider face, takes that surface's
//            material, and drops the mark when its core falls on glass, an opening or nothing at all;
//   maskFor  gives a mark its coverage: the cells of its area where that same surface is what is seen
//            (src/damage_view.js draws nothing elsewhere: not on glass, openings or proud / recessed parts).
// Each client builds the same skin from the same map, so every client draws the same masks.
import { DAMAGE } from './config_damage.js';
import { FRAMES, faceOf } from './damage_marks.js';
import { claddingAt, CLAD_OPEN, CLAD_TILE } from './damage_cladding.js';

const S = DAMAGE.skin;
export const FINISHES = ['plaster', 'brick', 'concrete', 'metal', 'wood', 'dirt', 'grass', 'tile'];
export const FINISH_CODE = Object.fromEntries(FINISHES.map((n, i) => [n, i]));
export const OPAQUE = 50;   // drawn and opaque, finish unknown: the collider's class stands
export const GLASS = -2;    // glass, a screen, anything a mark never sits on
export const COAT = 52;     // painted sheet: metal on a wall, the collider's class on a floor (a painted deck)
// Central's cladding (src/damage_cladding.js): wall or window opening decided per point; the wall finish
export const CLAD = { 60: FINISH_CODE.plaster, 61: FINISH_CODE.concrete };
export const CLAD_RENDER = 60, CLAD_STONE = 61;
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const keyOf = (f, i, j) => ((f * 4096 + (i & 4095)) * 4096 + (j & 4095));

// pos: 9 floats per triangle (world space), meta: a finish code, OPAQUE, GLASS or a CLAD code per triangle;
// info: 4 floats per triangle (a cladding wall's `hk` attribute), kit: the cladding's hkKit uniform
export function skinFrom(pos, meta, cell = S.cell, info = null, kit = 0) {
  const n = Math.floor(pos.length / 9), tri = new Float32Array(n * 9), code = new Int16Array(n), face = new Int8Array(n), inf = info ? new Float32Array(n * 4) : null;
  const grid = new Map(), big = [[], [], [], [], [], []];
  let k = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
    if (l < 2 * S.minArea) continue;
    const f = faceOf(nx / l, ny / l, nz / l);
    if (f < 0) continue;
    const F = FRAMES[f], q = k * 9;
    for (let v = 0; v < 3; v++) {
      const x = pos[o + v * 3], y = pos[o + v * 3 + 1], z = pos[o + v * 3 + 2];
      tri[q + v * 3] = dot(F.u, x, y, z); tri[q + v * 3 + 1] = dot(F.v, x, y, z); tri[q + v * 3 + 2] = dot(F.n, x, y, z);
    }
    code[k] = meta[t]; face[k] = f;
    if (inf) inf.set(info.subarray(t * 4, t * 4 + 4), k * 4);
    const u0 = Math.min(tri[q], tri[q + 3], tri[q + 6]), u1 = Math.max(tri[q], tri[q + 3], tri[q + 6]);
    const v0 = Math.min(tri[q + 1], tri[q + 4], tri[q + 7]), v1 = Math.max(tri[q + 1], tri[q + 4], tri[q + 7]);
    const i0 = Math.floor(u0 / cell), i1 = Math.floor(u1 / cell), j0 = Math.floor(v0 / cell), j1 = Math.floor(v1 / cell);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > S.maxCells) { big[f].push(k++); continue; } // a ground sheet, a backdrop: always checked
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = keyOf(f, i, j);
      const a = grid.get(key);
      if (a) a.push(k); else grid.set(key, [k]);
    }
    k++;
  }
  return { tri: tri.subarray(0, k * 9), code: code.subarray(0, k), face: face.subarray(0, k), info: inf, kit, grid, big, cell, n: k };
}

// the front-most drawn triangle facing f at (u, v) with its plane between w0 and w1: { w, code } or null
export function sampleAt(sk, f, u, v, w0, w1) {
  const ids = sk.grid.get(keyOf(f, Math.floor(u / sk.cell), Math.floor(v / sk.cell))), big = sk.big[f];
  if (!ids && !big.length) return null;
  let best = null, bw = -Infinity;
  const T = sk.tri;
  for (const list of [ids, big]) if (list) for (const t of list) {
    const o = t * 9;
    const x0 = T[o], y0 = T[o + 1], x1 = T[o + 3], y1 = T[o + 4], x2 = T[o + 6], y2 = T[o + 7];
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(d) < 1e-9) continue;
    const a = ((y1 - y2) * (u - x2) + (x2 - x1) * (v - y2)) / d, b = ((y2 - y0) * (u - x2) + (x0 - x2) * (v - y2)) / d, c = 1 - a - b;
    if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
    const w = a * T[o + 2] + b * T[o + 5] + c * T[o + 8];
    if (w < w0 || w > w1 || w <= bw) continue;
    bw = w; best = t;
  }
  if (best === null) return null;
  let code = sk.code[best];
  if (CLAD[code] !== undefined) { // a window opening of the cladding is glass
    const F = FRAMES[f], x = F.u[0] * u + F.v[0] * v + F.n[0] * bw, y = F.u[1] * u + F.v[1] * v + F.n[1] * bw, z = F.u[2] * u + F.v[2] * v + F.n[2] * bw;
    const at = claddingAt(x, y, z, F.n[0], F.n[2], sk.info.subarray(best * 4, best * 4 + 4), sk.kit, code === CLAD_RENDER);
    code = at === CLAD_OPEN ? GLASS : at === CLAD_TILE ? FINISH_CODE.tile : CLAD[code];
  }
  return { w: bw, code };
}

const classOf = (code, f, fallback) => {
  if (code === OPAQUE || (code === COAT && f === 2)) return fallback;
  if (code === COAT) return DAMAGE.classes.metal;
  const name = (f === 2 ? DAMAGE.finish.floor : DAMAGE.finish.wall)[FINISHES[code]];
  return name ? DAMAGE.classes[name] : -1;
};
const centre = (rec) => { const F = FRAMES[rec.f]; return [dot(F.u, rec.x, rec.y, rec.z), dot(F.v, rec.x, rec.y, rec.z), dot(F.n, rec.x, rec.y, rec.z)]; };

// a new record on the drawn surface (plane and class from it), or null when its core is not on one
export function fitMark(sk, rec) {
  if (!sk) return rec;
  const [cu, cv, cw] = centre(rec), R = Math.max(0.03, rec.r * 0.8), N = 7;
  const hits = [];
  let total = 0, seen = 0;
  // (the samples lie within R of the centre: only triangles that can hold one are walked, not, 37 times over,
  // every large triangle of the map: on terrain that was up to 17 ms a blast)
  const part = narrowed(sk, rec.f, cu - R, cu + R, cv - R, cv + R, cw - S.tolerance, cw + S.tolerance);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const du = ((i + 0.5) / N * 2 - 1) * R, dv = ((j + 0.5) / N * 2 - 1) * R;
    if (du * du + dv * dv > R * R) continue;
    total++;
    const s = sampleAt(part, rec.f, cu + du, cv + dv, cw - S.tolerance, cw + S.tolerance);
    if (s) seen++;
    // a floor where the skin holds nothing (drawn instanced, displaced or off-axis): the collider is the surface
    if (!s && rec.f === 2) hits.push({ w: cw, code: OPAQUE });
    else if (s && s.code !== GLASS && classOf(s.code, rec.f, rec.c) >= 0) hits.push(s);
  }
  if (rec.f === 2 && !seen) return rec;
  if (!total || hits.length < S.cover * total) return null;
  const ws = hits.map((h) => h.w).sort((a, b) => a - b), plane = Math.round(ws[ws.length >> 1] * 100) / 100;
  const on = hits.filter((h) => Math.abs(h.w - plane) < S.flat);
  const votes = new Map();
  for (const h of on) { const c = classOf(h.code, rec.f, rec.c); votes.set(c, (votes.get(c) || 0) + 1); }
  const c = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const F = FRAMES[rec.f], ax = rec.f >> 1, at = F.n[ax] * plane, pos = [rec.x, rec.y, rec.z];
  pos[ax] = Math.round(at * 100) / 100;
  return { ...rec, x: pos[0], y: pos[1], z: pos[2], c };
}

// The skin cut down to the triangles facing f that can hold a point of [u0,u1] x [v0,v1] with its w in [w0,w1]
// (same lists, same order, so sampleAt answers exactly as on the whole skin). maskFor samples n x n points of
// one small rect: without this each sample walked its whole grid cell and every big triangle (measured on peak
// at ultra: 80-150 ms of one frame per new mark). sampleAt's barycentric slack (1e-4 per weight) lets a
// point sit up to 2e-4 of a triangle's extent outside it; the margin below is wider than that.
function narrowed(sk, f, u0, u1, v0, v1, w0, w1) {
  const T = sk.tri, cell = sk.cell;
  const keep = (t) => {
    const o = t * 9;
    const tu0 = Math.min(T[o], T[o + 3], T[o + 6]), tu1 = Math.max(T[o], T[o + 3], T[o + 6]);
    const tv0 = Math.min(T[o + 1], T[o + 4], T[o + 7]), tv1 = Math.max(T[o + 1], T[o + 4], T[o + 7]);
    const tw0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), tw1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
    const mu = 1e-3 * (tu1 - tu0) + 1e-6, mv = 1e-3 * (tv1 - tv0) + 1e-6, mw = 1e-3 * (tw1 - tw0) + 1e-6;
    return tu1 + mu >= u0 && tu0 - mu <= u1 && tv1 + mv >= v0 && tv0 - mv <= v1 && tw1 + mw >= w0 && tw0 - mw <= w1;
  };
  const grid = new Map();
  for (let i = Math.floor(u0 / cell); i <= Math.floor(u1 / cell); i++) for (let j = Math.floor(v0 / cell); j <= Math.floor(v1 / cell); j++) {
    const key = keyOf(f, i, j), ids = sk.grid.get(key);
    if (ids) grid.set(key, ids.filter(keep));
  }
  const big = sk.big.map((list, g) => (g === f ? list.filter(keep) : list));
  return { ...sk, grid, big };
}

// Corrugated sheet: the slanted sides of its ribs are not in the skin (it holds axis-aligned faces only), so a
// mark on it would be cut into strips. A gap of up to `reach` cells between two covered cells of a row or of a
// column is covered too (a real edge, with nothing beyond it, stays).
export function bridged(mask, n, reach) {
  const out = mask.slice();
  const run = (at) => {
    let last = -1;
    for (let k = 0; k < n; k++) {
      if (!mask[at(k)]) continue;
      if (last >= 0 && k - last > 1 && k - last <= reach + 1) for (let q = last + 1; q < k; q++) out[at(q)] = 255;
      last = k;
    }
  };
  for (let j = 0; j < n; j++) { run((k) => j * n + k); run((k) => k * n + j); }
  return out;
}

// coverage of a mark's area (DAMAGE.skin.mask square, row v, column u): 255 where its own surface is seen
export function maskFor(sk, rec) {
  const n = S.mask, out = new Uint8Array(n * n);
  if (!sk) return out.fill(255);
  const [cu, cv, cw] = centre(rec), flat = rec.f === 2 ? S.flatFloor : S.flatWall;
  const w0 = cw - S.tolerance, w1 = cw + S.tolerance;
  const ua = cu + rec.u0, ub = cu + rec.u1, va = cv + rec.v0, vb = cv + rec.v1;
  const part = narrowed(sk, rec.f, Math.min(ua, ub), Math.max(ua, ub), Math.min(va, vb), Math.max(va, vb), w0, w1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = cu + rec.u0 + (i + 0.5) / n * (rec.u1 - rec.u0), v = cv + rec.v0 + (j + 0.5) / n * (rec.v1 - rec.v0);
    const s = sampleAt(part, rec.f, u, v, w0, w1);
    out[j * n + i] = (s ? s.code !== GLASS && Math.abs(s.w - cw) < flat : rec.f === 2) ? 255 : 0;
  }
  return rec.c === DAMAGE.classes.metal && rec.f !== 2 ? bridged(out, n, S.ribs) : out;
}
