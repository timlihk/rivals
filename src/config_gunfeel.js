// Gun feel tunables: first-person recoil springs, muzzle flash, spent cases, muzzle smoke, tracers and
// bullet impacts per surface material (src/recoil_feel.js, src/viewmodel_fx.js, src/fx_*.js, src/impact_*.js).
// Angles in degrees, distances in metres, times in seconds. Nothing here moves a bullet: the aim itself is
// moved only by the spray pattern in WEAPONS[id].recoil (src/recoil.js); the springs below are visual.

// Spring channels: k = stiffness (1/s^2), z = damping ratio (< 1 overshoots once and settles).
// cam: visual-only camera punch per shot (pitch up, random yaw / roll either way).
// vm: view-model kick per shot: back (m setback toward the eye), rise (rad muzzle up), roll / side (rad, random sign).
// shake: added to the camera's short shake (player.shake units).
export const FEEL_CLASS = {
  magnum: { cam: { pitch: 0.9, yaw: 0.25, roll: 0.9, k: 900, z: 0.5 }, vm: { back: 0.05, rise: 0.2, roll: 0.06, side: 0.03, k: 520, z: 0.42 }, shake: 0.18 },
  rifle: { cam: { pitch: 0.16, yaw: 0.08, roll: 0.22, k: 1600, z: 0.6 }, vm: { back: 0.022, rise: 0.038, roll: 0.025, side: 0.012, k: 900, z: 0.5 }, shake: 0.08 },
  rotary: { cam: { pitch: 0.05, yaw: 0.06, roll: 0.1, k: 2000, z: 0.55 }, vm: { back: 0.006, rise: 0.008, roll: 0.012, side: 0.008, k: 1400, z: 0.45 }, shake: 0.05 },
  energyAuto: { cam: { pitch: 0.1, yaw: 0.05, roll: 0.12, k: 1800, z: 0.6 }, vm: { back: 0.012, rise: 0.022, roll: 0.015, side: 0.01, k: 1000, z: 0.55 }, shake: 0.05 },
  shotgun: { cam: { pitch: 1.7, yaw: 0.45, roll: 1.4, k: 520, z: 0.48 }, vm: { back: 0.075, rise: 0.17, roll: 0.07, side: 0.03, k: 300, z: 0.45 }, shake: 0.45 },
  sniper: { cam: { pitch: 1.9, yaw: 0.35, roll: 1.1, k: 420, z: 0.52 }, vm: { back: 0.085, rise: 0.15, roll: 0.05, side: 0.025, k: 260, z: 0.48 }, shake: 0.45 },
  rail: { cam: { pitch: 1.5, yaw: 0.2, roll: 0.6, k: 380, z: 0.55 }, vm: { back: 0.08, rise: 0.12, roll: 0.03, side: 0.02, k: 260, z: 0.5 }, shake: 0.4 },
  launcher: { cam: { pitch: 1.8, yaw: 0.4, roll: 1.2, k: 300, z: 0.55 }, vm: { back: 0.11, rise: 0.14, roll: 0.05, side: 0.03, k: 200, z: 0.5 }, shake: 0.5 },
  thump: { cam: { pitch: 1.1, yaw: 0.3, roll: 0.8, k: 450, z: 0.5 }, vm: { back: 0.06, rise: 0.12, roll: 0.05, side: 0.02, k: 300, z: 0.48 }, shake: 0.25 },
  energy: { cam: { pitch: 0.35, yaw: 0.12, roll: 0.3, k: 900, z: 0.6 }, vm: { back: 0.025, rise: 0.05, roll: 0.03, side: 0.015, k: 600, z: 0.55 }, shake: 0.1 },
  bow: { cam: { pitch: 0.3, yaw: 0.1, roll: 0.4, k: 700, z: 0.5 }, vm: { back: 0.02, rise: 0.04, roll: 0.05, side: 0.02, k: 500, z: 0.45 }, shake: 0.06 },
  soft: { cam: { pitch: 0.02, yaw: 0.03, roll: 0.05, k: 1600, z: 0.6 }, vm: { back: 0.003, rise: 0.004, roll: 0.006, side: 0.004, k: 900, z: 0.5 }, shake: 0 },
};
// aimed fire: share of the punch kept (braced on the sights) and the view-model spring that is never zero
export const FEEL_ADS = { cam: 0.75, vm: 0.6 };

