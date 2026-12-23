// Footstep recipes and footing (src/audio_synth_steps.js, src/audio_events.js `step`, src/step_cadence.js).
// A step is two contacts read from a pre-rendered bank: the heel strike, then the roll onto the sole / toe.
// Each contact is built from layers the way a recording of a boot reads:
//   body  [f0 Hz, f1 Hz, tau s, gain]   low knock of the leg and floor (a short falling sine, 60-200 Hz)
//   floor [lowpass Hz, gain, tau s]      the floor's own low thud (brown noise)
//   sole  [centre Hz, Q, tau s, gain]    rubber sole slapping the ground (band-passed noise, mids)
//   click [highpass Hz, tau s, gain]     the hard heel edge on a hard floor (very short)
//   drag  [centre Hz, Q, attack s, tau s, gain]  the sole scuffing as the weight rolls forward
//   then the surface texture: grit (dust under the sole), crunch (stones / grit grains in bands, with a
//   low "stones shifting" set), rustle (grass blades), modes + ring (boards, plate), rattle (loose
//   grating), creak (boards, a share of steps), splash (shallow water).
// heel / toe: gain of each layer group on that contact (the toe has less body and more drag);
// len: buffer length s; level: trim after peak normalisation so surfaces sit at a similar loudness (a
// ringing or long texture carries more energy per peak than a short knock; measured with tools/footstep-check.mjs).
const CONCRETE = {
  body: [135, 72, 0.026, 0.12], floor: [380, 0.5, 0.02], sole: [950, 0.9, 0.013, 0.7], click: [2600, 0.0028, 0.14],
  drag: [1400, 0.8, 0.01, 0.028, 0.3], grit: { n: 16, span: 0.06, tau: 0.0007, hp: 2600, gain: 0.1 },
  len: 0.3, level: 1,
};
export const STEP_RECIPES = {
  concrete: CONCRETE,
  gravel: {
    body: [115, 64, 0.03, 0.1], floor: [300, 0.45, 0.024], sole: [700, 0.8, 0.016, 0.36], click: [3000, 0.002, 0.2],
    drag: [1400, 0.6, 0.015, 0.05, 0.18],
    crunch: { n: 60, span: 0.17, tau: 0.0016, bands: [[650, 1.1, 0.8], [1600, 1, 1], [3600, 1, 0.55]], gain: 0.75, low: 12, lowHz: 380 },
    len: 0.42, level: 0.95,
  },
  sand: {
    body: [105, 60, 0.03, 0.12], floor: [260, 0.5, 0.03], sole: [600, 0.7, 0.02, 0.32], click: [1800, 0.0025, 0.12],
    drag: [1100, 0.6, 0.02, 0.05, 0.28],
    crunch: { n: 34, span: 0.09, tau: 0.0024, bands: [[900, 0.8, 1], [2000, 0.8, 0.45]], gain: 0.25, low: 6, lowHz: 320 },
    len: 0.36, level: 1.25,
  },
  grass: {
    body: [100, 60, 0.026, 0.12], floor: [260, 0.5, 0.026], sole: [650, 0.7, 0.016, 0.4], click: [1600, 0.003, 0.1],
    drag: [1600, 0.7, 0.02, 0.06, 0.16],
    rustle: { hz: 2000, q: 0.6, attack: 0.012, tau: 0.05, gain: 0.11, n: 40, span: 0.13, hp: 1200, grainGain: 0.07 },
    len: 0.36, level: 1.2,
  },
  wood: {
    body: [120, 85, 0.04, 0.1], floor: [450, 0.5, 0.02], sole: [1000, 0.9, 0.012, 0.6], click: [2200, 0.003, 0.2],
    drag: [1500, 0.8, 0.01, 0.03, 0.26],
    modes: [[95, 0.05, 0.25], [180, 0.04, 0.3], [310, 0.03, 0.3], [540, 0.025, 0.3], [880, 0.015, 0.25], [1350, 0.01, 0.15]], ring: 0.2,
    creak: { chance: 0.15, f0: 70, f1: 115, hz: 700, dur: 0.09, gain: 0.12 },
    len: 0.36, level: 1.05,
  },
  metal: {
    body: [140, 90, 0.02, 0.3], floor: [400, 0.9, 0.015], sole: [1100, 1, 0.01, 0.32], click: [3000, 0.002, 0.25],
    drag: [2500, 0.9, 0.008, 0.02, 0.18],
    modes: [[290, 0.05, 0.35], [520, 0.045, 0.3], [810, 0.04, 0.35], [1130, 0.035, 0.3], [1570, 0.03, 0.28], [2240, 0.025, 0.22], [3050, 0.02, 0.18], [4100, 0.015, 0.12]],
    ring: 0.5, rattle: 0.32, len: 0.45, level: 1.3,
  },
  water: {
    body: [85, 48, 0.022, 0.06], floor: [240, 0.26, 0.02], sole: [1050, 0.75, 0.011, 0.36], click: [2100, 0.0022, 0.28],
    drag: [1200, 0.65, 0.012, 0.03, 0.18],
    splash: {
      slapHz: 1650, slapQ: 0.75, slapTau: 0.014, slapGain: 0.85,
      edgeHz: 2900, edgeTau: 0.01, edgeGain: 0.38,
      plungeF0: 150, plungeF1: 64, plungeTau: 0.024, plungeGain: 0.2,
      sprayF0: 3300, sprayF1: 1200, sprayQ: 0.8, sprayTau: 0.022, sprayGain: 0.62,
      grains: 24, grainSpan: 0.16, grainHz: 2200, grainTau: 0.0016, grainGain: 0.32,
      drops: 8, dropF0: 680, dropF1: 1800, dropTau: 0.01, dropGain: 0.16, dropSpan: 0.22,
      sloshDelay: 0.036, sloshF0: 820, sloshF1: 400, sloshQ: 0.75, sloshAttack: 0.022, sloshTau: 0.085, sloshGain: 0.42,
    },
    len: 0.48, level: 1.32,
  },
  rubber: {
    body: [100, 60, 0.035, 0.2], floor: [300, 0.6, 0.03], sole: [520, 0.8, 0.02, 0.42],
    drag: [900, 0.7, 0.012, 0.03, 0.2],
    len: 0.3, level: 1,
  },
  glass: {
    ...CONCRETE,
    crunch: { n: 36, span: 0.1, tau: 0.0011, bands: [[3400, 1.2, 1], [6000, 1.2, 0.8]], gain: 0.5, low: 0, lowHz: 0 },
    len: 0.34, level: 0.95,
  },
  // Worn carriageway: less heel click than concrete, more low grit.
  asphalt: {
    ...CONCRETE, body: [118, 64, 0.032, 0.14], sole: [780, 0.8, 0.018, 0.5], click: [2000, 0.0022, 0.05],
    grit: { n: 24, span: 0.09, tau: 0.0012, hp: 1600, gain: 0.18 }, len: 0.34, level: 1.02,
  },
  // Stone setts: a hard edge plus the crunch of the joints.
  setts: {
    ...CONCRETE, click: [3000, 0.002, 0.24],
    crunch: { n: 32, span: 0.09, tau: 0.0013, bands: [[900, 1, 0.7], [2100, 1, 1], [4000, 1, 0.45]], gain: 0.42, low: 5, lowHz: 420 },
    len: 0.36, level: 0.98,
  },
  // Flagstones: a clean click, a short ring, almost no grit.
  flags: {
    ...CONCRETE, click: [3400, 0.0018, 0.3], sole: [1200, 1, 0.01, 0.55],
    grit: { n: 6, span: 0.03, tau: 0.0005, hp: 3400, gain: 0.04 },
    modes: [[480, 0.02, 0.22], [860, 0.015, 0.16]], ring: 0.14, len: 0.32, level: 0.98,
  },
  // Ceramic tile: bright, short, little dust.
  tile: {
    ...CONCRETE, body: [165, 95, 0.016, 0.1], sole: [1500, 1.2, 0.007, 0.45], click: [4200, 0.0014, 0.38],
    grit: { n: 4, span: 0.02, tau: 0.0004, hp: 5000, gain: 0.03 }, len: 0.22, level: 1.08,
  },
  // Interior sheet floor: soft, a little brighter than rubber, no click.
  interior: {
    body: [108, 68, 0.03, 0.16], floor: [320, 0.42, 0.024], sole: [680, 0.7, 0.02, 0.58],
    click: [1600, 0.002, 0.03], drag: [980, 0.7, 0.014, 0.04, 0.24], len: 0.28, level: 1.08,
  },
  // Packed earth: a dull compression, lower and slower than gravel.
  earth: {
    body: [92, 52, 0.034, 0.15], floor: [220, 0.55, 0.034], sole: [480, 0.7, 0.024, 0.32],
    click: [1200, 0.003, 0.06], drag: [740, 0.6, 0.02, 0.06, 0.32],
    crunch: { n: 18, span: 0.11, tau: 0.0032, bands: [[420, 0.7, 1], [980, 0.8, 0.45]], gain: 0.32, low: 8, lowHz: 260 },
    len: 0.4, level: 1.18,
  },
};
// Depth-specific water recipes: `film` layers onto hard ground; `ankle` uses STEP_RECIPES.water;
// `knee` is heavier, slower and lower-pitched for wading >= 22 cm.
export const STEP_WATER_DEPTH = {
  film: {
    body: [120, 75, 0.012, 0.02], floor: [300, 0.06, 0.012], sole: [1800, 0.8, 0.008, 0.22], click: [3200, 0.0018, 0.22],
    drag: [1900, 0.7, 0.008, 0.022, 0.14],
    splash: {
      slapHz: 2500, slapQ: 0.8, slapTau: 0.014, slapGain: 0.85,
      edgeHz: 4200, edgeTau: 0.01, edgeGain: 0.55,
      plungeF0: 0, plungeF1: 0, plungeTau: 0.01, plungeGain: 0,
      sprayF0: 5200, sprayF1: 2200, sprayQ: 0.9, sprayTau: 0.036, sprayGain: 0.65,
      grains: 18, grainSpan: 0.1, grainHz: 3200, grainTau: 0.0012, grainGain: 0.46,
      drops: 5, dropF0: 1100, dropF1: 2600, dropTau: 0.008, dropGain: 0.13, dropSpan: 0.12,
      sloshDelay: 0.024, sloshF0: 1300, sloshF1: 700, sloshQ: 0.8, sloshAttack: 0.012, sloshTau: 0.045, sloshGain: 0.16,
    },
    len: 0.28, level: 1.0,
  },
  knee: {
    body: [75, 38, 0.045, 0.16], floor: [200, 0.5, 0.05], sole: [750, 0.65, 0.022, 0.25], click: [1500, 0.003, 0.14],
    drag: [680, 0.55, 0.028, 0.08, 0.28],
    splash: {
      slapHz: 850, slapQ: 0.65, slapTau: 0.032, slapGain: 0.72,
      edgeHz: 1650, edgeTau: 0.02, edgeGain: 0.16,
      plungeF0: 115, plungeF1: 42, plungeTau: 0.055, plungeGain: 0.42,
      sprayF0: 2100, sprayF1: 680, sprayQ: 0.7, sprayTau: 0.085, sprayGain: 0.62,
      grains: 30, grainSpan: 0.28, grainHz: 1400, grainTau: 0.0024, grainGain: 0.22,
      drops: 12, dropF0: 480, dropF1: 1450, dropTau: 0.016, dropGain: 0.22, dropSpan: 0.36,
      sloshDelay: 0.065, sloshF0: 520, sloshF1: 220, sloshQ: 0.7, sloshAttack: 0.04, sloshTau: 0.155, sloshGain: 0.85,
    },
    len: 0.68, level: 1.42,
  },
};

