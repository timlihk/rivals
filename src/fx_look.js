// Look tuning for the combat effects (impact dust, sparks, chips and explosions), kept out of the
// gameplay balance tables in config_gunfeel.js. Every multiplier here is applied on the high/ultra
// tiers only: a tablet keeps the recipe counts and sizes of src/config_gunfeel.js (the design notes
// §5), so the extra fill and geometry cost is spent only where it shows.
export const FX_LOOK_TIERS = Object.freeze(['high', 'ultra']);

export const isLookHigh = (q) => q === 'high' || q === 'ultra';

// dust: particle-count multiplier, size multiplier, life multiplier, alpha multiplier, extra plume
// puffs spawned along the surface normal; chips: count and size multipliers; sparks: count, speed
// and length multipliers; jet: count and speed multipliers; flash: size multiplier (keeps the
// tone: tint of the dust colour, so stone dust in shade does not turn blue under a blue sky;
// impact flash from clipping to a white bulb); smoke: optional neutral puff colour for dark surfaces.
export const IMPACT_LOOK = Object.freeze({
  concrete: { tone: [1.14, 1.0, 0.82], dust: 1.8, size: 1.8, life: 1.6, alpha: 1.15, extra: 4, chips: 1.5, chipSize: 1.35 },
  plaster: { tone: [1.10, 1.0, 0.86], dust: 1.8, size: 1.8, life: 1.6, alpha: 1.2, extra: 4, chips: 1.4, chipSize: 1.3 },
  brick: { dust: 1.7, size: 1.7, life: 1.5, alpha: 1.15, extra: 4, chips: 1.4, chipSize: 1.3 },
  wood: { dust: 1.5, size: 1.5, life: 1.3, alpha: 1.05, extra: 3, chips: 1.5, chipSize: 1.35 },
  dirt: { dust: 1.4, size: 1.4, life: 1.3, alpha: 1, extra: 4, chips: 1.35, chipSize: 1.25 },
  grass: { dust: 1.4, size: 1.25, life: 1.2, alpha: 1, extra: 2, chips: 1.3, chipSize: 1.25 },
  metal: { dust: 1.2, size: 1.15, alpha: 0.8, extra: 0, sparks: 1.55, sparkSpeed: 1.25, sparkLen: 1.6, flash: 0.6, jet: 1.4 },
  glass: { dust: 1.3, size: 1.2, alpha: 0.9, extra: 0, glints: 1.6, glintLen: 1.6, chips: 1.35, chipSize: 1.2 },
  rubber: { dust: 1.5, size: 1.3, life: 1.15, alpha: 1.05, extra: 1, chips: 1.3, chipSize: 1.2, smoke: [0.52, 0.51, 0.49] },
  flesh: { dust: 1.4, size: 1.25, life: 1.1, alpha: 0.95, extra: 1 },
  water: { dust: 1.3, size: 1.2, alpha: 0.95, extra: 0, spray: 1.35 },
});

// Another shooter's muzzle flash (src/fx_shot.js): a small, short, bright flicker at the muzzle that must never hide
// the man behind it. gain: x the first-person colour for the gas inside `full` m, gainFar beyond `far` m; core: x for
// the hot centre, coreSize: its size against the flash. Inside `full` m the flash is drawn at its real size; from
// there to `far` m it shrinks to starFar (m: base + share of the real size, so a shotgun still out-flashes a rifle).
// The core is at least farSize m per m of distance (about 5 px at 720p, 4 on a tablet) and never more than coreMax m: it used to be
// 0.017 m per m with no cap and six times the colour, a white ball half a metre across at 30 m and 1.4 m at 80 m.
// near: m inside which the eye is on the gun (a drone's camera): the plain flash at nearScale of its size and
// nearGain of its colour, for one frame.
export const FLASH_SEEN = Object.freeze({ gain: 1.9, gainFar: 1.5, core: 3.2, coreSize: 0.55, coreMax: 0.26, farSize: 0.009, full: 4, far: 12, starFar: [0.13, 0.22], near: 1.5, nearScale: 0.3, nearGain: 0.8 });

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// size: the flash's real size (m); dist: m from the eye. scale: x for the star and its jets; core: size of the hot
// centre (m); gain: x for the gas colour.
export function flashSeen(size, dist, L = FLASH_SEEN) {
  const s = size > 0 ? size : 0, d = Number.isFinite(dist) && dist > 0 ? dist : 0, t = ease(L.full, L.far, d);
  const far = s > 0 ? Math.min(1, (L.starFar[0] + L.starFar[1] * s) / s) : 1, scale = 1 + (far - 1) * t;
  return { scale, core: Math.min(L.coreMax, Math.max(s * scale * L.coreSize, d * L.farSize)), gain: L.gain + (L.gainFar - L.gain) * t };
}

