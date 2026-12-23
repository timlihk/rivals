// The first-person player has no world rig. While posing, resolve legs, shifted torso and
// head separately so the standing capsule cannot take a headshot behind a leaning head.
import * as THREE from 'three';
import { rayAabb } from './ballistics_math.js';
import { posedBase } from './stair_motion.js';
import { MOVE } from './config_move.js';

const point = new THREE.Vector3();
const valid = (t, limit) => t >= 0 && t <= limit;

// Approximate the animated body's reach for queries against a local human (AI aim / local
// projectile damage). Remote shot queries use the actual posed skeleton's boxes.
export function traversalOffset(p, out, share) {
  const bend = Math.sin(Math.PI * p.vaultPhase) * share;
  const forward = MOVE.hitReach * bend;
  out.x -= Math.sin(p.yaw) * forward;
  out.z -= Math.cos(p.yaw) * forward;
  out.y -= MOVE.hitFold * bend;
  return out;
}

export function playerRaycast(p, ox, oy, oz, dx, dy, dz, maxT, out) {
  if (!p.alive) return null;
  const b = p.body, r = b.r, pose = Math.abs(p.lean) > MOVE.hitLean || p.vaulter.active;
  const feet = posedBase(p), top = feet + (p.hitH ? p.hitH() : b.h) * (pose ? MOVE.legShare : 1);
  let best = rayAabb(ox, oy, oz, dx, dy, dz, b.x-r, feet, b.z-r, b.x+r, top, b.z+r);
  if (!valid(best, maxT)) best = Infinity;
  let zone = best < Infinity ? (pose ? 'limb' : p.hitZone(oy + dy * best)) : null;
  if (pose) {
    p.chest(point);
    const low = Math.min(top, point.y - MOVE.chestHalf * b.h);
    const torso = rayAabb(ox, oy, oz, dx, dy, dz, point.x-r, low, point.z-r,
      point.x+r, point.y + MOVE.chestHalf * b.h, point.z+r);
    if (valid(torso, maxT) && torso < best) { best = torso; zone = 'body'; }
    p.head(point);
    const hr = MOVE.headWidth * (p.shrinkBody || 1), hh = MOVE.headHeight * (p.shrinkBody || 1);
    const head = rayAabb(ox, oy, oz, dx, dy, dz, point.x-hr, point.y-hh, point.z-hr,
      point.x+hr, point.y+hh, point.z+hr);
    if (valid(head, maxT) && head < best) { best = head; zone = 'head'; }
  }
  if (!zone) return null;
  const hit = out || { point: new THREE.Vector3() };
  hit.t = best; hit.zone = zone; hit.point.set(ox+dx*best, oy+dy*best, oz+dz*best);
  return hit;
}