// The hands' own, slower springs: knocks that are not a shot, so the gun has weight while it is worked.
// back m toward the eye, rise rad muzzle up, roll rad, drop m down. Names are the reload / action sounds, each
// raised together with its sound. Visual only (never the aim), scaled by the reduced-motion sway multiplier.
export const FEEL_HAND = { k: 300, z: 0.45, ads: 0.35 }; // ads: share kept on the sights
export const FEEL_NUDGE = {
  magOut: { back: 0, rise: -0.03, roll: 0.045, drop: 0.013 },    // the magazine is pulled down and free
  magIn: { back: 0.004, rise: 0.055, roll: -0.045, drop: -0.018 }, // and slapped home
  bolt: { back: 0.022, rise: 0.028, roll: -0.035, drop: 0.004 },
  shellIn: { back: 0.004, rise: 0.022, roll: 0.02, drop: -0.007 },
  pumpBack: { back: 0.016, rise: 0.02, roll: 0.012, drop: 0.004 },
  pumpHome: { back: -0.016, rise: -0.022, roll: -0.012, drop: 0 },
  boltOpen: { back: 0.014, rise: 0.012, roll: 0.03, drop: 0 },
  boltClose: { back: -0.014, rise: -0.012, roll: -0.03, drop: 0 },
  raised: { back: 0.003, rise: -0.018, roll: -0.012, drop: 0.006 },  // a drawn gun settles into the shoulder
};
// The player hit (strength 1 = `full` damage, at most `max`, x soft for a flame tick) or a round passing close (strength miss x closeness): the
// gun jerks, the head rolls away from the side it came from (deg, comfort settings apply like the shot punch). Repeats only top a flinch up: a stream of rounds never winds it up.
export const FEEL_FLINCH = { back: 0.02, rise: -0.05, roll: 0.09, drop: 0.022, head: 1.5, miss: 0.4, full: 40, max: 1.35, soft: 0.2 };
// low health: s between heartbeats, s of the second thump, decay 1/s, edge darkness at rest / added by a beat;
// calm: s after a hit before the heartbeat starts
export const HEART = { period: 0.85, second: 0.2, decay: 9, base: 0.5, beat: 0.32, calm: 1.2 };
// One shot's pellets are one hit to the player: pellets landing on the same target within join s add up in one
// number, one marker and one sound. light / heavy: damage at which the marker and sound are smallest / largest;
// blast: a pellet counts for this many of itself. beside: px from the hit to its number, which must not cover
// the target; steps: [x, y] px the next numbers take in turn, so a burst does not pile up.
export const HIT_FEEL = { join: 0.06, light: 12, heavy: 80, blast: 4, beside: [46, -14],
  steps: [[0, 0], [30, -20], [6, -40], [36, -60]], scale: [1, 1.35] };
// The player's own shots: extra low push and room tail over what a bystander hears.
export const OWN_SHOT = { sub: 1.3, tail: 1.15 };
// The magazine runs out audibly: over the last `rounds` shots of an automatic a light click rises in pitch.
export const LOW_MAG = { rounds: 5, hz: [2300, 3500], gain: [0.05, 0.13], minMag: 15 };

// How the aim comes home once the trigger is released (standard rules; the realistic preset keeps each weapon's
// own partial recover / rate). share of the climb returned, rate x the weapon's own. The climb while firing is
// the weapon's pattern, untouched. To go back to the old partial return: share 0.5, rate 1.
export const RECOIL_RETURN = { share: 1, rate: 2 };

