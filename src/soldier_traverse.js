// Procedural cover and traversal overlays. The same bones carry the visible skin and hit volumes.
import * as THREE from 'three';
import { LEAN_MOVE } from './move_lean.js';
import { VAULT } from './move_vault.js';
import { TRAVERSE as C } from './soldier_config.js';
import { rotateWorld } from './soldier_rig.js';

const axis = new THREE.Vector3(), quat = new THREE.Quaternion();
const head = new THREE.Vector3(), target = new THREE.Vector3();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Both hands plant on one actual collider. Search only on transition into a move, including
// a late join at the apex. Use the face approached by the sender and retain it as the feet pass.
export function gripSurface(solids, b, yaw, phase, kind, grip) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const reach = VAULT.reach + VAULT.radius + VAULT.reachSpeedCap * VAULT.reachPerSpeed;
  let best = Infinity;
  grip.surface = null;
  for (const s of solids) {
    const dy = s.maxY - b.y;
    const height = kind === 'mantle' ? VAULT.mantleMax : VAULT.vaultMax;
    if (dy > height + VAULT.faceTol || dy < -VAULT.clear - VAULT.faceTol ||
        (phase === 0 && dy < VAULT.vaultMin - VAULT.faceTol)) continue;
    let near = -Infinity, far = Infinity;
    if (Math.abs(fx) > VAULT.eps) {
      const a = (s.minX - b.x) / fx, d = (s.maxX - b.x) / fx;
      near = Math.min(a, d); far = Math.max(a, d);
    } else if (b.x < s.minX || b.x > s.maxX) continue;
    if (Math.abs(fz) > VAULT.eps) {
      const a = (s.minZ - b.z) / fz, d = (s.maxZ - b.z) / fz;
      near = Math.max(near, Math.min(a, d)); far = Math.min(far, Math.max(a, d));
    } else if (b.z < s.minZ || b.z > s.maxZ) continue;
    if (near > far || near > reach || near < -reach * (1 + phase) || far < -reach * phase) continue;
    const score = Math.abs(near - reach * (1 - 2 * phase));
    if (score >= best) continue;
    best = score;
    // a vault presses on the middle of the top, a mantle on its edge
    const inset = kind === 'mantle' ? VAULT.topInset : Math.max(VAULT.topInset, Math.min(C.vault.handIn, (far - near) / 2));
    grip.x = b.x + fx * (near + inset); grip.z = b.z + fz * (near + inset);
    grip.surface = s;
  }
  grip.rightX = -fz; grip.rightZ = fx;
}

