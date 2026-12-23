// Aim / optics maths (pure: no THREE, no DOM, no game state). Foundation for a later "better aiming /
// scopes" pass: field of view <-> magnification, focal-length sensitivity scaling, optic definitions with
// zoom steps, mil-dot ranging / hold-over, a deterministic sway + hold-breath model and the first-shot
// spread multiplier. Distances in metres, plain angles in degrees, reticle angles in mrad (milliradians:
// 1 mrad = 0.001 rad, i.e. 1 m at 1000 m), times in seconds. Every function returns a new value.

// Reticle data and the mil ranging helpers live in their own file; they are re-exported here so the
// aim_optics module is the single import for the aiming pass.
export { RETICLES, getReticle, rangeFromMils, milsFromRange, holdOverMils } from './aim_reticles.js';
import { numerics, clamp01, clampSym, lerp, damp } from './mathx.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/**
 * Game tuning for the aim / optics pass. Every number that can be felt in play is here; reticle geometry
 * is data (RETICLES) and the optic table is OPTICS.sights.
 */
export const OPTICS = {
  // ---- game tuning: field of view, zoom, look sensitivity --------------------
  baseFovDeg: 60,    // game tuning: hip-fire vertical field of view, deg (config_access.js FOV_BOUNDS.def)
  sensCoef: 1,       // game tuning: 1 = focal-length matching, 0 = zoom leaves the sensitivity alone
  sensMin: 0.05, sensMax: 4, // game tuning: clamp on the sensitivity multiplier
  zoomRate: 18,       // exponential magnification change per second
  adsEase: 1,        // game tuning: exponent on ADS progress in the zoom ramp (1 = linear)

  // ---- game tuning: optics ---------------------------------------------------
  // mags: zoom steps (one entry = fixed); adsTime: s to bring the sights up; eyeRelief: m to the ocular;
  // The unmagnified sights still lean the view in (1.25-1.5x): a figure at 10-20 m has to be readable.
  // scopeShadow: 0..1 eye-box vignette; overlay: full-screen scope instead of a 3D optic.
  sights: {
    iron: { label: 'Iron sights', mags: [1.25], adsTime: 0.13, eyeRelief: 0.06, scopeShadow: 0, overlay: false, reticle: 'post' },
    reddot: { label: 'Red dot', mags: [1.35], adsTime: 0.12, eyeRelief: 0.07, scopeShadow: 0, overlay: false, reticle: 'dot' },
    holo: { label: 'Holographic', mags: [1.5], adsTime: 0.14, eyeRelief: 0.08, scopeShadow: 0.05, overlay: false, reticle: 'holo' },
    prism3: { label: 'Prism 3x', mags: [3], adsTime: 0.21, eyeRelief: 0.08, scopeShadow: 0.35, overlay: true, reticle: 'bdc' },
    acog: { label: 'Prism 4x', mags: [4], adsTime: 0.22, eyeRelief: 0.08, scopeShadow: 0.35, overlay: true, reticle: 'bdc' },
    dmr: { label: 'DMR 6x', mags: [6], adsTime: 0.26, eyeRelief: 0.09, scopeShadow: 0.55, overlay: true, reticle: 'mildot_hash' },
    sniper: { label: 'Variable scope 4/8/12x', mags: [4, 8, 12], adsTime: 0.32, eyeRelief: 0.1, scopeShadow: 1, overlay: true, reticle: 'mildot' },
  },

  // ---- game tuning: the cost of zoom -----------------------------------------
  // A magnified sight is heavier to bring up and heavier to carry. `ads` is [min magnification, ADS time
  // multiplier] and applies to the zoom step in use, so the base adsTime of a sight is its 1x time and every
  // step above it is paid for (src/weapons.js). `move` scales the walking speed while aimed with a sight at
  // or above `moveMag` (src/player.js). Look sensitivity already scales with magnification (sensitivityScale).
  zoom: {
    ads: [[1, 1], [3, 1.35], [4, 1.5], [6, 1.8]],
    moveMag: 3,
    move: 0.8,
  },

  // ---- game tuning: aim sway --------------------------------------------------
  sway: {
    baseMrad: 1.6,      // game tuning: standing, rested, still and dry sway amplitude
    freqHz: 0.55,       // game tuning: Hz of the slow figure-eight
    bob: 0.6,           // game tuning: vertical share of the figure-eight
    phase: 0.7,         // game tuning: rad offset of the vertical pass
    rate: 3,            // game tuning: 1/s smoothing of the amplitude toward its target
    holdRate: 6,        // game tuning: 1/s smoothing while the breath settles
    lowStamina: 2.2,    // game tuning: extra amplitude at empty stamina (linear in 1 - stamina)
    move: 1.6,          // game tuning: extra amplitude per walk speed of movement
    moveCap: 2,         // game tuning: cap on the speed term (a sprint adds no more)
    walkSpeed: 5,       // game tuning: m/s that counts as one walk (PLAYER.walk in src/config.js)
    breathMul: 0.12,    // game tuning: amplitude while the breath is held
    exhaustedMul: 1.8,  // game tuning: amplitude just after a hold lets go
    touch: 0.6,         // scoped sway gain on touch, including while holding breath
    maxMrad: 40,        // game tuning: hard ceiling on the amplitude and on both offsets
    stance: { stand: 1, crouch: 0.6, prone: 0.35 }, // game tuning: stance multiplier
  },

  // ---- game tuning: breath hold ----------------------------------------------
  // ONE timer for holding breath while scoped. The machine in swayStep() below is the single source of truth:
  // it decides how long a hold lasts, when the aim is exhausted and how far the sway is reduced, and
  // breathMeter() reports the same budget for the HUD. The stamina cost of a hold is stated here too, so the
  // stamina economy (src/config.js STAMINA, spent by src/stamina.js) cannot drift away from the timer.
  breath: {
    maxHold: 4,         // game tuning: s a breath hold steadies the aim
    recoverMin: 0.4,    // game tuning: s before another hold after a short one
    recoverMax: 2.2,    // game tuning: ... after a full one
    minStamina: 0.02,   // game tuning: share of stamina needed to start a hold
    staminaStart: 6,    // game tuning: stamina spent to begin a hold (STAMINA.max is 100)
    staminaDrain: 12,   // game tuning: stamina per second while holding, so a full hold costs 6 + 12 * 4 = 54
  },

  // ---- game tuning: first-shot spread ----------------------------------------
  spread: {
    hip: 1,             // game tuning: multiplier of the weapon spread at the hip
    ads: 0.25,          // game tuning: ... fully aimed
    adsEase: 2,         // game tuning: exponent on ADS progress (>1 keeps it wide until nearly up)
    move: 1.4,          // game tuning: extra multiplier per walk speed of movement
    walkSpeed: 5,       // game tuning: m/s that counts as one walk
    stance: { stand: 1, crouch: 0.85, prone: 0.7 }, // game tuning: stance multiplier
    stillSpeed: 0.06,   // drift threshold in game units/s
    firstShot: 0.3,     // game tuning: multiplier of a settled first shot
    settle: 0.35,       // game tuning: s time constant for a shot string to settle back to it
    min: 0.05,          // game tuning: floor of the whole multiplier
  },
};

