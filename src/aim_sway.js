// Realistic aim (src/config_rules.js REAL_AIM; the design notes item 3): no random cone. The muzzle moves on a
// figure-eight whose amplitude follows posture, movement, air time, sustained fire and stamina, and the shot
// goes where the muzzle points. Pure (no THREE / DOM): the player and the AI both run it.
//   createRealSway(phase)        state { t, amp, heat, x, y } (x, y: yaw / pitch offsets, mrad)
//   realSwayTarget(A, o, heat)   amplitude the state eases toward, mrad
//     o: { ads 0..1, scoped, crouched, speed m/s, airborne, stamina 0..1, holding (breath held, scoped) }
//   realSwayStep(A, s, o, dt)    advance s in place (pooled per shooter); returns s
//   realSwayShot(A, s)           a shot fired: the heat that makes sustained fire wander
import { PLAYER } from './config.js';
import { OPTICS } from './aim_optics.js';

const TAU = Math.PI * 2;

export function createRealSway(phase = 0) {
  return { t: Number.isFinite(phase) ? phase : 0, amp: 0, heat: 0, x: 0, y: 0 };
}

export function realSwayTarget(A, o, heat = 0) {
  const ads = Math.min(1, Math.max(0, o.ads || 0));
  const aimed = o.scoped ? A.scoped * (o.holding ? OPTICS.sway.breathMul : 1) : A.iron;
  let a = A.hip + (aimed - A.hip) * ads;
  a *= o.crouched ? A.crouch : 1;
  a *= 1 + A.move * Math.min(A.moveCap, Math.max(0, o.speed || 0) / PLAYER.walk);
  a *= 1 + A.lowStamina * (1 - Math.min(1, Math.max(0, o.stamina ?? 1)));
  a *= 1 + Math.min(A.heatMax, Math.max(0, heat));
  return a + (o.airborne ? A.air : 0);
}

export function realSwayStep(A, s, o, dt) {
  const h = dt > 0 && Number.isFinite(dt) ? dt : 0;
  s.heat = Math.max(0, s.heat - A.heatDecay * h);
  const target = realSwayTarget(A, o, s.heat);
  s.amp += (target - s.amp) * (1 - Math.exp(-A.rate * h));
  s.t += h;
  const w = TAU * A.freqHz;
  s.x = s.amp * Math.sin(w * s.t);
  s.y = s.amp * A.bob * Math.sin(2 * w * s.t + A.phase);
  return s;
}

export function realSwayShot(A, s) { s.heat = Math.min(A.heatMax, s.heat + A.heatShot); return s; }