const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The weights of one frame of a vault or a mantle (phase 0..1), written into out (the soldier's move pose):
// tuck (legs drawn up), plant (hands on the top), fold (chest forward), swing (legs sweeping past), and
//   vault:  reach (legs long below the hips: the take-off and the landing);
//   mantle: hang (hips and legs hanging beside the ledge), trail (the trailing leg still hanging),
//           knee (the lead foot on the ledge), pull (the old rise over the planted foot, kept for callers).
export function traverseWeights(phase, mantle, out) {
  const arc = Math.sin(Math.PI * phase);
  out.swing = arc * (phase * 2 - 1);
  if (mantle) {
    const M = C.mantle;
    out.hang = ramp(M.hangIn[0], M.hangIn[1], phase) * (1 - ramp(M.hangOut[0], M.hangOut[1], phase));
    out.trail = ramp(M.hangIn[0], M.hangIn[1], phase) * (1 - ramp(M.trailOut[0], M.trailOut[1], phase));
    // the lead boot rises beside the wall first (knee), then goes in over the edge (over)
    out.knee = ramp(M.kneeUp[0], M.kneeUp[1], phase) * (1 - ramp(M.kneeOut[0], M.kneeOut[1], phase));
    out.over = ramp(M.kneeOver[0], M.kneeOver[1], phase) * (1 - ramp(M.kneeOut[0], M.kneeOut[1], phase));
    out.plant = Math.min(1, phase / M.handIn) * (1 - ramp(M.handOff[0], M.handOff[1], phase));
    out.pull = clamp((phase - C.pullFrom) / (C.standAt - C.pullFrom), 0, 1);
    out.tuck = arc * C.mantleTuck;
    out.fold = M.reachLean * Math.min(1, phase / M.handIn) * (1 - out.hang) * (1 - out.pull) + M.pressLean * out.hang;
    out.near = Math.min(1, phase / M.handIn) * (1 - ramp(M.hangOut[0], M.hangOut[1], phase));
    out.reach = 0;
    return out;
  }
  const V = C.vault;
  out.hang = 0; out.trail = 0; out.knee = 0; out.pull = 0; out.near = 0; out.shift = 0; out.over = 0;
  out.reach = ramp(V.takeOff[0], V.takeOff[1], phase) * (1 - ramp(V.takeOff[2], V.takeOff[3], phase)) +
    ramp(V.landing[0], V.landing[1], phase) * (1 - ramp(V.landing[2], V.landing[3], phase));
  out.tuck = Math.min(1, arc * V.tuckGain) * C.vaultTuck; // the hips: a crouch into the jump and out of the landing
  out.plant = Math.min(1, phase / C.reachIn) * (1 - ramp(V.handOff[0], V.handOff[1], phase));
  out.fold = V.fold * ramp(V.foldIn[0], V.foldIn[1], phase) * (1 - ramp(V.foldOut[0], V.foldOut[1], phase));
  return out;
}

// How far forward (m, negative: back) the hips of a man hanging on a ledge are drawn from the capsule's place, so
// that they hang `clear` from its face whatever distance the climb started from; faceDist: m from him to the face.
export function hangShift(faceDist, near) {
  const M = C.mantle;
  return clamp(faceDist - M.clear, -M.back, M.forward) * near;
}

// m from the soldier (root, facing along the grip's forward) to the face of the ledge he grips; a default without one
export function faceDistance(root, grip) {
  if (!grip || !grip.surface) return C.mantle.clear + C.mantle.forward;
  return (grip.x - root.position.x) * grip.rightZ - (grip.z - root.position.z) * grip.rightX - VAULT.topInset;
}

// Where the lead boot stands on the ledge he is climbing, in the soldier's frame (out); false without a ledge.
export function ledgeFoot(root, grip, sideOff, ankle, out) {
  const s = grip && grip.surface;
  if (!s) return false;
  const fx = grip.rightZ, fz = -grip.rightX, d = C.mantle.kneeIn;
  out.set(clamp(grip.x + fx * d + grip.rightX * sideOff, s.minX, s.maxX), s.maxY + ankle,
    clamp(grip.z + fz * d + grip.rightZ * sideOff, s.minZ, s.maxZ));
  root.worldToLocal(out);
  return true;
}

// Following the gait's hip shift and chest roll, move the spine by the residual between the
// head volume and the shooter's eye. Store the animation's local translation for the next mixer step.
export function leanSpine(rig, lean, eyeHeight, base) {
  const spine = rig.chest[0], root = rig.root, yaw = root.rotation.y;
  base.copy(spine.position);
  axis.set(Math.sin(yaw), 0, Math.cos(yaw));
  rotateWorld(spine, quat.setFromAxisAngle(axis, -C.peekRoll * lean));
  rig.hits[0].getWorldPosition(head);
  const side = LEAN_MOVE.dist * lean;
  target.set(root.position.x + Math.cos(yaw) * side, root.position.y + eyeHeight - LEAN_MOVE.drop * Math.abs(lean),
    root.position.z - Math.sin(yaw) * side);
  spine.parent.worldToLocal(target);
  spine.parent.worldToLocal(head);
  spine.position.addScaledVector(target.sub(head), Math.min(1, Math.abs(lean) * C.centerRate));
}

export function plantHand(rig, side, move, wrist) {
  const grip = move.grip, s = grip.surface, sideOff = -side.sign * C.handWidth;
  if (s) {
    target.set(clamp(grip.x + grip.rightX * sideOff, s.minX, s.maxX), s.maxY + C.palmHeight,
      clamp(grip.z + grip.rightZ * sideOff, s.minZ, s.maxZ));
  } else {
    target.set(sideOff, move.kind === 'mantle' ? C.highReach : C.lowReach, -C.handReach);
    rig.root.localToWorld(target);
  }
  return wrist.lerp(target, move.plant);
}
