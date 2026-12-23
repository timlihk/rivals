// Variation for recorded sets (pure, no Web Audio): a picker that never plays the same variant twice running
// (or within the last few picks), the class and recorded body set of every firearm id, and the independent
// per-layer jitter of one shot (level, rate, start offset). Used by src/audio_events.js and audio_ambience.js.
import { GUN_CLASS, GUN_TUNE, CLASS_AUDIO, JITTER, FAR_SETS, GUN_SETS } from './config_audio.js';

// pick(key, n, rnd, avoid = 1): an index in 0..n-1 not among the last `avoid` picks of `key` (when n allows)
export class Picker {
  constructor() { this.hist = new Map(); }
  pick(key, n, rnd, avoid = 1) {
    if (!(n > 0)) return -1;
    let h = this.hist.get(key);
    if (!h) { h = []; this.hist.set(key, h); }
    const keep = Math.min(avoid, n - 1);
    let i = Math.floor(rnd() * n);
    if (i >= n) i = n - 1;
    for (let k = 0; k < n && h.indexOf(i) !== -1 && h.length - h.lastIndexOf(i) <= keep; k++) i = (i + 1) % n;
    h.push(i);
    if (h.length > 8) h.shift();
    return i;
  }
  // an item of list (null when empty)
  item(key, list, rnd, avoid = 1) { return list && list.length ? list[this.pick(key, list.length, rnd, avoid)] : null; }
}

export const gunClass = (id) => GUN_CLASS[id] || null;
export const classAudio = (id) => CLASS_AUDIO[GUN_CLASS[id]] || null;

// pack keys of the recorded bodies this gun id prefers (gun_<id>_<n>; EMBEDDED = its embedded recording)
export const EMBEDDED = '*';
const bodyKeys = {};
export function gunBodies(id) {
  if (bodyKeys[id]) return bodyKeys[id];
  const c = GUN_CLASS[id], t = GUN_TUNE[id];
  const list = c && t ? t.v.filter((n) => n >= 0 && n <= GUN_SETS.variants).map((n) => (n ? `gun_${id}_${n}` : EMBEDDED)) : [];
  bodyKeys[id] = list;
  return list;
}

export function farKeys(id) { const a = classAudio(id); return a ? FAR_SETS[a.far] || [] : []; }

const db = (rnd, range) => Math.pow(10, ((rnd() * 2 - 1) * range) / 20);
const spread = (rnd, k) => 1 + (rnd() * 2 - 1) * k;

// independent jitter of the three layers of one shot, into out (no allocation)
export function shotJitter(rnd, out = {}) {
  const J = JITTER, ms = J.offsetMs / 1000;
  out.bodyGain = db(rnd, J.bodyDb); out.bodyRate = spread(rnd, J.rate); out.bodyAt = rnd() * ms;
  out.mechGain = db(rnd, J.mechDb); out.mechRate = spread(rnd, J.mechRate); out.mechAt = rnd() * ms;
  out.subGain = db(rnd, J.subDb); out.subRate = spread(rnd, J.subRate); out.subAt = rnd() * ms;
  return out;
}
