// Lofted parts (wooden / polymer stocks): superellipse cross-sections at stations along z, smoothly
// resampled (monotone cubic, no overshoot) and joined into one closed, outward-facing surface; plus a
// finish pattern (checkering) on only the triangles inside a region. Pure maths up to loft().
import * as THREE from 'three';
import { normalize } from './weapon_geo.js';
import { patternUV } from './weapon_kit.js';

// Monotone cubic (Fritsch-Carlson) interpolant through (xs[i], ys[i]); xs strictly increasing.
export function pchip(xs, ys) {
  const n = xs.length, d = new Array(n).fill(0), h = [], s = [];
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); s.push((ys[i + 1] - ys[i]) / h[i]); }
  if (n === 1) return () => ys[0];
  d[0] = s[0]; d[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (s[i - 1] * s[i] <= 0) continue;
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
    d[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]);
  }
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h[i])), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * d[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * d[i + 1];
  };
}

const FIELDS = ['top', 'bot', 'w', 'n', 'nb'];

// Station { z, top, bot, w (half width), n (superellipse exponent, 2 = ellipse, 4+ = boxy), nb (bottom
// exponent, default n) }. Returns stations resampled every `step` metres of z (keeping the originals).
export function resample(stations, step) {
  const st = stations.map((s) => ({ n: 2.5, ...s, nb: s.nb ?? s.n ?? 2.5 }));
  const zs = st.map((s) => s.z), f = {};
  for (const k of FIELDS) f[k] = pchip(zs, st.map((s) => s[k]));
  const out = [];
  for (let i = 0; i < st.length - 1; i++) {
    const k = Math.max(1, Math.ceil((zs[i + 1] - zs[i]) / step));
    for (let j = 0; j < k; j++) {
      const z = zs[i] + ((zs[i + 1] - zs[i]) * j) / k, s = { z };
      for (const key of FIELDS) s[key] = j ? f[key](z) : st[i][key];
      out.push(s);
    }
  }
  out.push(st[st.length - 1]);
  return out;
}

// Ring of `seg` points [x, y] (counter-clockwise seen from +z, starting at +x).
export function superRing(s, seg) {
  const mid = (s.top + s.bot) / 2, h = (s.top - s.bot) / 2, pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const e = sn >= 0 ? s.n : (s.nb ?? s.n);
    pts.push([s.w * Math.sign(c) * Math.abs(c) ** (2 / s.n), mid + h * Math.sign(sn) * Math.abs(sn) ** (2 / e)]);
  }
  return pts;
}

// Non-indexed triangle positions of the closed loft (stations by increasing z), capped at both ends.
export function loftPositions(stations, seg) {
  const rings = stations.map((s) => superRing(s, seg)), out = [];
  const P = (k, i) => { const p = rings[k][i % seg]; return [p[0], p[1], stations[k].z]; };
  for (let k = 0; k < stations.length - 1; k++) {
    for (let i = 0; i < seg; i++) {
      out.push(...P(k, i), ...P(k, i + 1), ...P(k + 1, i));
      out.push(...P(k, i + 1), ...P(k + 1, i + 1), ...P(k + 1, i));
    }
  }
  const cap = (k, flip) => {
    const s = stations[k], c = [0, (s.top + s.bot) / 2, s.z];
    for (let i = 0; i < seg; i++) out.push(...c, ...(flip ? P(k, i + 1) : P(k, i)), ...(flip ? P(k, i) : P(k, i + 1)));
  };
  cap(0, true);
  cap(stations.length - 1, false);
  return new Float32Array(out);
}

// Loft geometry ready for the gun pipeline (normals with hard-edge splits, gun data attributes).
export function loft(stations, seg, step) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(loftPositions(resample(stations, step), seg), 3));
  return normalize(g, 'z', 0.6);
}

// Finish pattern on the triangles whose centroid satisfies inside(x, y, z) (e.g. checkered grip panels).
export function finishWhere(g, fin, inside, map = 'p') {
  const pos = g.attributes.position.array, gd = g.attributes.gd.array, puv = g.attributes.puv.array;
  const uv = patternUV(pos, map);
  for (let t = 0; t < pos.length / 9; t++) {
    const o = t * 9;
    if (!inside((pos[o] + pos[o + 3] + pos[o + 6]) / 3, (pos[o + 1] + pos[o + 4] + pos[o + 7]) / 3, (pos[o + 2] + pos[o + 5] + pos[o + 8]) / 3)) continue;
    for (let k = 0; k < 3; k++) { const v = t * 3 + k; gd[v * 3 + 1] = fin; puv[v * 2] = uv[v * 2]; puv[v * 2 + 1] = uv[v * 2 + 1]; }
  }
  return g;
}