// The scope glint of a rifle aimed at the viewer (src/scope_glint.js): a sparkle at the objective lens with a thin
// lens streak. size m close by, + grow m per m of distance up to max m (it was 0.55 m + 2.5% of the distance with a
// streak 3.2 times that: a ball and a bar over the sniper's head and chest). streak: x the size, long and high.
export const GLINT_SEEN = Object.freeze({ size: 0.12, grow: 0.0045, max: 0.34, streak: [2.4, 0.16], glow: [2.6, 2.5, 2.25], bar: [1.3, 1.45, 1.8] });

// k: 0..1 how squarely the scope faces the viewer
export function glintSeen(dist, k, L = GLINT_SEEN) {
  const d = Number.isFinite(dist) && dist > 0 ? dist : 0, size = Math.min(L.max, L.size + d * L.grow) * k;
  return { size, streak: [size * L.streak[0], size * L.streak[1]] };
}

// A drone's downwash and its wreck (src/fx_drone.js). wash: dust blown out under a hover within `reach` m of the
// ground (puffs a second by tier); wreck: the shot-down airframe's fall (carry: share of its speed kept; spin rad/s;
// rate: smoke puffs a second; lie / smoulder: s it stays on the ground and smokes).
export const DRONE_FX = Object.freeze({
  wash: { reach: 2.4, rate: { low: 0, tablet: 8, medium: 12, high: 22, ultra: 26 }, ring: [0.15, 0.35], speed: 2.6, drag: 1.6, life: [0.7, 0.6], size: [0.25, 1.3], alpha: 0.6, lift: 0.18, tone: [0.70, 0.65, 0.57] },
  wreck: { pool: 2, match: 4, carry: 0.6, gravity: 9.81, drag: 0.5, spin: 7, rate: { low: 10, tablet: 16, medium: 22, high: 34, ultra: 40 }, life: [1.3, 0.9], size: [0.10, 0.75],
    alpha: 0.55, smoke: [0.11, 0.105, 0.10], sparks: 0.25, rest: 0.07, maxFall: 8, lean: 0.5, bits: 6, puffs: 5, lie: 6, smoulder: 3.5 },
});

// The thread of gas behind a 40 mm round (src/grenades.js): it thins out over `fade` s of flight.
export const NADE_TRAIL = Object.freeze({ life: 0.55, size: [0.04, 0.24], alpha: 0.3, tone: [0.72, 0.72, 0.71], fade: 0.7, glow: 0.45 }); // glow: x the old marker light on the round

// Sparks: speeds follow a skewed spread (many slow, a few fast), so a hit throws a ragged burst instead of an
// even star; each spark lives as long as its own draw. Holes: size multiplier on DECALS.size, all tiers.
export const SPARK_LOOK = Object.freeze({
  speed: [0.18, 1.75], skew: 2.4,  // x the recipe speed: slowest, extra of the fastest, exponent
  life: [0.45, 1.5], lifeSkew: 1.6, // x the recipe life
  cone: 0.8,                       // exponent of the ricochet cone: above 0.5 gathers sparks along the glance
  size: [0.5, 1.1],
});
export const HOLE_LOOK = Object.freeze({ concrete: 2.6, plaster: 2.5, brick: 2.6, metal: 2.2, wood: 2.1, dirt: 2.4, grass: 2.1, glass: 1.1, rubber: 1.6 }); // about 1.5 to 1.8 x the sizes of release 25u (they did not read at fighting distance); glass is the glass job's

// Pieces thrown by a blast (src/fx_blast.js, src/fx_heavy.js): irregular chips in the colour of what was hit, never
// boxes and never pure white. mix: most of the surface's dust colour blended into its chip colour; shade: darkest and
// extra of the brightest piece; max / min: sRGB limits of any channel; flat: thickness against the size (least, extra).
export const DEBRIS_LOOK = Object.freeze({ mix: 0.65, shade: [0.72, 0.4], max: 0.74, min: 0.05, flat: [0.34, 0.5] });

