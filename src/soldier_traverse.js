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
    grip.x = b.x + fx * (near + VAULT.topInset); grip.z = b.z + fz * (near + VAULT.topInset);
    grip.surface = s;
  }
  grip.rightX = -fz; grip.rightZ = fx;
}

export function traverseWeights(phase, mantle, out) {
  const arc = Math.sin(Math.PI * phase);
  out.tuck = arc * (mantle ? C.mantleTuck : C.vaultTuck);
  out.plant = Math.min(1, phase / C.reachIn, (1 - phase) / C.release);
  out.pull = mantle ? clamp((phase - C.pullFrom) / (C.standAt - C.pullFrom), 0, 1) : 0;
  out.fold = out.tuck * (1 - out.pull);
  out.swing = arc * (phase * 2 - 1);
  return out;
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

export function foldTorso(rig, amount) {
  const yaw = rig.root.rotation.y;
  axis.set(Math.cos(yaw), 0, -Math.sin(yaw));
  rotateWorld(rig.chest[0].parent, quat.setFromAxisAngle(axis, -C.fold * amount));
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
