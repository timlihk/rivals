// The recorded sound pack (optional `audio` asset pack): MP3 files read from the
// pack reader and decoded lazily, a few per frame, never all at once. get(key) is synchronous: an AudioBuffer
// once decoded, else null (and the key is queued), so every caller keeps its embedded / synthesised fallback
// and nothing ever waits on the pack. A file that fails to decode stays null. Decoded memory is counted and
// capped (PACK_AUDIO.budgetMB); ambience a map no longer needs is released (src/audio_ambience.js).
import { PACK_AUDIO } from './config_audio.js';

// decode order: what a firefight needs first, ambience last
const ORDER = ['gun', 'far', 'tail', 'mech', 'impact', 'explo', 'step', 'voice', 'ui', 'sting', 'bed', 'amb'];
export function categoryOf(key) {
  const p = key.slice(0, key.indexOf('_'));
  return p === 'imp' || p === 'rico' ? 'impact' : p === 'debris' ? 'explo' : p;
}
// trimmed at the onset (layered with synthesised transients); everything else plays as cut
const TRIM = { gun: 1, mech: 1, impact: 1 };

export class AudioPack {
  // sys: AudioSys (ctx, bank); reader: asset pack reader (names, getArrayBuffer); decode: (ArrayBuffer) =>
  // Promise<AudioBuffer|null> (defaults to the bank's promise + callback decode)
  constructor(sys, reader, decode = null) {
    this.sys = sys;
    this.reader = reader;
    this.decodeFn = decode || ((ab) => sys.bank._decodeOne(ab));
    this.keys = new Set();
    for (const n of (reader && reader.names ? reader.names() : [])) {
      if (n.startsWith(PACK_AUDIO.prefix) && n.endsWith(PACK_AUDIO.ext)) this.keys.add(n.slice(PACK_AUDIO.prefix.length, -PACK_AUDIO.ext.length));
    }
    this.bufs = new Map();      // key -> AudioBuffer
    this.gains = new Map();     // key -> level that brings it to its category's RMS
    this.failed = new Set();
    this.pending = new Map();   // key -> Promise
    this.queue = [];            // keys waiting, in ORDER
    this.bytes = 0; this.decodeMs = 0; this.decodes = 0; this.peakBytes = 0;
  }

  has(key) { return this.keys.has(key); }
  gain(key) { return this.gains.get(key) || 1; }

  // decoded buffer or null; a known, undecoded key is queued
  get(key) {
    const b = this.bufs.get(key);
    if (b) return b;
    if (this.keys.has(key) && !this.failed.has(key) && !this.pending.has(key)) this.want([key]);
    return null;
  }

  // queue keys (unknown / failed / decoded ones are skipped), keeping the category order
  want(keys) {
    let added = false;
    for (const k of keys) {
      if (!this.keys.has(k) || this.failed.has(k) || this.bufs.has(k) || this.pending.has(k) || this.queue.indexOf(k) !== -1) continue;
      this.queue.push(k); added = true;
    }
    if (added) this.queue.sort((a, b) => ORDER.indexOf(categoryOf(a)) - ORDER.indexOf(categoryOf(b)));
  }

  // every one-shot set (guns, tails, far, handling, impacts, explosions, voices, UI); ambience and footsteps are
  // asked per map (src/audio_ambience.js, src/audio_step_rec.js)
  wantCore() { this.want([...this.keys].filter((k) => { const c = categoryOf(k); return c !== 'bed' && c !== 'amb' && c !== 'step'; })); }

  // start up to maxPerFrame decodes (per frame from AudioSys.update); true while work remains
  tick(maxPerFrame = PACK_AUDIO.perFrame) {
    let started = 0;
    while (this.queue.length && started < maxPerFrame && this.pending.size < PACK_AUDIO.inFlight) {
      if (this.bytes > PACK_AUDIO.budgetMB * 1048576) { this.queue.length = 0; break; }
      this._start(this.queue.shift());
      started++;
    }
    return this.queue.length > 0 || this.pending.size > 0;
  }

  // decode keys now (tools and tests): resolves when each has settled
  load(keys) { return Promise.all(keys.map((k) => this.bufs.get(k) || this.pending.get(k) || (this.keys.has(k) && !this.failed.has(k) ? this._start(k) : null))); }

  _start(key) {
    const t0 = now();
    let ab = null;
    try { ab = this.reader.getArrayBuffer(PACK_AUDIO.prefix + key + PACK_AUDIO.ext); } catch (e) { ab = null; }
    const p = (ab ? Promise.resolve(this.decodeFn(ab)).catch(() => null) : Promise.resolve(null)).then((b) => {
      this.pending.delete(key);
      if (!b || !b.length || this.released) { if (!this.released) this.failed.add(key); return null; }
      const out = this._prepare(key, b);
      this.bufs.set(key, out);
      this.bytes += out.length * out.numberOfChannels * 4;
      this.peakBytes = Math.max(this.peakBytes, this.bytes);
      this.decodes++;
      this.decodeMs += now() - t0;
      return out;
    });
    this.pending.set(key, p);
    return p;
  }

  // onset trim for layered one-shots, and the level that brings the file to its category's RMS
  _prepare(key, b) {
    const cat = categoryOf(key), bank = this.sys.bank;
    let out = b;
    if (TRIM[cat] && bank && bank._trim) out = bank._trim(b);
    const target = PACK_AUDIO.norm[cat];
    if (Number.isFinite(target)) this.gains.set(key, normGain(out.getChannelData(0), out.sampleRate, target));
    return out;
  }

  release(keys) {
    for (const k of keys) {
      const b = this.bufs.get(k);
      if (!b) { const i = this.queue.indexOf(k); if (i !== -1) this.queue.splice(i, 1); continue; }
      this.bytes -= b.length * b.numberOfChannels * 4;
      this.bufs.delete(k);
    }
  }

  dispose() { this.released = true; this.queue.length = 0; this.bufs.clear(); this.bytes = 0; }

  stats() {
    return { files: this.keys.size, decoded: this.bufs.size, failed: this.failed.size, queued: this.queue.length, pending: this.pending.size,
      mb: +(this.bytes / 1048576).toFixed(2), peakMb: +(this.peakBytes / 1048576).toFixed(2), decodeMs: +this.decodeMs.toFixed(1) };
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// gain that brings the loudest PACK_AUDIO.normMs window of x to `targetDb` RMS, clamped
export function normGain(x, sr, targetDb) {
  const w = Math.max(1, Math.round(sr * PACK_AUDIO.normMs / 1000)), hop = Math.max(1, w >> 1);
  let best = 0;
  for (let s = 0; s < x.length; s += hop) {
    let e = 0;
    const end = Math.min(x.length, s + w);
    for (let i = s; i < end; i++) e += x[i] * x[i];
    if (e > best) best = e;
    if (end === x.length) break;
  }
  const rms = Math.sqrt(best / Math.min(w, x.length));
  if (!(rms > 1e-6)) return 1;
  const d = Math.max(-PACK_AUDIO.normClamp, Math.min(PACK_AUDIO.normClamp, targetDb - 20 * Math.log10(rms)));
  return Math.pow(10, d / 20);
}