// chip, dust: sRGB triples of the struck material (IMPACT recipes); a, b: two random numbers 0..1. Writes into out.
export function debrisTint(chip, dust, a, b, out = [0, 0, 0], L = DEBRIS_LOOK) {
  const t = L.mix * a, k = L.shade[0] + L.shade[1] * b;
  let top = 0;
  for (let i = 0; i < 3; i++) { out[i] = Math.max(L.min, (chip[i] + (dust[i] - chip[i]) * t) * k); if (out[i] > top) top = out[i]; }
  if (top > L.max) for (let i = 0; i < 3; i++) out[i] *= L.max / top; // dim the whole piece: it keeps its hue
  return out;
}

// Explosion (src/fx_blast.js): high-tier fireball/smoke scale and counts (the tablet keeps FRAG_BLAST.tiers.tablet).
export const BLAST_LOOK = Object.freeze({
  fireSize: 1.24, smokeSize: 1.32, ringSize: 1.25, dustAlpha: 0.74, flash: 1, extraSmoke: 0.40,
});

// Flipbook fireballs and shock front (src/fx_fireball.js), all explosions.
export const FIREBALL = Object.freeze({
  pool: 88, order: 2.5,       // drawn over the smoke and dust batch (2), under tracers (3); the flame-thrower stream lives here too
  playPower: 0.62,            // flipbook position = share of life ^ this: fast flame, slow smoke
  smokeFrame: 13, flamePower: 0.8, smokePower: 0.75, // timed books: the first frame with no flame left, and the easing of each part
  fadeFrom: 0.62, drag: 2.6,
  smokeGain: 3.2, smokeTint: 0.05, // the photographed soot is near black: lift it, and mix in some of the dust colour
  softShare: 0.16, softMax: 1.2,   // fade band against walls and ground: share of the size, and m at most
  floorShare: 0.17,           // the foot of a fireball dissolves over this share of its size
  reducedStart: 4, reducedHeat: 0.35, // reduced-motion setting: skips the white frames and dims the flame
});

// Flame-thrower stream (src/flame.js): gobs of the photographed fire flying down the stream, each playing from
// bright flame to soot as it slows, instead of a glow of additive sprites. gobs per tick by tier.
export const FLAME_STREAM = Object.freeze({
  gobs: { low: 1, tablet: 2, medium: 2, high: 3, ultra: 3 }, wide: { low: 1.4, tablet: 1.15 },
  drag: 1.1, linger: 0.16, life: [0.22, 1.0], burn: 0.82,   // air drag (1/s); s past the reach; life limits; share of the life in flame
  size0: 0.6, size0Jet: 0.3, endJet: 0.72, size1: [0.7, 0.26, 3.4],                       // card size (the fire fills about half of it), m: at the nozzle; at the end: base + per m of reach, capped
  start: 3, cut: 7, end: 11, heat: 4.2, rise: 0.9, tone: [5.0, 1.8, 0.4], // frames: bright fire to `cut` while it burns, thinning to `end`; tone: what the photograph's soot round the fire is lit with (a dull orange glow: it drew as black rims)
  jetShare: 0.28, jetSize: 0.3,                              // the thin burning jet at the nozzle: share of the stream, largest sprite (m)
  splash: { size: [0.7, 1.9], life: 0.42, start: 4 },        // fire spreading on the wall the stream meets
  smoke: { life: [1.5, 0.9], size: [0.5, 2.0], alpha: 0.55, hold: 0.25, color: [0.11, 0.105, 0.10] },
});

