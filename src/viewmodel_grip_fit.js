// Fits the glove hands to a weapon (pure solver: viewmodel_hand_pose.js): voxelises the part of the gun
// around each hand pose in the hand's own axes and lets the palm, fingers and thumb close onto it. Run once
// per weapon when it is built (and again after its high-detail rebuild); the result is a small pose record
// per hand that viewmodel_hand.js applies and viewmodel.js blends during reloads.
import * as THREE from 'three';
import { HAND, Occ, fitGrip, handSpheres } from './viewmodel_hand_pose.js';
import { FP_HAND } from './viewmodel_config.js';

const BOX = { mn: [-0.08, -0.14, -0.115], mx: [0.08, 0.125, 0.115], cell: 0.002 };
let grid = null;
const _m = new THREE.Matrix4(), _g = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _v = new THREE.Vector3();

// Matrix taking gun space into the hand's axes about the grip point. q: hand frame of viewmodel_arms.js
// (grip axis X, palm side Y, wrist toward +Z); the glove axes are X, -Z (to the knuckles), Y (back of hand).
function gunToHand(pos, q, out) {
  _x.set(1, 0, 0).applyQuaternion(q); _y.set(0, 0, -1).applyQuaternion(q); _z.set(0, 1, 0).applyQuaternion(q);
  return out.makeBasis(_x, _y, _z).setPosition(pos).invert();
}

const solid = (o) => o.isMesh && o.visible && o.geometry.attributes.position && !o.material.transparent && !o.material.isMeshBasicMaterial;

// The solid meshes of a gun (group's meshes, minus anything under a vmKeep or noGrip child) as plain data:
// positions, index and the matrix from the mesh into gun space. Taken once per fit job; also what a fit sent to
// a background thread (geo_worker_host.js) carries, so both give the same voxels.
export function gunMeshes(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), out = [];
  const visit = (o) => {
    if (o.userData.vmKeep || o.userData.noGrip || !o.visible) return;
    if (solid(o)) {
      const P = o.geometry.attributes.position, I = o.geometry.index;
      out.push({ pos: plainXYZ(P), index: I ? I.array : null, n: I ? I.count : P.count, rel: _m.multiplyMatrices(inv, o.matrixWorld).elements.slice() });
    }
    for (const c of o.children) visit(c);
  };
  for (const c of group.children) visit(c);
  return out;
}

// positions as a flat xyz array (the attribute's own array when it is one already)
function plainXYZ(P) {
  if (!P.isInterleavedBufferAttribute && !P.normalized && P.itemSize === 3 && P.array instanceof Float32Array) return P.array;
  const a = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { a[i * 3] = P.getX(i); a[i * 3 + 1] = P.getY(i); a[i * 3 + 2] = P.getZ(i); }
  return a;
}

// Occupancy of the gun (gunMeshes, or a group) around a hand pose. A generator: yields every FIT_CHUNK
// triangles so a detailed model can be voxelised over several frames.
const FIT_CHUNK = 1500; // triangles tested + triangle pieces marked between two yields
// A grid of one's own, for a fit that may run interleaved with another sliced fit (viewmodel_fit_queue.js).
export const newFitGrid = () => new Occ(BOX.mn, BOX.mx, BOX.cell);
// own: that grid (optional); without it the shared grid is used and the fit must finish before the next starts.
// The matrix below is held across yields, so it is local: an interleaved fit cannot overwrite it.
function* gunOcc(gun, pos, q, own) {
  let occ = own;
  if (!occ) { if (!grid) grid = newFitGrid(); occ = grid; }
  occ.grid.fill(0); occ.count = 0;
  const meshes = Array.isArray(gun) ? gun : gunMeshes(gun);
  const toHand = gunToHand(pos, q, _g).clone(), e4 = new THREE.Matrix4(), mn = BOX.mn, mx = BOX.mx;
  let done = 0;
  for (const o of meshes) {
    const e = e4.fromArray(o.rel).premultiply(toHand).elements;
    const P = o.pos, I = o.index, n = o.n;
    for (let t = 0; t < n; t += 3) {
      if (++done > FIT_CHUNK) { done = 0; yield; }
      let i = (I ? I[t] : t) * 3;
      let x = P[i], y = P[i + 1], z = P[i + 2];
      const ax = e[0] * x + e[4] * y + e[8] * z + e[12], ay = e[1] * x + e[5] * y + e[9] * z + e[13], az = e[2] * x + e[6] * y + e[10] * z + e[14];
      i = (I ? I[t + 1] : t + 1) * 3; x = P[i]; y = P[i + 1]; z = P[i + 2];
      const bx = e[0] * x + e[4] * y + e[8] * z + e[12], by = e[1] * x + e[5] * y + e[9] * z + e[13], bz = e[2] * x + e[6] * y + e[10] * z + e[14];
      i = (I ? I[t + 2] : t + 2) * 3; x = P[i]; y = P[i + 1]; z = P[i + 2];
      const cx = e[0] * x + e[4] * y + e[8] * z + e[12], cy = e[1] * x + e[5] * y + e[9] * z + e[13], cz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if ((ax < mn[0] && bx < mn[0] && cx < mn[0]) || (ax > mx[0] && bx > mx[0] && cx > mx[0]) || (ay < mn[1] && by < mn[1] && cy < mn[1])
        || (ay > mx[1] && by > mx[1] && cy > mx[1]) || (az < mn[2] && bz < mn[2] && cz < mn[2]) || (az > mx[2] && bz > mx[2] && cz > mx[2])) continue;
      done += occ.tri(ax, ay, az, bx, by, bz, cx, cy, cz);
    }
  }
  return occ;
}

// Add another, already fitted hand to the grid. other: { pos, q, fit, ts } in gun space.
function addHand(occ, pos, q, other) {
  const s = FP_HAND.scale, c = occ.cell;
  gunToHand(other.pos, other.q, _m).invert(); // other hand's axes -> gun
  gunToHand(pos, q, _g);
  for (const [x, y, z, r] of handSpheres(HAND, other.ts, other.fit)) {
    _v.set(x * s, (y - other.fit.back) * s, (z + other.fit.seat) * s).applyMatrix4(_m).applyMatrix4(_g);
    const R = r * s;
    for (let dx = -R; dx <= R; dx += c) for (let dy = -R; dy <= R; dy += c) for (let dz = -R; dz <= R; dz += c) if (dx * dx + dy * dy + dz * dz <= R * R) occ.mark(_v.x + dx, _v.y + dy, _v.z + dz);
  }
}

// Fit one hand. group: the gun (a group, or its gunMeshes); pos / q: hand pose in gun space; ts: thumb side; styleName: FP_HAND.styles
// key; tweak: per-weapon overrides of the style; other: the hand already on the gun (optional).
export function* fitHandSteps(group, pos, q, ts, styleName, tweak, trigger, other, own) {
  const base = FP_HAND.styles[styleName] || FP_HAND.styles.pistol;
  const style = tweak ? { ...base, ...tweak, thumb: { ...base.thumb, ...(tweak.thumb || {}) } } : base;
  pos = pos.clone(); q = q.clone(); // the caller's scratch vectors may change between slices
  const occ = yield* gunOcc(group, pos, q, own), s = FP_HAND.scale;
  if (other) addHand(occ, pos, q, other);
  yield;
  return fitGrip(HAND, ts, style, (x, y, z) => occ.at(x * s, y * s, z * s), trigger);
}
