// Procedural hardware shared by the launcher and gadget models: screw heads, hex bolts, straight strands,
// flexible cables with connectors, plates extruded along y, shapes with holes. Gun space (bore along -Z).
import { socketHead } from './weapon_trim.js';
import * as THREE from 'three';
import { add, cyl, lathe, normalize, profile, rbox, section } from './weapon_geo.js';
import { R, hd } from './weapon_kit.js';
import { span } from './weapon_hw_math.js';

const UP = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
// rotation that turns +z (lathe axis) to face along axis / sign
const FACE = { x: [0, Math.PI / 2, 0], '-x': [0, -Math.PI / 2, 0], y: [-Math.PI / 2, 0, 0], '-y': [Math.PI / 2, 0, 0], z: [0, 0, 0], '-z': [0, Math.PI, 0] };

// Closed THREE.Shape from [[u, v], ...] with optional holes (each a point list, any winding).
export function shapeOf(pts, holes = []) {
  const s = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
  return s;
}

// Circle as a point list (for shape holes and outlines).
export function circlePts(cx, cy, r, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}

// Rounded rectangle as a point list centred on (cx, cy).
export function rrectPts(cx, cy, w, h, r, n = 4) {
  const out = [], c = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]];
  for (const [x, y, q] of c) for (let i = 0; i <= n; i++) {
    const a = (q + i / n) * Math.PI / 2;
    out.push([cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r]);
  }
  return out;
}

// Filleted outline ([u, v, r?] corners, see weapon_geo profile()) with filleted holes.
export function filletShape(pts, holes = []) {
  const s = profile(pts);
  for (const h of holes) s.holes.push(new THREE.Path(profile(h).getPoints(hd() ? 6 : 3)));
  return s;
}

// Plate whose outline lies in the x-z plane (corners [x, z, r?]), extruded along y from y0 to y1.
// holes: corner lists in the same [x, z, r?] form.
export function flat(pts, y0, y1, bevel = 0.001, seg = 1, holes = []) {
  const m = (l) => l.map(([x, z, r]) => [x, -z, r]);
  return section(filletShape(m(pts), holes.map(m)), y0, y1, bevel, seg).rotateX(-Math.PI / 2);
}

// Socket-head cap screw (or pan head when cap = false) whose head faces dir ('x', '-x', 'y', ...).
export function screw(g, M, x, y, z, dir = 'x', r = 0.0024, mat = null, cap = true) {
  const h = cap ? r * 0.9 : r * 0.55;
  const head = cap ? socketHead(r,h) : lathe([[r,0],[r,h*.6],[r*.55,h],[0,h]], R(12));
  const f = FACE[dir];
  add(g, head, mat || M.park, x, y, z, f[0], f[1], f[2]);
}

// Hex bolt head (or nut) with a washer, facing dir.
export function hexBolt(g, M, x, y, z, dir = 'x', r = 0.004, mat = null) {
  const f = FACE[dir];
  add(g, lathe([[0, 0], [r * 1.25, 0], [r * 1.25, r * 0.25], [0, r * 0.25]], R(14)), mat || M.park, x, y, z, f[0], f[1], f[2]);
  const o = new THREE.Vector3(0, 0, r * 0.25).applyEuler(new THREE.Euler(f[0], f[1], f[2]));
  const hex = lathe([[0, 0], [r, 0], [r, r * 0.6], [r * 0.8, r * 0.7], [0, r * 0.7]], 6, Math.PI / 6);
  add(g, hex, mat || M.park, x + o.x, y + o.y, z + o.z, f[0], f[1], f[2]);
}

// Static round strand (string, cable, rod) between two gun-space points.
export function strand(g, mat, a, b, r = 0.0015, seg = 6) {
  const s = span(a, b);
  const m = add(g, cyl(r, r, s.len, seg, 'y'), mat, s.mid[0], s.mid[1], s.mid[2]);
  m.quaternion.setFromUnitVectors(UP, _d.set(s.dir[0], s.dir[1], s.dir[2]));
  return m;
}

// Flexible cable through gun-space points (Catmull-Rom), radius r.
export function cable(g, mat, pts, r = 0.003, seg = 24) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return add(g, normalize(new THREE.TubeGeometry(curve, R(seg), r, R(8), false), null, 0), mat);
}

// Round connector (knurl-less nut + strain-relief boot) at point p, its cable leaving along dir.
export function connector(g, M, p, dir, r = 0.006) {
  const geo = lathe([[0, 0], [r, 0], [r, r * 1.6], [r * 0.85, r * 1.8], [r * 0.6, r * 1.9], [r * 0.6, r * 3.2], [r * 0.45, r * 3.6], [0, r * 3.6]], R(16));
  const m = add(g, geo, M.anod, p[0], p[1], p[2]);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _d.set(dir[0], dir[1], dir[2]).normalize());
  return m;
}

// Build parts in a local frame (fn(sub) adds to sub), then move them into g at (x, y, z) turned by
// (rx, ry, rz): sub-assemblies modelled square to their own axes (stirrups, brackets, folded handles).
export function mount(g, x, y, z, rx, ry, rz, fn) {
  const sub = new THREE.Group();
  fn(sub);
  sub.position.set(x, y, z);
  sub.rotation.set(rx, ry, rz);
  sub.updateMatrix();
  for (const c of [...sub.children]) { c.applyMatrix4(sub.matrix); g.add(c); }
}

// Rounded box with fewer bevel segments at lite detail (small parts: levers, blocks, pads).
export function rbx(w, h, d, r = 0.002) {
  return hd() ? rbox(w, h, d, r, 2) : rbox(w, h, d, r, 1);
}
