// Directional locomotion weight transfer for first-person arms (Tier P, zero per-frame allocation).
// Consumes player.movePresentation and feeds FpBody._placeRoot() / _reach() without moving weapon holders.
import { clamp } from './config.js';
import { FP_WEIGHT } from './viewmodel_config.js';

const ZERO = 0;

function stepSpring(state, kVal, kVel, target, w, dt) {
  const val = state[kVal], vel = state[kVel];
  const decay = Math.exp(-w * dt);
  const off = val - target;
  const rate = vel + w * off;
  state[kVal] = target + (off + rate * dt) * decay;
  state[kVel] = (vel - w * rate * dt) * decay;
}

export function createWeightTransfer() {
  return {
    x: 0, vx: 0,
    y: 0, vy: 0,
    z: 0, vz: 0,
    twist: 0, vTwist: 0,
    pitch: 0, vPitch: 0,
    elbow: 0, vElbow: 0,
    prevCrouch: 0,
    revTimer: 0,
    revTarget: 0,
    lastPulseId: 0,
  };
}

export function resetWeightTransfer(state) {
  if (!state) return state;
  state.x = state.vx = 0;
  state.y = state.vy = 0;
  state.z = state.vz = 0;
  state.twist = state.vTwist = 0;
  state.pitch = state.vPitch = 0;
  state.elbow = state.vElbow = 0;
  state.prevCrouch = 0;
  state.revTimer = 0;
  state.revTarget = 0;
  state.lastPulseId = 0;
  return state;
}

export function stepWeightTransfer(state, mp, opts, dt, out) {
  if (!state || !out) return out;
  const C = FP_WEIGHT;
  const ads = clamp(opts && Number.isFinite(opts.ads) ? opts.ads : 0, 0, 1);
  const crouch = clamp(opts && Number.isFinite(opts.crouch) ? opts.crouch : 0, 0, 1);
  const scale = opts && Number.isFinite(opts.scale) ? clamp(opts.scale, 0, 1) : 1;
  const frameDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
  const w = 1 / C.tau;

  const active = !!(mp && mp.grounded && !mp.blocked && !mp.sliding && !mp.vaulting);
  const fwd = mp && Number.isFinite(mp.forward) ? mp.forward : 0;
  const lat = mp && Number.isFinite(mp.lateral) ? mp.lateral : 0;
  const af = active && Number.isFinite(mp.accelForward) ? mp.accelForward : 0;
  const al = active && Number.isFinite(mp.accelLateral) ? mp.accelLateral : 0;

  // Target X: opposite lateral acceleration shift (<= 4 mm)
  const tgtX = active ? -clamp(al / C.accelRef, -1, 1) * C.latShiftMax : 0;

  // Target Z: forward acceleration trail (+Z <= 4 mm), braking shift (-Z <= 5 mm), backwards guard (+Z)
  let tgtZ = 0;
  if (active) {
    if (af > 0.5) tgtZ = clamp(af / C.accelRef, 0, 1) * C.fwdTrailMax;
    else if (af < -0.5 && fwd > 0.3) tgtZ = -clamp(-af / C.accelRef, 0, 1) * C.brakeFwdMax;
  }

  // Backwards guarded upright posture
  const backFrac = active && fwd < -0.2 ? clamp(-fwd / 5, 0, 1) : 0;
  const tgtY = backFrac * C.backRiseMax;
  tgtZ += backFrac * C.backPullMax;
  const tgtPitch = backFrac * C.backPitch;

  // Hard reversal brief torso twist (0.4-0.7 deg)
  if (active && lat * al < 0 && Math.abs(lat) > 0.6 && Math.abs(al) >= C.revAccelMin) {
    const revK = clamp((Math.abs(al) - C.revAccelMin) / 22, 0.6, 1);
    state.revTarget = -Math.sign(al) * C.revTwistMax * revK;
    state.revTimer = C.revHoldTime;
  } else if (state.revTimer > 0) {
    state.revTimer = Math.max(0, state.revTimer - frameDt);
    if (state.revTimer === 0) state.revTarget = 0;
  } else {
    state.revTarget = 0;
  }
  const tgtTwist = state.revTarget;

  // Crouch transition inward elbow settle (<= 3 mm)
  const crouchRate = frameDt > 0 ? clamp((crouch - state.prevCrouch) / frameDt, -4, 4) : 0;
  state.prevCrouch = crouch;
  const tgtElbow = clamp(crouch * 0.002 + Math.max(0, crouchRate) * 0.0005, 0, C.crouchElbowMax);

  // Foot-contact emphasis pulse (from Item 6 local steps)
  const pulseId = (opts && opts.stepPulseId) || 0;
  if (pulseId !== state.lastPulseId) {
    state.lastPulseId = pulseId;
    const pStr = opts && Number.isFinite(opts.stepPulseStrength) ? clamp(opts.stepPulseStrength, 0, 1) : 0;
    if (pStr > 0 && ads < 0.99 && active) {
      const side = (opts && opts.stepPulseFoot) === 0 ? -1 : 1;
      state.vy -= C.stepDipMax * pStr * w * 2.718;
      state.vx += -side * C.stepLatMax * pStr * w * 2.718;
    }
  }

  stepSpring(state, 'x', 'vx', tgtX, w, frameDt);
  stepSpring(state, 'y', 'vy', tgtY, w, frameDt);
  stepSpring(state, 'z', 'vz', tgtZ, w, frameDt);
  stepSpring(state, 'twist', 'vTwist', tgtTwist, w, frameDt);
  stepSpring(state, 'pitch', 'vPitch', tgtPitch, w, frameDt);
  stepSpring(state, 'elbow', 'vElbow', tgtElbow, w, frameDt);

  const fade = (1 - ads) * scale;
  if (fade <= 1e-6) {
    out.x = ZERO; out.y = ZERO; out.z = ZERO;
    out.twist = ZERO; out.pitch = ZERO; out.elbowIn = ZERO;
    return out;
  }

  out.x = clamp(state.x * fade, -C.maxX, C.maxX);
  out.y = clamp(state.y * fade, -C.maxY, C.maxY);
  out.z = clamp(state.z * fade, -C.maxZNeg, C.maxZPos);
  out.twist = clamp(state.twist * fade, -0.0122, 0.0122);
  out.pitch = clamp(state.pitch * fade, -0.025, 0.025);
  out.elbowIn = clamp(state.elbow * fade, 0, C.crouchElbowMax);
  return out;
}
