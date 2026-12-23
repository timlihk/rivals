// The player's gait: footsteps driven by distance travelled on the ground at a stride that grows with
// speed (src/config_steps.js STRIDE), and the camera bob phase taken from the same stride so the view dips
// once per footfall. Mutates a small per-player record (no allocation per frame).
//   createGait() -> { phase, foot, count, rest, bobLevel }
//   strideFor(speed) -> m        gaitMove(g, distance, speed) -> true when a foot strikes
//   gaitRest(g, dt)              gaitLand(g, speed)          gaitBob(g) -> phase for src/player.js applyCamera
import { STRIDE } from './config_steps.js';

export const createGait = () => ({ phase: 0, foot: 0, count: 0, rest: STRIDE.rest, bobLevel: 0 });

// Squared forward projection blends the two diagonals into a sidestep
// without a discontinuity as forward input changes sign.
export function directionScale(vx, vz, yaw) {
  const speed = Math.hypot(vx, vz);
  if (!speed || !Number.isFinite(yaw)) return 1;
  const f = -(vx * Math.sin(yaw) + vz * Math.cos(yaw)) / speed;
  return STRIDE.side + ((f < 0 ? STRIDE.back : 1) - STRIDE.side) * f * f;
}

export function strideFor(speed) {
  const v = Math.max(speed, STRIDE.still);
  return Math.min(STRIDE.max, Math.max(STRIDE.min, v / (STRIDE.c0 + STRIDE.c1 * v)));
}

// standing (or airborne, or sliding): time counts toward a fresh start
export function gaitRest(g, dt) { g.rest += dt; }

// moving on the ground: distance (m) walked this frame at speed (m/s)
export function gaitMove(g, distance, speed, stride = strideFor(speed)) {
  if (g.rest >= STRIDE.rest) g.phase = Math.max(g.phase, STRIDE.first);
  g.rest = 0;
  g.phase += Math.max(0, distance) / stride;
  if (g.phase < 1) return false;
  g.phase -= Math.floor(g.phase);
  g.foot ^= 1;
  g.count = (g.count + 1) % 1024;
  return true;
}

// a landing hard enough to be heard puts both feet down: the next step is a full stride away
export function gaitLand(g, speed) { if (speed >= STRIDE.landReset) { g.phase = 0; g.rest = 0; } }

// camera bob phase: sin(2 * phase) reaches its lowest point `bobLag` of a stride after each footfall and
// cos(phase) swings to the side of the foot that struck
export const gaitBob = (g) => Math.PI * (g.count + g.phase - STRIDE.bobLag) + 0.75 * Math.PI;
