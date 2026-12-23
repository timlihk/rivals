// Container Port sky and lighting look: a low warm late-afternoon sun (~14.5 deg) raking diagonally
// across the mole, gantry crane and container rows so sunlit stacks contrast with cool harbour shade.
import * as THREE from 'three';
import { PLATE_LOOKS } from './sky.js';
import { LOOK_FX } from './namwai_fx.js';

export const PORT_SUN = new THREE.Vector3(0.84, 0.25, 0.48).normalize();

export const PORT_LOOK = {
  sunColor: [1.0, 0.72, 0.44], sunIntensity: 9.8,
  fog: [0.50, 0.57, 0.67], fogDensity: 0.0040, shadowBias: 1.3, sightFog: 0.0019,
  env: 1.05, exposure: 0.68, grade: [1.015, 1.0, 0.98, 0.93],
  film: {
    shadows: [0.76, 0.99, 1.18], highlights: [1.13, 1.0, 0.78], lift: [0.0058, 0.0085, 0.0125],
    gain: 0.76, saturation: 0.90, bloom: 0.105, curve: 0.25,
  },
  ground: [0.22, 0.22, 0.20], skyE: [0.64, 0.72, 0.84],
  hemi: [0.62, 0.72, 0.86], hemiGround: [0.22, 0.20, 0.17],
  clouds: 0, deck: 1,
  curve: 0.32, toe: 2.0, meter: { ref: 0.14 }, aoAmbient: 0.85, glare: 0.9,
  shadow: { reach: 60, casterTop: 30 },
};

export const PORT_FX = {
  ultra: { shaftSteps: 0, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  high: { shaftSteps: 8, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  tablet: { shaftSteps: 4, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.8 },
  medium: { shaftSteps: 4, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0.6 },
  low: { shaftSteps: 0, planar: false, rooms: 0, wetTaps: 1, ripples: 0, mist: 0 },
};

PLATE_LOOKS.port = [PORT_SUN, PORT_LOOK];
LOOK_FX.port = PORT_FX;