/** @typedef {'stand'|'crouch'|'prone'} Stance */
/** @typedef {{ stance?: Stance, speed?: number, stamina?: number, holdBreath?: boolean }} SwayInput */
/**
 * @typedef {object} SwayState
 * @property {number} t sway clock, s
 * @property {'ready'|'holding'|'exhausted'} breath breath state machine position
 * @property {number} breathT s the current hold has lasted
 * @property {number} recoverT s of recovery left (exhausted)
 * @property {boolean} armed the hold key has been released since the last hold
 * @property {number} ampMrad smoothed sway amplitude, mrad
 * @property {number} xMrad horizontal offset now, mrad (+ right)
 * @property {number} yMrad vertical offset now, mrad (+ up)
 */
/** @typedef {{ ads?: number, speed?: number, stance?: Stance, sinceLastShot?: number }} SpreadInput */

// ------------------------------------------------------------------------- helpers

const { finite, positive, opt } = numerics('aim_optics');

function stanceOf(table, stance) {
  const key = stance || 'stand';
  const v = table[key];
  if (v === undefined) throw new RangeError('aim_optics: unknown stance ' + key);
  return v;
}

// ------------------------------------------------------------------ field of view

/**
 * fov' = 2 * atan(tan(fov / 2) / mag): the field of view of an optic of magnification `mag`.
 * @param {number} mag magnification, > 0 (1 = no zoom)
 * @param {number} [baseFovDeg] base vertical field of view, deg
 * @returns {number} vertical field of view, deg
 */
