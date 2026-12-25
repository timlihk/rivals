// Iron Bridge sky and lighting look: a low warm late-afternoon sun (~14 deg) diagonally across the
// steel arch trusses and carriageway so trusses and stalled vehicles cast crisp shadows across the deck.
import * as THREE from 'three';
import { PLATE_LOOKS } from './sky.js';
import { LOOK_FX } from './namwai_fx.js';
import { BRIDGE_SUN_DIR } from './config_bridge_geo.js';

export const BRIDGE_SUN = new THREE.Vector3(...BRIDGE_SUN_DIR).normalize();

export const BRIDGE_LOOK = {
  sunColor: [1.0, 0.71, 0.43], sunIntensity: 10.4,
  fog: [0.54, 0.60, 0.69], fogDensity: 0.0038, shadowBias: 1.2, sightFog: 0.0030,
  env: 0.94, exposure: 0.68, grade: [1.015, 1.0, 0.985, 0.94],
  film: {
    shadows: [0.77, 0.99, 1.17], highlights: [1.13, 1.0, 0.78], lift: [0.0058, 0.0085, 0.0125],
    gain: 0.76, saturation: 0.90, bloom: 0.10, curve: 0.25,
  },
  ground: [0.24, 0.24, 0.22], skyE: [0.64, 0.72, 0.85],
  hemi: [0.62, 0.72, 0.86], hemiGround: [0.22, 0.20, 0.18],
  clouds: 0.18, deck: 0,
  curve: 0.32, toe: 2.0, meter: { ref: 0.15 }, aoAmbient: 0.85, glare: 0.85,
  shadow: { reach: 40, casterTop: 28 },
};

export const BRIDGE_FX = {
  ultra: { shaftSteps: 0, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  high: { shaftSteps: 8, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  tablet: { shaftSteps: 4, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  medium: { shaftSteps: 4, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.6 },
  low: { shaftSteps: 0, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0 },
};

PLATE_LOOKS.bridge = [BRIDGE_SUN, BRIDGE_LOOK];
LOOK_FX.bridge = BRIDGE_FX;
