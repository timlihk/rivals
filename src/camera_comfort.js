// Camera movement comfort presets (Reduced, Natural, Full) for Tier P presentation.
// Pure configuration and lookup (zero per-frame allocations).
import { isReducedMotion } from './player_exertion.js';

export const CAMERA_MOTION_IDS = Object.freeze(['reduced', 'natural', 'full']);
export const DEFAULT_CAMERA_MOTION = 'natural';

export const CAMERA_COMFORT = Object.freeze({
  reduced: Object.freeze({
    id: 'reduced',
    strafeDegDesktop: 0,
    strafeDegTouch: 0,
    turnDeg: 0,
    leanRollMaxDeg: 1.5,
    slideRollMaxDeg: 0.75,
    vaultRollScale: 0.25,
    sprintFovDesktop: 0,
    sprintFovTouch: 0,
    slideFovDeg: 0.5,
    bobDesktop: 0.20,
    bobTouch: 0.20,
    breathCamScale: 0,
    landDipScale: 0.40,
    armWeightScale: 0.35,
  }),
  natural: Object.freeze({
    id: 'natural',
    strafeDegDesktop: 0.55,
    strafeDegTouch: 0.30,
    turnDeg: 0.20,
    leanRollMaxDeg: 3.0,
    slideRollMaxDeg: 1.5,
    vaultRollScale: 0.60,
    sprintFovDesktop: 2.0,
    sprintFovTouch: 1.5,
    slideFovDeg: 3.0,
    bobDesktop: 0.60,
    bobTouch: 0.55,
    breathCamScale: 0.65,
    landDipScale: 0.75,
    armWeightScale: 1.0,
  }),
  full: Object.freeze({
    id: 'full',
    strafeDegDesktop: 0.80,
    strafeDegTouch: 0.80,
    turnDeg: 0.35,
    leanRollMaxDeg: 9.17,
    slideRollMaxDeg: 3.44,
    vaultRollScale: 1.0,
    sprintFovDesktop: 4.0,
    sprintFovTouch: 4.0,
    slideFovDeg: 6.0,
    bobDesktop: 1.0,
    bobTouch: 1.0,
    breathCamScale: 1.0,
    landDipScale: 1.0,
    armWeightScale: 1.0,
  }),
});

export function cleanCameraMotion(value, fallback = DEFAULT_CAMERA_MOTION) {
  return CAMERA_MOTION_IDS.includes(value) ? value : fallback;
}

export function resolveCameraMotion(settings) {
  if (isReducedMotion(settings)) return 'reduced';
  return cleanCameraMotion(settings && settings.cameraMotion, DEFAULT_CAMERA_MOTION);
}

/** Why the Camera movement choice is not in effect: 'setting' (the game's own Reduced motion switch),
 *  'device' (the system asks for reduced motion), or null when the choice applies. The menu shows the reason
 *  and locks the list (src/hud.js syncSettings): a list that snaps back to Reduced reads as broken. */
export function cameraMotionForcedBy(settings) {
  if (settings && (settings.reducedMotion === true || settings.viewBob === false)) return 'setting';
  return isReducedMotion(settings) ? 'device' : null;
}

export function comfortProfile(settings, touchMode = false, out = {}) {
  const mode = resolveCameraMotion(settings);
  const c = CAMERA_COMFORT[mode] || CAMERA_COMFORT.natural;
  out.id = c.id;
  out.strafeDeg = touchMode ? c.strafeDegTouch : c.strafeDegDesktop;
  out.turnDeg = c.turnDeg;
  out.leanRollMaxDeg = c.leanRollMaxDeg;
  out.slideRollMaxDeg = c.slideRollMaxDeg;
  out.vaultRollScale = c.vaultRollScale;
  out.sprintFovDeg = touchMode ? c.sprintFovTouch : c.sprintFovDesktop;
  out.slideFovDeg = c.slideFovDeg;
  out.bobScale = touchMode ? c.bobTouch : c.bobDesktop;
  out.breathCamScale = c.breathCamScale;
  out.landDipScale = c.landDipScale;
  out.armWeightScale = c.armWeightScale;
  return out;
}
