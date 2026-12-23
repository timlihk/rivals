// Local-only footstep contact emphasis, reversal plant detection, and fast-stair rhythm (Tier P).
// Preserves authoritative Player.gait, step counts, and AI game.noise() events bit-identically.
// Zero per-frame allocations; uses an isolated local PRNG so Math.random is never perturbed.
import { clamp, lerp } from './config.js';
import { STEP_LOCAL, STRIDE } from './config_steps.js';

export function makeLocalRng(seed = 0x51a7f00d) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}

export function createLocalSteps() {
  return {
    lastLife: -1,
    restT: STEP_LOCAL.firstRest,
    pendingFirst: true,
    lastGroundSpeed: 0,
    peakVx: 0,
    peakVz: 0,
    peakSpeed: 0,
    lastPlantAt: -10,
    lastContactAt: -10,
    plantFoot: 0,
    lastStairAt: -10,
    stairHz: 0,
    stairParity: 0,
    pulseId: 0,
    pulseFoot: 0,
    pulseStrength: 0,
  };
}

export function resetLocalSteps(s, life = -1) {
  if (!s) return s;
  s.lastLife = life;
  s.restT = STEP_LOCAL.firstRest;
  s.pendingFirst = true;
  s.lastGroundSpeed = 0;
  s.peakVx = 0;
  s.peakVz = 0;
  s.peakSpeed = 0;
  s.lastPlantAt = -10;
  s.lastContactAt = -10;
  s.plantFoot = 0;
  s.lastStairAt = -10;
  s.stairHz = 0;
  s.stairParity = 0;
  s.pulseFoot = 0;
  s.pulseStrength = 0;
  return s;
}

export function tickLocalSteps(s, player, dt, time) {
  if (!s || !player || !player.body) return false;
  if (player.life !== s.lastLife || !player.alive) {
    resetLocalSteps(s, player.life ?? -1);
  }
  if (!player.alive || !(dt > 0) || !Number.isFinite(dt)) return false;

  const b = player.body;
  const mp = player.movePresentation;
  const grounded = mp ? !!mp.grounded : !!b.onGround;
  const sliding = mp ? !!mp.sliding : !!player.sliding;
  const vaulting = mp ? !!mp.vaulting : !!player.vaulter?.active;
  const blocked = mp ? !!mp.blocked : false;
  const crouching = mp ? !!mp.crouching : !!player.crouching;
  const vx = Number.isFinite(b.vx) ? b.vx : 0;
  const vz = Number.isFinite(b.vz) ? b.vz : 0;
  const speed = Math.hypot(vx, vz);

  if (!grounded || sliding || vaulting || speed <= STRIDE.still) {
    s.restT += dt;
    if (s.restT >= STEP_LOCAL.firstRest) s.pendingFirst = true;
  } else {
    s.restT = 0;
  }

  if (grounded && !sliding && !vaulting) {
    s.lastGroundSpeed = speed;
  }

  if (!grounded || sliding || vaulting || blocked || crouching) {
    s.peakSpeed = 0;
    s.peakVx = 0;
    s.peakVz = 0;
    return false;
  }

  // Track recent peak velocity to detect decisive braking / reversal plants.
  if (speed >= s.peakSpeed) {
    s.peakSpeed = speed;
    s.peakVx = vx;
    s.peakVz = vz;
  } else if (s.peakSpeed > 0) {
    const decay = Math.exp(-dt / 0.28);
    const nextPeak = speed + (s.peakSpeed - speed) * decay;
    const scale = nextPeak / s.peakSpeed;
    s.peakVx *= scale;
    s.peakVz *= scale;
    s.peakSpeed = nextPeak;
  }

  if (s.peakSpeed >= STEP_LOCAL.plantMinSpeed && mp) {
    const dirX = s.peakVx / s.peakSpeed;
    const dirZ = s.peakVz / s.peakSpeed;
    const projSpeed = vx * dirX + vz * dirZ;
    const speedLoss = s.peakSpeed - projSpeed;
    const oppAccel = -(mp.ax * dirX + mp.az * dirZ);
    if (
      speedLoss >= STEP_LOCAL.plantSpeedLoss
      && oppAccel >= STEP_LOCAL.plantAccelOpp
      && (time - s.lastPlantAt) >= STEP_LOCAL.plantCooldown
      && (time - s.lastContactAt) >= STEP_LOCAL.plantContactGap
    ) {
      s.lastPlantAt = time;
      s.lastContactAt = time;
      s.peakSpeed = speed;
      s.peakVx = vx;
      s.peakVz = vz;
      s.plantFoot = player.gait ? (player.gait.foot ^ 1) : 0;
      s.pulseId = (s.pulseId + 1) | 0;
      s.pulseFoot = s.plantFoot;
      s.pulseStrength = 0.9;
      return true;
    }
  }
  return false;
}

export function classifyLocalStep(s, player, run, hint, onStair, time, out) {
  out.play = true;
  out.actionOverride = '';
  out.fromRest = false;
  out.gainMul = 1;
  out.prominent = true;
  if (!s || !player || !player.body) return out;

  const b = player.body;
  if (hint && hint.scuff) {
    // Only play a stopping scuff when actually grounded and stopping, never on jump/slide/vault.
    if (!player.alive || !b.onGround || player.sliding || player.vaulter?.active) {
      out.play = false;
      out.prominent = false;
      return out;
    }
    const prev = s.lastGroundSpeed;
    out.gainMul = clamp(prev / 5.0, 0.5, 1.15);
    out.prominent = prev >= STEP_LOCAL.stopMinSpeed;
    s.pendingFirst = false;
    return out;
  }

  if (hint && hint.turn) {
    out.prominent = false;
    return out;
  }

  // First real contact after rest receives the 'first' emphasis when walking normally.
  if ((s.pendingFirst || (hint && hint.fromRest)) && !run && !player.crouching) {
    out.fromRest = true;
  }
  s.pendingFirst = false;
  s.restT = 0;
  s.lastContactAt = time;

  if (onStair) {
    const dtStep = time - s.lastStairAt;
    s.lastStairAt = time;
    if (dtStep > 0.02 && dtStep < 0.6) {
      const instHz = 1 / dtStep;
      s.stairHz = s.stairHz > 0 ? lerp(s.stairHz, instHz, 0.5) : instHz;
    } else {
      s.stairHz = 0;
      s.stairParity = 0;
    }
    if (s.stairHz >= STEP_LOCAL.stairRampLo) {
      s.stairParity ^= 1;
      const k = clamp(
        (s.stairHz - STEP_LOCAL.stairRampLo) / (STEP_LOCAL.stairFastHz - STEP_LOCAL.stairRampLo),
        0,
        1,
      );
      if (s.stairParity === 0) {
        out.gainMul = lerp(1, STEP_LOCAL.stairStrongGain, k);
        out.prominent = true;
      } else {
        out.gainMul = lerp(1, STEP_LOCAL.stairWeakGain, k);
        out.prominent = out.gainMul >= STEP_LOCAL.stairProminentGain;
      }
    } else {
      s.stairParity = 0;
    }
  } else {
    s.stairHz = 0;
    s.stairParity = 0;
  }

  if (out.prominent) {
    s.pulseId = (s.pulseId + 1) | 0;
    s.pulseFoot = player.gait ? (player.gait.foot & 1) : 0;
    s.pulseStrength = run ? 0.85 : onStair ? 0.65 : 0.5;
  }
  return out;
}