// The stream itself (src/fx_jet.js): a ribbon through the fuel in flight. width m at the nozzle and at the end of
// the life, widen: exponent of the growth; drag 1/s and gravity m/s2 on the fuel; life s until it has burnt up;
// rag: how far noise eats into the edge, at the nozzle and at the end; cover: how much it hides what is behind.
export const FLAME_JET = Object.freeze({
  pool: 4, nodes: 20, order: 2.6, life: 1.0, drag: 1.1, gravity: 2.6, rain: 4, splash: 0.9,
  width: [0.07, 1.7], widen: 1.0, fadeFrom: 0.6, rag: [0.08, 0.75], lick: 0.5, grain: 1.7, scroll: 6.0, heat: 2.3, cover: 0.6,
  join: 0.2, near: 1.6,        // s without fuel before a stream is let go; m the nozzle may move between ticks
  gobFrom: 0.22, gobMax: 2.2,  // the photographed fire starts this share of the way down the stream (m at most)
  gob: { start: 2, cut: 6, end: 9, heat: 1.7, alpha: 0.68 }, // its frames: flame only, the soot is left to the smoke at the far end; a little clear so the gobs melt into the stream
});

// Fuel burning where the stream landed (src/fx_burn.js). pool: patches by tier; rate: flame cards a second per patch.
export const GROUND_FIRE = Object.freeze({
  pool: { low: 3, tablet: 5, medium: 6, high: 10, ultra: 12 }, rate: { low: 4, tablet: 6, medium: 7, high: 10, ultra: 12 },
  merge: 0.8, radius: 0.6, catch: 0.25, buoyancy: -0.05, burn: 4.2, perHit: 0.9, dieDown: 1.4, smoulder: 5.5, scorch: 2.2,
  size: [1.0, 0.7], life: [0.42, 0.26], rise: 1.5, frames: [3, 8, 11], heat: 2.1, tone: [4.0, 1.5, 0.35],
  dark: [0.10, 0.095, 0.09], darkRate: 5, darkAlpha: 0.7, pale: [0.74, 0.73, 0.71], paleRate: 4.5, paleAlpha: 0.42,
  smokeLife: [2.2, 1.4], smokeSize: [0.35, 1.7],
  // the flames themselves (src/fx_burn_flames.js): quads a patch, their size (m), how far apart, shader grain;
  // many small soft licks, drawn mostly as light (cover: how much they hide what is behind), clear at the tips; on a
  // wall (wall: licks, m up the wall, m along it, m off it) they lie in the wall's plane and climb, with no pool
  flames: { per: 5, width: 0.85, height: 0.8, spread: 0.7, grain: [2.0, 2.4], climb: 2.3, tongues: 1.7, flicker: 1.9, heat: 1.9, cover: 0.5, order: 2.5,
    wall: { per: 6, height: 1.15, spread: 0.8, off: 0.05, soot: [2.4, 0.3] }, // soot: m across, m above where the fuel struck
    base: { size: 3.0, heat: 1.7, glow: 0.7, cover: 0.85, lift: 0.03 } } // the pool under the tongues: m across (pool about 0.45 of it, the glow the rest), brightness, glow, opacity, m above the ground,
});

// Rocket motor trail (src/projectiles.js): puffs are laid by distance flown so they join into one cord of smoke.
export const ROCKET_TRAIL = Object.freeze({
  gap: { low: 1.0, tablet: 0.75, medium: 0.6, high: 0.42, ultra: 0.36 }, // m between puffs
  life: [2.6, 1.6], size0: 1.7, size1: [1.3, 0.9],           // size0: x the gap, so neighbours overlap; size1 m
  alpha: 0.95, hold: 0.22, drag: 1.6, kick: 2.2, spread: 0.5, rise: 0.25, color: [0.92, 0.91, 0.89],
  glow: { life: 0.10, size: [0.5, 0.14], color: [5, 2.6, 0.8] },
});

