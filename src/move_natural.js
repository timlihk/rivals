// Pure natural-movement physics helpers (Tier R, zero per-frame allocations).
import { PLAYER } from './config.js';
import { GROUND, REAL_MOVE } from './config_move.js';

// Controlled ground braking and counter-steering (Review Item 2).
// - Neutral release: decelerate toward 0 at cfg.neutralBrake (22 m/s^2).
// - Aligned / forward-half input (dot >= 0): accelerate toward (tx, tz) at cfg.accel (24 m/s^2).
// - Opposing input (dot < 0): smoothstep opposition from 0 to cfg.reverseDotFull (-0.6),
//   brake at up to cfg.reverseBrake (36 m/s^2) only for the time needed to cancel the opposing
//   component, then accelerate the remainder of dt at cfg.accel.
export function groundMoveNatural(body, tx, tz, dt, cfg = REAL_MOVE) {
  if (!(dt > 0)) return;
  const vx = body.vx, vz = body.vz;
  const tSp = Math.hypot(tx, tz);
  const curSp = Math.hypot(vx, vz);

  if (tSp <= 1e-6) {
    const step = cfg.neutralBrake * dt;
    if (curSp <= step) { body.vx = 0; body.vz = 0; return; }
    const k = (curSp - step) / curSp;
    body.vx = vx * k;
    body.vz = vz * k;
    return;
  }

  if (curSp <= 1e-6) {
    const step = cfg.accel * dt;
    if (tSp <= step) { body.vx = tx; body.vz = tz; return; }
    const k = step / tSp;
    body.vx = tx * k;
    body.vz = tz * k;
    return;
  }

  const dx = tx - vx, dz = tz - vz;
  const dist = Math.hypot(dx, dz);
  const stepA = cfg.accel * dt;
  if (dist <= 1e-9) { body.vx = tx; body.vz = tz; return; }

  const dot = (vx * tx + vz * tz) / (curSp * tSp);
  if (dot >= 0) {
    if (dist <= stepA) { body.vx = tx; body.vz = tz; return; }
    const inv = stepA / dist;
    body.vx = vx + dx * inv;
    body.vz = vz + dz * inv;
    return;
  }

  const u = Math.min(1, (-dot) / (-cfg.reverseDotFull));
  const opp = u * u * (3 - 2 * u);
  const brakeRate = cfg.accel + (cfg.reverseBrake - cfg.accel) * opp;
  const vPar = (vx * tx + vz * tz) / tSp; // < 0
  const sZero = (-vPar) * dist / (tSp - vPar);
  const tBrake = Math.min(dt, sZero / brakeRate);
  const bStep = brakeRate * tBrake;
  if (dist <= bStep) { body.vx = tx; body.vz = tz; return; }

  const invB = bStep / dist;
  body.vx = vx + dx * invB;
  body.vz = vz + dz * invB;

  const rem = dt - tBrake;
  if (rem > 1e-9) {
    const dx2 = tx - body.vx, dz2 = tz - body.vz;
    const d2 = Math.hypot(dx2, dz2);
    const aStep = cfg.accel * rem;
    if (d2 <= aStep) { body.vx = tx; body.vz = tz; return; }
    const invA = aStep / d2;
    body.vx += dx2 * invA;
    body.vz += dz2 * invA;
  }
}

// Bounded mid-air steering (Review Item 9): limits correction acceleration (3 m/s^2),
// maximum additional projection toward requested direction (1.25 m/s), and cumulative
// horizontal correction budget (1.6 m/s) per airborne phase while preserving takeoff/rope/slide impulses.
export function airAccelNatural(body, steerState, wx, wz, dt, cfg = REAL_MOVE, wishCap = cfg.airWishCap) {
  if (!(dt > 0) || !(wishCap > 0) || (wx === 0 && wz === 0)) return;
  const cur = body.vx * wx + body.vz * wz;
  const add = wishCap - cur;
  if (add <= 0) return;
  const step = Math.min(cfg.airAccel * dt, add);
  const nx = steerState.x + wx * step;
  const nz = steerState.z + wz * step;
  const nLen = Math.hypot(nx, nz);
  if (nLen > cfg.airBudget && nLen > 1e-9) {
    const scale = cfg.airBudget / nLen;
    const cx = nx * scale;
    const cz = nz * scale;
    body.vx += cx - steerState.x;
    body.vz += cz - steerState.z;
    steerState.x = cx;
    steerState.z = cz;
    return;
  }
  body.vx += wx * step;
  body.vz += wz * step;
  steerState.x = nx;
  steerState.z = nz;
}

// Continuous landing severity curve (Review Item 10):
// Replaces the binary 7 m/s cliff with a smoothstep ramp across [7.0, 10.0] m/s.
export function landingPenaltyNatural(landSpeed, cfg = REAL_MOVE, out = { velKeep: 1, moveMul: 1, duration: 0 }) {
  if (!(landSpeed > cfg.landPenaltyMin)) {
    out.velKeep = 1;
    out.moveMul = 1;
    out.duration = 0;
    return out;
  }
  const span = Math.max(1e-6, cfg.landPenaltyFull - cfg.landPenaltyMin);
  const t = Math.min(1, (landSpeed - cfg.landPenaltyMin) / span);
  const sev = t * t * (3 - 2 * t);
  out.velKeep = 1 - cfg.landVelLossMax * sev;
  out.moveMul = 1 - (1 - cfg.landSlowMinMul) * sev;
  out.duration = sev * Math.min(cfg.landSlowMax, 0.2 + (landSpeed - cfg.landPenaltyMin) * 0.167);
  return out;
}