export function fovForMagnification(mag, baseFovDeg = OPTICS.baseFovDeg) {
  positive(mag, 'mag');
  positive(baseFovDeg, 'baseFovDeg');
  if (baseFovDeg >= 179) throw new RangeError('aim_optics: baseFovDeg must be < 179');
  return (2 * Math.atan(Math.tan((baseFovDeg * DEG) / 2) / mag)) / DEG;
}

/**
 * Inverse of {@link fovForMagnification}: the magnification implied by a field of view.
 * @param {number} fovDeg vertical field of view, deg (0 < fov < 179)
 * @param {number} [baseFovDeg] base vertical field of view, deg
 * @returns {number} magnification (> 1 is zoomed in)
 */
export function magnificationForFov(fovDeg, baseFovDeg = OPTICS.baseFovDeg) {
  positive(fovDeg, 'fovDeg');
  positive(baseFovDeg, 'baseFovDeg');
  if (fovDeg >= 179 || baseFovDeg >= 179) throw new RangeError('aim_optics: field of view must be < 179 deg');
  return Math.tan((baseFovDeg * DEG) / 2) / Math.tan((fovDeg * DEG) / 2);
}

// -------------------------------------------------------------------- sensitivity

/**
 * Look-sensitivity multiplier that keeps a hand movement moving the crosshair the same distance on screen
 * at any zoom (focal-length / small monitor-distance matching). A mouse pixel turns the view by an angle
 * proportional to tan(fov / 2), so the multiplier is (tan(fov/2) / tan(base/2)) ^ coef: 1 / mag at coef 1,
 * 1 at coef 0, partly scaled in between.
 * @param {number} fovDeg field of view now, deg
 * @param {number} [baseFovDeg] hip-fire field of view, deg
 * @param {number} [coef] focal-length exponent (OPTICS.sensCoef)
 * @returns {number} multiplier for the angular sensitivity, clamped to [sensMin, sensMax]
 */
export function sensitivityScale(fovDeg, baseFovDeg = OPTICS.baseFovDeg, coef = OPTICS.sensCoef) {
  positive(fovDeg, 'fovDeg');
  positive(baseFovDeg, 'baseFovDeg');
  finite(coef, 'coef');
  if (fovDeg >= 179 || baseFovDeg >= 179) throw new RangeError('aim_optics: field of view must be < 179 deg');
  const ratio = Math.tan((fovDeg * DEG) / 2) / Math.tan((baseFovDeg * DEG) / 2);
  return Math.min(OPTICS.sensMax, Math.max(OPTICS.sensMin, Math.pow(ratio, coef)));
}

/**
 * A base sensitivity (game units per mouse pixel) scaled for the current field of view.
 * @param {number} sens base sensitivity, e.g. settings.sens
 * @param {number} fovDeg field of view now, deg
 * @param {number} [baseFovDeg] hip-fire field of view, deg
 * @param {number} [coef] focal-length exponent
 * @returns {number} sensitivity to use this frame
 */