export const STEP_WATER_PLAY = {
  film: { baseGain: 0.8, splashGain: 0.88, crouchMul: 0.7, sprintMul: 1.12, landMul: 1.25 },
  ankle: { rate: 1, gapMul: 1, gain: 1, sprintRate: 1.04, sprintMul: 1.08, crouchMul: 0.88, landMul: 1.12 },
  knee: { rate: 0.88, gapMul: 1.18, gain: 1.08, sprintRate: 1.03, sprintMul: 1.08, crouchMul: 0.85, landMul: 1.15 },
};

// layer gains per contact: heel strike, toe / sole roll, and a landing (both feet, knees taking the weight)
export const STEP_CONTACT = {
  heel: { body: 1, floor: 1, sole: 1, click: 1, drag: 0.15, tex: 1 },
  toe: { body: 0.35, floor: 0.5, sole: 0.9, click: 0.4, drag: 1, tex: 0.8 },
  land: { body: 1.8, floor: 1.6, sole: 1.2, click: 1, drag: 0.6, tex: 1.5 },
};
// bank buffers are scaled to `rms` over their first `window` s (times the surface's level); a buffer whose
// peak then passes `knee` x `peak` is soft-clipped to stay under `peak` (only a click's few samples are hot)
export const STEP_LEVEL = { rms: 0.158, window: 0.08, peak: 0.98, knee: 0.85 };
// bank size per surface: heel and toe variants (combined at play time with a random gap) and landings
export const STEP_BANK = { heel: 6, toe: 6, land: 3 };
// Layer tilt per bank slot, applied before the RMS match so loudness holds while
// the spectrum changes. Slot 0 is null: that buffer is the unvaried recipe.
// Order: body, floor, sole, click, drag, texture, length.
export const STEP_VARIANTS = [
  null,
  [1.14, 0.86, 0.84, 1.22, 0.72, 1.1, 0.94],
  [0.86, 1.14, 1.16, 0.7, 1.28, 0.86, 1.08],
  [1.04, 0.78, 1.1, 1.32, 0.62, 1.2, 0.9],
  [0.9, 1.16, 0.76, 0.82, 1.26, 0.8, 1.12],
  [1.08, 1.02, 0.94, 0.78, 1.12, 1.24, 1.02],
];