// Continuous directional walk speed blend (Review Item 8):
// Forward 5.0 m/s, sideways 4.5 m/s, backward 4.1 m/s over normalized input (f, s).
export function directionalBaseSpeed(f, s, cfg = REAL_MOVE) {
  const fb = f >= 0 ? cfg.walkForward : cfg.walkBackward;
  return f * f * fb + s * s * cfg.walkSide;
}

// Read optional analog stick magnitude [0, 1] exposed on touch input; null when missing.
export function readTouchMag(input) {
  if (!input || !input.touch) return null;
  const v = Number.isFinite(input.moveMag) ? input.moveMag
    : Number.isFinite(input.stickMag) ? input.stickMag
    : (input.analogMove && Number.isFinite(input.analogMove.mag)) ? input.analogMove.mag
    : (input.moveAnalog && Number.isFinite(input.moveAnalog.mag)) ? input.moveAnalog.mag // src/input.js
    : null;
  return v === null ? null : Math.max(0, Math.min(1, v));
}

// Progressive touch sprint and hysteresis state update (Review Item 8).
export function touchSprintStep(state, m, f, eligible, cfg = REAL_MOVE) {
  if (!eligible || !(f > 0.5)) {
    state.engaged = false;
    state.frac = 0;
    return state;
  }
  if (state.engaged) {
    if (m < cfg.touchSprintExit) state.engaged = false;
  } else if (m >= cfg.touchSprintEnter) {
    state.engaged = true;
  }
  if (m <= cfg.touchSprintStart) {
    state.frac = 0;
  } else {
    const u = Math.min(1, (m - cfg.touchSprintStart) / (1 - cfg.touchSprintStart));
    state.frac = u * u * (3 - 2 * u);
  }
  return state;
}

// Probe forthcoming low-ceiling clearance along the predicted movement corridor (Review Item 11).
// Writes earliest entry time (tEnter) and required crouch fraction (reqCrouch) into `out` (zero alloc).
export function overheadClearanceTime(phys, body, curEyeOffset, lookTime, out) {
  out.tEnter = Infinity;
  out.reqCrouch = 0;
  if (!phys || !phys.solids || !(lookTime > 0)) return out;
  const vx = body.vx, vz = body.vz;
  if (Math.hypot(vx, vz) <= 0.1) return out;
  const clear = GROUND.eyeClear;
  const pad = clear + 0.02;
  const x = body.x, z = body.z;
  const head = body.y + body.h;
  const eyeTop = body.y + curEyeOffset + clear;

  for (let i = 0; i < phys.solids.length; i++) {
    const c = phys.solids[i];
    if (c.minY < head - 0.01 || c.minY >= eyeTop || c.maxY <= head) continue;

    let tx0 = -Infinity, tx1 = Infinity;
    if (Math.abs(vx) < 1e-8) {
      if (x + pad <= c.minX || x - pad >= c.maxX) continue;
    } else {
      const inv = 1 / vx;
      let a = (c.minX - pad - x) * inv, b = (c.maxX + pad - x) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      tx0 = a; tx1 = b;
    }

    let tz0 = -Infinity, tz1 = Infinity;
    if (Math.abs(vz) < 1e-8) {
      if (z + pad <= c.minZ || z - pad >= c.maxZ) continue;
    } else {
      const inv = 1 / vz;
      let a = (c.minZ - pad - z) * inv, b = (c.maxZ + pad - z) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      tz0 = a; tz1 = b;
    }

    const tEnter = Math.max(tx0, tz0);
    const tExit = Math.min(tx1, tz1);
    if (tExit < 0 || tEnter > tExit || tEnter > lookTime) continue;

    const tHit = Math.max(0, tEnter);
    const safeEye = c.minY - body.y - clear - 0.01;
    const req = Math.max(0, Math.min(1, (PLAYER.eye - safeEye) / (PLAYER.eye - PLAYER.crouchEye)));
    if (tHit < out.tEnter) out.tEnter = tHit;
    if (req > out.reqCrouch) out.reqCrouch = req;
  }
  return out;
}

// Auto-lean corner stability (100 ms confirm) and loss hysteresis (150 ms hold) (Review Item 11).
export function autoLeanStep(state, active, detected, dt, cfg = REAL_MOVE) {
  if (!active) {
    state.side = 0;
    state.cand = 0;
    state.stableT = 0;
    state.lossT = 0;
    state.probeT = 0;
    return 0;
  }
  if (state.side !== 0) {
    if (detected === state.side) {
      state.lossT = 0;
    } else {
      state.lossT += dt;
      if (state.lossT >= cfg.autoLeanHoldLoss) {
        state.side = 0;
        state.lossT = 0;
        state.cand = 0;
        state.stableT = 0;
      }
    }
  }
  if (state.side === 0) {
    if (detected !== 0) {
      if (detected === state.cand) state.stableT += dt;
      else { state.cand = detected; state.stableT = dt; }
      if (state.stableT >= cfg.autoLeanStable) {
        state.side = detected;
        state.stableT = 0;
        state.lossT = 0;
      }
    } else {
      state.cand = 0;
      state.stableT = 0;
    }
  }
  return state.side;
}