export function scaledSensitivity(sens, fovDeg, baseFovDeg = OPTICS.baseFovDeg, coef = OPTICS.sensCoef) {
  finite(sens, 'sens');
  return sens * sensitivityScale(fovDeg, baseFovDeg, coef);
}

// ------------------------------------------------------------------------- optics

/**
 * The cost of zoom in aiming time: a sight at magnification `mag` comes up this much slower than its 1x
 * base time (OPTICS.zoom.ads, src/weapons.js). A sight below the first band is as quick as 1x.
 * @param {number} mag magnification of the zoom step in use
 * @returns {number} multiplier on the sight's adsTime
 */
export function adsTimeMul(mag) {
  const bands = OPTICS.zoom.ads;
  let mul = 1;
  // indexed: destructuring the pair allocated a result array per band on every frame this runs
  for (let i = 0; i < bands.length; i++) if (mag >= bands[i][0]) mul = bands[i][1];
  return mul;
}

/**
 * Movement multiplier while aiming (src/player.js): a sight at OPTICS.zoom.moveMag or above is heavy to
 * carry, so the walk is slowed by OPTICS.zoom.move once the sights are up. 1 when not aimed.
 * @param {number} mag magnification of the zoom step in use
 * @param {number} ads aim progress 0..1
 * @returns {number} movement multiplier
 */
export function adsMoveMul(mag, ads) {
  return ads > 0.5 && mag >= OPTICS.zoom.moveMag ? OPTICS.zoom.move : 1;
}

/**
 * Definition of an optic from OPTICS.sights.
 * @param {string} id 'iron' | 'reddot' | 'holo' | 'acog' | 'dmr' | 'sniper'
 * @returns {{ label: string, mags: number[], adsTime: number, eyeRelief: number, scopeShadow: number,
 *   overlay: boolean, reticle: string }}
 */
export function getSight(id) {
  const s = OPTICS.sights[id];
  if (!s) throw new RangeError('aim_optics: unknown sight ' + id);
  return s;
}

/** @type {string[]} every sight id in OPTICS.sights, in table order */
export const SIGHT_IDS = Object.keys(OPTICS.sights);

function clampStep(step, count) {
  finite(step, 'step');
  return Math.min(count - 1, Math.max(0, Math.round(step)));
}

/**
 * Magnification of an optic at a zoom step (steps clamp to the optic's range).
 * @param {string} id sight id
 * @param {number} [step] zoom step index, 0-based
 * @returns {number} magnification, > 0
 */
export function sightMagnification(id, step = 0) {
  const s = getSight(id);
  return s.mags[clampStep(step, s.mags.length)];
}

/**
 * Field of view of an optic at a zoom step, from the base view.
 * @param {string} id sight id
 * @param {number} [step] zoom step index
 * @param {number} [baseFovDeg] base vertical field of view, deg
 * @returns {number} vertical field of view, deg
 */
export function sightFov(id, step = 0, baseFovDeg = OPTICS.baseFovDeg) {
  return fovForMagnification(sightMagnification(id, step), baseFovDeg);
}

/**
 * Next / previous zoom step of an optic, clamped to its range (dir 0 keeps the step).
 * @param {string} id sight id
 * @param {number} step current zoom step index
 * @param {number} dir +1 zoom in, -1 zoom out
 * @returns {number} new zoom step index
 */
export function stepZoom(id, step, dir) {
  const s = getSight(id);
  finite(dir, 'dir');
  const last = s.mags.length - 1;
  return Math.min(last, Math.max(0, clampStep(step, s.mags.length) + Math.sign(dir)));
}

/**
 * Field of view part-way through the ADS transition; the zoom ramps in magnification space, which is
 * smooth where a linear field-of-view ramp is not.
 * @param {string} id sight id
 * @param {number} [step] zoom step index
 * @param {number} [ads] ADS progress, 0 hip .. 1 sights up
 * @param {number} [baseFovDeg] base vertical field of view, deg
 * @returns {number} vertical field of view, deg
 */
