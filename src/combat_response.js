import { COMBAT as C } from './config_combat.js';
import { HANDLING as H } from './config_handling.js';

export function fallDamage(impactSpeed, share = 1) {
  if (!(impactSpeed > C.safeLanding)) return 0;
  const excess = impactSpeed ** 2 - C.safeLanding ** 2;
  return Math.min(100, 100 * share * excess / (C.hardLanding ** 2 - C.safeLanding ** 2));
}

export function hitResponse(e, amount, zone, leg, soft) {
  const k = Math.min(1, amount / H.hurtFull) * (soft ? H.softHit : 1);
  const weight = zone === 'head' ? C.headKick : zone === 'limb' ? (leg ? C.legKick : C.armKick) : 1;
  e.passStress = Math.max(e.passStress || 0, Math.min(1, k * weight));
  e.hurtSlow = Math.max(e.hurtSlow || 0, k * (leg ? C.limbRecovery : C.hitRecovery));
  return k * weight;
}

// The avatar's ordinary collision step consumes the horizontal velocity. A player's
// own frag and an already fast outward movement receive no boost.
export function blastResponse(e, pos, k, self) {
  e.passStress = Math.max(e.passStress || 0, k);
  e.concussion = Math.max(e.concussion || 0, C.concussion * k);
  const b = e.body, dx = b.x - pos.x, dz = b.z - pos.z, d = Math.hypot(dx, dz);
  if (self || !d || Math.hypot(b.vx, b.vz) >= C.maxShoveSpeed) return;
  const speed = Math.min(C.shove * k, C.maxShoveSpeed - Math.hypot(b.vx, b.vz));
  b.vx += dx / d * speed; b.vz += dz / d * speed;
}
