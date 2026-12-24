// Small pure rules that make the soldier carry his weight like a person: the standing stance, the step a
// left-behind foot takes to catch up, the swing of the shoulders against the stride and the slow drift of
// the hips when he stands. No scene graph; soldier.js and soldier_legs.js apply the results.
import { BODY, LEGS } from './soldier_config.js';

// Weight of the standing stance next frame. w: current weight 0..1, speed: ground speed (m/s, world),
// free: on the ground and not vaulting / on stairs. dt <= 0 snaps.
export function standWeight(w, speed, free, dt, L = LEGS) {
  const want = free ? 1 - Math.min(1, speed / L.standBelow) : 0;
  return dt > 0 ? w + (want - w) * (1 - Math.exp(-L.standRate * dt)) : want;
}

// A man who stops keeps his boots where the last stride left them, often side by side. Whether a planted boot
// should now step to its place in the standing stance: stand = stance weight 0..1, gap = its horizontal distance
// from that place (m, model scale), otherPlanted = the other boot is down (never both in the air).
export function settleStep(stand, gap, otherPlanted, L = LEGS) {
  return otherPlanted && stand >= L.settle.stance && gap > L.settle.gap;
}

// Height (m, model scale) a foot is lifted while it closes the horizontal gap (offX, offZ) to where the gait
// wants it: a step over the ground, not a skate along it.
export function catchLift(offX, offZ, L = LEGS) {
  return Math.min(L.catchLiftMax, Math.hypot(offX, offZ) * L.catchLift);
}

// Stride follow-through of the upper body. phase: stride phase 0..1 (0 = left foot touches down), gait: 0..1
// share of run speed. Writes out.twist (rad, + = right shoulder forward, as the left foot lands), out.bob
// (weapon pitch, two beats a stride) and out.gun (weapon yaw).
export function strideSwing(phase, gait, out, B = BODY) {
  const a = 2 * Math.PI * phase;
  out.twist = B.strideTwist * Math.cos(a) * gait;
  out.bob = B.strideBob * Math.sin(2 * a) * gait;
  out.gun = out.twist * B.strideGun;
  return out;
}

// Sideways drift of the hips (m, model scale) at time t (s) for a stance weight 0..1.
export function idleShift(t, stance, B = BODY) {
  return B.idleShift * Math.sin(t * B.idleShiftHz * 2 * Math.PI) * stance;
}
