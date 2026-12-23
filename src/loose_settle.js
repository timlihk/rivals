// Natural visual settling after loose-body contact physics marks a casing or debris piece still.
// Interpolates along the shortest quaternion path onto the nearest stable resting orientation over
// 60-110 ms with a small residual rock, using zero allocations and zero extra random draws.
import * as THREE from 'three';
import { SETTLE } from './config_contacts.js';

const UP = new THREE.Vector3(0, 1, 0);
const _u = new THREE.Vector3();
const _t = new THREE.Vector3();
const _best = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _rq = new THREE.Quaternion();

const AXES = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
];

export function initSettle(slot) {
  slot.q = new THREE.Quaternion();
  slot.qFrom = new THREE.Quaternion();
  slot.qTo = new THREE.Quaternion();
  slot.rockAxis = new THREE.Vector3(1, 0, 0);
  slot.settleT = 0;
  slot.settleDur = 0;
  slot.rockAmp = 0;
  slot.settleActive = false;
  slot.settledPose = false;
  return slot;
}

export function resetSettle(slot) {
  slot.settleT = 0;
  slot.settleDur = 0;
  slot.rockAmp = 0;
  slot.settleActive = false;
  slot.settledPose = false;
}

function startTransition(slot, fromAxis, toAxis, spinMag, impactSpeed) {
  const dot = Math.max(-1, Math.min(1, fromAxis.dot(toAxis)));
  const angle = Math.acos(dot);
  slot.settledPose = true;
  slot.settleT = 0;
  if (angle < 1e-4) {
    slot.qTo.copy(slot.qFrom);
    slot.q.copy(slot.qFrom);
    slot.settleDur = 0;
    slot.rockAmp = 0;
    slot.settleActive = false;
    return;
  }
  _dq.setFromUnitVectors(fromAxis, toAxis);
  slot.qTo.copy(_dq).multiply(slot.qFrom).normalize();
  const k = Math.min(1, angle / (Math.PI * 0.5)) * 0.65 +
    Math.min(1, spinMag / 16 + Math.max(0, impactSpeed) / 6) * 0.35;
  slot.settleDur = SETTLE.minDur + (SETTLE.maxDur - SETTLE.minDur) * Math.min(1, Math.max(0, k));
  _axis.crossVectors(fromAxis, toAxis);
  if (_axis.lengthSq() > 1e-8) {
    slot.rockAxis.copy(_axis).normalize();
    slot.rockAmp = Math.min(SETTLE.rockMax, angle * 0.08 + Math.min(1, Math.max(0, impactSpeed) / 4) * SETTLE.rockMax * 0.5);
  } else {
    slot.rockAmp = 0;
  }
  slot.settleActive = true;
}

// Rest a cylindrical casing along the horizontal projection of its current long (+Y) axis.
export function beginCasingSettle(slot, qNow, wx, wy, wz, speed, fallbackYaw = 0) {
  slot.qFrom.copy(qNow).normalize();
  slot.q.copy(slot.qFrom);
  _u.set(0, 1, 0).applyQuaternion(slot.qFrom).normalize();
  _t.set(_u.x, 0, _u.z);
  if (_t.lengthSq() < 1e-6) _t.set(Math.sin(fallbackYaw || 0), 0, Math.cos(fallbackYaw || 0));
  _t.normalize();
  const spinMag = Math.hypot(wx || 0, wy || 0, wz || 0);
  startTransition(slot, _u, _t, spinMag, speed || 0);
}

// Rest rectangular debris onto the nearest stable face (broad face for thin shards/planks, any face for cubes).
export function beginBoxSettle(slot, qNow, size, w, speed) {
  slot.qFrom.copy(qNow).normalize();
  slot.q.copy(slot.qFrom);
  const sx = Math.abs(size.x), sy = Math.abs(size.y), sz = Math.abs(size.z);
  const stableX = Math.min(sy, sz) >= SETTLE.stableRatio * sx;
  const stableY = Math.min(sx, sz) >= SETTLE.stableRatio * sy;
  const stableZ = Math.min(sx, sy) >= SETTLE.stableRatio * sz;
  const anyStable = stableX || stableY || stableZ;

  let bestY = -2;
  _best.set(0, 1, 0);
  for (let i = 0; i < 6; i++) {
    const ok = i < 2 ? stableX : i < 4 ? stableY : stableZ;
    if (anyStable && !ok) continue;
    _u.copy(AXES[i]).applyQuaternion(slot.qFrom);
    if (_u.y > bestY) {
      bestY = _u.y;
      _best.copy(_u);
    }
  }
  _best.normalize();
  const spinMag = w ? Math.hypot(w.x || 0, w.y || 0, w.z || 0) : 0;
  startTransition(slot, _best, UP, spinMag, speed || 0);
}

export function stepSettle(slot, dt) {
  if (!slot.settleActive) return false;
  const step = dt > 0 && Number.isFinite(dt) ? dt : 0;
  slot.settleT += step;
  if (!(slot.settleDur > 0) || slot.settleT >= slot.settleDur) {
    slot.q.copy(slot.qTo);
    slot.settleActive = false;
    return true;
  }
  const u = slot.settleT / slot.settleDur;
  const s = u * u * (3 - 2 * u);
  slot.q.copy(slot.qFrom).slerp(slot.qTo, s);
  if (slot.rockAmp > 0) {
    const rock = slot.rockAmp * Math.sin(Math.PI * u) * (1 - u);
    _rq.setFromAxisAngle(slot.rockAxis, rock);
    slot.q.premultiply(_rq).normalize();
  }
  return true;
}