export function adsFov(id, step = 0, ads = 1, baseFovDeg = OPTICS.baseFovDeg) {
  finite(ads, 'ads');
  const mag = sightMagnification(id, step);
  return fovForMagnification(1 + (mag - 1) * Math.pow(clamp01(ads), OPTICS.adsEase), baseFovDeg);
}

// --------------------------------------------------------------------------- sway

/**
 * Fresh sway state (no offset, breath ready).
 * @returns {SwayState}
 */
export function createSway() {
  return { t: 0, breath: 'ready', breathT: 0, recoverT: 0, armed: true, ampMrad: 0, xMrad: 0, yMrad: 0 };
}

/**
 * Sway amplitude the offsets relax toward, for the given posture and breath state. `input` may carry
 * `breath: 'ready' | 'holding' | 'exhausted'` (swayStep passes its own).
 * @param {SwayInput & { breath?: string }} input
 * @returns {number} amplitude, mrad, 0..OPTICS.sway.maxMrad
 */
export function swayTargetMrad(input) {
  const stamina = clamp01(opt(input, 'stamina', 1));
  const speed = Math.max(0, opt(input, 'speed', 0));
  return amplitude(stamina, speed, input?.stance, input?.breath, input?.touch);
}

function amplitude(stamina, speed, stance, breath, touch) {
  const sw = OPTICS.sway;
  let a = sw.baseMrad * stanceOf(sw.stance, stance);
  a *= 1 + sw.lowStamina * (1 - stamina);
  a *= 1 + sw.move * Math.min(sw.moveCap, speed / sw.walkSpeed);
  if (breath === 'holding') a *= sw.breathMul;
  else if (breath === 'exhausted') a *= sw.exhaustedMul;
  return Math.min(sw.maxMrad, Math.max(0, a)) * (touch ? sw.touch : 1);
}

/**
 * One frame of the sway + hold-breath model. Pure reducer: the input state is never written, a new state is
 * returned. The breath machine is ready -> holding (maxHold s) -> exhausted (recoverT s) -> ready, and the
 * key must be released before another hold. It is the only breath timer in the game: the sway reduction
 * (breathMul / exhaustedMul), the stamina a hold costs (OPTICS.breath.staminaStart / staminaDrain) and the
 * HUD meter (breathMeter) all read this state. Offsets are deterministic sines of the state clock, scaled by
 * an amplitude that eases toward its target, so every field stays finite and bounded by maxMrad.
 * @param {SwayState|null} state previous state (null starts from createSway())
 * @param {SwayInput} input posture, movement, stamina and the hold-breath input this frame
 * @param {number} dt frame time, s, >= 0
 * @returns {SwayState} new state
 */
export function swayStep(state, input, dt, out) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('aim_optics: dt must be >= 0');
  const sw = OPTICS.sway, b = OPTICS.breath;
  const prev = state || createSway();
  const stamina = clamp01(opt(input, 'stamina', 1));
  const speed = Math.max(0, opt(input, 'speed', 0));
  const stance = (input && input.stance) || 'stand';
  stanceOf(sw.stance, stance); // validates the stance even when it cannot change the target
  const hold = !!(input && input.holdBreath);

  let breath = prev.breath === 'holding' || prev.breath === 'exhausted' ? prev.breath : 'ready';
  let breathT = Number.isFinite(prev.breathT) ? Math.max(0, prev.breathT) : 0;
  let recoverT = Number.isFinite(prev.recoverT) ? Math.max(0, prev.recoverT) : 0;
  let armed = prev.armed !== false;
  if (!hold) armed = true;

  if (breath === 'holding') {
    breathT += dt;
    armed = false;
    if (!hold || stamina <= 0 || breathT >= b.maxHold) {
      // a full hold leaves the aim worse for longer than a short one
      recoverT = b.recoverMin + (b.recoverMax - b.recoverMin) * Math.min(1, breathT / b.maxHold);
      breath = 'exhausted';
      armed = !hold;
    }
  } else if (breath === 'exhausted') {
    recoverT = Math.max(0, recoverT - dt);
    if (recoverT <= 0) { breath = 'ready'; breathT = 0; }
  } else if (hold && armed && input.canStart !== false && stamina > b.minStamina) {
    breath = 'holding';
    breathT = 0;
    armed = false;
  }

  const amp0 = Number.isFinite(prev.ampMrad) ? Math.max(0, prev.ampMrad) : 0;
  const amp = Math.min(sw.maxMrad, damp(amp0, amplitude(stamina, speed, stance, breath, input?.touch), breath === 'holding' ? sw.holdRate : sw.rate, dt));
  const t = (Number.isFinite(prev.t) ? Math.max(0, prev.t) : 0) + dt;
  const w = TAU * sw.freqHz;
  const xMrad = clampSym(amp * Math.sin(w * t), sw.maxMrad);
  const yMrad = clampSym(amp * sw.bob * Math.sin(2 * w * t + sw.phase), sw.maxMrad);
  const next = out || {};
  next.t = t; next.breath = breath; next.breathT = breathT; next.recoverT = recoverT; next.armed = armed;
  next.ampMrad = amp; next.xMrad = xMrad; next.yMrad = yMrad;
  return next;
}

