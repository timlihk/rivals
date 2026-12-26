// Seats a support hand the way an arm can hold it (once per weapon, when its view model is mounted): the builders
// place the hand square on the fore-end, but the forearm comes from the elbow below and to the side, and a real hand
// takes the fore-end diagonally across the palm with a nearly straight wrist. The turn is found by
// viewmodel_wrist.js seatSupport for the weapon's hip carry and elbow rest (FP_ELBOW).
import * as THREE from 'three';
import { FP_CARRY, FP_ELBOW, FP_SEAT, FP_THUMB_ALONG, FP_VIEW } from './viewmodel_config.js';
import { TS } from './viewmodel_arms.js';
import { seatSupport } from './viewmodel_wrist.js';

const _e = new THREE.Vector3(), _A = new THREE.Vector3(), _F = new THREE.Vector3(), _B = new THREE.Vector3(), _x = new THREE.Vector3();
const _q = new THREE.Quaternion(), _eu = new THREE.Euler(), _m = new THREE.Matrix4();

// rest: { pos, elbow, q } in gun space (viewmodel.js restPose); w: the view-model record (hip, hipRot, holdId /
// serviceId, seat); returns rest with q turned (the same object).
export function seatRest(rest, w, sideKey, style) {
  const id = w.serviceId || w.holdId, own = w.seat ? w.seat[sideKey] : undefined;
  const range = FP_SEAT.styles[style];
  if (own === false || (own === undefined && !range) || !w.hip) return rest;
  // gun axes: the hand's X is the gripped axis, -Z runs to the knuckles, +Y out of the back of the hand
  _A.set(1, 0, 0).applyQuaternion(rest.q); _F.set(0, 0, -1).applyQuaternion(rest.q); _B.set(0, 1, 0).applyQuaternion(rest.q);
  let F = _F, B = _B;
  if (Array.isArray(own)) {
    _F.applyAxisAngle(_A, own[0]); _B.applyAxisAngle(_A, own[0]); _F.applyAxisAngle(_B, own[1]);
  } else {
    const el = (FP_ELBOW.weapons[id] || {})[sideKey] || FP_ELBOW.base[sideKey], r = w.hipRot || [0, 0, 0];
    _q.setFromEuler(_eu.set(r[0], r[1], r[2], 'YXZ')).invert();
    _e.set(el[0] - w.hip[0], el[1] - w.hip[1], el[2] - w.hip[2]).applyQuaternion(_q); // the elbow in gun space
    const got = seatSupport(rest.pos, _A, _F, _B, TS[sideKey], _e, FP_SEAT.back, FP_SEAT.seat, { ...FP_SEAT, ...range });
    F = got.F; B = got.B;
    rest.seat = [got.roll, got.yaw];
  }
  // what the thumb is laid along (gun space): the held part, or the barrel
  if (range && range.thumb) rest.axis = range.thumb === 'bore' ? new THREE.Vector3(0, 0, -1) : _A.clone();
  _F.set(F.x, F.y, F.z).negate(); _B.set(B.x, B.y, B.z); // hand Z (to the wrist) and Y
  _x.crossVectors(_B, _F);
  rest.q.setFromRotationMatrix(_m.makeBasis(_x, _B, _F));
  return rest;
}

// The fit tweak of a seated hand: the style's own tweak plus the direction of the held part in the hand's axes
// (x thumb side for a thumb on +X, y to the knuckles, z out of the back; viewmodel_hand_pose.js lays the thumb on it).
export function seatTweak(rest, tweak) {
  if (!rest.axis || (tweak && tweak.thumb)) return tweak;
  _x.set(1, 0, 0).applyQuaternion(rest.q); _F.set(0, 0, -1).applyQuaternion(rest.q); _B.set(0, 1, 0).applyQuaternion(rest.q);
  return { ...tweak, along: [rest.axis.dot(_x), rest.axis.dot(_F), rest.axis.dot(_B)], alongK: FP_THUMB_ALONG };
}

