// Weather effects on play (pure, no THREE / DOM): how far the AI can notice the player and how far
// quiet sounds carry. Numbers live in WEATHER (src/config.js). Ballistics are never touched.
import { WEATHER } from './config.js';

// Distance (m) at which FogExp2 of `density` leaves `contrast` of an object's contrast:
// exp(-(d * density)^2) = contrast. No fog -> Infinity.
export function fogRange(density, contrast = WEATHER.fogContrast) {
  if (!(density > 0)) return Infinity;
  return Math.sqrt(-Math.log(contrast)) / density;
}

// The AI's vision range under a preset: its own cap, and never further than the fog lets anyone see.
export function visionRange(key, fogDensity, W = WEATHER) {
  const rule = W.rules[key] || W.rules.clear;
  return Math.min(rule.vis, fogRange(fogDensity, W.fogContrast));
}

// Distance the AI's noticing maths should use for a target `d` m away when it can see `range` m:
// beyond the range it cannot notice at all (Infinity); toward the edge noticing slows smoothly.
export function perceivedDist(d, range, slow = WEATHER.noticeSlow) {
  if (!(range < Infinity)) return d;
  if (d >= range) return Infinity;
  const t = d / range;
  return d * (1 + slow * t * t);
}

// Multiplier on the audible radius of a sound of `loudness` m under a preset (rain covers footsteps, a storm
// also distant shots). hearMulRule takes the rule itself (a blended one while the weather changes).
export function hearMulRule(rule, loudness, W = WEATHER) {
  return loudness < W.quietBelow ? rule.hear : (rule.shot ?? 1);
}
export function hearMul(key, loudness, W = WEATHER) {
  return hearMulRule(W.rules[key] || W.rules.clear, loudness, W);
}
