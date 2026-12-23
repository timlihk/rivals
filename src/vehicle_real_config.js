// Compact runtime metadata and calibrations for the six prepared vehicle GLBs.
const GLASS = Object.freeze({ lens: 0, glass_ws: 1, glass_rs: 2, glass_door_L: 3, glass_door_R: 4, glass_side_L: 5, glass_side_R: 6 });
const BOX = [4.4, 1.84, 1.46];
const mk = (key, a0, a1, r, box = BOX) => ({ key, axles: [a0, a1], tyre: { r }, fit: { box }, ids: { glass: GLASS } });

export const REAL_VEHICLE_META = Object.freeze({
  sedan: mk('sedan', 1.397, -1.263, 0.294),
  hatch: mk('hatch', 1.102, -1.303, 0.298),
  estate: mk('estate', 1.314, -1.245, 0.322),
  pickup: mk('pickup', 1.472, -1.069, 0.296),
  van: mk('van', 1.704, -1.306, 0.337, [4.7, 1.8, 1.9]),
  boxtruck: mk('boxtruck', 1.873, -1.472, 0.356, [6.06, 2.44, 2.59]),
});

// Van at 0.8034 scale is 1.488 m tall (below a 1.75 m standing soldier), so 'van' stays procedural.
export const ENABLED_REAL_TYPES = Object.freeze(['sedan', 'hatch', 'estate', 'pickup', 'boxtruck']);

export const REAL_VEHICLE = {
  sliceMs: 3, preloadSliceMs: 2.5, swapSliceMs: 3, liteLodDist: 18,
  flatRadiusFraction: 0.18, crackFalloff: 4, boxFront: 1.166,
  freightColor: [0.84, 0.84, 0.81], blockSize: [0.39, 0.105, 0.19], blockColor: [0.5, 0.49, 0.46],
  // [target, floor, maxGain] for night headlight / taillight emissive calibration
  headGlow: [0.45, 0.05, 8], tailGlow: [0.42, 0.03, 12],
  // [minY, minNy] for HK taxi silver roof tinting on real sedan
  taxiRoof: [1.37, 0.55],
  // [splitRatio, floorY, minTopH] for lite-map 2-box shadow hull
  hull: [0.56, 0.18, 0.06],
};
