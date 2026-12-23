// The first-person crouch eye: one fraction (0 standing, 1 crouched) that the camera, the first-person weapon and
// the shot origin all read through Player.eyeY(). The crouch hit volume (body.h), crouchT (head, chest, lean
// probes), the network crouch bit and the remote pose keep the old timing and are not this value.
//
// A full crouch from rest follows smoothstep(1 - (1 - t/T)^skew) over T = PLAYER.crouchTime: zero velocity at
// both ends, no first-frame step, within 1 mm at the moment the old exponential eye was. The value is a function
// of the time since the crouch key changed, so every frame rate (and a long hitch) lands on the same curve.
// A change of mind mid-way plans a new segment from the current height and velocity, so a reversal has no
// step in height or in speed; its length scales with the square root of the distance left.
import { PLAYER } from './config.js';

const smooth = (x) => x * x * (3 - 2 * x);
const smoothRate = (x) => 6 * x * (1 - x);
const _stepOut = { y: 0, v: 0 };

export function createCrouchEase(y = 0) {
  return { y, v: 0, from: y, v0: 0, to: y, dur: 0, t: 0 };
}

// Height and rate of a segment `tau` seconds in. The v0 term is the cubic Hermite tangent s(1 - s)^2: it carries
// the starting velocity and vanishes, with its slope, at the end.
export function crouchEaseAt(seg, tau, skew = PLAYER.crouchSkew, out = null) {
  const dst = out || { y: 0, v: 0 };
  if (!(seg.dur > 0) || tau >= seg.dur) { dst.y = seg.to; dst.v = 0; return dst; }
  const s = Math.max(0, tau) / seg.dur, span = seg.to - seg.from;
  const g = 1 - (1 - s) ** skew, dg = skew * (1 - s) ** (skew - 1);
  dst.y = seg.from + span * smooth(g) + seg.v0 * seg.dur * s * (1 - s) ** 2;
  dst.v = span * smoothRate(g) * dg / seg.dur + seg.v0 * (1 - s) * (1 - 3 * s);
  return dst;
}

// One frame toward target (0 or 1). A non-positive dt holds. Returns the fraction (zero allocations).
export function crouchEaseStep(state, target, dt, time = PLAYER.crouchTime, urgentDur = 0) {
  const replan = urgentDur > 0 && state.to === target && (state.dur - state.t) > urgentDur;
  if (target !== state.to || replan) {
    const dist = Math.abs(target - state.y);
    const segTime = urgentDur > 0 && urgentDur < time ? urgentDur : time;
    state.from = state.y;
    state.v0 = state.v;
    state.to = target;
    state.t = 0;
    state.dur = dist > 1e-9 || state.v
      ? (urgentDur > 0 && urgentDur < time ? Math.max(dt, segTime) : segTime * Math.sqrt(Math.max(dist, 1e-9)))
      : 0;
  }
  if (!(dt > 0)) return state.y;
  state.t += dt;
  crouchEaseAt(state, state.t, PLAYER.crouchSkew, _stepOut);
  state.y = Math.min(1, Math.max(0, _stepOut.y));
  state.v = _stepOut.v;
  return state.y;
}