// Frag grenade explosion recipe (src/fx_blast.js): all counts, sizes, lifetimes, velocities and colours.
export const FRAG_BLAST = Object.freeze({
  radius: 3.7, scorch: 5.6, surfaceReach: 0.15,
  tiers: {
    low:    { balls: 1, fire: 2, smoke: 5,  column: 4,  ring: 7,  jets: 5,  chips: 12, embers: 8,  haze: 1 },
    tablet: { balls: 2, fire: 2, smoke: 8,  column: 6,  ring: 9,  jets: 8,  chips: 20, embers: 12, haze: 2 },
    medium: { balls: 3, fire: 2, smoke: 11, column: 8,  ring: 13, jets: 11, chips: 28, embers: 16, haze: 3 },
    high:   { balls: 4, fire: 3, smoke: 14, column: 10, ring: 18, jets: 16, chips: 44, embers: 26, haze: 4 },
    ultra:  { balls: 5, fire: 3, smoke: 16, column: 12, ring: 20, jets: 20, chips: 52, embers: 32, haze: 5 },
  },
  core: [4.4, 2.6, 1.18], fire: [2.8, 0.9, 0.20], halo: [2.4, 1.05, 0.32], ember: [4.2, 1.8, 0.50],
  soot: [0.13, 0.125, 0.12], ash: [0.34, 0.32, 0.29], hotAsh: [0.82, 0.45, 0.20],
  // flame: s until the last flame of a fireball has turned to soot (a real charge burns out in a few frames of
  // film; the black smoke it leaves is what lasts). swell: final size of the soot against the fireball.
  ball: { size: [4.6, 0.9], sideSize: 0.62, life: [2.5, 0.9], flame: 0.20, swell: 1.4, lift: 0.75, spread: 0.65, rise: [1.0, 1.4], out: 2.4, delay: 0.035, heat: 5.5, alpha: 1 },
  skirt: { size: [1.0, 13.0], life: 0.42, alpha: 0.62 }, shell: { size: [1.4, 11.0], life: 0.12, alpha: 0.13 },
  jetSpeed: [7, 9], jetUp: [3.5, 7.5], jetLife: [0.45, 0.45], jetSize: [0.16, 0.34], jetStretch: 0.075, jetAlpha: 0.85, jetDrag: 2.2, jetGrav: 9.8, jetTone: 0.42,
  coreLife: 0.09, coreSize: [1.3, 3.6], coreAlpha: 0.9,
  haloLife: 0.20, haloSize: [2.4, 6.4], haloAlpha: 0.42,
  fireSpeed: [1.8, 4.6], fireUp: [1.8, 5.2], fireLife: [0.26, 0.28], fireSize: [0.42, 1.65, 1.4], fireAlpha: 0.76, fireDrag: 3.3, fireGrav: -0.25,
  smokeSpeed: [0.55, 2.2], smokeUp: [1.2, 3.4], smokeLife: [4.4, 2.8], smokeLateLife: [6.5, 3.0],
  smokeSize0: [0.68, 0.48], smokeSize1: [3.0, 2.1], smokeAlpha: 0.94, smokeLateAlpha: 0.88, smokeDrag: 1.42, smokeGrav: -0.62,
  colSpeed: [0.30, 1.15], colUp: [3.0, 4.5], colLife: [3.0, 2.2], colSize0: [0.62, 0.42], colSize1: [2.5, 1.8],
  colAlpha: 0.92, colDrag: 1.32, colGrav: -0.24, colWarm: 0.58, colWarmDur: 0.16,
  ringSpeed: [5.2, 4.6], ringUp: [0.30, 0.65], ringLife: [1.5, 1.4], ringSize0: 0.52, ringSize1: [1.75, 1.55],
  ringAlpha: 0.72, ringDrag: 1.95, ringGrav: -0.08,
  chipSpeed: [2.4, 8.6], chipUp: [2.4, 7.6], chipSize: [0.026, 0.06], chipSizeHigh: [0.028, 0.075], chipLife: [2.1, 1.5],
  emberSpeed: [2.0, 9.5], emberUp: [2.0, 10.5], emberLife: [0.45, 0.95], emberSize: [0.022, 0.026, 0.010], emberStretch: 0.020, emberAlpha: 0.90, emberDrag: 1.5, emberGrav: 9.0,
  dustMul: 0.82, warmInner: 0.92, warmOuter: 0.46, warmInnerDur: 0.17, warmOuterDur: 0.15,
  innerLife: [0.30, 0.18],    // flame-lit ash at the heart of the burst
  smokeHold: 0.30, colHold: 0.2, // share of a puff's life at full density before it thins
  // what hangs over the spot afterwards: a few wide, thin veils of dust and smoke drifting with the wind
  hazeLife: [8.0, 4.0], hazeSize: [2.6, 5.0, 2.2], hazeAlpha: 0.20, hazeSpread: 1.8, hazeFadeIn: 1.1, hazeHold: 0.35,
});

