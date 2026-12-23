// Geometry helpers for the procedural weapons and arms: bevelled side-profile extrusions, lathes around
// the bore axis, rounded boxes, per-vertex gun data (edge wear, finish pattern, baked AO; weapon_kit.js)
// and draw-call merging by material.
// Gun space: bore along -Z (muzzle at negative z), +Y up, +X to the shooter's right, metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bevelBlock } from './weapon_chamfer.js';
import { hd, patternUV, weightedNormals } from './weapon_kit.js';

const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
const _m = new THREE.Matrix4();
const CREASE = THREE.MathUtils.degToRad(44);

// Per-triangle edge wear (gd.x): faces whose normal is oblique to the given axis are chamfers / bevels
// (where the finish rubs off on a real gun). axis null: oblique to every principal axis (rounded boxes).
export function markWear(g, axis, amount = 1) {
  const pos = g.attributes.position, n = pos.count, gd = g.attributes.gd.array;
  if (amount > 0) {
    const ax = axis ? AX[axis] : null;
    for (let i = 0; i < n; i += 3) {
      _a.fromBufferAttribute(pos, i); _b.fromBufferAttribute(pos, i + 1); _c.fromBufferAttribute(pos, i + 2);
      _n.subVectors(_c, _b).cross(_t.subVectors(_a, _b));
      if (_n.lengthSq() < 1e-14) continue;
      _n.normalize();
      let w = 0;
      if (ax) {
        // oblique to the axis and narrow along it: a chamfer or bevel strip, not a long taper
        const c = Math.abs(_n.dot(ax));
        const e0 = _a.dot(ax), e1 = _b.dot(ax), e2 = _c.dot(ax);
        w = c > 0.15 && c < 0.97 && Math.max(e0, e1, e2) - Math.min(e0, e1, e2) < 0.005 ? amount : 0;
      }
      else { const c = Math.max(Math.abs(_n.x), Math.abs(_n.y), Math.abs(_n.z)); w = c < 0.965 ? amount : 0; }
      gd[i * 3] = gd[i * 3 + 3] = gd[i * 3 + 6] = w;
    }
  }
  return g;
}

// Non-indexed geometry with exactly position / normal / uv / gd / puv, so any two parts can be merged.
// crease: true = area-weighted normals split at hard edges; false = keep the geometry's own normals.
export function normalize(g, axis = null, wear = 1, crease = true) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  const n = out.attributes.position.count;
  if (crease) out.setAttribute('normal', new THREE.BufferAttribute(weightedNormals(out.attributes.position.array, CREASE), 3));
  else if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const gd = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) gd[i * 3 + 2] = 1;
  out.setAttribute('gd', new THREE.BufferAttribute(gd, 3));
  out.setAttribute('puv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return markWear(out, axis, wear);
}

// Finish pattern (FIN id, weapon_kit.js) on a whole part, with pattern coordinates: map 'x' | 'y' | 'z'
// (cylindrical around that axis through the part's origin) or 'p' (planar). Call before positioning.
export function finish(g, fin, map = 'p') {
  const gd = g.attributes.gd.array, n = g.attributes.position.count;
  for (let i = 0; i < n; i++) gd[i * 3 + 1] = fin;
  g.attributes.puv.array.set(patternUV(g.attributes.position.array, map));
  return g;
}

// Shape from [z, y, r?] corners (r = fillet radius for that corner).
export function profile(pts, defR = 0) {
  const s = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] === undefined ? defR : p[2];
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
    if (r <= 0) { if (i === 0) s.moveTo(p[0], p[1]); else s.lineTo(p[0], p[1]); continue; }
    const d1 = Math.hypot(prev[0] - p[0], prev[1] - p[1]), d2 = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const k1 = Math.min(r, d1 * 0.49) / d1, k2 = Math.min(r, d2 * 0.49) / d2;
    const ax = p[0] + (prev[0] - p[0]) * k1, ay = p[1] + (prev[1] - p[1]) * k1;
    const bx = p[0] + (next[0] - p[0]) * k2, by = p[1] + (next[1] - p[1]) * k2;
    if (i === 0) s.moveTo(ax, ay); else s.lineTo(ax, ay);
    s.quadraticCurveTo(p[0], p[1], bx, by);
  }
  s.closePath();
  return s;
}

function extrudeOpts(depth, bevel, seg) {
  return { depth: Math.max(0.0004, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: hd() ? 10 : 5, steps: 1 };
}

// Side-profile extrusion: shape coords (z, y), extruded across x (width centred on x = 0).
export function side(shape, width, bevel = 0.0015, seg = 2) {
  const s = Array.isArray(shape) ? profile(shape) : shape;
  const o = extrudeOpts(width, bevel, seg);
  const g = new THREE.ExtrudeGeometry(s, o);
  g.translate(0, 0, -o.depth / 2);
  g.rotateY(-Math.PI / 2);
  return normalize(g, 'x');
}

// Cross-section extrusion: shape coords (x, y), extruded along z from z0 to z1.
export function section(shape, z0, z1, bevel = 0.001, seg = 1) {
  const s = Array.isArray(shape) ? profile(shape) : shape;
  const len = Math.abs(z1 - z0);
  const o = extrudeOpts(len, bevel, seg);
  const g = new THREE.ExtrudeGeometry(s, o);
  g.translate(0, 0, Math.min(z0, z1) + bevel);
  return normalize(g, 'z');
}

// Lathe around the z axis: pts [[r, z], ...] ordered by increasing z.
export function lathe(pts, seg = 20, phi = 0) {
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(0, p[0]), p[1])), seg, phi);
  g.rotateX(Math.PI / 2);
  return normalize(g, 'z');
}

export function tube(r, z0, z1, seg = 20) {
  return lathe([[0, z0], [r, z0], [r, z1], [0, z1]], seg);
}

export function rbox(w, h, d, r = 0.002, seg = 2) {
  if (r <= 0.0025) return normalize(bevelBlock(w, h, d, r), null, 0.6, false);
  return normalize(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), null);
}

export function box(w, h, d) {
  return normalize(new THREE.BoxGeometry(w, h, d), null, 0, false);
}

export function sphere(r, ws = 12, hs = 8) {
  return normalize(new THREE.SphereGeometry(r, ws, hs), null, 0, false);
}

// Cylinder along the given axis ('x' | 'y' | 'z'); r0 at the negative end, r1 at the positive end.
export function cyl(r0, r1, len, seg = 14, axis = 'y') {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return normalize(g, axis);
}

export function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// Merge every direct child mesh (no children, not userData.keep) that shares a material into one mesh.
export function compact(group) {
  const buckets = new Map();
  const remove = [];
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  for (const child of group.children) {
    if (!child.isMesh || child.userData.keep || child.children.length) continue;
    let arr = buckets.get(child.material);
    if (!arr) { arr = []; buckets.set(child.material, arr); }
    const g = child.geometry.clone();
    g.applyMatrix4(_m.multiplyMatrices(inv, child.matrixWorld));
    arr.push(g);
    remove.push(child);
  }
  for (const c of remove) group.remove(c);
  for (const [mat, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) throw new Error('Weapon model: could not merge parts');
    merged.computeBoundingSphere();
    group.add(new THREE.Mesh(merged, mat));
  }
  return group;
}

// Repeat fn(i) n times, adding one mesh each (for rail teeth, slots, ribs).
export function repeat(n, fn) { for (let i = 0; i < n; i++) fn(i); }
