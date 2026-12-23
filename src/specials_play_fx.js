// Shared scratch helpers of the specials runtime: the muzzle, fx pops, tones, poses and beam records.
// Every function takes the Specials instance as `sp`; src/specials_play.js keeps the method names that
// delegate here, because the HUD painter, the bots and the tests reach for them.
import { shrinkFactors } from './special_shrink.js';

export const ONE = shrinkFactors(1);

export function put(v, x, y, z) { v.x = x; v.y = y; v.z = z; return v; }
export function copy3(dst, src) { dst.x = src.x; dst.y = src.y; dst.z = src.z; }

export function applyFactors(ent, f) {
  ent.shrinkEye = f.eye; ent.shrinkSpeed = f.speed; ent.shrinkJump = f.jump;
  ent.shrinkBody = f.capsule; ent.shrinkPitch = f.pitch;
}

export function muzzleOf(sp, ent, out) {
  if (ent === sp.g.player) return sp.g.arsenal.muzzleWorld(out);
  if (ent.model?.muzzleWorld) return ent.model.muzzleWorld(out);
  return out.set(ent.body.x, ent.body.y + ent.body.h * .75, ent.body.z);
}

export function popFx(sp, pos, blast, shrink = false) {
  const fx = sp.g.fx;
  if (!fx || !pos) return;
  const at = sp._hitPt.copy(pos);
  if (blast) fx.explosion(at);
  else fx.energyHit(at, 0, 1, 0, shrink ? [.18, 2.6, 1.4] : [1.8, .8, .25]);
}

export function tone(sp, o) { const a = sp.g.audio; if (a && a.tone) a.tone(o); }

export function pointOf(sp, ent) {
  const b = ent && ent.body;
  if (!b) return sp._hitPt.set(0, 0, 0);
  return sp._hitPt.set(b.x, b.y + (b.h || 1) * 0.5, b.z);
}

// A ray that starts inside the pier deck reports the deck as the floor and the drone is born
// inside the solid, so every sweep stops it. Step the origin up until the hit is a real floor.
export function floorBelow(sp, x, y, z) {
  const phys = sp.g.physics, hit = sp._phit;
  if (!phys) return 0;
  let oy = y;
  for (let i = 0; i < 8; i++) {
    if (!phys.raycast(x, oy, z, 0, -1, 0, 40, hit)) return 0;
    // never a floor above the point asked about: stepping the origin up must not find the roof over it
    if (hit.t > 0.08 && !(hit.ny < 0.3)) return Math.min(oy - hit.t, y);
    oy += 0.45;
  }
  return 0;
}

export function keepPose(sp, id, pos) {
  let p = sp._poses.get(id);
  if (!p) { p = { x: 0, y: 0, z: 0 }; sp._poses.set(id, p); }
  p.x = pos.x; p.y = pos.y; p.z = pos.z;
}

export function teamOf(sp, id) {
  const c = sp.g.roster && sp.g.roster.get(id);
  return c && c.team === 1 ? 1 : 0;
}

export function aimBot(sp, ent) {
  const cp = Math.cos(ent.pitch || 0);
  sp._aim.x = -Math.sin(ent.yaw || 0) * cp;
  sp._aim.y = Math.sin(ent.pitch || 0);
  sp._aim.z = -Math.cos(ent.yaw || 0) * cp;
  return sp._aim;
}

export function eyeBot(sp, ent) {
  const y = ent.body.y + (ent.eye ? 0 : (1.5 * (ent.shrinkEye || 1)));
  if (ent.eye) { ent.eye(sp._v); put(sp._v, sp._v.x, sp._v.y, sp._v.z); return sp._v; }
  put(sp._v, ent.body.x, y, ent.body.z);
  return sp._v;
}

export function noteBeam(sp, ax, ay, az, bx, by, bz) {
  for (let i = 0; i < sp._beams.length; i++) {
    const r = sp._beams[i];
    if (r.on) continue;
    r.on = true; r.phase = sp.g.time || 0;
    put(r.a, ax, ay, az); put(r.b, bx, by, bz);
    return i;
  }
  return -1;
}
