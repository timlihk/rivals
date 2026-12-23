// Pure parts of the menu scene (src/asset_menu.js): how the backdrop still is cropped to the window and how the
// soldier in front of it is lit so that he stands in the picture. No THREE, no DOM (test/menu_scene.test.mjs).
import { MENU_STILLS } from './menu_stills.js';

export const MENU_SCENE = Object.freeze({
  stillAspect: 16 / 9,        // every still is 16:9
  minSunY: 0.26,              // the key never comes from lower than this (a shadow of sensible length)
  keyLit: 3.4, keyShade: 0.55, // key intensity when the still's foreground is in the sun / in shade
  hemiLit: 1.5, hemiShade: 2.1,
  shadowLit: 0.5, shadowShade: 0, // strength of the cast shadow on the pictured ground
  blob: 0.42,                 // the soft contact shade under the boots, always there
  // a plain studio light for a map without a recorded still light
  fallback: { sun: [-0.45, 0.62, 0.64], key: [1, 0.9, 0.77], sky: [0.96, 0.96, 0.94], ground: [0.53, 0.45, 0.39], lit: true },
});

// "cover" crop of a still of aspect `stillAspect` in a view of aspect `aspect`: texture repeat and offset.
export function coverCrop(aspect, stillAspect = MENU_SCENE.stillAspect) {
  if (!(aspect > 0)) return { repeat: [1, 1], offset: [0, 0] };
  if (aspect < stillAspect) { const r = aspect / stillAspect; return { repeat: [r, 1], offset: [(1 - r) / 2, 0] }; }
  const r = stillAspect / aspect;
  return { repeat: [1, r], offset: [0, (1 - r) / 2] };
}

// A colour scaled to its brightest channel; `or` where the still recorded none (a map that lights itself in its shaders).
const hue = (c, or) => { const m = c ? Math.max(c[0], c[1], c[2]) : 0; return m > 1e-3 ? [c[0] / m, c[1] / m, c[2] / m] : [...or]; };

// The light rig for map `key`: unit direction to the key light in the still camera's frame, hues and strengths.
export function menuLight(key, stills = MENU_STILLS) {
  const S = MENU_SCENE, l = stills[key] || S.fallback, lit = l.lit !== false;
  let [x, y, z] = l.sun;
  if (y < S.minSunY) y = S.minSunY;
  const n = Math.hypot(x, y, z) || 1;
  return {
    dir: [x / n, y / n, z / n], lit,
    key: hue(l.key, S.fallback.key), sky: hue(l.sky, S.fallback.sky), ground: hue(l.ground, S.fallback.ground),
    keyK: lit ? S.keyLit : S.keyShade, hemiK: lit ? S.hemiLit : S.hemiShade,
    shadow: lit ? S.shadowLit : S.shadowShade, blob: S.blob,
  };
}
