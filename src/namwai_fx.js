// Per-frame effects of the Nam Wai look and their cost switches. The sun shafts are the Harbour Pier
// ones (src/pier_air.js: the camera ray marched through the sun's shadow map); only the step count by
// quality tier is this map's own.
import { airU } from './pier_air.js';
import { NW_ROOM } from './namwai_materials.js';
import { wetU } from './wet_ground.js';
import { wetSurfaceU } from './wet_surfaces.js';

// shaftSteps: shadow-map samples along each view ray (0 switches the shafts off).
// planar: the shared planar mirror (src/pier_mirrors.js) draws the real scene into puddles and the stream;
//   where it is off, or a surface is too far from the mirror's height, they reflect the sky only (the cheaper setting).
// rooms: the furnished room box behind every pane and open door (src/namwai_materials.js); off: flat dark glass.
// wetTaps: mirror taps per fragment on wet ground (1 on tablet, 3 on high); ripples: rain rings in pools (high only).
export const NW_FX = {
  ultra: { shaftSteps: 0, planar: true, rooms: 1, wetTaps: 3, ripples: 1, mist: 0.60 }, // the ultra path has its own volumetric pass
  high: { shaftSteps: 8, planar: true, rooms: 1, wetTaps: 3, ripples: 1, mist: 0.60 },
  tablet: { shaftSteps: 4, planar: true, rooms: 1, wetTaps: 1, ripples: 0, mist: 0.60 },
  medium: { shaftSteps: 4, planar: false, rooms: 1, wetTaps: 1, ripples: 0, mist: 0.50 },
  low: { shaftSteps: 0, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0 },
};
// Measuring switches: set window.__nwOff = 'shafts,grass,...' before the page boots to leave a part out
// (shafts, grass, leafshadow, dress, micro, weathering, planar, rooms). Used by the cost table.
export const NW_PLANE = { value: 0 }; // height of the planar mirror this frame (m)
// 1 while Nam Wai itself is the map: its own surface variants (paler lanes, the running stream), which a map that
// borrows these shaders (Hillside School) must not get.
export const NW_VILLAGE = { value: 0 };
// 1 on Nam Wai when the weather preset is post-rain/wet (clear, rain, storm, neon); 0 on dry presets (humid, dusk, night, snow) and other maps.
export const NW_WET = { value: 1 };
const OFF = new Set(String(globalThis.__nwOff || '').split(','));
export const nwOn = (part) => !OFF.has(part);

// Tier tables by map: another map lit the same way registers its own (and an optional per-frame hook, `frame`).
export const LOOK_FX = { namwai: NW_FX };
export const namwaiEffects = (tier, map = 'namwai') => LOOK_FX[map][tier] || LOOK_FX[map].low;

// The current map look's tier switches, before the match warm-up compiles its programs (an optional `prepare`).
export function prepareLookTier(game) {
  const fx = LOOK_FX[game?.mapKey];
  if (!fx?.prepare) return false;
  fx.prepare(game);
  return true;
}

export function updateNamwaiAir(game) {
  const fx = LOOK_FX[game.mapKey];
  if (!fx) return; // mid map switch: the old map's lighting can outlive its key for a frame
  const sun = game.lighting.sun, shadow = sun.shadow, tier = namwaiEffects(game.qualityLevel, game.mapKey);
  const steps = nwOn('shafts') ? tier.shaftSteps : 0;
  fx.frame?.(game);
  const isNw = game.mapKey === 'namwai';
  NW_VILLAGE.value = isNw ? 1 : 0;
  const wxKey = game.weather?.key || 'clear';
  const dryWx = wxKey === 'humid' || wxKey === 'dusk' || wxKey === 'night' || wxKey === 'snow';
  NW_WET.value = isNw ? (dryWx ? 0 : wxKey === 'fog' ? 0.55 : 1) : 0;
  wetU.wetFx.value.set(isNw ? (tier.wetTaps || 1) : 1, isNw ? (tier.ripples || 0) : 0);
  wetSurfaceU.wetSurface.value.set(0, isNw ? (tier.ripples || 0) : 0);
  airU.pierSteps.value = steps;
  airU.pierShaft.value = isNw && nwOn('shafts') ? 1 : 0;
  airU.pierDust.value = isNw ? (game.weather.shelter || 0) : 0;
  NW_ROOM.value = isNw && nwOn('rooms') ? tier.rooms : 0;
  airU.pierMist.value = shadow.map && steps ? game.weather.p.sun * (tier.mist ?? fx.mist ?? 1.3) : 0;
  airU.pierDepth.value = shadow.map?.texture || null;
  airU.pierToShadow.value.copy(shadow.matrix);
  airU.pierSun.value.copy(game.lighting.sunDir);
}

// The planar mirror on this map: the ground is not level, so the mirror plane follows the ground under the
// camera and the surface shader corrects for each puddle's own height (src/namwai_mats.js).
export const namwaiPlanar = (tier, map) => nwOn('planar') && namwaiEffects(tier, map).planar;
export function namwaiMirrorHeight(game) {
  const c = game.camera.position;
  NW_PLANE.value = game.physics.groundY(c.x, c.y, c.z);
  return NW_PLANE.value;
}
