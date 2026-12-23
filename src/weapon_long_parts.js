// Small machined parts shared by the long guns and the rifle scope: ribbed (fluted) grip rings, socket
// head screws, cross pins and engraved index ticks. Geometry is built along +z from the origin and turned
// onto another axis with orient() before positioning.
import * as THREE from 'three';
import { add, box, cyl, lathe, normalize, rbox, section } from './weapon_geo.js';
import { socketHead } from './weapon_trim.js';
import { R, hd } from './weapon_kit.js';

// Turn a part built along +z onto 'x' | '-x' | 'y' | '-y' | 'z' (in place, normals follow).
export function orient(g, axis) {
  if (axis === 'y') g.rotateX(-Math.PI / 2);
  else if (axis === '-y') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateY(Math.PI / 2);
  else if (axis === '-x') g.rotateY(-Math.PI / 2);
  return g;
}

// Ribbed ring (coin-edge flutes): outer radius r, rib depth, n ribs, from z = 0 to z = len.
export function ribbed(r, depth, n, len, bevel = 0.0004) {
  const s = new THREE.Shape(), k = n * 4;
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 2, rr = i % 4 < 2 ? r : r - depth;
    if (i === 0) s.moveTo(rr * Math.cos(a), rr * Math.sin(a)); else s.lineTo(rr * Math.cos(a), rr * Math.sin(a));
  }
  return section(s, 0, len, Math.min(bevel, len / 4));
}

// Socket head cap screw: domed head of radius r on `axis` (head top at the given point), hex socket.
export function capScrew(g, M, mat, axis, x, y, z, r = 0.0022) {
  const h = r * 0.7;
  const head = socketHead(r,h).translate(0,0,-h);
  add(g, orient(head,axis),mat,x,y,z);
}

// Cross pin through a part along x: flush head on both sides of a body of half width hw.
export function crossPin(g, mat, y, z, hw, r = 0.0018) {
  add(g, cyl(r, r, hw * 2 + 0.0006, R(14), 'x'), mat, 0, y, z);
}

// Engraved index ticks around a ring on `axis`: n ticks at radius r, every `major` one longer; along the
// axis they start at a0 (axial offset from the origin) and run `len` (major: lenMajor).
export function ticks(g, mat, axis, origin, r, n, major, a0, len, lenMajor) {
  const [ox, oy, oz] = origin;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, l = i % major ? len : lenMajor, c = Math.cos(a) * r, s = Math.sin(a) * r, m = a0 + l / 2;
    if (axis === 'y') add(g, box(0.0006, l, 0.0006), mat, ox + c, oy + m, oz + s);
    else if (axis === 'x' || axis === '-x') add(g, box(l, 0.0006, 0.0006), mat, ox + (axis === 'x' ? m : -m), oy + c, oz + s);
    else add(g, box(0.0006, 0.0006, l), mat, ox + c, oy + s, oz + m);
  }
}

// Cross-section of a round receiver / tube with flats at |x| = flat (flat >= r: none), an optional
// opening between angles gap[0]..gap[1] (radians, CCW from +x; gives a C-section with real walls) and an
// inner bore of radius rin. Points [x, y] in order; returns a THREE.Shape (with a hole if closed).
export function ringSection(r, rin, flat, gap, seg) {
  const s = new THREE.Shape(), pt = (a, rr, f) => [Math.max(-f, Math.min(f, rr * Math.cos(a))), rr * Math.sin(a)];
  if (!gap) {
    for (let i = 0; i <= seg; i++) { const p = pt((i / seg) * Math.PI * 2, r, flat); if (i) s.lineTo(...p); else s.moveTo(...p); }
    if (rin > 0) { const h = new THREE.Path(); h.absarc(0, 0, rin, 0, Math.PI * 2, true); s.holes.push(h); }
    return s;
  }
  const a0 = gap[1], a1 = gap[0] + Math.PI * 2, n = Math.max(4, Math.round((seg * (a1 - a0)) / (Math.PI * 2)));
  for (let i = 0; i <= n; i++) { const p = pt(a0 + ((a1 - a0) * i) / n, r, flat); if (i) s.lineTo(...p); else s.moveTo(...p); }
  for (let i = n; i >= 0; i--) s.lineTo(...pt(a0 + ((a1 - a0) * i) / n, rin, 1));
  s.closePath();
  return s;
}

// Fluted round section (bolt bodies, barrels): radius r, n flutes of the given depth, flute share of the
// circumference `frac`. Returns a THREE.Shape.
export function flutedSection(r, depth, n, frac, seg) {
  const s = new THREE.Shape(), k = Math.max(n * 6, seg);
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 2, ph = ((a / (Math.PI * 2)) * n) % 1, d = Math.abs(ph - 0.5) * 2;
    const rr = d < frac ? r - depth * Math.sqrt(Math.max(0, 1 - (d / frac) ** 2)) : r;
    if (i) s.lineTo(rr * Math.cos(a), rr * Math.sin(a)); else s.moveTo(rr * Math.cos(a), rr * Math.sin(a));
  }
  return s;
}

// Part built along +y from the origin turned to point along dir (unit-ish [x, y, z]).
export function along(g, dir) {
  const v = new THREE.Vector3(...dir).normalize();
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
}

// Sling swivel loop (torus, axis along x) hanging from a stud at (x, y, z).
export function slingLoop(g, mat, x, y, z) {
  const t = new THREE.TorusGeometry(0.0082, 0.0017, R(8), R(20));
  t.rotateY(Math.PI / 2);
  add(g, normalize(t, null, 0.5), mat, x, y, z);
}

// Rounded box with fewer corner segments at lite detail.
export function rbx(w, h, d, r = 0.002) { return rbox(w, h, d, r, hd() ? 2 : 1); }

// Round-part segments: n at hd, ~36% (min 8, even) at lite (long guns carry many round parts).
export function RS(n) { return hd() ? R(n) : Math.max(8, 2 * Math.round(n * 0.18)); }