// Heavy rocket / homing blast recipe (src/fx_heavy.js): tiered counts, rising dust column, clearer billowing smoke, heavier debris scatter.
export const ROCKET_BLAST = Object.freeze({
  scorch: 8.6,                // m across: soot reaches well past the crater of src/damage.js
  surfaceReach: 0.35,
  tiers: {
    low:    { core: 2, balls: 2, jets: 6, fire: 2,  lit: 4,  smoke: 10, column: 6,  ring: 8,  embers: 6,  debris: 14, sparks: 12, haze: 2 },
    tablet: { core: 3, balls: 3, jets: 10, fire: 3,  lit: 6,  smoke: 14, column: 8,  ring: 11, embers: 9,  debris: 24, sparks: 20, haze: 3 },
    medium: { core: 3, balls: 4, jets: 14, fire: 3, lit: 7,  smoke: 18, column: 10, ring: 14, embers: 11, debris: 34, sparks: 26, haze: 4 },
    high:   { core: 4, balls: 6, jets: 20, fire: 4, lit: 9,  smoke: 24, column: 14, ring: 18, embers: 14, debris: 50, sparks: 38, haze: 6 },
    ultra:  { core: 4, balls: 7, jets: 26, fire: 5, lit: 11, smoke: 28, column: 16, ring: 20, embers: 16, debris: 58, sparks: 46, haze: 7 },
  },
  ball: { size: [8.0, 1.6], sideSize: 0.66, life: [3.4, 1.1], flame: 0.36, swell: 1.45, lift: 1.5, spread: 1.4, rise: [1.4, 2.0], out: 4.2, delay: 0.05, heat: 6.5, alpha: 1 },
  skirt: { size: [2.0, 22.0], life: 0.55, alpha: 0.70 }, shell: { size: [2.4, 18.0], life: 0.15, alpha: 0.16 },
  jetSpeed: [10, 12], jetUp: [5, 11], jetLife: [0.6, 0.6], jetSize: [0.24, 0.55], jetStretch: 0.075, jetAlpha: 0.88, jetDrag: 2.0, jetGrav: 9.8, jetTone: 0.42,
  core: [6.0, 4.2, 2.2], fire: [5.0, 2.2, 0.55], lit: [1.15, 0.58, 0.26],
  smoke: [0.18, 0.17, 0.16], ash: [0.38, 0.35, 0.31], dust: [0.58, 0.54, 0.49],
  ember: [5.0, 2.4, 0.60], debris: [0.28, 0.27, 0.25], blast: [0.70, 0.70, 0.68],
  fireSpeed: 12.0, fireUp: 8.5, fireNorm: 4.0, fireLife: [0.35, 0.32], fireSize: [1.1, 4.5], fireDrag: 4.2,
  litSpeed: 5.0, litUp: [2.2, 4.4], litNorm: 1.5, litLife: [0.42, 0.26], litSize: [1.4, 4.8], litAlpha: 0.88, litDrag: 2.1,
  smokeSpeed: 4.8, smokeUp: [1.8, 4.6], smokeNorm: 1.0, smokeLife: [5.4, 3.8], smokeSize: [1.3, 6.4, 3.2], smokeAlpha: 0.88, smokeDrag: 1.35, smokeGrav: -0.78,
  colSpeed: [0.5, 2.0], colUp: [4.0, 5.8], colLife: [2.8, 2.2], colSize: [0.9, 0.55, 3.8, 2.4], colAlpha: 0.84, colDrag: 1.25, colGrav: -0.32,
  ringSpeed: [9.5, 3.5], ringUp: [0.45, 0.85], ringLife: [1.35, 0.85], ringSize: [0.95, 3.8], ringAlpha: 0.66, ringDrag: 2.8, ringGrav: -0.10,
  emberSpeed: 16.0, emberUp: [5.5, 9.5], emberNorm: 3.0, emberLife: [0.6, 1.1], emberSize: [0.045, 0.014], emberStretch: 0.022, emberGrav: 9.0,
  debrisSpeed: 18.0, debrisUp: [3.5, 11.5], debrisNorm: 4.8, debrisSize: [0.03, 0.09], debrisLife: [2.6, 2.0],
  warmLit: 0.95, warmSmoke: 0.45, warmDur: 0.28, dustMul: 0.86,
  smokeHold: 0.32, colHold: 0.2,
  hazeLife: [10.0, 5.0], hazeSize: [4.0, 8.0, 3.5], hazeAlpha: 0.24, hazeSpread: 3.2, hazeFadeIn: 1.4, hazeHold: 0.35,
});
