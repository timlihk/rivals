// Scope overlay maths (pure: no THREE, no DOM): the tuning table, the eye-box ("scope shadow") model, the
// reticle/image parallax, the ADS blend curve, and the healing of a frame's state into the finite, bounded
// numbers the shader gets. Everything here is a function of its arguments, so the renderer in
// src/scope_overlay.js has no arithmetic of its own and the tests can hit every number.
//
// The shadow model. A scope is a tube with a lens at the front and an exit pupil at the back. When the eye
// leaves the optical axis the visible field is the overlap of the lens disc (fixed, radius 1) and the exit
// pupil disc (radius `pupil`, offset by the eye misalignment), so the dark crescent grows on the side the
// eye moved AWAY from. That is why the offset here is the negative of the sway offset: sway moves the aim,
// the weapon rolls under the eye, and the tube shadow slides the other way.

import { numerics, clamp01, clampSym } from './mathx.js';

/** Scope overlay tuning. Fractions of the viewport height unless stated. */
export const SCOPE_CFG = {
  radius: 0.48,       // full ADS aperture spans 96% of viewport height; the housing runs off screen
  reticleScale: { prism3: 3, acog: 3, dmr: 3, sniper: 3 }, // apparent size of the engraving (drop bars stay true)
  edgeSoft: 0.02,     // softness of the lens rim, fraction of the radius
  tubeDark: 0.22,     // internal vignette of the tube toward the rim, 0..1
  shadow: {
    // The eye sits a couple of centimetres behind the ocular, so a small angular aim drift is a large
    // offset of the exit pupil. These numbers are tuned so a still hold breathes a visible crescent and a
    // moving shooter gets a heavy one: 1.6 mrad (standing sway) -> 0.14 R, 8 mrad (walking) -> saturates.
    perMrad: 0.030,   // pupil offset per mrad of sway
    maxFrac: 0.30,    // hard bound on the pupil offset (the shadow never closes the view)
    shrink: 0.35,     // pupil radius lost at full offset: pupil = 1 - offset * shrink
    soft: 0.075,      // edge softness of the pupil, fraction of the radius
  },
  parallax: {
    perRate: 4e-5,    // image shift (fraction of the height) per mrad/s of aim rate
    maxFrac: 0.012,   // and its bound
    smooth: 18,       // 1/s smoothing of the rate, so a flick does not step
  },
  ads: {
    scopeIn: 0.82,    // ADS progress where the tube starts to close in
    scopeFull: 0.97,  // ...and where it is fully up
    reticleIn: 0.55,  // the reticle fades in earlier than the tube so the eye finds it
    gunHide: 0.95,    // hide the first-person gun at or above this (it is behind black by then)
    gunShow: 0.90,    // show it again below this (hysteresis)
  },
  illum: { min: 0.6, max: 2.2, gamma: 0.55, white: 0.4 }, // dot brightness vs scene luminance
  // Etched stadia are given a small constant grey lift, not just a darkening: an etch that is pure black is
  // invisible against a dark scene, and the player has to be able to see the reticle in a doorway.
  etch: { liftDark: 0.14, liftMin: 0.12, darken: 0.92 },
  // coating / dust: cells of ~3 px on a 900 px frame, sparse and faint, static in lens space
  dirt: { scale: 1 / 0.006, threshold: 0.90, tint: [0.84, 0.95, 0.82] },
};

/**
 * Per quality tier: the lens effects the pass switches on. `low` is a plain tube with no lens maths.
 * In the game (installScopeGrade) `blur` is the radius of the blurred surround, a fraction of the height: 0 on
 * low and medium (the tablet's tier), where the surround is only dimmed by `peripheryDark`.
 */
export const SCOPE_TIERS = {
  low: { steps: 1, ca: 0, distort: 0, dirt: 0, blur: 0, rim: 0.12, edgeSoft: 0.030, peripheryDark: 0.86, tubeDark: 0.26 },
  medium: { steps: 1, ca: 0.0016, distort: 0.02, dirt: 0.16, blur: 0, rim: 0.20, edgeSoft: 0.024, peripheryDark: 0.84, tubeDark: 0.24 },
  high: { steps: 5, ca: 0.0034, distort: 0.055, dirt: 0.22, blur: 0.016, rim: 0.30, edgeSoft: 0.018, peripheryDark: 0.74, tubeDark: 0.22 },
};

