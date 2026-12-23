// Container Port geometry-detail pass (GEO-port, 2026-12-21): sizes and placements of the detail that is not cover.
// All of it is skipped on the tablet and low tiers (src/props_port.js liteTier), so those tiers build what they did.

// Ship-to-shore cranes (src/port_sts.js), one over each ship just past the ends of the play area. Each stands clear
// of the landside sheds and blocks, and where the low sun (src/port_sky.js) would throw a leg's shadow it falls
// outside the play area (the south crane's landside legs stand at x >= 89 for that).
export const STS = Object.freeze({
  cranes: [{ x: -75.6, s: 1, halfGauge: 5.3, spreaderY: 30 }, { x: 95, s: -1, halfGauge: 6, spreaderY: 21 }],
  colour: [0.62, 0.14, 0.1],
  railWater: 43.5, railLand: 34, leg: 1.3, portalY: 12,
  boomY: 40, boomH: 2.6, boomGap: 3.2, backReach: 18, outReach: 44,
  house: [7, 5, 10], apexY: 60, stays: [0.45, 0.8, 1], trolleyOut: 20,
});

// Flush quay-crane rails: the waterside one the length of both quays, the landside one (in the lane) only past the
// fences, where the cranes stand.
export const QUAY_RAILS = Object.freeze({ water: 43.5, land: 34, x0: -110, x1: 110, fence: 68.6, head: 0.075, slot: 0.13 });

// Per-box variety for the port's containers (src/port_containers.js): colour drift and fading, rust share,
// and dents pushed into the side panels.
export const BOX_VARIETY = Object.freeze({ tint: 0.11, fade: 0.28, rust: [0.25, 1.0], dentShare: 0.5, dentDepth: [0.05, 0.11], dentRadius: [0.35, 0.8], uSteps: 8, pitch: 0.25 });

// Ground clutter per map half (src/port_clutter.js), in the x < 0 half's coordinates; the other half is the point
// mirror. lashing [x, z, ry, bars], twistlocks [x, z, count], dunnage [x, z, ry, baulks], coils [x, z, radius].
export const CLUTTER = Object.freeze({
  lashLen: 3.4,
  lashing: [[-44, 15.0, 0, 7], [-28, 19.1, 0.1, 5], [-36, 9, Math.PI / 2, 6], [-56, -30.6, 0.05, 6], [-46, 38.6, 0.04, 5]],
  twistlocks: [[-40.5, 19.4, 9], [-27, 24, 7], [-35.6, -9, 8], [-60, 26, 6], [-52.5, 32.8, 6]],
  dunnage: [[-48.5, 14.6, 0, 3], [-21.5, -13.0, 0.3, 4], [-54, 12.5, 1.2, 3], [-36, 39.2, 0.1, 3]],
  coils: [[-60.5, 44.8, 0.42], [-36.5, 44.9, 0.38], [-20.4, 44.8, 0.4], [-63.5, 3, 0.35], [-24.8, -12.2, 0.3], [-63, 29.5, 0.35]],
  ropeColours: [[0.75, 0.62, 0.32], [0.15, 0.3, 0.55], [0.85, 0.75, 0.2]],
});

// Quay edge kit (src/port_detail.js): yellow capping line and ladders, at x clear of bollards and fenders.
export const QUAY_KIT = Object.freeze({ edgeZ: 46, x0: -74, x1: 74, edgeColour: [0.78, 0.62, 0.12], ladders: [-60, -24, 12, 44] });

// Landside floodlight masts (src/port_detail.js), past the fences. The low sun throws their shadows toward -x and
// -z, so the masts on the +x side stand where that shadow leaves the play area at once (south of z = -40).
export const HIGH_MAST = Object.freeze({ at: [[-79, -20], [-79, 18], [80.5, -42]], h: 32, rBase: 0.32, rTop: 0.14, ring: 1.4, lamps: 6 });

// Slab and quay face carried past the play area (src/port_detail.js): the slab from |x| = from to |x| = to over
// |z| < z, the quay face from |x| = faceFrom (where src/props_port.js quayEdge stops).
export const QUAY_ENDS = Object.freeze({ from: 83, to: 112, faceFrom: 74, z: 46.6 });
