// How wet, snowy, sheltered and puddled the ground is under one foot, and which
// gait that foot is in. All weights are continuous (0..1): the preset can jump,
// the heard step does not. Puddles use the ground shader's smoothstep thresholds
// (src/weather_surface.js). The hash is that shader's wxHash evaluated in JS, so
// a puddle sits in the same place but is not bit-identical to the GPU.
import { STEP_GAIT, STEP_LAND } from './config_steps.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const fract = (v) => v - Math.floor(v);

function smooth(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function wxHash(x, z) {
  let qx = fract(x * 0.1031), qy = fract(z * 0.1031), qz = fract(x * 0.1031);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx = fract(qx + d); qy = fract(qy + d); qz = fract(qz + d);
  return fract((qx + qy) * qz);
}

function wxNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = wxHash(ix, iz), b = wxHash(ix + 1, iz), c = wxHash(ix, iz + 1), e = wxHash(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

// 0..1 puddle at a ground point. Callers gate this to surfaces that hold water.
export function puddleAt(x, z) {
  const n = wxNoise(x * 0.21, z * 0.21) * 0.7 + wxNoise(x * 0.93, z * 0.93) * 0.3;
  return smooth(0.64, 0.72, n);
}

function trampleAt(x, z) {
  return wxNoise(x * 0.15, z * 0.15) > 0.62 ? 1 : 0;
}

// wet / snow / shelter are the live weather values. shelter 1 and snow 0 (rain
// under a roof) returns all zeros, so the dry bank buffer is played unchanged.
// snow is the deep cover; thin is sheltered snow or a trampled patch.
export function stepClimate({ wet = 0, snow = 0, shelter = 0, x = 0, z = 0, puddles = 0 } = {}) {
  const open = 1 - clamp01(shelter);
  const snowW = clamp01(snow);
  const rain = clamp01(wet) * open * (1 - snowW);
  const tr = trampleAt(x, z);
  const depth = snowW * open * (1 - 0.65 * tr);
  const thin = snowW * (1 - open) * 0.45 + depth * tr;
  return { wet: rain, snow: depth, thin, puddle: rain * (puddles ? puddleAt(x, z) : 0) };
}

// How a surface takes weather. puddles: hard ground that holds water. squelch:
// earth and grass. bright: tile and steel go slippery. ring: a plate that snow
// must silence. grit: dust that rain quiets. skip: already a water step.
export const STEP_CLASS = {
  concrete: { hard: 1, puddles: 1, grit: 1 },
  asphalt: { hard: 1, puddles: 1, grit: 1 },
  setts: { hard: 1, puddles: 1, grit: 1 },
  flags: { hard: 1, puddles: 1, grit: 1 },
  tile: { hard: 1, puddles: 1, bright: 1 },
  interior: { hard: 1, puddles: 1 },
  glass: { hard: 1, puddles: 1, bright: 1 },
  rubber: { hard: 1 },
  wood: { hard: 1, damp: 1 },
  metal: { hard: 1, bright: 1, ring: 1 },
  earth: { squelch: 1 },
  grass: { squelch: 1 },
  sand: { squelch: 1 },
  gravel: { grit: 1 },
  water: { skip: 1 },
};

// walk | sprint | crouch | land stay the speeds the caller already chose.
// fromRest, strafe, back, scuff and turn are extra, and only when that hint is set.
export function resolveGait(run, crouch, hint) {
  if (hint && hint.scuff) return 'scuff';
  if (hint && hint.turn) return 'turn';
  if (crouch) return 'crouch';
  if (run) return 'sprint';
  if (hint && hint.fromRest) return 'first';
  if (hint && hint.yaw != null && hint.vx != null && hint.vz != null) {
    const sy = Math.sin(hint.yaw), cy = Math.cos(hint.yaw);
    const fwd = -(hint.vx * sy + hint.vz * cy);
    const lat = hint.vx * cy - hint.vz * sy;
    const af = Math.abs(fwd), al = Math.abs(lat);
    if (fwd < -STEP_GAIT.back && af >= al) return 'back';
    if (al > af * STEP_GAIT.strafe && al > STEP_GAIT.back) return 'strafe';
  }
  return 'walk';
}

// Landing loudness follows fall speed. The reference speed keeps today's gain.
export function landScale(v) {
  if (!(v > 0)) return 1;
  const s = v / STEP_LAND.ref;
  return s < STEP_LAND.min ? STEP_LAND.min : s > STEP_LAND.max ? STEP_LAND.max : s;
}