// Muzzle flash styles. size m (front star), jets: side-jet length x size (0 none), jetN: 2 cross / 3+ prongs,
// side: horizontal brake jets (sniper), gap: cylinder-gap jets (revolver), frames: [min, max] frames shown,
// col: HDR colour, light: peak of the world flash light (0 = none), lightDist m, vmLight: peak on gun and hands,
// sparks: hot powder sparks per shot, smoke: muzzle smoke per shot (0..1), heat: smoke build-up per shot.
export const FLASH = {
  smg: { size: 0.086, jets: 1.25, jetN: 2, frames: [2, 2], col: [2.5, 1.8, 1.05], light: 24, lightDist: 7, vmLight: 2.6, sparks: 0, smoke: 0.34, heat: 0.045 },
  rifle: { size: 0.13, jets: 1.7, jetN: 3, frames: [2, 3], col: [2.6, 1.9, 1.1], light: 38, lightDist: 12, vmLight: 3.5, sparks: 0, smoke: 0.5, heat: 0.06 },
  rotary: { size: 0.2, jets: 1.9, jetN: 4, frames: [2, 2], col: [2.7, 1.9, 1.0], light: 30, lightDist: 12, vmLight: 3, sparks: 0, smoke: 0.3, heat: 0.035 },
  magnum: { size: 0.17, jets: 1.2, jetN: 2, gap: 0.09, frames: [3, 3], col: [2.8, 2.0, 1.1], light: 55, lightDist: 13, vmLight: 4.2, sparks: 3, smoke: 0.8, heat: 0.2 },
  shotgun: { size: 0.22, jets: 1.1, jetN: 4, frames: [3, 3], col: [2.9, 1.9, 0.9], light: 75, lightDist: 14, vmLight: 7, sparks: 6, smoke: 1, heat: 0.3 },
  sniper: { size: 0.12, jets: 0.6, jetN: 2, side: 0.34, frames: [3, 3], col: [2.8, 2.0, 1.1], light: 70, lightDist: 14, vmLight: 6, sparks: 2, smoke: 1, heat: 0.35 },
  suppressed: { size: 0.03, jets: 0, jetN: 0, frames: [1, 1], col: [1.4, 1.0, 0.6], light: 4, lightDist: 4, vmLight: 0.6, sparks: 0, smoke: 0.25, heat: 0.05 },
  rail: { size: 0.16, jets: 0, jetN: 0, ring: true, frames: [2, 2], col: [1.2, 1.9, 3.2], light: 70, lightDist: 13, vmLight: 6, sparks: 0, smoke: 0.15, heat: 0.1 },
  energy: { size: 0.1, jets: 0, jetN: 0, ring: true, frames: [1, 2], col: [0.8, 2.8, 2.1], light: 26, lightDist: 9, vmLight: 3, sparks: 0, smoke: 0, heat: 0 },
  launcher: { size: 0.3, jets: 1.4, jetN: 4, frames: [3, 3], col: [3.0, 2.0, 1.0], light: 140, lightDist: 18, vmLight: 7, sparks: 4, smoke: 1, heat: 0.4 },
  thump: { size: 0.12, jets: 0.8, jetN: 2, frames: [2, 3], col: [3.0, 2.0, 1.0], light: 40, lightDist: 10, vmLight: 3.5, sparks: 0, smoke: 0.9, heat: 0.25 },
};

// Per weapon: feel class, flash style (null: none of its own), spent case type and when it leaves the gun
// ('shot' at the shot, 'cycle' on the pump / bolt, 'reload' when the cylinder is emptied, null none),
// port: [x, y, z] ejection port in the first-person gun's own space when the model gives none; eject:
// [right, up, back] throw speed (m/s); tracer: every n-th round draws a tracer (0 never, 1 every round).
// tpLen: m from the third-person muzzle back to the port.
import { SERVICE_BASE } from './config_service.js';
import { DRONE_GUN } from './config_specials.js';

