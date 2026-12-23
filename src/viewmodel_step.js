// The first-person weapon over a kerb or a terrace step. The collider's feet land on the step in one frame;
// the eye moves over it continuously at a capped rate (eye_follow.js), easing in before the edge and out after
// it, so player.stepLag (eye minus feet) flips sign at the step and cannot drive the weapon directly (it used
// to take 0.45 x stepLag, which jumped 4-15 cm in one frame). The weapon answers the eye's own vertical
// rate instead, as a held weight would: it dips by FP_STEP.lag s of that rate while the eye rises and lifts
// while it falls, through its own critically damped spring (exact over dt), so it never jumps.
// On a flight the camera already follows the incline and in the air the body carries the eye: the target is 0
// there, reached through the same spring.
import { FP_STEP } from './viewmodel_config.js';
import { GROUND } from './config_move.js';

// ars.stepHold: { y, v, eye } spring state, created on first use. Returns the holder's vertical offset (m).
export function holderStepY(ars, player, dt) {
  const s = ars.stepHold || (ars.stepHold = { y: 0, v: 0, eye: undefined });
  const b = player.body, eye = player.groundView.y;
  const last = s.eye; s.eye = eye;
  let target = 0;
  if (last !== undefined && dt > 0 && b.onGround && !b.stair) {
    const cap = GROUND.eyeRate * 1.5; // a teleport or respawn moves the eye too: never more than a step's rate
    target = -FP_STEP.lag * Math.max(-cap, Math.min(cap, (eye - last) / dt));
  }
  if (target === 0 && s.y === 0 && s.v === 0) return 0;
  const w = FP_STEP.omega, decay = Math.exp(-w * dt);
  const offset = s.y - target, rate = s.v + w * offset;
  s.y = target + (offset + rate * dt) * decay;
  s.v = (s.v - w * rate * dt) * decay;
  if (target === 0 && Math.abs(s.y) < 1e-6 && Math.abs(s.v) < 1e-5) { s.y = 0; s.v = 0; }
  return s.y;
}
