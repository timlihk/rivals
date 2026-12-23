// Movement tunables that do not fit in src/config.js: the slide (src/slide_math.js, src/player_slide.js,
// src/bot_slide.js). Speeds in m/s, accelerations in m/s^2, times in s, distances in m, angles in deg / rad.
// From a full sprint (7.6 m/s) a slide starts at 10.3 m/s and on flat ground lasts about 1.06 s and 7.0 m.
export const SLIDE = {
  minSpeed: 6.0,         // ground speed needed to start a slide (sprint 7.6, walk 5.0)
  boost: 2.7,            // added to the current speed at the start, along the movement direction
  maxStart: 10.4,        // cap on the starting speed
  maxSpeed: 11.5,        // cap while sliding (gaining speed down a ramp)
  friction: 6.9,         // deceleration on flat ground
  slopeGravity: 14,      // per unit of grade (rise / run): uphill brakes this much harder, downhill this much less
  slopeRate: 10,         // 1/s smoothing of the measured grade (stepped ramps rise in small jumps)
  endSpeed: 3.0,         // the slide ends below this speed
  maxTime: 2.4,          // longest slide (a long ramp)
  steer: 1.3,            // rad/s the slide direction turns toward the movement keys
  steerMaxAngle: 2.1,    // rad: input further behind than this does not steer (pulling back is not a U-turn)
  wallKeep: 0.6,         // share of the speed a wall contact must leave for the slide to go on along the wall
  airGrace: 0.3,         // s airborne (off a ledge) before the slide ends
  snapDown: 0.42,        // m: ground this close below stays under the slide (down stepped ramps and stairs)
  jumpKeep: 0.9,         // share of the slide speed a slide-jump keeps
  cooldown: 0.8,         // s after a slide ends before the next can start
  staminaCost: 20,       // stamina per slide; a slide needs this much (sprinting drains 15 per s)
  spreadAdd: 2.2,        // deg added to the weapon cone while sliding (halved when fully aimed)
  adsSlow: 0.5,          // aim-down-sights speed multiplier while sliding
  fovKick: 6,            // deg added to the field of view at full slide speed
  roll: 0.06,            // rad camera tilt at full slide
  shake: 0.35,           // screen shake added at the start
  rumble: 0.14,          // screen shake held while sliding at full speed
  rate: 12,              // 1/s how fast player.slide (0..1) follows the slide state
  dustEvery: 0.05,       // s between dust puffs at the feet
  noiseEvery: 0.35,      // s between slide sounds for AI hearing (NOISE.slide)
  // AI: VETERAN / ELITE may slide into cover while sprinting there under fire; ROOKIE never slides
  ai: {
    chance: { VETERAN: 0.3, ELITE: 0.55 }, // per check while the conditions hold
    check: 0.6,          // s between checks
    minSpeed: 5.5,       // the bot moves a little slower than a sprinting player
    minDist: 5, maxDist: 8.5, // m (straight line) to the cover spot: a bot slide covers about 5-6 m
    hurtWithin: 1.5,     // s since the last hit, or...
    suppressed: 0.3,     // ...suppression at or above this, counts as under fire
  },
};

// The lean and the vault / mantle as the player feels them (src/move_lean.js and src/move_vault.js hold the
// maths and their own tuning; this is the wiring in src/player.js and src/player_vault.js): the head box the
// lean is clamped against, what a move costs, what it locks and how it hands the body back.
export const MOVE = {
  // ---- lean (Q / E)
  cornerAds: 0.5,        // only turn a peek on after the sight is raised
  cornerReach: 1.45,     // m ahead of the eye to test for a cover edge
  cornerEvery: 0.10,     // s between ADS corner checks
  autoVaultEvery: 0.05,  // s between sprint approach probes
  probeH: 0.34,          // m height of the head box that must stay clear of walls while leaning
  probeDrop: 0.2,        // m the head box starts below the eye
  probeSteps: 6,         // bisection steps of the free-space search beside the head
  // Local human hit volumes while posing. Remote bodies use the animated rig.
  hitLean: 0.05, legShare: 0.48, chestHalf: 0.12, headWidth: 0.13, headHeight: 0.15,
  hitReach: 0.48, hitFold: 0.88, chestFoldShare: 0.76,
  // ---- vault / mantle (Space near an obstacle)
  autoVault: false,      // true: sprinting into a vaultable obstacle starts the move without pressing jump
  autoVaultSpeed: 5.5,   // m/s of approach speed an automatic vault needs (a sprint is 7.6)
  vaultCost: 10,         // stamina a vault spends (a jump spends STAMINA.jumpCost = 14)
  mantleCost: 18,        // ... a mantle
  exitSpeed: 3.2,        // m/s kept along the move when a vault lands (a mantle lands standing)
  landDip: 0.05,         // m camera dip when the move lands
  landNoise: 3,          // m/s landing speed reported to the audio and to the AI hearing
  hintEvery: 0.15,       // s between the checks that light the touch JUMP button while a plan exists
  pathSteps: 24,         // samples of the path checked before a move starts, so a blocked path is an ordinary jump
};

