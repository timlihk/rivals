// Look, lighting and per-tier effect budgets for The Peak: clear late afternoon sun low in the
// west-south-west, cool harbour-blue shade, crisp high-elevation aerial perspective across Victoria Harbour.
import * as THREE from 'three';
import { PLATE_LOOKS } from './sky.js';
import { LOOK_FX } from './namwai_fx.js';
import { GI_UNIFORMS } from './gi_shader.js';
import { PEAK_EXTRA_WOODS } from './peak_foliage.js';
import { peakPlate } from './peak_sky.js';

// Only the top tier draws the extra woodland density on the slopes; the others draw the core trees.
const RICH_TIERS = ['ultra'];

// Sun about 33 deg up in the south-west (mid afternoon): it clears the West Lookout and lights the plaza floor,
// the rock cuts and the south and west faces of the city below, with shadows about one and a half times a
// thing's height instead of the long raking ones of a low sun that left the plaza in the building's shade.
export const PEAK_SUN = new THREE.Vector3(-0.50, 0.548, 0.68).normalize();

export const PEAK_LOOK = {
  sunColor: [1.0, 0.81, 0.58],
  sunIntensity: 6.5,
  fog: [0.72, 0.74, 0.76],
  fogDensity: 0.00008,
  shadowBias: 2.2,
  sightFog: 0.00060,
  env: 1.14,
  exposure: 0.90,
  grade: [1.02, 1.0, 0.98, 0.97],
  film: {
    shadows: [0.85, 0.98, 1.12],
    highlights: [1.10, 1.00, 0.82],
    lift: [0.016, 0.018, 0.022],
    gain: 0.70,
    saturation: 0.82,
    bloom: 0.17,
    curve: 0.28,
  },
  ground: [0.25, 0.25, 0.22],
  skyE: [0.58, 0.70, 0.88],
  hemi: [0.70, 0.78, 0.92],
  hemiGround: [0.28, 0.25, 0.21],
  plate: peakPlate, // the sky itself: src/peak_sky.js, rendered once into an HDR panorama
  deepShade: 1.72,
  curve: 0.28,
  toe: 2.2,
  glare: 0.85,
  aoAmbient: 0.94,
  shadow: { reach: 120, casterTop: 38 },
};

// Recently rained paving: the planar mirror (src/pier_mirrors.js) is drawn on the high tier only; the ground
// shaders (rainedGround in src/peak_materials.js) are the dry ones wherever it is off.
export const PEAK_FX = {
  ultra: { shaftSteps: 0, planar: false, rooms: 0, mist: 0.75 },
  high: { shaftSteps: 8, planar: true, rooms: 0, mist: 0.75 },
  tablet: { shaftSteps: 0, planar: false, rooms: 0, mist: 0.55 },
  medium: { shaftSteps: 4, planar: false, rooms: 0, mist: 0.65 },
  low: { shaftSteps: 0, planar: false, rooms: 0, mist: 0 },
  frame(game) {
    GI_UNIFORMS.giAmb.value.multiplyScalar(PEAK_LOOK.deepShade);
    const rich = RICH_TIERS.includes(game.qualityLevel);
    for (const [mesh, core, all] of PEAK_EXTRA_WOODS) mesh.count = rich ? all : core;
  },
};

PLATE_LOOKS.peak = [PEAK_SUN, PEAK_LOOK];
LOOK_FX.peak = PEAK_FX;
