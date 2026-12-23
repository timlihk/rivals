// Festive dressing of Headland Park: strings of pennants from lamp post to lamp post along the promenades, as a
// theme park hangs them. Decoration only: no collider, nothing a bot or a bullet meets. Every pennant is painted
// steel-blue, red, yellow... through the park's shared vertex-tinted paint, so the strings add no draw call.
import * as THREE from 'three';
import { opPaint } from './oceanpark_look.js';
import { OP_FESTIVE as K } from './oceanpark_config.js';

// Pairs of lamps to string: each lamp to its nearest later neighbour on the same terrace, within reach.
export function buntingSpans(lamps, k = K) {
  const spans = [];
  for (let i = 0; i < lamps.length; i++) {
    let best = -1, bd = Infinity;
    for (let j = i + 1; j < lamps.length; j++) {
      const d = Math.hypot(lamps[j].x - lamps[i].x, lamps[j].z - lamps[i].z);
      if (Math.abs(lamps[j].y - lamps[i].y) > k.level || d < k.span[0] || d > k.span[1] || d >= bd) continue;
      best = j; bd = d;
    }
    if (best >= 0) spans.push([lamps[i], lamps[best], bd]);
  }
  return spans;
}

// Points of the sagging cord from a to b: [x, y, z] every `step` metres.
export function cordPoints(a, b, len, k = K) {
  const n = Math.max(2, Math.round(len / k.step)), sag = Math.min(k.sagMax, len * k.sag), out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([a.x + (b.x - a.x) * t, a.y + k.hang - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t]);
  }
  return out;
}

const blocked = (colliders, p, r) => colliders.some((c) => p[0] > c.minX - r && p[0] < c.maxX + r && p[1] > c.minY - r && p[1] < c.maxY + r && p[2] > c.minZ - r && p[2] < c.maxZ + r);

// One geometry from triangle soup lists (two-sided pieces are written with both windings).
export const CLOTH_UV = -999; // read by the paint family (src/oceanpark_surface2.js): no chips or rust on cloth
function soup(pos, nor, cloth = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2).fill(cloth ? CLOTH_UV : 0), 2));
  g.setIndex([...Array(pos.length / 3).keys()]);
  return g;
}
// A two-sided triangle: its two faces stand `T` apart, so neither shades the other.
const T = 0.008;
function tri(L, a, b, c, n) {
  const f = (p, s) => [p[0] + n[0] * T * s, p[1] + n[1] * T * s, p[2] + n[2] * T * s];
  L.pos.push(...f(a, 1), ...f(b, 1), ...f(c, 1), ...f(a, -1), ...f(c, -1), ...f(b, -1));
  L.nor.push(...n, ...n, ...n, -n[0], -n[1], -n[2], -n[0], -n[1], -n[2], -n[0], -n[1], -n[2]);
}

// lamps: [{ x, y, z }] (the foot of every lamp post, from buildFurniture). Returns the number of strings hung.
export function buildFestive(b, M, P, lamps) {
  const lists = K.colours.map(() => ({ pos: [], nor: [] })), cord = { pos: [], nor: [] };
  let hung = 0;
  for (const [a, c, len] of buntingSpans(lamps)) {
    const pts = cordPoints(a, c, len);
    if (pts.slice(1, -1).some((p) => blocked(b.colliders, [p[0], p[1] - K.flag[1] / 2, p[2]], K.clear))) continue;
    const dx = (c.x - a.x) / len, dz = (c.z - a.z) / len, n = [-dz, 0, dx];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], w = K.cord;
      tri(cord, [p[0], p[1] + w, p[2]], [q[0], q[1] + w, q[2]], [q[0], q[1] - w, q[2]], n);
      tri(cord, [p[0], p[1] + w, p[2]], [q[0], q[1] - w, q[2]], [p[0], p[1] - w, p[2]], n);
      if (i === 0 || i + 2 >= pts.length) continue; // no pennant against the posts
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], h = K.flag[0] / 2;
      const lean = ((i * 7 + hung * 3) % 5 - 2) * 0.03; // each hangs a little off true
      tri(lists[(i + hung) % lists.length], [m[0] - dx * h, m[1], m[2] - dz * h], [m[0] + dx * h, m[1], m[2] + dz * h],
        [m[0] + n[0] * lean, m[1] - K.flag[1], m[2] + n[2] * lean], n);
    }
    hung++;
  }
  if (!hung) return 0;
  b.add(P.dark, soup(cord.pos, cord.nor));
  lists.forEach((L, i) => { if (L.pos.length) b.add(opPaint(M, K.colours, i), soup(L.pos, L.nor, true)); });
  return hung;
}