export const GROUND = {
  sampleHz: 120,         // ground contact and eye samples while walking, independent of draw rate
  eyeOmega: 39,          // critically damped, reaches 90% of a new tread height in 100 ms
  anticipate: 0.10,      // seconds ahead to ease into isolated high risers, capped at one body radius
  eyeLag: 0.25,          // maximum distance between rendered and collision feet, m (soldier roots, bots)
  // First-person eye (src/eye_follow.js): the eye moves at most eyeRate m/s beyond its target's own smooth
  // motion (1.5 cm per 1/60 s), so a step never moves the camera in one frame; an isolated riser taller than
  // leadFrom is met halfway over leadTime s before its edge (half of the 0.42 m step height at eyeRate);
  // eyeLagMax only bounds pathological cases (it is never reached by a step the legs can take); dipDecay:
  // 1/s decay of the landing dip goal.
  eyeRate: 0.9, leadTime: 0.36, leadShare: 0.55, leadFrom: 0.03, eyeLagMax: 0.6, dipDecay: 9,
  eyeGrade: 1.2,         // margin on a flight's or tread grade's own rise that the eye follows beyond eyeRate
  eyeClear: 0.06,        // clearance for the camera near plane under a ceiling
  airStep: 0.5,          // m/s: in the air, a body this close to level with a lip may step onto it, so a
                         // jump that just clears a 1.05 m ledge still lands (physics.js _moveAxis)
  maxGrade: 1,           // tan(45 deg); steeper flights slide downhill
  uphillDrag: 0.16,      // speed multiplier = 1 / (1 + drag * uphill grade)
  slideAccel: 9, slideLimit: 4, // downhill acceleration and terminal speed on steep ground
  treadSeam: 0.065,      // adjacent tread overlap / gap allowed by the AABB prefabs
};

// Slots in the collision step's scratch array (physics.mv). A double passed to a call V8 does not inline is
// boxed into a heap number, and the step runs for every body on every frame, so it hands its numbers over
// here instead. Index order is not tuning: it is the shape of the scratch, and physics and the ground
// helpers both read it.
export const MV = Object.freeze({
  DT: 0,         // length of this move, s
  STEP: 1,       // m a body may step up (0 disables step-up; bot pose probes reuse it)
  D: 2,          // distance moved on one axis this substep, m
  SB_DEPTH: 3,   // supportBelow(): how far below the feet to look
  SB_RISE: 4,    // ... and how far above them a raised platform may be
  SB_X: 5, SB_Z: 6, // ... and the centre of the footprint probed
  OV_X: 7, OV_Y: 8, OV_Z: 9, OV_R: 10, OV_H: 11, // the collision box _overlapAt() tests
});

// Fraction of intended flat speed and horizontal caps (m/s, standard loadout).
// The single-tread cadence threshold only selects animation and footfall spacing.
export const STAIR = {
  upShare: 0.55, downShare: 0.60,
  walkUp: 2.52, walkDown: 2.60, runUp: 4.05, runDown: 4.20,
  doubleHz: 4.6, approach: 1.25, pelvisDrop: 0.075, bodyLean: 0.16,
  plantSpeed: 0.12, swingLift: 0.065, pathPitch: 0.55, bob: 0.16,
};

// Realistic movement profile tuning (Tier R, active when isNaturalMove(game) is true).
export const REAL_MOVE = {
  accel: 24,
  neutralBrake: 22,
  reverseBrake: 36,
  reverseDotFull: -0.6,
  airAccel: 3,
  airWishCap: 1.25,
  airBudget: 1.6,
  jumpVel: 6.24,
  gravity: 19.5,
  airStepHeight: 0.22,
  landPenaltyMin: 7.0,
  landPenaltyFull: 10.0,
  landVelLossMax: 0.5,
  landSlowMinMul: 0.45,
  landSlowMax: 0.7,
  walkForward: 5.0,
  walkSide: 4.5,
  walkBackward: 4.1,
  sprint: 7.6,
  crouch: 2.1,
  ads: 2.7,
  touchSprintStart: 0.86,
  touchSprintEnter: 0.92,
  touchSprintExit: 0.86,
  crouchDownTime: 0.30,
  crouchUpTime: 0.25,
  autoLeanStable: 0.10,
  autoLeanHoldLoss: 0.15,
  cornerProbeEvery: 0.025,
};

export const REAL_SLIDE = {
  ...SLIDE,
  boost: 0.8,
  maxStart: 8.5,
  ai: {
    ...SLIDE.ai,
    minDist: 2.8,
    maxDist: 5.5,
  },
};

// Wading through ankle/knee water (src/wade.js, src/player.js, src/bot_move.js, src/nav.js, src/fx.js).
export const WADE = {
  ankleMul: 0.85,          // speed multiplier in ankle-deep water (5..22 cm)
  kneeMul: 0.72,           // speed multiplier in knee-deep water (>= 22 cm)
  anklePathCost: 1.25,     // AI A* path cost multiplier for ankle-deep nav nodes
  kneePathCost: 1.5,       // AI A* path cost multiplier for knee-deep nav nodes
  probeUp: 1.2,            // m above feet to start vertical water cast
  probeLen: 1.44,          // m downward cast length (matches step_water.js)
  maxAboveSurface: 0.24,   // m above water surface before feet are considered dry (bridges/decks)
  tentClearance: 0.8,      // m overhead staging clearance on hkcentral
  wakeDist: 0.55,          // m of wading travel between wake ripple rings (desktop)
  tabletWakeDist: 0.9,     // m between ripple rings on tablet tier
  wakeMinSpeed: 0.45,      // m/s minimum wading speed to emit wake ripples
  wakeTailOffset: 0.16,    // m behind body along velocity for trailing wake ring
  surfaceLift: 0.012,      // m above water surface to avoid z-fighting
  rippleSize0: 0.16,
  rippleSize1Ankle: 0.72,
  rippleSize1Knee: 1.05,
  rippleLifeAnkle: 0.65,
  rippleLifeKnee: 0.85,
  rippleAlphaAnkle: 0.52,
  rippleAlphaKnee: 0.64,
  wakeBeadsKnee: 3,
  wakeBeadSpeed: 1.8,
};