export const SCOPE_TIER_IDS = ['low', 'medium', 'high'];

const { finite } = numerics('scope_overlay');
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// heals a possibly missing / non-finite input into a number in [lo, hi] (the renderer must never throw on
// a frame that arrives mid-transition or from a bot that has no sway state yet)
function safe(x, fallback, lo, hi) {
  const v = Number.isFinite(x) ? x : fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Tier settings (a copy, so a caller cannot edit the table).
 * @param {string} tier 'low' | 'medium' | 'high'
 * @returns {object}
 */
export function scopeTier(tier) {
  const t = SCOPE_TIERS[tier];
  if (!t) throw new RangeError('scope_overlay: unknown tier ' + tier);
  return { ...t };
}

/**
 * Exit-pupil offset from the eye misalignment, in units of the lens radius. Sway +x is the aim drifting
 * right, so the shadow slides left; the result is bounded by `maxFrac` on both axes (and on the length),
 * so a wild sway never blacks the scope out.
 * @param {{ xMrad?: number, yMrad?: number }} sway sway offset from aim_optics.swayStep
 * @param {{ perMrad: number, maxFrac: number }} [cfg]
 * @param {number} [gain] 0..1 eye-box strength (OPTICS.sights[].scopeShadow: 0 for a red dot, 1 for a tube)
 * @returns {{ x: number, y: number, len: number }} fractions of the lens radius, +x right / +y up
 */
export function shadowOffset(sway, cfg = SCOPE_CFG.shadow, gain = 1, out) {
  const g = safe(gain, 1, 0, 1);
  const sx = sway && sway.xMrad;
  const sy = sway && sway.yMrad;
  let x = clampSym(-safe(sx, 0, -1e4, 1e4) * cfg.perMrad * g, cfg.maxFrac);
  let y = clampSym(-safe(sy, 0, -1e4, 1e4) * cfg.perMrad * g, cfg.maxFrac);
  // keep the vector inside the disc of radius maxFrac so the shadow stays a crescent, never a half-moon
  const len = Math.hypot(x, y);
  if (len > cfg.maxFrac) {
    const k = cfg.maxFrac / len;
    x *= k; y *= k;
  }
  const o = out || {};
  o.x = x; o.y = y; o.len = len > cfg.maxFrac ? cfg.maxFrac : len;
  return o;
}

/**
 * Exit pupil radius (as a fraction of the lens radius) for an offset: the further the eye is off axis,
 * the smaller the usable pupil, which is what makes the crescent soft and wide instead of a hard edge.
 * @param {number} len |shadow offset|, 0..maxFrac
 * @param {{ shrink: number, maxFrac: number }} [cfg]
 * @returns {number} 0..1
 */
export function pupilRadius(len, cfg = SCOPE_CFG.shadow) {
  const l = safe(len, 0, 0, cfg.maxFrac);
  return 1 - (l / cfg.maxFrac) * cfg.shrink;
}

/**
 * Reticle/image parallax: an off-axis eye sees the reticle shift against the image when the weapon is
 * moving fast. The rate is the aim angular velocity in mrad/s; the result is bounded, in fractions of the
 * viewport height, and 0 for a still aim.
 * @param {number} rateMradPerS
 * @param {{ perRate: number, maxFrac: number }} [cfg]
 * @returns {{ x: number, y: number }} fractions of the height, +x right / +y up
 */
export function parallaxOffset(rateMradPerS, cfg = SCOPE_CFG.parallax, out) {
  const r = safe(rateMradPerS, 0, -1e5, 1e5);
  const o = out || {};
  o.x = clampSym(r * cfg.perRate, cfg.maxFrac);
  o.y = 0;
  return o;
}

/**
 * Ads progress 0..1 -> the overlay's alphas, the reticle's alpha and whether the caller should keep the
 * first-person gun. The tube closes over the last 15% of the ramp (`scopeIn`..`scopeFull`) and the gun is
 * only hidden once it is behind black, so nothing pops; `nextGunHidden` adds hysteresis on the way back.
 * @param {number} ads ADS progress
 * @param {object} [cfg] SCOPE_CFG.ads
 * @returns {{ ads: number, scopeAlpha: number, reticleAlpha: number, fovRamp: number }}
 */
export function adsTransition(ads, cfg = SCOPE_CFG.ads, out) {
  const a = safe(ads, 0, 0, 1);
  const o = out || {};
  o.ads = a;
  o.scopeAlpha = smooth(cfg.scopeIn, cfg.scopeFull, a);
  o.reticleAlpha = smooth(cfg.reticleIn, cfg.scopeFull, a);
  // 0 at the hip, 1 with the sights up: the zoom ramp the caller feeds to adsFov()
  o.fovRamp = a;
  return o;
}

/**
 * Hysteresis for hiding the first-person gun: hide at `gunHide`, show again at `gunShow`. Returning the
 * same decision for every frame between the thresholds is what keeps the model from flickering.
 * @param {number} ads ADS progress
 * @param {boolean} hidden previous decision
 * @param {object} [cfg] SCOPE_CFG.ads
 * @returns {boolean} hide the gun this frame
 */
export function nextGunHidden(ads, hidden, cfg = SCOPE_CFG.ads) {
  const a = safe(ads, 0, 0, 1);
  if (hidden) return a > cfg.gunShow;
  return a >= cfg.gunHide;
}

/**
 * Illuminated reticle brightness from scene luminance in 0..1 (mean of the frame, or the exposure value the
 * caller already tracks): a dot has to be brighter than a sunlit wall and dimmer than the same wall at
 * night, so the curve is concave in luminance.
 * @param {number} luma scene luminance, 0..1
 * @param {object} [cfg] SCOPE_CFG.illum
 * @returns {number} multiplier on the illuminated colour, ~0.55..2.4
 */
export function illumBrightness(luma, cfg = SCOPE_CFG.illum) {
  const l = safe(luma, 0.5, 0, 1);
  return cfg.min + (cfg.max - cfg.min) * Math.pow(l, cfg.gamma);
}

/**
 * How much a black-etched stadia is lifted off black so it stays legible on a dark scene: nearly 0 in
 * daylight (a true black etch) and up to `liftDark` at night. `darken` is how strongly it blocks the scene.
 * @param {number} luma scene luminance, 0..1
 * @param {object} [cfg] SCOPE_CFG.etch
 * @returns {{ lift: number, darken: number }}
 */
export function etchLook(luma, cfg = SCOPE_CFG.etch, out) {
  const l = safe(luma, 0.5, 0, 1);
  const o = out || {};
  o.lift = cfg.liftMin + cfg.liftDark * (1 - l) * (1 - l);
  o.darken = cfg.darken;
  return o;
}

/**
 * One frame of overlay state healed into finite, bounded numbers. Safe on any input: the renderer calls
 * this every frame with whatever the game has, and never allocates or checks anything itself.
 * @param {{ ads?: number, sway?: {xMrad?: number, yMrad?: number}, rateMrad?: number,
 *   luma?: number, blur?: number, hasBlur?: boolean, illumGain?: number, tier?: string, eyeBox?: number,
 *   lensRadius?: number, peripheryDark?: number }} [input] `eyeBox` is the optic's scopeShadow (0..1),
 *   `lensRadius` a fraction of the viewport height (SCOPE_CFG.radius; > 0.5 puts the rim off screen, which
 *   is how an unmagnified optic is presented), `peripheryDark` overrides the tier's darkening
 * @param {object} [out] reuse this object instead of allocating (the renderer passes its own)
 * @param {object} [scratch] reuse these four result objects too: `{ ads, shadow, parallax, etch }`
 * @returns {object} state
 */
export function scopeState(input, out, scratch) {
  const s = input || {};
  const o = out || {};
  const sc = scratch || {};
  const ads = adsTransition(s.ads, SCOPE_CFG.ads, sc.ads);
  const eyeBox = safe(s.eyeBox, 1, 0, 1);
  const shadow = shadowOffset(s.sway, SCOPE_CFG.shadow, eyeBox, sc.shadow);
  const pupil = pupilRadius(shadow.len);
  const px = parallaxOffset(s.rateMrad, SCOPE_CFG.parallax, sc.parallax);
  const luma = safe(s.luma, 0.5, 0, 1);
  const bright = illumBrightness(luma);
  const etch = etchLook(luma, SCOPE_CFG.etch, sc.etch);
  const tier = SCOPE_TIERS[s.tier] ? s.tier : 'high';
  const periph = SCOPE_TIERS[tier].peripheryDark;
  o.ads = ads.ads;
  o.scopeAlpha = ads.scopeAlpha;
  o.reticleAlpha = ads.reticleAlpha;
  o.luma = luma;
  o.eyeBox = eyeBox;
  o.shadowX = shadow.x;
  o.shadowY = shadow.y;
  o.shadowLen = shadow.len;
  o.pupil = pupil;
  o.parallaxX = px.x;
  o.parallaxY = px.y;
  o.blur = safe(s.blur, 0.006, 0, 0.05);
  o.hasBlur = !!s.hasBlur;
  o.illumGain = safe(s.illumGain === undefined ? 1 : s.illumGain, 1, 0, 8) * bright;
  o.etchLift = etch.lift;
  o.etchDarken = etch.darken;
  o.lensRadius = safe(s.lensRadius, SCOPE_CFG.radius, 0.08, 3);
  o.peripheryDark = safe(s.peripheryDark, periph, 0, 1);
  o.tier = tier;
  return o;
}

/**
 * The uniform values a state and a tier produce: a plain object of numbers only, every one finite and in
 * range. The renderer copies these into its (pre-allocated) uniform objects, so this doubles as the test
 * surface for "uniforms are finite".
 * @param {object} state from scopeState()
 * @param {string} [tier]
 * @param {object} [out] reuse this object (its `shadow`, `parallax` and `tint` arrays are written in place)
 * @returns {object} uniform values
 */
export function scopeUniforms(state, tier, out) {
  const id = tier || state.tier;
  const t = SCOPE_TIERS[id] || scopeTier(id);
  const st = state;
  const o = out || { shadow: [0, 0], parallax: [0, 0], tint: [0, 0, 0] };
  const m = SCOPE_CFG.shadow.maxFrac, pm = SCOPE_CFG.parallax.maxFrac;
  o.shadow[0] = safe(st.shadowX, 0, -m, m);
  o.shadow[1] = safe(st.shadowY, 0, -m, m);
  o.parallax[0] = safe(st.parallaxX, 0, -pm, pm);
  o.parallax[1] = safe(st.parallaxY, 0, -pm, pm);
  o.tint[0] = SCOPE_CFG.dirt.tint[0];
  o.tint[1] = SCOPE_CFG.dirt.tint[1];
  o.tint[2] = SCOPE_CFG.dirt.tint[2];
  o.pupil = safe(st.pupil, 1, 0.4, 1);
  o.ca = t.ca;
  o.distort = t.distort;
  o.dirt = t.dirt * safe(st.luma, 0.5, 0, 1) ** 0.25; // coating glare reads strongest in daylight
  o.blur = t.blur * (1 + safe(st.blur, 0.006, 0, 0.05) * 40);
  o.rim = t.rim;
  o.edgeSoft = t.edgeSoft;
  o.peripheryDark = safe(st.peripheryDark, t.peripheryDark, 0, 1);
  o.tubeDark = t.tubeDark;
  o.radius = safe(st.lensRadius, SCOPE_CFG.radius, 0.08, 3);
  o.noiseScale = SCOPE_CFG.dirt.scale;
  o.noiseThreshold = SCOPE_CFG.dirt.threshold;
  o.alpha = safe(st.scopeAlpha, 0, 0, 1);
  return o;
}

/**
 * Reticle layer uniforms for a state (brightness, etch lift, alpha): also all-finite by construction.
 * @param {object} state from scopeState()
 * @param {object} [out] reuse this object
 * @returns {object} uniform values
 */
export function reticleUniforms(state, out) {
  const st = state, o = out || {};
  o.illumGain = safe(st.illumGain, 1, 0, 8);
  o.etchLift = safe(st.etchLift, 0, 0, 1);
  o.etchDarken = safe(st.etchDarken, 0.92, 0, 1);
  o.alpha = safe(st.reticleAlpha, 0, 0, 1);
  return o;
}
