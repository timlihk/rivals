// Pure helpers (no Web Audio) for SOUND2: the space a tail comes from (shooter and listener), the elevation
// cue of the stereo path, the supersonic crack by miss distance, and per-category gain points.
import { LISTEN_SPACE, ELEVATION, PASSBY, CATEGORIES } from './config_audio.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const KEYS = ['open', 'urban', 'indoor', 'room'];

// weight of the listener's own space in the tail of a shot d metres away (0 next to the listener)
export const listenerShare = (d) => LISTEN_SPACE.share * clamp01(d / LISTEN_SPACE.at);

// blend the shooter's space weights src with the listener's lis (both { open, urban, indoor, room }) into
// out for a shot d metres away; a missing lis leaves src as it is
export function blendSpace(src, lis, d, out = {}) {
  const k = lis ? listenerShare(d) : 0;
  for (const s of KEYS) out[s] = (src[s] || 0) * (1 - k) + (lis ? lis[s] || 0 : 0) * k;
  return out;
}

// cutoff multiplier for a source dy metres above (negative: below) the listener at distance d, stereo path
export function elevationCut(dy, d) {
  const E = ELEVATION;
  if (!(dy < -E.min) || !(d > 0)) return 1;
  return 1 - E.below * clamp01((-dy / d) / E.steep);
}

// peak of a supersonic crack for a miss of m metres, 0 beyond PASSBY.crack
export function crackGain(miss) {
  const P = PASSBY;
  if (!(miss >= 0) || miss > P.crack) return 0;
  return P.gain * Math.min(1, Math.pow(P.ref / Math.max(miss, 1e-3), P.fall));
}

// which crack variant (0 short .. n-1 long N-wave) a miss of m metres uses
export function crackVariant(miss, n) {
  let i = 0;
  for (const b of PASSBY.bins) if (miss >= b) i++;
  return Math.min(n - 1, i);
}

// does a round at speed (m/s) passing m metres away make a sound at all?
export const passAudible = (miss, speed) => (speed > PASSBY.sonic ? miss <= PASSBY.crack : miss <= PASSBY.whizMax);

// category gain points: a fresh table of 1s, and a validated setter (false for an unknown name or a bad value)
export const catTable = () => Object.fromEntries(CATEGORIES.map((c) => [c, 1]));
export function setCat(table, name, v) {
  const x = Number(v);
  if (!Object.prototype.hasOwnProperty.call(table, name) || !Number.isFinite(x)) return false;
  table[name] = x < 0 ? 0 : x > 2 ? 2 : x;
  return true;
}