export const GUNS = {
  ar: { feel: 'rifle', flash: 'rifle', casing: 'rifle', when: 'shot', port: [0.013, 0.004, 0.025], eject: [2.2, 2.3, 0.25], tracer: 3, tpLen: 0.42 },
  minigun: { feel: 'rotary', flash: 'rotary', casing: 'r762', when: 'shot', port: [-0.034, -0.06, 0.03], eject: [-0.4, -1.6, 0.2], tracer: 3, tpLen: 0.5, castEvery: { low: 3, medium: 2, high: 1, ultra: 1 } },
  revolver: { feel: 'magnum', flash: 'magnum', casing: 'magnum', when: 'reload', tracer: 0, tpLen: 0.16 },
  shotgun: { feel: 'shotgun', flash: 'shotgun', casing: 'shell', when: 'cycle', cycleAt: 0.2, eject: [2.2, 1.4, 0.3], tracer: 0, tpLen: 0.45 },
  sniper: { feel: 'sniper', flash: 'sniper', casing: 'lapua', when: 'cycle', cycleAt: 0.4, eject: [1.8, 1.4, 0.2], tracer: 1, tpLen: 0.6 },
  railgun: { feel: 'rail', flash: 'rail', casing: null, tracer: 0 },
  plasma: { feel: 'energyAuto', flash: 'energy', casing: null, tracer: 0 },
  bazooka: { feel: 'launcher', flash: 'launcher', casing: null, tracer: 0 },
  homing: { feel: 'launcher', flash: 'launcher', casing: null, tracer: 0 },
  gl: { feel: 'thump', flash: 'thump', casing: null, tracer: 0 },
  crossbow: { feel: 'bow', flash: null, casing: null, tracer: 0 },
  flamer: { feel: 'soft', flash: null, casing: null, tracer: 0 },
  tesla: { feel: 'energy', flash: null, casing: null, tracer: 0 },
  freeze: { feel: 'energy', flash: 'energy', casing: null, tracer: 0 },
  disc: { feel: 'energy', flash: 'energy', casing: null, tracer: 0 },
  sticky: { feel: 'bow', flash: null, casing: null, tracer: 0 },
  knife: { feel: null, flash: null, casing: null, tracer: 0 },
  grapple: { feel: null, flash: null, casing: null, tracer: 0 },
  drone: { feel: null, flash: null, casing: null, tracer: 0 },
  dronegun: { feel: null, flash: 'smg', casing: 'compact', when: 'shot', eject: [0.5, -0.9, 0.1], tpLen: 0.08, castEvery: { low: 3, medium: 2, high: 1, ultra: 1 }, tracer: DRONE_GUN.tracerEvery }, // the drone's gun (src/specials_play_gun.js)
  shrink: { feel: null, flash: null, casing: null, tracer: 0 },
};

for (const [id, sibling] of Object.entries(SERVICE_BASE)) {
  GUNS[id] = { ...GUNS[sibling], when: 'shot' };
}
GUNS.mp7 = { ...GUNS.mp7, flash: 'smg', casing: 'compact', tpLen: 0.22 };
GUNS.m82 = { ...GUNS.m82, casing: 'heavy' };
// The bolt cycle throws the QBU-203's case (src/weapon_timelines.js), never the shot itself.
GUNS.qbu203 = { ...GUNS.qbu203, casing: null };

// Spent cases: r radius, len length (m), col / head sRGB colours (head: shotgun brass base), metal 0..1,
// bounce restitution, spin rad/s, rest s on the ground before fading over fade s.
export const CASINGS = {
  types: {
    compact: { r: 0.004, len: 0.03, col: [0.83, 0.60, 0.26], metal: 1 },
    heavy: { r: 0.01, len: 0.099, col: [0.82, 0.60, 0.27], metal: 1 },
    rifle: { r: 0.0048, len: 0.045, col: [0.83, 0.6, 0.26], metal: 1 },
    r762: { r: 0.0059, len: 0.051, col: [0.8, 0.58, 0.25], metal: 1 },
    magnum: { r: 0.0058, len: 0.032, col: [0.86, 0.65, 0.32], metal: 1 },
    lapua: { r: 0.0074, len: 0.069, col: [0.83, 0.6, 0.26], metal: 1 },
    shell: { r: 0.0103, len: 0.065, col: [0.62, 0.07, 0.05], head: [0.85, 0.64, 0.3], metal: 0 },
  },
  pool: { low: 24, medium: 48, high: 72, ultra: 96 },
  gravity: 9.81, bounce: 0.38, friction: 0.55, spin: 28, rest: 7, fade: 0.6,
  minPx: 2.4, maxGrow: 2.6, glow: 0.10, // drawn at least this many px thick (grown at most x maxGrow), and never darker than this share of its own colour
  minBounce: 0.5,      // m/s: slower than this the case stops bouncing and settles
  eventSpeed: 0.6,     // m/s: a landing at least this fast raises the 'casing' event (AUDIO)
  water: true,         // cases falling into water sink without a bounce
};

