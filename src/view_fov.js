// The field of view as the player meets it (pure: no THREE, no DOM). The setting and the camera are VERTICAL
// degrees; the menu shows the horizontal ones, the number other shooters print.
//   horizontalFov(v, aspect)     vertical -> horizontal, deg
//   verticalFov(h, aspect)       the inverse
//   defaultFov(w, h)             the vertical default for a screen (either way up)
//   migrateFov(stored, def)      a saved settings object's fov under the current default (see VIEW_FOV.version)
import { FOV_BOUNDS } from './config_access.js';

const DEG = Math.PI / 180;

export const VIEW_FOV = Object.freeze({
  minHorizontal: 84, // deg: a squarer screen (iPad 4:3) opens up vertically until it shows at least this much
  oldDefault: 80,    // the vertical default up to 2026-12-23 (112 deg across at 16:9)
  version: 2,        // settings.fovV: set once a saved fov has been read under the new default
});

const convert = (deg, k) => (2 * Math.atan(Math.tan((deg * DEG) / 2) * k)) / DEG;
const aspectOf = (a) => (Number.isFinite(a) && a > 0 ? a : 16 / 9);

export const horizontalFov = (v, aspect) => convert(v, aspectOf(aspect));
export const verticalFov = (h, aspect) => convert(h, 1 / aspectOf(aspect));

export function defaultFov(w, h) {
  const aspect = aspectOf(Math.max(w, h) / Math.min(w, h));
  return Math.round(Math.max(FOV_BOUNDS.def, verticalFov(VIEW_FOV.minHorizontal, aspect)));
}

// Every save writes all settings, so a stored 80 is the old default far more often than a choice: it moves to
// the new one, once. Any other value was chosen and stays, as does an 80 picked after the change (fovV is set).
export function migrateFov(stored, def) {
  return stored.fovV !== VIEW_FOV.version && Number(stored.fov) === VIEW_FOV.oldDefault ? def : stored.fov;
}
