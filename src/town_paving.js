// Old Town's paving plates: setts and flagstones laid stone by stone. Courses differ in height, stones in
// length; each stone has its own tone, tilt and settlement, a few are cracked, a few are missing and filled.
// Joints are tight and packed with sand and dirt. The same height field gives colour, roughness, the normal
// and a height channel that the paving program reads for relief near the camera (src/town_history.js).
// Output: colour RGBA8 (rgb, roughness) and RGBA8 (normal x, normal y, height 0..1, 255); periodic.
import * as THREE from 'three';

// Metres unless noted. joint: half width; corner: arris radius; bevel: width of the worn edge; relief: joint
// depth; pillow: crown of a face; tilt / sink: how far a stone leans or has settled; broken / missing: share.
export const PAVING = {
  setts: { n: 768, size: 3.84, rows: 27, cols: 19, rowVar: 0.34, colVar: 0.55, joint: 0.0062, corner: 0.014, bevel: 0.011, relief: 0.017,
    pillow: 0.0012, tilt: 0.0015, sink: 0.0055, broken: 0.03, missing: 0.01, odd: 0.05, base: [150, 141, 127], fill: [112, 103, 88], vary: 0.17, wander: 0.0045, polish: 0.57 },
  flags: { n: 768, size: 5.4, rows: 11, cols: 7, rowVar: 0.3, colVar: 0.62, joint: 0.0058, corner: 0.007, bevel: 0.011, relief: 0.011,
    pillow: 0.0006, tilt: 0.0014, sink: 0.004, broken: 0.12, missing: 0, odd: 0.04, base: [172, 159, 137], fill: [112, 102, 85], vary: 0.11, wander: 0.0035, polish: 0.66 },
};

const fract = (x) => x - Math.floor(x);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(x, y) {
  let i = Math.imul(x + 371, 1597334677) ^ Math.imul(y + 923, 3812015801);
  i = Math.imul(i ^ (i >>> 16), 2246822519);
  return ((i ^ (i >>> 13)) >>> 0) / 4294967296;
}
// periodic value noise over the unit square, n cells a side
function noise(u, v, n, seed = 0) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const s = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy), w = (k) => ((k % n) + n) % n;
  const a = hash(w(ix) + seed, w(iy)), b = hash(w(ix + 1) + seed, w(iy)), c = hash(w(ix) + seed, w(iy + 1)), d = hash(w(ix + 1) + seed, w(iy + 1));
  return a + (b - a) * s + (c - a + (a - b + d - c) * s) * t;
}
// n random spans of mean 1 / n that fill 0..1: cumulative edges [e0 .. en], en = e0 + 1 (the plate wraps)
function spans(n, spread, seed) {
  const w = [];
  let sum = 0;
  for (let i = 0; i < n; i++) { w.push(1 - spread / 2 + spread * hash(i * 7 + 3, seed)); sum += w[i]; }
  const e = [hash(11, seed) / n];
  for (let i = 0; i < n; i++) e.push(e[i] + w[i] / sum);
  return e;
}
const find = (e, x) => { let i = 0; while (i < e.length - 2 && x >= e[i + 1]) i++; return i; };

// The stones of one plate: rows[r] = { v0, v1, cols: edges }. Exported for the tests.
export function layout(key) {
  const o = PAVING[key], seed = key === 'setts' ? 17 : 53, rowE = spans(o.rows, o.rowVar, seed), rows = [];
  for (let r = 0; r < o.rows; r++) {
    const n = Math.max(3, o.cols + Math.round((hash(r, seed + 5) - 0.5) * 4));
    rows.push({ v0: rowE[r], v1: rowE[r + 1], cols: spans(n, o.colVar, seed + 31 + r * 13) });
  }
  return { rows, rowE };
}

