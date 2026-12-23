// Lamp internals behind the fascia's lenses (vehicle_fascia.js sinks the wells and lays the lenses):
// a projector barrel with a glass bead, a chrome reflector bowl with its bulb, a daytime-running light
// guide and an amber indicator in each headlamp; light-guide bars and a reverse lamp in each tail lamp;
// round fog lamps; plus the number plates and grille bars that sit on the same panels. Everything is
// dark by day; `lit` vehicles glow faintly at night (trim aux.z, vehicle_paint.js).
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { vgeo, lin } from './vehicle_mesh.js';
import { decalQuad } from './vehicle_decals.js';

const K = {
  barrel: [lin([0.08, 0.08, 0.085]), [0.3, 0.55, 0]], bead: [lin([0.62, 0.68, 0.74]), [0.05, 0.85, 0]], bowl: [lin([0.82, 0.84, 0.86]), [0.14, 0.72, 0]],
  bulb: [lin([0.85, 0.82, 0.7]), [0.2, 0.2, 0]], drl: [lin([0.72, 0.75, 0.78]), [0.3, 0.1, 0]], amber: [lin([0.75, 0.36, 0.04]), [0.25, 0.3, 0]],
  guide: [lin([0.72, 0.06, 0.045]), [0.22, 0.3, 0]], rev: [lin([0.78, 0.78, 0.75]), [0.2, 0.45, 0]], chrome: [lin([0.8, 0.8, 0.81]), [0.1, 1, 0]],
  gloss: [lin([0.03, 0.03, 0.035]), [0.25, 0, 0]], back: [lin([0.03, 0.03, 0.03]), [0.5, 0, 0]],
};
const T = (P, g, k, glow = 0) => { const [c, a] = K[k]; P.trim.push(vgeo(g, c, glow ? [a[0], a[1], glow] : a)); };
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
// Geometry built along +y, turned to point along n and moved to p.
function aim(g, n, p) {
  _q.setFromUnitVectors(UP, new THREE.Vector3(n[0], n[1], n[2]).normalize());
  g.applyMatrix4(_m.makeRotationFromQuaternion(_q)); g.translate(p[0], p[1], p[2]);
  return g;
}
// Point in a feature's frame: u inner -> outer, v bottom -> top, d metres below the panel surface.
export function inFrame(an, u, v, d = 0) {
  const [a, b, c, e] = an.q, n = an.n;
  return [0, 1, 2].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (e[k] * (1 - u) + c[k] * u) * v - n[k] * d);
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// Box spanning two frame points (a thin bar), h tall and t deep.
function bar(an, u0, u1, v, d, h, t) {
  const a = inFrame(an, u0, v, d), b = inFrame(an, u1, v, d), len = dist(a, b);
  const g = boxGeo(len, h, t, 0);
  g.applyMatrix4(_m.makeBasis(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), UP, new THREE.Vector3(an.n[0], 0, an.n[2]).normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

export function headLamp(P, an, lit, depth = 0.05) {
  const H = dist(an.q[0], an.q[3]), r = Math.min(0.055, H * 0.48);
  const barrel = new THREE.CylinderGeometry(r, r * 1.08, depth * 0.7, 10, 1, true); T(P, aim(barrel, an.n, inFrame(an, 0.27, 0.56, depth * 0.62)), 'barrel');
  const bead = new THREE.SphereGeometry(r * 0.94, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.42); bead.scale(1, 0.55, 1);
  T(P, aim(bead, an.n, inFrame(an, 0.27, 0.56, depth * 0.72)), 'bead', lit > 1 ? 0.5 : 0);
  const bowl = new THREE.CylinderGeometry(r * 1.05, r * 0.3, depth * 0.6, 10, 1, true); // seen from inside: reversed below
  bowl.index.array.reverse(); bowl.computeVertexNormals();
  T(P, aim(bowl, an.n, inFrame(an, 0.6, 0.58, depth * 0.66)), 'bowl');
  const bulb = new THREE.SphereGeometry(r * 0.28, 5, 2); T(P, aim(bulb, an.n, inFrame(an, 0.6, 0.58, depth * 0.8)), 'bulb');
  T(P, bar(an, 0.06, 0.94, 0.14, depth * 0.45, H * 0.12, 0.012), 'drl', lit ? 0.7 : 0);
  T(P, bar(an, 0.8, 0.95, 0.6, depth * 0.5, H * 0.3, 0.012), 'amber');
}

export function tailLamp(P, an, lit, depth = 0.016) {
  const H = dist(an.q[0], an.q[3]);
  for (const v of [0.26, 0.74]) T(P, bar(an, 0.05, 0.95, v, depth * 0.3, H * 0.18, 0.006), 'guide', lit ? 1.2 : 0);
  T(P, bar(an, 0.08, 0.32, 0.5, depth * 0.32, H * 0.24, 0.005), 'rev');
  T(P, bar(an, 0.74, 0.94, 0.5, depth * 0.32, H * 0.28, 0.005), 'amber');
}

export function fogLamp(P, an) {
  const H = dist(an.q[0], an.q[3]), r = Math.min(0.05, H * 0.46);
  const bowl = new THREE.CylinderGeometry(r, r * 0.4, 0.02, 10, 1, true); bowl.index.array.reverse(); bowl.computeVertexNormals();
  T(P, aim(bowl, an.n, inFrame(an, 0.5, 0.5, 0.02)), 'bowl');
  const bulb = new THREE.SphereGeometry(r * 0.3, 5, 2); T(P, aim(bulb, an.n, inFrame(an, 0.5, 0.5, 0.026)), 'bulb');
}

// Number plate on a centre feature (its frame's inner edge is the centre line), end = 1 front / -1 rear.
export function plate(P, an, end, idx) {
  const c = inFrame(an, 0, 0.5, 0), n = new THREE.Vector3(an.n[0], an.n[1], 0).normalize();
  const X = new THREE.Vector3(0, 0, -end), Y = new THREE.Vector3().crossVectors(n, X);
  const m = new THREE.Matrix4().makeBasis(X, Y, n).setPosition(c[0] + n.x * 0.012, c[1] + n.y * 0.012, 0);
  P.plate.push(decalQuad('plate' + (idx % 8), 0.52, 0.112).applyMatrix4(m));
  const back = boxGeo(0.545, 0.135, 0.012, 0.004).applyMatrix4(m); back.translate(-n.x * 0.008, -n.y * 0.008, 0);
  T(P, back, 'back');
}

// Bars across a centre grille or intake feature: `n` slats plus an optional bright top bar.
// A bar following the panel's curve: `rows` = the feature's bottom and top grid rows (inner -> outer),
// v its height in the feature, d metres below the surface, h tall. Front and top faces only.
function curvedBar(an, v, d, h, zs) {
  const [lo, hi] = an.rows, n = lo.length, pos = [], idx = [], N = an.n;
  for (let j = 0; j < n; j++) {
    const p = [0, 1, 2].map((k) => lo[j][k] + (hi[j][k] - lo[j][k]) * v - N[k] * d);
    pos.push(p[0], p[1] - h / 2, p[2] * zs, p[0], p[1] + h / 2, p[2] * zs, p[0] - N[0] * 0.02, p[1] + h / 2, (p[2] - N[2] * 0.02) * zs);
  }
  for (let j = 0; j < n - 1; j++) {
    const a = j * 3, b = a + 3;
    for (const [q0, q1, q2, q3] of [[a, b, b + 1, a + 1], [a + 1, b + 1, b + 2, a + 2]]) { if (zs < 0) idx.push(q0, q1, q2, q0, q2, q3); else idx.push(q0, q2, q1, q0, q3, q2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Horizontal bars across a centre feature (grille, intake) and its mirror half; `top` adds a trim strip.
export function grilleBars(P, an, n, top = null, depth = 0.014) {
  const H = dist(an.q[0], an.q[3]);
  for (const zs of [1, -1]) {
    for (let k = 0; k < n; k++) T(P, curvedBar(an, (k + 0.5) / n - 0.02, depth, H / n * 0.42, zs), 'gloss');
    if (top) T(P, curvedBar(an, 0.96, -0.001, H * 0.1, zs), top);
  }
}