// Muzzle smoke. wisp: thin smoke curling up from a hot barrel after a string of shots (rate per s at full
// heat, life s); heat decays per s; breeze m/s used when the weather has no wind of its own.
export const SMOKE = {
  puffSize: [0.07, 0.6], puffLife: 0.95, puffAlpha: 0.42,
  wispRate: 18, wispLife: [1.8, 2.8], wispSize: [0.05, 0.62], wispAlpha: 0.62, wispRise: 0.38,
  hazeMin: 0.35, hazeSize: [0.14, 1.0], hazeAlpha: 0.34,
  heatMax: 1, heatDecay: 0.12, wispMin: 0.1, breeze: [0.25, 0.08], shelterKeep: 0.25,
};

// Tracers: HDR colour, width m (single round / pellet), streak life s. Tracer rounds only (GUNS.tracer).
export const TRACER = { col: [2.75, 1.48, 0.55], width: 0.009, pelletWidth: 0.005, life: 0.022, pelletLife: 0.019, length: 1.2, shutter: 0.0017, minPx: 1.6, maxWidth: 0.4 };

// Presentation lifetime bounds when simulation runs faster than display: hold short shot effects until
// drawn at least once (up to maxHold s if stalls/pauses happen), and cap visible time around maxVisible s
// (the player's own muzzle flash: flashVisible). Each further frame of that flash is `fade` as bright and `swell` larger, so it burns out instead of blinking off.
export const SHOT_PRESENT = { maxHold: 0.05, maxVisible: 0.033, flashVisible: 0.05, fade: 0.62, swell: 0.16 };

// Particles: batched billboards (src/fx_particles.js). cap per quality preset, per blend mode.
export const PARTICLES = {
  cap: { low: 220, tablet: 300, medium: 400, high: 640, ultra: 800 },
  ambientRef: 0.55,    // fog-colour luminance of a bright day: smoke and dust are lit by (fog lum / ref)
  ambientMin: 0.06, ambientMax: 1.15,
  ambientTint: 0.45, shelterAmb: 0.62, shelterSun: 0.45, openLift: 0.4,
  // puffs larger than minSize m fade out between `to` and `from` x their size from the camera (src/fx_particles.js)
  near: { minSize: 0.6, from: 0.16, to: 0.55 },
  // shade: x the sky light a puff keeps where a shadow test finds no direct sun; cell / keep / cap / reach: the
  // cache of those tests (m, s, entries, m of ray) in src/fx_sun.js
  light: { shade: 0.55, tall: 1.2, rise: 3, cell: 1.5, keep: 3, cap: 600, reach: 70, lift: 0.35 },
  // Depth-softened billboards: fade where a puff meets scene geometry (sampling post.air.z on
  // tablet/medium/high or UX_UNIFORMS.uxSS on ultra; low has no resolved depth texture and keeps hard edges).
  soft: {
    sizeFactor: 0.50,  // fade band as a share of billboard size (m)
    minRange: 0.22,    // m minimum fade band
    maxRange: 1.15,    // m maximum fade band
    bias: 0.02,        // m small tolerance before full fade-out
    minSize: 0.14,     // m smaller streaks/sparks skip depth fade
    tiers: { low: false, tablet: true, medium: true, high: true, ultra: true },
  },
};

