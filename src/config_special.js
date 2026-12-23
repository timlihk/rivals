// Round-2 special weapons and their tuning, merged into WEAPONS / re-exported by config.js (kept apart so
// config.js stays readable). Distances in m, times in s, angles in deg, damage in hp.
// arc (tesla, src/arc_beam.js): range, cone half-angle the arc snaps to a target inside, segments + jitter of
//   the drawn bolt; dmg per tick, no falloff, walls block it.
// chill (freeze ray orbs, src/chill_math.js): see CHILL. sticky (remote charges, src/stickies.js): see STICKY.
// bounces / bounceMul (ricochet disc): wall bounces before it breaks and damage kept per bounce; it can hit
//   its own shooter after the first bounce. homing (rocket pod, src/homing_math.js): turn rad/s, guideDelay
//   before it starts steering, life; lock: see LOCK.

import { SPECIALS_CATS } from './config_specials.js';

const RECOIL_LIGHT = { up: 0.3, upEnd: 0.2, ease: 6, side: 0.15, sidePeriod: 8, sideBias: 0, jitter: 0.05, recover: 0.6, rate: 6, reset: 0.4 };
const RECOIL_LAUNCH = { up: 2.4, upEnd: 2.4, ease: 1, side: 0.5, sidePeriod: 2, sideBias: 0, jitter: 0.3, recover: 0.6, rate: 4.5, reset: 0.8 };
const NO_FALLOFF = { falloffStart: 999, falloffEnd: 999, falloffMin: 1 };

export const SPECIAL_NOISE = { arc: 26, frost: 14, charge: 8, disc: 18, pod: 40 };

export const SPECIAL_WEAPONS = {
  tesla: {
    id: 'tesla', name: 'ARC CASTER', short: 'ARC', cls: 'LIGHTNING GUN', cat: 'special', slot: 0, auto: true,
    dmg: 6, head: 1, limb: 1, pellets: 1, moveMul: 0.95,
    interval: 0.1, mag: 60, reserve: 120, reload: 2.8,
    spreadHip: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0,
    kick: 0.003, sway: 0.05, ...NO_FALLOFF,
    arc: { range: 20, cone: 6, segments: 12, jitter: 0.6 }, noise: SPECIAL_NOISE.arc,
    desc: 'Lightning that snaps to them inside 20 m. Steady, never falls off.',
    stats: { dmg: 0.5, rate: 1.0, range: 0.35 },
  },
  freeze: {
    id: 'freeze', name: 'FROSTBITE RAY', short: 'FROST', cls: 'FREEZE RAY', cat: 'special', slot: 0, auto: true,
    dmg: 15, head: 1, limb: 1, pellets: 1, moveMul: 0.95,
    interval: 0.3, mag: 12, reserve: 36, reload: 2.2,
    spreadHip: 0.8, spreadAds: 0.2, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0.6,
    recoil: RECOIL_LIGHT, kick: 0.008, sway: 0.06, ...NO_FALLOFF,
    projectile: 'frost', speed: 26, gravity: 0, hitRadius: 0.3, life: 2.5, noise: SPECIAL_NOISE.frost,
    desc: 'Icy orbs. Low damage, but each hit slows them for a moment.',
    stats: { dmg: 0.25, rate: 0.6, range: 0.5 },
  },
  sticky: {
    id: 'sticky', name: 'LIMPET CHARGES', short: 'LIMPET', cls: 'REMOTE CHARGES', cat: 'special', slot: 0, auto: false,
    dmg: 110, head: 1, limb: 1, pellets: 1, moveMul: 0.95,
    interval: 0.5, mag: 3, reserve: 6, reload: 1.6,
    spreadHip: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0,
    kick: 0.02, sway: 0.05, ...NO_FALLOFF,
    projectile: 'charge', speed: 15, gravity: 14, radius: 4, selfMul: 0.5, noise: SPECIAL_NOISE.charge, noAds: true,
    desc: 'Throw up to 3 sticky charges. Right click sets them all off.',
    stats: { dmg: 0.95, rate: 0.3, range: 0.3 },
  },
  disc: {
    id: 'disc', name: 'RICOCHET DISC', short: 'DISC', cls: 'DISC LAUNCHER', cat: 'special', slot: 0, auto: false,
    dmg: 60, head: 1.3, limb: 0.8, pellets: 1, moveMul: 0.95,
    interval: 0.55, mag: 5, reserve: 15, reload: 2.4,
    spreadHip: 0.6, spreadAds: 0.1, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0.6,
    recoil: RECOIL_LIGHT, kick: 0.025, sway: 0.08, ...NO_FALLOFF,
    projectile: 'disc', speed: 30, gravity: 0, hitRadius: 0.28, bounces: 3, bounceMul: 0.85, life: 3, noise: SPECIAL_NOISE.disc,
    desc: 'Glowing discs that bank off walls 3 times. Watch the rebound.',
    stats: { dmg: 0.65, rate: 0.35, range: 0.55 },
  },
  homing: {
    id: 'homing', name: 'HORNET POD', short: 'HORNET', cls: 'HOMING ROCKETS', cat: 'heavy', slot: 0, auto: false,
    dmg: 80, head: 1, limb: 1, pellets: 1, moveMul: 0.88,
    interval: 0.72, mag: 4, reserve: 8, reload: 3.4,
    spreadHip: 1.0, spreadAds: 0.2, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 1.0,
    recoil: RECOIL_LAUNCH, kick: 0.05, sway: 0.12, ...NO_FALLOFF,
    projectile: 'homing', speed: 20, gravity: 0, radius: 3.5, selfMul: 0.5, turn: 1.5, guideDelay: 0.25, life: 6,
    noise: SPECIAL_NOISE.pod,
    desc: 'Aim to lock on, then a slow rocket chases them. Break line of sight.',
    stats: { dmg: 0.8, rate: 0.25, range: 0.8 },
  },
};

