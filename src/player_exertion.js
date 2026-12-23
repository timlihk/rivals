// Player exertion envelope, asymmetric breathing cycle, and lagged landing weight.
// Pure logic (no THREE / DOM, zero per-frame allocations).
// Package D audio reads `player.exertion` (0..1) and `player.presentation`.
import { clamp, damp, lerp } from './config.js';
import { FP_BREATH } from './viewmodel_config.js';

let reducedMotionQuery;

export function isReducedMotion(settings) {
  if (settings && (settings.reducedMotion === true || settings.viewBob === false)) return true;
  if (reducedMotionQuery === undefined) {
    reducedMotionQuery = typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  }
  return !!(reducedMotionQuery && reducedMotionQuery.matches);
}

// Asymmetric C1-smooth breathing waveform in [-0.5, +0.5] (peak-to-peak = 1.0):
// 40% inhale (rising -0.5 -> +0.5), 60% exhale (falling +0.5 -> -0.5).
export function breathWave(phase, inhaleFrac = FP_BREATH.inhaleFrac) {
  const p = ((phase % 1) + 1) % 1;
  const f = clamp(inhaleFrac, 0.1, 0.9);
  if (p < f) {
    const u = p / f;
    return -0.5 * Math.cos(Math.PI * u);
  }
  const u = (p - f) / (1 - f);
  return 0.5 * Math.cos(Math.PI * u);
}

export function createPresentation() {
  return {
    exertion: 0,
    breathPhase: 0,
    breath: 0,
    breathHz: FP_BREATH.hzMin,
    inhale: true,
    holding: false,
    exhale: 0,
    landTrail: 0,
    landTrailV: 0,
    wetness: 0,
  };
}

export function resetPresentation(p) {
  if (!p) return;
  p.exertion = 0;
  p.breathPhase = 0;
  p.breath = 0;
  p.breathHz = FP_BREATH.hzMin;
  p.inhale = true;
  p.holding = false;
  p.exhale = 0;
  p.landTrail = 0;
  p.landTrailV = 0;
  p.wetness = 0;
}

export function stepPresentation(pres, input, dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return pres;
  if (!input || !input.alive) {
    pres.exertion = 0;
    pres.breath = 0;
    pres.breathHz = FP_BREATH.hzMin;
    pres.inhale = true;
    pres.holding = false;
    pres.exhale = 0;
    pres.landTrail = 0;
    pres.landTrailV = 0;
    return pres;
  }

  if (!Number.isFinite(pres.exertion)) pres.exertion = 0;
  if (!Number.isFinite(pres.breathPhase)) pres.breathPhase = 0;
  if (!Number.isFinite(pres.breath)) pres.breath = 0;
  if (!Number.isFinite(pres.landTrail)) pres.landTrail = 0;
  if (!Number.isFinite(pres.landTrailV)) pres.landTrailV = 0;

  const staminaFrac = clamp(Number.isFinite(input.staminaFrac) ? input.staminaFrac : 1, 0, 1);
  const depleted = 1 - staminaFrac;
  const stress = clamp(Number.isFinite(input.passStress) ? input.passStress : 0, 0, 1);
  const landGoal = Number.isFinite(input.landDipGoal) ? input.landDipGoal : 0;
  const landLoad = clamp(landGoal / 0.14, 0, 1) * 0.25;
  const target = clamp(depleted * 0.85 + (input.sprinting ? 0.35 : 0) + stress * 0.55 + landLoad, 0, 1);

  const tau = target > pres.exertion ? FP_BREATH.riseTau : FP_BREATH.fallTau;
  pres.exertion = clamp(pres.exertion + (target - pres.exertion) * (1 - Math.exp(-dt / tau)), 0, 1);
  if (target === 0 && pres.exertion < 1e-4) pres.exertion = 0;

  const exhale = Number.isFinite(input.exhale) ? Math.max(0, input.exhale) : 0;
  const rateDrive = Math.max(pres.exertion, clamp(exhale * 0.35, 0, 1));
  pres.breathHz = lerp(FP_BREATH.hzMin, FP_BREATH.hzMax, rateDrive);
  pres.holding = !!input.holding;
  pres.exhale = exhale;

  if (pres.holding) {
    pres.breath = damp(pres.breath, 0, 12, dt);
    if (Math.abs(pres.breath) < 1e-5) pres.breath = 0;
  } else {
    pres.breathPhase = (pres.breathPhase + dt * pres.breathHz) % 1;
    pres.inhale = pres.breathPhase < FP_BREATH.inhaleFrac;
    pres.breath = damp(pres.breath, breathWave(pres.breathPhase), 18, dt);
  }

  // Lagged arm landing weight (~50 ms critically damped trail behind landDip)
  const dip = Number.isFinite(input.landDip) ? Math.max(0, input.landDip) : 0;
  const w = 1 / FP_BREATH.landTrailTau;
  const decay = Math.exp(-w * dt);
  const offset = pres.landTrail - dip;
  const rate = pres.landTrailV + w * offset;
  pres.landTrail = Math.max(0, dip + (offset + rate * dt) * decay);
  pres.landTrailV = (pres.landTrailV - w * rate * dt) * decay;
  if (dip === 0 && pres.landTrail < 1e-5 && Math.abs(pres.landTrailV) < 1e-4) {
    pres.landTrail = 0;
    pres.landTrailV = 0;
  }

  return pres;
}