// Bullet-hole decals per material (src/fx_decals.js): cap per material per quality preset, size m [min, max].
export const DECALS = {
  cap: { low: 16, tablet: 24, medium: 32, high: 56, ultra: 72 },
  size: { concrete: [0.10, 0.15], plaster: [0.13,0.18], brick: [0.10,0.16], metal: [0.067, 0.10], wood: [0.08, 0.11], dirt: [0.12, 0.17], glass: [0.18, 0.26], rubber: [0.06, 0.08] },
  big: 1.6,            // size multiplier for a sniper round
};

// Collider surface tag -> impact material. Anything unknown counts as concrete.
export const SURFACE_MATERIAL = {
  concrete: 'concrete', stone: 'concrete', plaster: 'plaster', plasterboard: 'plaster', drywall: 'plaster', brick: 'brick', asphalt: 'concrete',
  metal: 'metal', steel: 'metal', 'sheet metal': 'metal', 'steel plate': 'metal',
  wood: 'wood', timber: 'wood',
  sand: 'dirt', dirt: 'dirt', gravel: 'dirt', soil: 'dirt', earth: 'dirt', grass: 'grass', mud: 'dirt',
  glass: 'glass', water: 'water', flesh: 'flesh', cloth: 'flesh', body: 'flesh', rubber: 'rubber',
};

// Impact recipes per material. dust: [count, size0, size1, life, alpha, sRGB colour], chips: debris
// [count, min size, max size, speed, colour], sparks: [count, speed, life], spray: [count, speed, life, colour]
// (dirt / water droplets thrown along the normal), light: [chance, peak, dist, life], decal: true/false.
export const IMPACT = {
  plaster: { dust: [6, .09, .64, .95, .46, [.9,.87,.8]], jet: [4, 3.4, 0.26], chips: [6,.012,.038,3,[.84,.79,.69]], flakes: true, decal: true },
  brick: { dust: [4,.09,.50,.85,.50,[.76,.57,.46]], jet: [4, 3.4, 0.26], chips: [7,.009,.032,3.7,[.62,.36,.26]], decal: true },
  grass: { dust: [3,.10,.50,.75,.36,[.50,.44,.30]], spray: [6, 2.8, 0.5, [.30,.27,.17]], kick: 1.3, chips: [9,.012,.040,3.4,[.32,.31,.18]], turf: true, decal: true },
  concrete: { dust: [4, 0.12, 0.6, 0.9, 0.65, [0.86, 0.84, 0.8]], jet: [5, 3.6, 0.28], chips: [5, 0.009, 0.030, 3.5, [0.42, 0.4, 0.38]], decal: true },
  metal: { dust: [1, 0.08, 0.4, 0.4, 0.3, [0.5, 0.5, 0.5]], sparks: [13, 6.5, 0.30], flash: 0.14, light: [1, 2.2, 2.3, 0.032], decal: true },
  wood: { dust: [3, 0.08, 0.45, 0.7, 0.55, [0.78, 0.64, 0.46]], chips: [11, 0.014, 0.062, 4.4, [0.72, 0.58, 0.38]], splinter: true, decal: true },
  dirt: { dust: [6, 0.2, 1.3, 1.5, 0.9, [0.72, 0.62, 0.47]], spray: [8, 3.2, 0.55, [0.42, 0.35, 0.26]], kick: 1.4, chips: [10, 0.012, 0.038, 3.8, [0.3, 0.25, 0.18]], decal: true },
  glass: { dust: [1, 0.05, 0.25, 0.35, 0.25, [0.85, 0.9, 0.95]], glints: [4, 3, 0.20], flakes: true, chips: [9, 0.012, 0.040, 3, [0.8, 0.88, 0.92]], decal: true },
  water: { spray: [22, 3.6, 0.62, [0.70, 0.80, 0.84]], dust: [3, 0.14, 0.62, 0.55, 0.40, [0.92, 0.95, 0.98]], column: [9, 4.8, 0.62], ring: true, decal: false },
  flesh: { dust: [3, 0.05, 0.25, 0.36, 0.32, [0.64, 0.61, 0.52]], decal: false },
  rubber: { dust: [2, 0.06, 0.35, 0.5, 0.5, [0.2, 0.2, 0.2]], chips: [3, 0.006, 0.014, 2, [0.05, 0.05, 0.05]], decal: true },
};
// scale of the whole recipe for a sniper round / an energy round on top of the table above
export const IMPACT_SCALE = { film: 0.4, splashDepth: 0.25, big: 1.6, quality: { low: 0.5, medium: 0.75, high: 1, ultra: 1 } };

