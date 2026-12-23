// The point light is installed once in the view scene. At cheap presets the
// camera probe can carry the short pulse in its existing ambientLightColor uniform.
import { MUZZLE_LIGHT_TUNE, ROCKET_LIGHT, BLAST_LIGHT } from './config_lighting.js';

export const MUZZLE_LIGHT = { seconds: 4.5 / 60, suppressedSeconds: 1 / 60, ambientScale: 0.48 };

export function muzzleEnvelope(age, duration) {
  const left = Math.max(0, 1 - age / duration);
  return left * left;
}

export function uniformMuzzleTier(tier) {
  return tier === 'low';
}

// Slot zero belongs to the local muzzle. At least one other slot remains available for
// impacts and explosions even on tiers that omit remote muzzle lamps.
export const WORLD_FLASH = {
  range: 7, remoteRangeSq: 25 ** 2, remote: { low: 0, tablet: 0, medium: 1, high: 1, ultra: 2 },
  pierSprite: 1.32, pierWorld: MUZZLE_LIGHT_TUNE.pierWorldScale, pierView: 0.76,
};

export function exposureScale(exposure, ref = MUZZLE_LIGHT_TUNE.refExposure, power = MUZZLE_LIGHT_TUNE.expPower, minScale = MUZZLE_LIGHT_TUNE.minExpScale) {
  const e = Number.isFinite(exposure) && exposure > 0 ? exposure : ref;
  if (e <= ref) return 1;
  return Math.max(minScale, Math.min(1, Math.pow(ref / e, power)));
}

export function clearanceScale(minDist, ref = MUZZLE_LIGHT_TUNE.clearanceRef, power = MUZZLE_LIGHT_TUNE.clearancePower, minScale = MUZZLE_LIGHT_TUNE.minClearanceScale) {
  const d = Number.isFinite(minDist) && minDist >= 0 ? minDist : ref;
  if (d >= ref) return 1;
  return Math.max(minScale, Math.min(1, Math.pow(Math.max(0.1, d) / ref, power)));
}

// Physically plausible world muzzle flash peak: scaled by auto-exposure and nearby wall clearance so
// firing inside small rooms stays warm and readable without clipping walls to flat white.
export function muzzleWorldPeak(basePeak, { exposure = MUZZLE_LIGHT_TUNE.refExposure, clearance = MUZZLE_LIGHT_TUNE.clearanceRef, firstPerson = false, pier = false, heavy = false } = {}) {
  const T = MUZZLE_LIGHT_TUNE;
  const cap = heavy ? T.maxLauncherPeak : T.maxPeak;
  const raw = Math.min(cap, basePeak * (pier ? T.pierWorldScale : 1) * (firstPerson ? T.firstPersonScale : 1));
  const expK = exposureScale(exposure, T.refExposure, T.expPower, T.minExpScale);
  const clrK = clearanceScale(clearance, T.clearanceRef, T.clearancePower, T.minClearanceScale);
  return raw * expK * clrK;
}

export function muzzleViewPeak(basePeak, exposure = MUZZLE_LIGHT_TUNE.refExposure) {
  const T = MUZZLE_LIGHT_TUNE;
  return basePeak * exposureScale(exposure, T.refExposure, T.vmExpPower, T.vmMinScale);
}

export function blastLightPeak(basePeak, exposure = MUZZLE_LIGHT_TUNE.refExposure) {
  const B = BLAST_LIGHT;
  return basePeak * exposureScale(exposure, MUZZLE_LIGHT_TUNE.refExposure, B.expPower, B.minExpScale);
}

export function rocketLightIntensity(time, exposure = MUZZLE_LIGHT_TUNE.refExposure, seed = 1) {
  const R = ROCKET_LIGHT;
  const fl = 1 + R.flickerAmp * Math.sin(time * Math.PI * 2 * R.flickerHz + seed * 4.13);
  return R.peak * fl * exposureScale(exposure, MUZZLE_LIGHT_TUNE.refExposure, R.expPower, R.minExpScale);
}

// Priority-aware slot selector for FX's fixed PointLight pool (no per-projectile allocations):
//   - localMuzzle always claims slot 0.
//   - non-local flashes prefer idle slots in 1..count-1; prio >= 2 (rockets/blasts) may also borrow
//     an idle slot 0 when the local weapon is not firing.
//   - never steals a slot held by a strictly higher-priority active light.
export function pickLightSlot(slots, count, { localMuzzle = false, prio = 1 } = {}) {
  const n = Math.min(slots.length, count);
  if (n <= 0) return -1;
  if (localMuzzle) return 0;
  let best = -1, bestIdle = false, bestPrio = Infinity, bestLife = Infinity;
  const check = (i) => {
    const s = slots[i];
    const idle = !(s.life > 0) && !s.held;
    if (idle) {
      if (!bestIdle) { best = i; bestIdle = true; bestPrio = -1; bestLife = 0; }
      return;
    }
    if (bestIdle) return;
    const sp = s.prio || 0;
    if (sp > prio) return;
    if (best < 0 || sp < bestPrio || (sp === bestPrio && (s.life || 0) < bestLife)) {
      best = i; bestPrio = sp; bestLife = s.life || 0;
    }
  };
  for (let i = 1; i < n; i++) check(i);
  if (prio >= 2 && !(slots[0].life > 0) && !slots[0].held) check(0);
  return best;
}