// How each action plays the two contacts: heel / toe gain, the heel-to-toe gap range (s), pitch (rate),
// overall gain, foes' low-pass (Hz), the kit-rattle layer. Sprinting lands on the forefoot (short gap,
// strong toe) and rattles the kit; crouch-walking rolls slowly and softly.
export const STEP_ACTIONS = {
  walk: { heel: 1, toe: 0.55, gap: [0.045, 0.075], rate: 1, gain: 0.55, lp: 9000, gear: 0 },
  sprint: { heel: 0.85, toe: 0.95, gap: [0.016, 0.034], rate: 1.04, gain: 0.95, lp: 14000, gear: 0.5 },
  crouch: { heel: 0.6, toe: 0.6, gap: [0.085, 0.13], rate: 0.96, gain: 0.4, lp: 3500, gear: 0 },
  land: { heel: 1, toe: 0, gap: [0, 0], rate: 0.95, gain: 1.1, lp: 12000, gear: 0.8 },
  // Near the walk's gain (loudness stays a locating cue). The mix and the gap change, not the level.
  strafe: { heel: 0.82, toe: 0.78, gap: [0.03, 0.055], rate: 1.03, gain: 0.55, lp: 9000, gear: 0 },
  back: { heel: 0.7, toe: 0.9, gap: [0.05, 0.09], rate: 0.96, gain: 0.53, lp: 8000, gear: 0 },
  first: { heel: 1.15, toe: 0.4, gap: [0.05, 0.085], rate: 0.97, gain: 0.57, lp: 9000, gear: 0 },
  plant: { heel: 0.95, toe: 0.85, gap: [0.014, 0.028], rate: 0.94, gain: 0.44, lp: 8500, gear: 0.15 },
  scuff: { heel: 0.15, toe: 0.9, gap: [0.008, 0.02], rate: 0.9, gain: 0.26, lp: 7000, gear: 0 },
  turn: { heel: 0.4, toe: 0.7, gap: [0.012, 0.03], rate: 1.08, gain: 0.22, lp: 10000, gear: 0 },
};

