// What the shooter is told about a hit, and the pulse of a hurt player (pure: no DOM, no audio).
// Pellets: one shotgun blast lands up to a dozen hits in a frame. The player fired once, so the pellets that
// reach one target within HIT_FEEL.join s are one number that counts up, one marker and one sound.
import { HIT_FEEL, HEART } from './config_gunfeel.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// the hit this pellet belongs to: `last` when it is the same blast on the same target, else null
export function sameBlast(last, time, weaponId, target, pellets) {
  if (!last || !(pellets > 1) || last.weaponId !== weaponId || last.target !== target) return null;
  const age = time - last.time;
  return age >= 0 && age <= HIT_FEEL.join ? last : null;
}

// 0..1: how heavy a hit feels, for the size of the marker and the body of the sound
export const hitWeight = (amount, pellets = 1) =>
  clamp01((amount * (pellets > 1 ? HIT_FEEL.blast : 1) - HIT_FEEL.light) / (HIT_FEEL.heavy - HIT_FEEL.light));

// the dark edge of the screen at low health: at rest, plus the two thumps of the heartbeat heard at `at`
export function heartEdge(time, at) {
  const age = time - at;
  if (!(age >= 0) || age > HEART.period * 2) return HEART.base;
  const thump = (t) => (t >= 0 ? Math.exp(-HEART.decay * t) : 0);
  return HEART.base + HEART.beat * Math.min(1, thump(age) + 0.7 * thump(age - HEART.second));
}

// which side a point is on for a head turned `yaw`: -1 left .. 1 right (0 when it is on top of the head)
export function sideOf(dx, dz, yaw) {
  const d = Math.hypot(dx, dz);
  return d > 1e-6 ? (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d : 0;
}