// Height (m), colour and roughness at (u, v); out = [r, g, b, rough 0..1, height].
function sample(o, L, u, v, out) {
  const mid = noise(u, v, 24, 5) - 0.5, chip = noise(u, v, 96, 9) - 0.5, grain = noise(u, v, 256, 2) - 0.5;
  const cloud = noise(u, v, 5, 1) * 0.55 + noise(u, v, 13, 3) * 0.45 - 0.5;
  const vv = fract(v + (noise(u, v, 9, 21) - 0.5) * o.wander - L.rowE[0]) + L.rowE[0];
  const r = find(L.rowE, vv), row = L.rows[r], e = row.cols;
  const uu = fract(u + (noise(u, v, 7, 33) - 0.5) * o.wander * 0.6 - e[0]) + e[0], c = find(e, uu);
  const wx = (e[c + 1] - e[c]) * o.size, wy = (row.v1 - row.v0) * o.size, lx = (uu - e[c]) * o.size, ly = (vv - row.v0) * o.size;
  const id = r * 131 + c, h1 = hash(id, 7), h2 = hash(id, 19), h3 = hash(id, 43), h4 = hash(id, 71), h5 = hash(id, 97);
  const ex = Math.min(lx, wx - lx), ey = Math.min(ly, wy - ly), rc = o.corner * (0.6 + 0.9 * h4);
  let d = ex < rc && ey < rc ? rc - Math.hypot(rc - ex, rc - ey) : Math.min(ex, ey);
  d += chip * 0.0042 + grain * 0.0014;                                             // chipped, ragged arrises
  const missing = h5 < o.missing, broken = !missing && h5 > 1 - o.broken;
  let crack = 0, low = 0;
  if (broken) {                                                                    // one crack across the stone; the smaller part has dropped
    const a = (h2 - 0.5) * 1.5 + (wx > wy ? Math.PI / 2 : 0), cx = wx * (0.3 + 0.4 * h3), cy = wy * (0.3 + 0.4 * h1);
    const s = (lx - cx) * Math.cos(a) + (ly - cy) * Math.sin(a) + mid * 0.02;
    crack = (1 - smooth(0.0006, 0.003, Math.abs(s))) * smooth(0.25, 0.6, noise(u, v, 40, 77) + 0.3);
    low = s > 0 ? 0.0032 : 0;
  }
  const face = missing ? 0 : smooth(o.joint, o.joint + o.bevel, d) * (1 - 0.8 * crack);
  const px = (2 * lx) / wx - 1, py = (2 * ly) / wy - 1, sand = noise(u, v, 190, 14);
  const stone = o.relief + o.pillow * (1 - px * px) * (1 - py * py) + o.tilt * ((h1 - 0.5) * px + (h2 - 0.5) * py) * 2
    - o.sink * h3 * h3 * h3 - low + grain * 0.0011 - smooth(0.7, 0.9, noise(u, v, 128, 6)) * 0.0016 + mid * 0.0012;
  const bed = o.relief * (missing ? 0.1 : 0.34) + sand * 0.0034 + chip * 0.002;
  out[4] = bed + (stone - bed) * face;
  // colour: the stone's own tone, a second lithology here and there, worn pale arrises, dirt at the joint
  const odd = h4 > 1 - o.odd ? (h2 > 0.5 ? [0.84, 0.86, 0.9] : [1.04, 0.95, 0.88]) : [1, 1, 1];
  const tone = 1 - o.vary / 2 + h1 * o.vary + cloud * 0.2 + mid * 0.1 + grain * 0.085, warm = (h3 - 0.5) * 0.05 + cloud * 0.04;
  const arris = smooth(o.joint, o.joint + o.bevel * 0.7, d) * (1 - smooth(o.joint + o.bevel * 0.7, o.joint + o.bevel * 2.2, d));
  const grime = 0.88 + 0.12 * smooth(o.joint, o.joint + 0.03, d), tint = smooth(o.joint * 0.7, o.joint + 0.0035, d) * (missing ? 0 : 1 - 0.8 * crack);
  const fill = 0.8 + 0.3 * sand + cloud * 0.18 + (sand > 0.82 ? 0.2 : 0);
  for (let k = 0; k < 3; k++) {
    const st = o.base[k] * odd[k] * (tone + warm * (1 - k) + arris * 0.07) * grime;
    out[k] = o.fill[k] * fill * (0.8 + 0.2 * face) + (st - o.fill[k] * fill * (0.8 + 0.2 * face)) * tint;
  }
  const polished = o.polish + 0.16 * h2 + mid * 0.16 - 0.1 * (1 - px * px) * (1 - py * py);
  out[3] = 0.96 + (polished - 0.96) * face * smooth(o.joint + o.bevel * 0.5, o.joint + o.bevel * 2, d);
}

const cache = new Map();
export function pavingPlate(key) {
  if (cache.has(key)) return cache.get(key);
  const o = PAVING[key], L = layout(key), n = o.n, h = new Float32Array(n * n), col = new Uint8ClampedArray(n * n * 4), nor = new Uint8Array(n * n * 4), p = new Float32Array(5);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const id = y * n + x;
    sample(o, L, x / n, y / n, p);
    col[id * 4] = p[0]; col[id * 4 + 1] = p[1]; col[id * 4 + 2] = p[2]; col[id * 4 + 3] = p[3] * 255;
    h[id] = p[4];
    if (p[4] < lo) lo = p[4];
    if (p[4] > hi) hi = p[4];
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const id = (y * n + x) * 4, dx = ((h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)]) * n) / (2 * o.size);
    const dy = ((h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * n) / (2 * o.size), len = Math.hypot(dx, dy, 1);
    nor[id] = 128 + (127 * dx) / len; nor[id + 1] = 128 + (127 * dy) / len;
    nor[id + 2] = Math.round((255 * (h[y * n + x] - lo)) / (hi - lo)); nor[id + 3] = 255;
  }
  const texture = (bytes, srgb) => {
    const t = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
    t.name = 'Old Town ' + key + (srgb ? '' : ' relief');
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(1 / o.size);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const result = { map: texture(new Uint8Array(col.buffer), true), normalMap: texture(nor, false), depth: hi - lo };
  cache.set(key, result);
  return result;
}