// Ricochet (src/ricochet_rule.js, src/ricochet_fx.js). The swept round reuses this seeded rule for its first glancing contact.
// curve: grazing angle in degrees -> chance at full energy for a rifle. 0 is along the face, 90 is straight in.
// keep: speed kept at 0° and at 30° (linear). spread: [half-angle rad at 0°, extra rad per degree].
// A tablet sits between low and medium on sparks (per hit) and frame (sparks spawned this frame).
export const RICOCHET = {
  family: {
    metal: 'steel', steel: 'steel',
    concrete: 'concrete', stone: 'concrete', brick: 'concrete',
    asphalt: 'asphalt', water: 'water',
  },
  curve: {
    steel: [[0, 0.97], [10, 0.84], [15, 0.58], [30, 0.09], [45, 0.012], [60, 0], [90, 0]],
    concrete: [[0, 0.80], [10, 0.58], [15, 0.34], [30, 0.05], [45, 0], [90, 0]],
    asphalt: [[0, 0.35], [8, 0.12], [15, 0.02], [25, 0], [90, 0]],
    water: [[0, 0.70], [4, 0.38], [8, 0.08], [12, 0], [90, 0]],
  },
  keep: { steel: [0.80, 0.42], concrete: [0.52, 0.18], asphalt: [0.40, 0.12], water: [0.34, 0.08] },
  spread: { steel: [0.03, 0.0008], concrete: [0.09, 0.0016], asphalt: [0.11, 0.0016], water: [0.16, 0.002] },
  whine: { steel: 1, concrete: 1, asphalt: 1 },
  energyFloor: 0.12, energyFull: 0.50, pCap: 0.98, keepCap: 0.95,
  pellet: { p: 0.72, keep: 0.75 },
  pistol: { p: 0.88, keep: 0.85 },
  heavy: { digIn: 15, pLow: 1.04, pHigh: 0.58 },
  heavyCalibres: ['.338', '.50 BMG'],
  pistolCalibres: ['pistol', 'smg'],
  pistolKinds: ['revolver', 'mp7'],
  pelletCalibres: ['12-gauge pellet'],
  pelletKinds: ['shotgun', 'benelli'],
  notBullet: ['beam', 'railgun', 'rocket', 'homing', 'arrow', 'plasma', 'frost', 'disc', 'bolt', 'knife'],
  never: ['wood', 'timber', 'plaster', 'plasterboard', 'drywall', 'dirt', 'sand', 'soil', 'grass', 'mud', 'gravel', 'glass', 'flesh', 'rubber', 'sheet metal'],
  sparks: { low: 4, tablet: 6, medium: 8, high: 11, ultra: 14 },
  frame: { low: 18, tablet: 32, medium: 52, high: 88, ultra: 130 },
  bigSparks: 1.35,
  sparkSpeed: [5.5, 9.5], sparkLife: 0.34, sparkSize: 0.016, sparkStretch: 0.037, sparkGrav: 9.81, sparkCone: 0.55,
  sparkPx: [1.6, 6], streakPx: 48,
  tracerLen: [4.5, 8.5], tracerLife: 0.030, tracerWidth: 0.007, tracerPx: [0.7, 2],
  cullSpark: 40, cullTracer: 72, thinAt: 18, thin: 0.55, thinMin: 3,
  seedPos: 0.1, seedDir: 64,
};