// Local-only cosmetic footstep emphasis and fast-stair rhythm (src/step_local.js).
export const STEP_LOCAL = {
  stairRampLo: 5.0,        // Hz above which stair contacts begin alternating emphasis
  stairFastHz: 6.0,        // Hz at which alternating stair emphasis reaches full strength
  stairStrongGain: 1.05,   // gain multiplier on strong stair contacts
  stairWeakGain: 0.22,     // gain multiplier on attenuated intermediate stair contacts (~-13 dB)
  stairProminentGain: 0.6, // threshold classifying a contact as prominent for shoulder pulse & metrics
  plantAccelOpp: 14,       // m/s^2 opposing deceleration needed for a reversal plant accent
  plantSpeedLoss: 1.4,     // m/s lost along prior ground velocity before triggering plant
  plantMinSpeed: 2.0,      // m/s minimum prior speed to qualify for a plant accent
  plantCooldown: 0.28,     // s minimum interval between reversal plant accents
  plantContactGap: 0.08,   // s minimum gap since last normal foot contact
  stopMinSpeed: 0.9,       // m/s prior ground speed above which a stop scuff is prominent
  firstRest: 0.3,          // s standing/idle before pendingFirst arms for the next contact
};

// Fall speed (m/s) at which a landing keeps STEP_ACTIONS.land.gain. Harder and
// softer landings scale inside [min, max].
export const STEP_LAND = { ref: 6, min: 0.75, max: 1.35 };