// The hip carry a view model is mounted with: the builder's, moved by FP_CARRY for a trigger hand on a pistol grip.
export const carried = (w) => !!(w.hip && w.hands && w.hands.r && FP_CARRY.styles.includes((w.grip && w.grip.r) || 'pistol'));
const ownCarry = (w) => FP_CARRY.own[w.serviceId || w.holdId];
export function carryHip(w) {
  if (!carried(w)) return w.hip;
  const own = ownCarry(w);
  const b = w.serviceId || w.hip[2] < FP_CARRY.far ? null : FP_CARRY.builtin;
  return reachHip(w.hip.map((v, i) => v + FP_CARRY.shift[i] + (b ? b[i] : 0) + (own && own.shift ? own.shift[i] : 0)), w.hands);
}
// A hip carry brought back toward the eye until both hands are within reach (FP_CARRY.depth); hands: the poses on the
// gun (their grip points' z is what counts). Returns hip itself when nothing is out of reach.
export function reachHip(hip, hands, D = FP_CARRY.depth) {
  const r = hands.r ? hip[2] + hands.r[2] : null, l = hands.l ? hip[2] + hands.l[2] : null;
  let back = r !== null && r < D.trigger ? D.trigger - r : 0;
  if (l !== null && l + back < D.support) back = D.support - l;
  if (r !== null) back = Math.min(back, Math.max(0, D.near - r));
  return back > 1e-6 ? [hip[0], hip[1], hip[2] + back] : hip;
}
// ... and its rotation [pitch, yaw, roll] (rad).
export function carryRot(w) {
  if (!carried(w)) return w.hipRot;
  const own = ownCarry(w);
  return (w.hipRot || [0, 0, 0]).map((v, i) => v + FP_CARRY.rot[i] + (own && own.rot ? own.rot[i] : 0));
}
// The hand poses of a built-in long gun with its trigger hand moved down the grip (FP_CARRY.drop); others as they are.
// ... and a support hand on a fore-end brought back to within FP_CARRY.span of the trigger hand. magFront: the gun
// space z of the front of the magazine, where known (the service weapons' manifests).
export function carryHands(w, magFront) {
  if (!carried(w)) return w.hands;
  let r = w.hands.r, l = w.hands.l;
  if (!w.serviceId && !FP_CARRY.none.includes(w.holdId)) {
    const n = Math.hypot(r[6], r[7], r[8]) || 1;
    r = r.slice();
    for (let i = 0; i < 3; i++) r[i] += r[6 + i] / n * FP_CARRY.drop;
  }
  const z = l ? supportZ(w, magFront) : null;
  if (z !== null && z !== l[2]) { l = l.slice(); l[5] += z - l[2]; l[2] = z; } // the elbow hint goes with the hand
  return r === w.hands.r && l === w.hands.l ? w.hands : { ...w.hands, r, l };
}
// Where the support hand of carried gun w goes along the gun (gun space z), or null to leave it.
export function supportZ(w, magFront) {
  const own = ownCarry(w), l = w.hands.l, style = (w.grip && w.grip.l) || 'fore';
  if (own && own.support === false) return null;
  if (own && typeof own.support === 'number') return own.support;
  if (style !== 'fore' || Math.abs(l[0]) > 0.02 || (w.parts && w.parts.pump)) return null;
  let z = Math.max(l[2], w.hands.r[2] - FP_CARRY.span);
  if (Number.isFinite(magFront)) z = Math.min(z, magFront - FP_CARRY.magClear);
  return Math.max(z, l[2]);
}

// The view-model camera's field of view (deg) for a weapon: wider at the hip for the guns carried by FP_CARRY, the
// aiming field for everything else and down the sights. ads: 0 hip .. 1 aimed (already eased).
export function viewFov(longGun, ads) {
  if (!longGun) return FP_VIEW.aim;
  const a = ads <= 0 ? 0 : ads >= 1 ? 1 : ads;
  return FP_VIEW.carry + (FP_VIEW.aim - FP_VIEW.carry) * a;
}
