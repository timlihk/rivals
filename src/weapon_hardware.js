// Shared hardware for the heavy / sci-fi weapons: bent hoses with crimped fittings, cap screws, finned
// heat sinks, vent slots and the yellow high-voltage warning plate. Pure layout maths (ringXY, crimpProfile,
// spaced) is exported for the unit tests. Gun space: bore along -Z, +Y up, +X right, metres.
import * as THREE from 'three';
import { add, box, cyl, lathe, normalize, rbox, side } from './weapon_geo.js';
import { R, hd } from './weapon_kit.js';
import { facingSocket } from './weapon_trim.js';
import { setGunUniforms } from './weapon_shader.js';

const Z = new THREE.Vector3(0, 0, 1);

// n points on a circle of radius r in the xy plane: [x, y, angle]; phase in turns (0..1).
export function ringXY(n, r, phase = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n + phase) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, a];
  });
}

// n values evenly spaced from a to b inclusive (n >= 2), or [a] for n = 1.
export function spaced(n, a, b) {
  if (n <= 1) return [a];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

// Lathe profile [[r, z]...] of a crimped hose ferrule over a hose of radius r, from z = 0 to len: a hex
// nut seat, a collar and a sleeve with crimp grooves (deeper at hd).
export function crimpProfile(r, len, grooves = 3) {
  const s = r * 1.45, c = r * 1.7, p = [[r * 0.7, 0], [c, 0], [c, len * 0.22], [s, len * 0.26]];
  const z0 = len * 0.34, z1 = len * 0.92, step = (z1 - z0) / grooves;
  for (let i = 0; i < grooves; i++) {
    const z = z0 + i * step;
    p.push([s, z], [s * 0.92, z + step * 0.3], [s * 0.92, z + step * 0.6], [s, z + step * 0.9]);
  }
  p.push([s, len * 0.96], [r * 1.05, len]);
  return p;
}

// Cheap chamfered block (28 triangles): w across x, h along y, d along z; edge chamfer c on the x faces.
export function cbox(w, h, d, c = 0.0006) {
  const z = d / 2, y = h / 2;
  return side([[-z, -y], [z, -y], [z, y], [-z, y]], w, Math.min(c, w / 3, h / 3, d / 3), 1);
}

// Rounded box with fewer segments at lite detail.
export function rb(w, h, d, r = 0.002) {
  return rbox(w, h, d, r, hd() ? 2 : 1);
}

// Bent hose / cable through gun-space points [x, y, z] (Catmull-Rom). Returns { geo, curve }.
export function hose(pts, r, seg = 20, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = normalize(new THREE.TubeGeometry(curve, hd() ? seg : Math.max(6, seg >> 1), r, R(radial), false), null, 0, false);
  return { geo, curve };
}

// Add geo (built along +Z) at point p with its +Z axis turned onto direction dir.
export function addAlong(parent, geo, mat, p, dir) {
  const m = add(parent, geo, mat, p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]);
  const d = new THREE.Vector3(dir.x ?? dir[0], dir.y ?? dir[1], dir.z ?? dir[2]).normalize();
  m.quaternion.setFromUnitVectors(Z, d);
  return m;
}

// Hose with crimped ferrules at both ends: the collar sits just past each end point (inside the fitting it
// screws into), the crimped sleeve runs back over the hose along the end tangent.
export function hoseRun(g, hoseMat, fitMat, pts, r, seg = 20) {
  const { geo, curve } = hose(pts, r, seg);
  add(g, geo, hoseMat);
  const fer = lathe(crimpProfile(r, r * 7, hd() ? 3 : 1), R(14));
  for (const t of [0, 1]) {
    const p = curve.getPointAt(t), d = curve.getTangentAt(t);
    if (t === 0) d.negate();
    addAlong(g, fer, fitMat, p.clone().addScaledVector(d, r * 0.8), d.negate());
  }
  return curve;
}

// Socket-head cap screw seen from axis ('x' | 'y' | 'z', sign s = +1 / -1 for the facing side); hd only.
export function capScrew(g, M, x, y, z, axis, s = 1, r = 0.0022) {
  if (!hd()) return;
  add(g, facingSocket(r, r * .9, axis, s), M.park, x, y, z);
}

// Heat sink: n thin fins (w x h x t) stacked along z from z0 to z1 at (x, y), on a base block.
export function finBank(g, mat, x, y, z0, z1, n, w, h, t = 0.0012) {
  const fin = cbox(w, h, t, t * 0.3);
  for (const z of spaced(n, z0, z1)) add(g, fin, mat, x, y, z);
  add(g, cbox(w * 0.9, h * 0.35, Math.abs(z1 - z0) + t * 2, 0.0008), mat, x, y - h * 0.32, (z0 + z1) / 2);
}

// Row of vent slots (black recesses) along z on a face whose outward normal is axis 'x' (s side) or 'y'.
export function ventRow(g, M, x, y, z0, z1, n, len, wid, axis = 'y') {
  const slot = axis === 'y' ? cbox(len, 0.0016, wid, 0.0004) : cbox(0.0016, len, wid, 0.0004);
  const lip = cbox(len,wid*.27,wid*.78,wid*.12);
  for (const z of spaced(n,z0,z1)) {
    add(g,slot,M.black,x,y,z);
    if (axis === 'y') add(g,lip,M.park,x,y+.0009,z-wid*.31,-.38);
    else add(g,lip,M.park,x+Math.sign(x)*.0009,y,z-wid*.31,-.38,0,Math.PI/2);
  }
}

// Yellow warning-plate paint (gun shader hook of the OD enamel, recoloured), one per material set.
const HAZ = new WeakMap();
export function hazardMat(M) {
  let m = HAZ.get(M);
  if (m) return m;
  const src = M.odGreen;
  m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.78, 0.6, 0.06, THREE.SRGBColorSpace), roughness: 0.5, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  if (src && src.onBeforeCompile && src.userData && src.userData.gun) {
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
    setGunUniforms(m, src.userData.gun);
  }
  HAZ.set(M, m);
  return m;
}

// Warning plate (w x h) facing +x (s = 1) or -x (s = -1) at (x, y, z): yellow plate with black diagonal
// hazard stripes and two rivets.
export function warnPlate(g, M, x, y, z, w, h, s = 1) {
  add(g, cbox(0.0012, h, w, 0.0004), hazardMat(M), x, y, z);
  if (!hd()) return;
  const n = Math.round(w / 0.006), stripe = box(0.0004, h * 0.62, 0.0022);
  for (let i = 0; i < n; i++) add(g, stripe, M.black, x + s * 0.0007, y - h * 0.12, z - w / 2 + (i + 0.5) * (w / n), 0.7, 0, 0);
  add(g, box(0.0004, h * 0.16, w * 0.9), M.black, x + s * 0.0007, y + h * 0.3, z);
  for (const dz of [-w / 2 + 0.003, w / 2 - 0.003]) add(g, cyl(0.0011, 0.0011, 0.0008, 8, 'x'), M.park, x + s * 0.0008, y + h * 0.3, z + dz);
}

// Thin black panel seam line on a face: length along z, facing axis.
export function seam(g, M, x, y, z, len, axis = 'x', vertical = false) {
  if (!hd()) return;
  const t = 0.0004, w = 0.0007;
  const geo = axis === 'x' ? box(t, vertical ? len : w, vertical ? w : len) : box(vertical ? w : len, t, vertical ? len : w);
  add(g, geo, M.black, x, y, z);
}