// When a hint may rename a walk: back / strafe need this much speed (m/s) along
// that axis; strafe wins when lateral exceeds forward by `strafe`. turnRate is
// yaw rad/s while standing; turnGap is the quietest repeat of that scuff (s).
export const STEP_GAIT = { back: 0.35, strafe: 1.15, turnRate: 2.4, turnGap: 0.45 };

// Weather painted onto the dry buffer (src/step_colour.js). matchMs is the
// window scaled back to the dry RMS. tailDb is the crunch noise after that
// window, relative to the peak. tailHold is a low thump, as a fraction of the
// peak, that keeps deep snow decaying past the dry step.
export const STEP_WEATHER = {
  follow: 1.5,
  matchMs: 100,
  snowCut: { ring: 650, hard: 1100, soft: 1700 },
  snowMuf: { ring: 1, hard: 0.75, soft: 0.42, thin: 0.2 },
  thump: 0.18, squeak: 0.07,
  tailDb: -14, tailDeep: 0, tailHold: 0.22,
  slap: 0.2, splash: 0.22, puddle: 0.28, splashHz: 1800,
  squelch: 0.22, squelchSlap: 0.06, squelchSplash: 0.05,
  bright: 0.16, gritWet: 0.12, gritHz: 2800,
  dampSplash: 0.4,
  stair: 0.1, stairSnow: 0.45,
};

// Rare extras on top of a step, kept well under the contact (src/audio_events.js).
// cloth is a soft rustle; tick is the sling only while sprinting.
export const STEP_EXTRA = { cloth: 0.035, clothChance: 0.18, tick: 0.025, tickChance: 0.28 };

// The player's own feet: left / right foot pan (they are below and either side of the ears), a fixed
// per-foot level and pitch offset (no gait is symmetric), and random spread per step (dB, ratio).
export const STEP_FOOTING = { pan: 0.12, footDb: 1.1, footRate: 0.026, spreadDb: 2, spreadRate: 0.05, footOffset: 0.09 };

// Stride (src/step_cadence.js): cadence (steps/s) = c0 + c1 * speed (m/s), fitted to a crouch-walk at
// 2.5 m/s -> 1.8 steps/s and a sprint at 7.6 m/s -> 3.0 steps/s; stride = speed / cadence, kept inside
// [min, max] m. Below `still` m/s the player stands. The view bob dips once per step, `bobLag` of a step
// after the foot strikes. `first`: share of a stride already walked when moving off from rest (the first
// step comes quickly, as it does in life) after `rest` s below walking speed. landReset: landing speed (m/s)
// from which a landing counts as both feet down (the stride starts over: no step right after it).
export const STRIDE = { side: 0.93, back: 0.87, bot: 2.2, c0: 1.21, c1: 0.235, min: 0.5, max: 2.7, still: 0.6, bobLag: 0.04, first: 0.6, rest: 0.3, landReset: 2 };
