// The photograph pass: per-map trims of the shared lighting rig (src/sky.js applies them after a map's own look
// table), found by putting eye-height frames of every map next to photographs of comparable places in comparable
// light. They sit here, not in the maps' tables, so the maps' own files stay as authored.
//   ev    stops on the map's exposure. A camera exposes a daylit scene so that its average lands near mid-grey; the
//         bright-surfaced maps (white village houses, pale paving, a school's plaster) stood a stop or more above
//         that, which pressed sunlit and shaded walls together in the shoulder of the curve.
//   sky   gain on the image-based sky light. Where it stood too high against the sun, shadows were a faint grey
//         wash and every face was equally lit.
//   sun   gain on the sun's direct light.
//   sat   gain on the map's saturation (a low sun through dust tinted everything one orange).
//   curve added to the map's film curve (src/tone_curve.js mapContrast: +0.1 is about 14 % more contrast round
//         mid-grey). A photograph of a sunlit place runs from near-black to near-white; the frames did not.
// Measured on the fixed camera frames (upper part of the frame, weapon
// excluded): the geometric mean of display-linear luminance before -> after is in the report.
export const PHOTO_TRIM = Object.freeze({
  pier: { ev: 0.15, sky: 1, sun: 1, sat: 1, curve: 0.06 },
  bridge: { ev: -0.2, sky: 0.75, sun: 1, sat: 1, curve: 0.05 },
  port: { ev: 0.15, sky: 1, sun: 1, sat: 0.92, curve: 0.06 },
  town: { ev: 0.2, sky: 1, sun: 1, sat: 0.85, curve: 0.06 },
  hkcentral: { ev: 0.4, sky: 1, sun: 1, sat: 0.9, curve: 0.04 },
  namwai: { ev: -0.9, sky: 0.75, sun: 1, sat: 1, curve: 0.07 },
  oceanpark: { ev: -1.1, sky: 0.7, sun: 1, sat: 1, curve: 0.07 },
  school: { ev: -0.9, sky: 0.8, sun: 1, sat: 1, curve: 0.05 },
  peak: { ev: 0.15, sky: 1, sun: 1, sat: 1, curve: 0.06 },
});

const NONE = Object.freeze({ ev: 0, sky: 1, sun: 1, sat: 1, curve: 0 });
const KEYS = { pev: 'ev', psky: 'sky', psun: 'sun', psat: 'sat', pao: 'ao', paor: 'aoRadius', pbias: 'bias', pnb: 'normalBias', pcurve: 'curve' };
const LIMIT = { ev: [-3, 3], sky: [0, 4], sun: [0, 4], sat: [0, 2], ao: [0, 2.5], aoRadius: [0.1, 3], bias: [0, 2], normalBias: [0, 2], curve: [-0.2, 0.3] };

// ?pev= / ?psky= / ?psun= / ?psat= / ?pcurve= replace a trim for look development (numbers only, clamped); ?pao= / ?paor=
// replace PHOTO_AO's strength and radius, ?pbias= / ?pnb= PHOTO_SHADOW's two gains.
export function parsePhotoParams(search) {
  const out = {};
  let q;
  try { q = new URLSearchParams(search || ''); } catch { return out; }
  for (const [param, key] of Object.entries(KEYS)) {
    const raw = q.get(param);
    if (raw === null || raw === '') continue;
    const v = Number(raw);
    if (Number.isFinite(v)) out[key] = Math.min(LIMIT[key][1], Math.max(LIMIT[key][0], v));
  }
  return out;
}

// Release builds strip the URL overrides with the look-development harness (build.mjs __LOOKDEV__), so a player
// cannot brighten the shadows an opponent hides in.
const URL_TRIM = (typeof __LOOKDEV__ === 'undefined' || __LOOKDEV__) ? parsePhotoParams(globalThis.location?.search) : {};

// The trim in force for a map: its table entry (none for an unknown map) with any URL override on top.
export function photoTrim(mapId, override = URL_TRIM) {
  const t = { ...NONE, ...(PHOTO_TRIM[mapId] || {}) };
  for (const k of Object.keys(NONE)) if (override[k] !== undefined) t[k] = override[k];
  return t;
}

// Applies a trim to the values a look table has just set. Pure: returns the new values.
export function trimLook(look, trim) {
  return {
    sun: look.sun * trim.sun,
    sky: look.sky * trim.sky,
    exposure: look.exposure * Math.pow(2, trim.ev),
    sat: look.sat * trim.sat,
  };
}

// Screen-space ambient occlusion of the presets that have it (High; src/post.js): strength of the multiply (1 = the
// pass's own result) and the world radius in metres of the horizon search.
export const PHOTO_AO = Object.freeze({ strength: 1, radius: 0.55 });
export function photoAo(override = URL_TRIM) {
  return { strength: override.ao ?? PHOTO_AO.strength, radius: override.aoRadius ?? PHOTO_AO.radius };
}

// The sun's shadow map (src/sky.js): gains on its depth bias and on its normal offset. The depth bias pushes every
// shadow away from what casts it along the light; under a low sun that showed as a strip of sunlit ground between
// a wall's foot and its shadow, so things stood beside their shadows instead of in them.
export const PHOTO_SHADOW = Object.freeze({ bias: 0.2, normalBias: 1 });
export function photoShadow(override = URL_TRIM) {
  return { bias: override.bias ?? PHOTO_SHADOW.bias, normalBias: override.normalBias ?? PHOTO_SHADOW.normalBias };
}