// Freeze ray chill on its victim (player or bot). Each hit adds perHit up to cap; after hold s with no new
// hit it thaws at decay per s. Movement speed x (1 - chill), turn speed x (1 - chill * turnShare).
// At the cap the victim keeps 45% of their speed: never a full freeze. From the cap it is gone in ~2.4 s.
export const CHILL = { perHit: 0.2, cap: 0.55, hold: 0.5, decay: 0.3, turnShare: 0.7 };

// Homing pod lock-on: hold aim within cone of the target (clear line, within range) for time s to lock;
// the progress drains at decay per s while off target. A locked rocket loses its target past loseAngle.
export const LOCK = { time: 1.0, cone: 5, range: 70, decay: 1.5, loseAngle: 100, beepSlow: 0.35, beepFast: 0.08 };

// Remote charges: at most maxOut in the world per thrower, armed after arm s, beep / blink every beep s,
// a detonation sets them off chain s apart. stuckMax: charges left from a dead thrower are cleared.
export const STICKY = { maxOut: 3, arm: 0.6, beep: 0.8, chain: 0.07, hitRadius: 0.12 };

// Look of the round-2 effects.
export const SPECIAL_FX = {
  arcWidth: 0.035,       // m, core width of the drawn lightning
  arcFlicker: 0.05,      // s between re-drawn arc shapes
  arcLight: 30,          // flicker light intensity at the arc's end
  frostScreen: 0.85,     // max opacity of the victim's frost screen edge
  frostTint: 0.8,        // strength of the icy tint on a chilled opponent
  discTrail: 0.02,       // s between disc trail sparks
  lockBox: 46,           // px, lock reticle size at full lock
  orbTrail: 0.03,        // s between frost orb trail puffs
  nadeGlow: 0.45,        // m, glow sprite on a 40 mm round in flight
};

// AI use of the round-2 weapons.
export const AI_SPECIAL = {
  teslaKeep: 0.9,        // fires the arc only inside this share of its range
  chargeMin: 7, chargeMax: 16, // m: it throws a charge only when the player is in this band
  chargeTrigger: 3.0,    // m: sets its charges off when the player is this close to one...
  chargeSelf: 2,         // ... and it is at least radius + this away from all of them
  discClear: 1.5,        // m: needs a clear line to within this of the player (no bank shots)
  lockMul: 1.4,          // the AI needs this x LOCK.time to lock on (and the player hears it)
};

// Menu groups of the primaries (loadout grid).
export const WEAPON_CATS = [['rifle', 'Rifles'], ['service', 'Service weapons'], ['heavy', 'Heavy'], ['special', 'Special'], ...SPECIALS_CATS];
