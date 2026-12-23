// Contact tuning for loose, non-blocking scenery (metres, seconds).
export const CONTACT = {
  step: 1 / 60, catchUp: 6, gravity: 9.81, skin: 0.0001,
  waterDrag: 5, // loose-body velocity loss per second submerged
  cell: 4, margin: 1, cells: 512, iterations: 3, voidDrop: 40,
  debris: { bounce: 0.28, slide: 0.63, sleep: 0.22 },
  debrisMaterials: {
    wood:     { bounce: 0.28, slide: 0.63, sleep: 0.22 },
    glass:    { bounce: 0.44, slide: 0.84, sleep: 0.14 },
    metal:    { bounce: 0.38, slide: 0.72, sleep: 0.20 },
    concrete: { bounce: 0.18, slide: 0.50, sleep: 0.26 },
    ceramic:  { bounce: 0.34, slide: 0.74, sleep: 0.18 },
    plastic:  { bounce: 0.40, slide: 0.70, sleep: 0.16 },
    rubber:   { bounce: 0.48, slide: 0.56, sleep: 0.20 },
  },
  case: { bounce: 0.39, slide: 0.65, sleep: 0.24 },
  grenadeRadius: 0.06, grenadeSleep: 0.18, rollLoss: 0.97,
  cone: { bounce: 0.16, slide: 0.72, sleep: 0.18 },
  // Surface response relative to a hard slab.
  soft: { dirt: 0.32, sand: 0.25, grass: 0.28, rubber: 0.58, wood: 0.78 },
};

// Visual settling after loose-body physics sleeps (src/loose_settle.js).
export const SETTLE = {
  minDur: 0.06,
  maxDur: 0.11,
  rockMax: (3 * Math.PI) / 180,
  stableRatio: 0.45,
};

export const CONE = {
  cap: 16, centre: 0.13, base: 0.18, height: 0.52, side: 1.82,
  walkRadius: 0.34, walkGain: 0.58, speedLimit: 4.4, shotPush: 1.1,
  blastRadius: 4, blastLift: 0.55, swing: 3.4, tipAccel: 12,
  soundSpeed: 1.15, soundGap: 0.18,
};
