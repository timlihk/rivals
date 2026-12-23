// Kit of the Hillside School geometry pass (src/school_geo_rooms.js, src/school_geo_out.js): the finishes it
// draws with and a few small shapes. Everything this pass adds is drawn on the high and ultra tiers only
// (src/school_tier.js), so the tablet, medium and low tiers keep exactly what they drew before; nothing here
// has a collider. The finishes are the map's own, as high-tier copies: one copy per finish however often it
// is asked for, so a finish costs one draw call however many pieces use it.
import * as THREE from 'three';
import { boxGeo, cylGeo, place } from './geo.js';
import { quadGeo, orient } from './school_geo.js';

const cache = new WeakMap();
// The high-tier finishes: the ones src/school_look.js already made (P.hi) and the copies of P.split.
export function geoMats(P) {
  if (cache.has(P)) return cache.get(P);
  const H = {
    ...P.hi,
    retain: P.split(P.retain).hi, render: P.split(P.render).hi,
    timber: P.split(P.timber).hi, chairA: P.split(P.chairA).hi, chairB: P.split(P.chairB).hi,
    mat: P.split(P.mat).hi, white: P.split(P.vend).hi,
    soil: P.split(P.mulch).hi, steel: P.split(P.steelIn).hi, tactile: P.split(P.tactile).hi,
  };
  cache.set(P, H);
  return H;
}

// A box from corner to corner without its underside (it stands on something) and, when `top` is false,
// without its top either (it runs up into a ceiling). 10 or 8 triangles instead of 12.
export function shell(b, mat, x0, y0, z0, x1, y1, z1, top = true) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
  const q = (p, n) => b.add(mat, quadGeo(orient(p, n), n));
  q([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  q([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  q([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
  if (top) q([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
}

// A box w x h x d standing on y (its base centre at x, z), turned by yaw; c: bevel.
export function turned(b, mat, x, y, z, w, h, d, yaw = 0, c = 0) {
  b.add(mat, place(boxGeo(w, h, d, c), x, y + h / 2, z, yaw));
}

// A flat sheet lying on y (paper, a mat, leaf litter), w x d, turned by yaw, facing up.
export function sheet(b, mat, x, y, z, w, d, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (u, v) => [x + u * c + v * s, y, z - u * s + v * c];
  const g = quadGeo(orient([at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)], [0, 1, 0]), [0, 1, 0]);
  b.add(mat, g);
}

// A short cylinder standing on y (bin, pot, bollard cap, ball): seg sides, open: no end caps.
export function drum(b, mat, x, y, z, rTop, rBot, h, seg = 10, open = false) {
  b.add(mat, place(cylGeo(rTop, rBot, h, seg, open), x, y + h / 2, z));
}

// A cylinder lying along an axis ('x' or 'z') with its centre at (x, y, z).
export function lying(b, mat, axis, x, y, z, r, len, seg = 8) {
  b.add(mat, place(cylGeo(r, r, len, seg), x, y, z, 0, axis === 'z' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0));
}

// A ball of radius r resting on y.
export function ball(b, mat, x, y, z, r, seg = 8) {
  b.add(mat, new THREE.SphereGeometry(r, seg, Math.max(4, seg >> 1)).translate(x, y + r, z));
}

// A builder that draws through b moved by (dx, dz) and turned by yaw about (cx, cz): base keeps the destruct
// registry reachable (src/destruct_registry.js registryOf), colliders are not passed on.
export function skewed(b, cx, cz, dx, dz, yaw) {
  const T = new THREE.Matrix4().makeTranslation(cx + dx, 0, cz + dz).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeTranslation(-cx, 0, -cz));
  return {
    base: b,
    add: (m, g) => b.add(m, g.applyMatrix4(T)),
    box: (m, x, y, z, w, h, d, o = {}) => b.add(m, boxGeo(w, h, d, o.c || 0, x, y, z).translate(x, y, z).applyMatrix4(T)),
  };
}

// Repeatable 0..1 noise from two numbers.
export const h01 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
