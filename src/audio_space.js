// Pure spatial maths for the audio engine (no Web Audio / THREE / DOM): distance gain, sound-travel
// delay, air absorption, layer crossfades, reverb send, occlusion and indoor-ness, voice priority.
import { SPACE } from './config_audio.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// 1 at d <= a, 0 at d >= b, smooth between
export const fadeBetween = (d, a, b) => { const t = clamp01((d - a) / (b - a)); return 1 - t * t * (3 - 2 * t); };

// inverse-distance gain from the reference distance; reach > 1 = a louder source that carries further
export function distGain(d, reach = 1) {
  const r = SPACE.ref * reach;
  return d <= r ? 1 : r / (r + SPACE.roll * (d - r));
}

export const travelDelay = (d) => Math.min(SPACE.maxDelay, Math.max(0, d) / SPACE.c);

// the frequency at which air has absorbed 3 dB over d metres (see SPACE.air)
export function airCutoff(d) {
  const A = SPACE.air;
  if (!(d > 0)) return A.near;
  const f = A.refHz * Math.pow(3 / (A.dbPerM * d), 1 / A.exp);
  return Math.max(A.min, Math.min(A.near, f));
}

export function reverbSend(d) {
  const S = SPACE.send;
  return S.near + (S.far - S.near) * clamp01(d / S.at);
}

// occlusion state from two rays: direct (eye to source) and over (eye raised to source raised).
// 0 = clear, 0.5 = partial (sound bends over the obstacle), 1 = blocked.
export const occlusionLevel = (directClear, overClear) => (directClear ? 0 : overClear ? 0.5 : 1);

// {gain, cutoff} multipliers for an occlusion level
export function occlusion(level, out) {
  const O = SPACE.occl;
  const u = clamp01(level) * 2;
  if (u < 1) {
    out.gain = 1 + u * (O.partialGain - 1);
    out.cutoff = SPACE.air.near * (O.partialCutoff / SPACE.air.near) ** u;
  } else {
    out.gain = O.partialGain + (u - 1) * (O.gain - O.partialGain);
    out.cutoff = O.partialCutoff * (O.cutoff / O.partialCutoff) ** (u - 1);
  }
  return out;
}

// is a source behind the listener? fwd = listener forward on the ground (unit), d = direction to source
export function behindness(fx, fz, dx, dz) {
  const l = Math.hypot(dx, dz) || 1;
  return clamp01(-(fx * dx + fz * dz) / l);
}

// a voice's priority: estimated loudness times its class weight
export const priority = (weight, gain) => weight * Math.max(1e-4, gain);

// all the distance-dependent numbers for one sound at distance d (metres), into out
export function spatial(d, reach, out) {
  out.gain = distGain(d, reach);
  out.delay = travelDelay(d);
  out.cutoff = airCutoff(d / Math.sqrt(reach));
  out.mech = fadeBetween(d, SPACE.mech[0], SPACE.mech[1]);
  out.thump = fadeBetween(d, SPACE.thump[0], SPACE.thump[1]);
  out.near = fadeBetween(d, SPACE.far[0] * reach, SPACE.far[1] * reach);
  out.send = reverbSend(d);
  return out;
}