/**
 * The breath meter of a sway state: the one number the HUD shows and the sway / exhaustion penalty follow.
 * value is the share of a hold still available (1 ready, 1 -> 0 while holding, 0 exhausted), so it empties on
 * exactly the frame swayStep() gives the hold up and the exhausted amplitude takes over. Pure read: writes
 * `out` when given, so a per-frame caller allocates nothing.
 * @param {SwayState|null} state from swayStep() (null reads as a fresh, ready state)
 * @param {{ value: number, state: 'ready'|'holding'|'exhausted', recoverT: number }} [out]
 * @returns {{ value: number, state: 'ready'|'holding'|'exhausted', recoverT: number }} hold budget 0..1,
 *   the machine's position and the recovery left, s
 */
export function breathMeter(state, out) {
  const b = OPTICS.breath;
  const st = state || createSway();
  const phase = st.breath === 'holding' || st.breath === 'exhausted' ? st.breath : 'ready';
  const breathT = Number.isFinite(st.breathT) ? Math.max(0, st.breathT) : 0;
  const recoverT = Number.isFinite(st.recoverT) ? Math.max(0, st.recoverT) : 0;
  const value = phase === 'ready' ? 1 : phase === 'holding' ? clamp01(1 - breathT / b.maxHold) : 0;
  const m = out || {};
  m.value = value; m.state = phase; m.recoverT = phase === 'exhausted' ? recoverT : 0;
  return m;
}

// --------------------------------------------------------------------- first shot

/**
 * Multiplier on a weapon's base spread: tighter with the sights up, standing still and crouched, and on a
 * settled first shot; wide while moving and spraying. Replaces the hand-rolled lerp in weapons.spread().
 * @param {SpreadInput} input
 * @returns {number} spread multiplier, >= OPTICS.spread.min
 */
export function firstShotSpread(input) {
  const s = OPTICS.spread;
  const ads = clamp01(opt(input, 'ads', 0));
  const speed = Math.max(0, opt(input, 'speed', 0));
  const stance = stanceOf(s.stance, input && input.stance);
  let since = input && input.sinceLastShot !== undefined ? input.sinceLastShot : Infinity;
  if (Number.isNaN(since)) throw new TypeError('aim_optics: sinceLastShot must be a number');
  since = Math.max(0, since);
  if (input?.grounded && ads === 1 && speed <= s.stillSpeed && since >= s.settle) return 0;
  const adsMul = lerp(s.hip, s.ads, Math.pow(ads, s.adsEase));
  const moveMul = 1 + s.move * Math.min(1, speed / s.walkSpeed);
  const settle = since === Infinity ? 0 : Math.exp(-since / s.settle);
  return Math.max(s.min, adsMul * moveMul * stance * (s.firstShot + (1 - s.firstShot) * settle));
}
