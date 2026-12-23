// Pure reduced-motion multipliers for camera shake, weapon bob, screen flashes and explosions.
// Zero per-frame allocations; complements src/camera_comfort.js and src/player_exertion.js.
import { REDUCED_MOTION } from './config_access.js';

// Explicit reducedMotion setting (or legacy viewBob: false).
// When settings.reducedMotion is explicitly false, stays false; when true, activates all reductions.
export function isReducedMotionSetting(settings) {
  return !!(settings && (settings.reducedMotion === true || settings.viewBob === false));
}

export function motionShakeMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.shakeMul : 1;
}

export function motionBobMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.bobMul : 1;
}

export function motionSwayMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.swayMul : 1;
}

export function motionScreenFlashMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.screenFlashMul : 1;
}

export function motionExplosionFlashMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.explosionFlashMul : 1;
}

export function motionLightningFlashMul(settings) {
  return isReducedMotionSetting(settings) ? REDUCED_MOTION.lightningFlashMul : 1;
}

export function applyReducedMotionClass(settings, doc = typeof document !== 'undefined' ? document : null) {
  const on = isReducedMotionSetting(settings);
  if (doc && doc.body) doc.body.classList.toggle('reduced-motion', on);
  return on;
}
