// The Hillside School look in one place: where the sun stands, the grade that goes with it, and every
// cost switch by quality tier. The hour is a late afternoon just after a shower has blown out to sea: the
// sun is low (15 degrees) in the west-south-west under a broken deck, so it comes up the length of every
// terrace at a rake: the west gables, the stair cheeks and whatever stands on a terrace are lit warm and
// throw long shadows along it, the blocks lay bands of blue shade across the terrace behind them, and the
// wet paving is a bright path for anyone looking west.
import { GI_UNIFORMS } from './gi_shader.js';
import * as THREE from 'three';
import { PLATE_LOOKS } from './sky.js';
import { LOOK_FX } from './namwai_fx.js';

// Towards the sun: 62 degrees west of south (over the sea, off the end of the terraces), 15 degrees up.
export const SC_SUN = new THREE.Vector3(-0.853, 0.259, 0.453).normalize();
// What src/sky.js applies with the shared cloud plate under that sun.
// sightFog (what bots and the range rules see through) is unchanged; fog / fogDensity are the picture only.
export const SC_LOOK = {
  sunColor: [1.0, 0.74, 0.47], sunIntensity: 9.6,
  fog: [0.60, 0.66, 0.74], fogDensity: 0.0042, shadowBias: 2.6, sightFog: 0.0021,
  env: 1.1, exposure: 0.9, grade: [1.02, 1.0, 0.97, 0.93],
  film: { shadows: [.80, 1, 1.12], highlights: [1.12, 1, .78], lift: [.007, .010, .0145],
    gain: .66, saturation: .74, bloom: .106, curve: .27 },
  ground: [0.30, 0.33, 0.39], skyE: [0.60, 0.68, 0.82],
  hemi: [0.60, 0.72, 0.94], hemiGround: [0.31, 0.27, 0.21],
  clouds: 0, deck: 1, deepShade: 1.35,
  curve: 0.30, toe: 2.2, glare: 0.8, aoAmbient: 0.85,
  shadow: { reach: 90, casterTop: 30 }, // the five-storey blocks throw 75 m shadows at this hour
};
// Quality tiers (the only place they are set for this map).
//   shaftSteps: shadow-map samples along each view ray for the sun shafts (0: off)
//   planar: the planar mirror in the puddles and the pool (off: they reflect the sky only)
//   rooms: the rooms drawn behind the window glass (off: a flat dark pane with a ceiling glow)
//   grass: the grass cards on the beds and slopes
//   canopy: tree crowns worked out per cell in the hill shader (nine cell look-ups a pixel)
//   sunIn: sunlight through the room windows and the atrium rooflight, with shafts in the halls (src/school_day.js);
//          2: every opening and sun patch of a room is worked out per pixel; 1: the strongest three are, the
//          rest is the room's average (src/school_indoor.js scLite). The two are separate shader programs.
//   lamps: the pools the outdoor lamps lay on paving and walls (a loop over the lamp list per pixel)
export const SC_FX = {
  ultra: { sunIn: 2, shaftSteps: 0, planar: true, rooms: 1, grass: true, lamps: true, canopy: true },
  high: { sunIn: 2, shaftSteps: 8, planar: true, rooms: 1, grass: true, lamps: true, canopy: true },
  tablet: { sunIn: 1, shaftSteps: 5, planar: true, rooms: 1, grass: true, lamps: true, canopy: true },
  medium: { sunIn: 1, shaftSteps: 4, planar: false, rooms: 1, grass: true, lamps: true },
  low: { shaftSteps: 0, planar: false, rooms: 0, grass: false, lamps: false },
  mist: 1.1,
  // deepShade: the light still arriving where the sky is hidden (under canopies, the apron canyon), as a
  // multiple of the game's default floor; set after the light volume's own per-frame update.
  frame(game) { GI_UNIFORMS.giAmb.value.multiplyScalar(SC_LOOK.deepShade); SC_FX.prepare(game); },
  // The tier switches alone (light form, high-tier copies, grass), without the per-frame light scaling: the match
  // warm-up runs this first (src/match_draw.js syncQualityPools), so it compiles the programs play will draw and
  // not the ones a first frame would switch away from (measured: 2 programs and up to 316 ms at the veil, ultra).
  prepare(game) { for (const f of SC_FRAME) f(game, SC_FX[game.qualityLevel] || SC_FX.low); },
};
// Per-frame hooks of the School materials (each: (game, tier switches) => void).
export const SC_FRAME = [];
PLATE_LOOKS.school = [SC_SUN, SC_LOOK];
LOOK_FX.school = SC_FX;
