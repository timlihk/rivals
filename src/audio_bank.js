// The sound bank: AudioBuffers rendered once from the pure recipes (src/audio_synth*.js) plus the
// decoded CC0 recordings (src/audio_samples_data.js). Buffers are made on first use, or ahead of time in
// small slices (warm) so a frame never pays for more than a few milliseconds of synthesis.
import { rng, filter, removeDC } from './audio_dsp.js';
import { mechClick, thump, gunBody, crack, whiz, ricochet, impact, IMPACT_MATERIALS } from './audio_synth.js';
import { stepPart, waterPart, gear, bodyFall, casing } from './audio_synth_steps.js';
import { breakSound } from './audio_synth_break.js';
import { GUNS_AUDIO, SHOT_VARIANTS } from './config_audio.js';
import { STEP_BANK } from './config_steps.js';
import { SAMPLES } from './audio_samples_data.js';

const LO_SR = 24000;            // sounds without much above 10 kHz are rendered at this rate
const FX_VARIANTS = 3;
const CASES = ['rifle', 'r762', 'shell', 'lapua', 'magnum', 'compact', 'heavy'];
// (the last three: a wall breached, a timber wall split, a block coming down (src/struct.js). Long buffers: made
// when first heard, the collapse cost 17-21 ms in the frame the block came down)
const BREAKS = [['glass', 1], ['glass', 2], ['vglass', 1], ['vglass', 2], ['crate', 1], ['pallet', 1], ['tyre', 1], ['lamp', 1], ['breach', 2], ['timber', 2], ['collapse', 2]];  // spent case types (src/config_gunfeel.js CASINGS)

function b64bytes(s) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

export class SoundBank {
  constructor(ctx) {
    this.ctx = ctx;
    this.sr = ctx.sampleRate;
    this.lo = this._rateOk(LO_SR) ? LO_SR : this.sr;
    this.cache = new Map();
    this.samples = {};           // decoded recordings by key
    this.queue = [];
    this.later = [];             // second in line: what the map may need beyond the plan (planLater)
    this.genMs = 0;              // total synthesis time (for measurement)
  }

  _rateOk(sr) { try { this.ctx.createBuffer(1, 1, sr); return true; } catch (e) { return false; } }

  // AudioBuffer from a Float32Array at sample rate sr
  _make(x, sr) {
    const b = this.ctx.createBuffer(1, x.length, sr);
    if (b.copyToChannel) b.copyToChannel(x, 0); else b.getChannelData(0).set(x);
    return b;
  }

  get(key, sr, gen) {
    let b = this.cache.get(key);
    if (!b) {
      const t0 = performance.now();
      b = this._make(gen(rng(hash(key))), sr);
      this.genMs += performance.now() - t0;
      this.cache.set(key, b);
    }
    return b;
  }

  // ------------------------------------------------------------------ recordings
  async decode() {
    const jobs = Object.entries(SAMPLES).map(([k, s]) => this._decodeOne(b64bytes(s)).then((b) => { if (b) this.samples[k] = this._trim(b); }));
    await Promise.all(jobs);
    return Object.keys(this.samples).length;
  }

  _trim(b) {
    const x = trimOnset(b);
    return x === b ? b : this._make(x, b.sampleRate);
  }

  // Promise form on a copy of the bytes. Passing callbacks as well makes older WebKit detach
  // the buffer and reject the promise (the sample is then dropped). Callbacks are the fallback.
  _decodeOne(ab) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (b) => { if (!settled) { settled = true; resolve(b || null); } };
      const fail = () => done(null);
      const slice = () => { try { return ab.slice(0); } catch (e) { return ab; } };
      try {
        const p = this.ctx.decodeAudioData(slice());
        if (p && typeof p.then === 'function') {
          p.then((b) => done(b), () => this._decodeCb(slice(), done, fail));
          return;
        }
      } catch (e) { /* no promise form, or the callback form threw on a one-arg call */ }
      this._decodeCb(slice(), done, fail);
    });
  }

  _decodeCb(buf, done, fail) {
    try {
      const p = this.ctx.decodeAudioData(buf, (b) => done(b), fail);
      if (p && typeof p.then === 'function') p.then((b) => done(b), fail);
    } catch (e) { fail(); }
  }

  // a weapon's main layer: its recording (re-shaped if the recipe asks), or a synthesised body
  body(kind) {
    const G = GUNS_AUDIO[kind];
    const s = G && this.samples[G.sample];
    if (!s) return this.get('body:' + kind, this.sr, (r) => gunBody(this.sr, r, kind === 'sniper' ? 1.6 : kind === 'shotgun' ? 1.4 : 1));
    if (!G.shape) return s;
    return this.get('shaped:' + kind, s.sampleRate, () => shape(s.getChannelData(0), s.sampleRate, G.shape));
  }

  far() { return this.samples.far || this.get('farSynth', this.lo, (r) => { const x = gunBody(this.lo, r, 1.8); filter(x, 'lp', 1200, 0.7, this.lo); return x; }); }
  handling(name) { return this.samples[name] || null; }

  mech(kind, i) { return this.get(`mech:${kind}:${i}`, this.sr, (r) => mechClick(this.sr, r, GUNS_AUDIO[kind].mech)); }
  thump(kind, i) { return this.get(`thump:${kind}:${i}`, this.lo, (r) => thump(this.lo, r, GUNS_AUDIO[kind].thump)); }
  crack(i) { return this.get('crack:' + i, this.sr, (r) => crack(this.sr, r, 0.25 + 0.15 * i)); }
  whiz(i) { return this.get('whiz:' + i, this.lo, (r) => whiz(this.lo, r)); }
  ricochet(i) { return this.get('ric:' + i, this.sr, (r) => ricochet(this.sr, r)); }
  impact(mat, i) { return this.get(`imp:${mat}:${i}`, this.sr, (r) => impact(this.sr, r, mat)); }
  // one contact of a footstep: part heel | toe | land, variant i (src/config_steps.js STEP_BANK)
  step(surface, part, i) { return this.get(`step:${surface}:${part}:${i}`, this.lo, (r) => stepPart(this.lo, r, surface, part, i)); }
  water(depthKind, part, i) {
    if (depthKind === 'ankle') return this.step('water', part, i);
    return this.get(`water:${depthKind}:${part}:${i}`, this.lo, (r) => waterPart(this.lo, r, depthKind, part, i));
  }
  // A one-off buffer (weather painted onto a step). Not cached: it depends on where the foot landed.
  wrap(x, sr) { return this._make(x, sr); }
  gear(i) { return this.get('gear:' + i, this.lo, (r) => gear(this.lo, r)); }
  bodyFall(surface, i) { return this.get(`fall:${surface}:${i}`, this.lo, (r) => bodyFall(this.lo, r, surface)); }
  breaking(kind, level, i) { return this.get(`brk:${kind}:${level}:${i}`, this.sr, (r) => breakSound(this.sr, r, kind, level)); }
  casing(surface, type, i, single = false) { return this.get(`case:${surface}:${type}:${i}:${single ? 1 : 0}`, this.sr, (r) => casing(this.sr, r, surface, type, single)); }

  // ------------------------------------------------------------------ ahead-of-time rendering
  // queue everything a match is likely to need: guns, steps on the map's surfaces, cracks and impacts
  plan(surfaces) {
    const q = this.queue;
    for (const k of Object.keys(GUNS_AUDIO)) {
      q.push(() => this.body(k));
      for (let i = 0; i < SHOT_VARIANTS; i++) { q.push(() => this.mech(k, i)); q.push(() => this.thump(k, i)); }
    }
    q.push(...this.stepPlan(surfaces));
    for (let i = 0; i < FX_VARIANTS; i++) {
      q.push(() => this.crack(i)); q.push(() => this.whiz(i)); q.push(() => this.gear(i)); q.push(() => this.ricochet(i));
      for (const m of IMPACT_MATERIALS) q.push(() => this.impact(m, i));
      for (const t of CASES) q.push(() => this.casing(surfaces[0], t, i, true));
      q.push(() => this.bodyFall(surfaces[0], i));
      if (i < 2) for (const [k, l] of BREAKS) q.push(() => this.breaking(k, l, i));
    }
  }

  // jobs that render the footstep bank of these surfaces: every heel, toe and landing variant
  stepPlan(surfaces) {
    const jobs = [];
    for (const s of surfaces) for (const part of Object.keys(STEP_BANK)) for (let i = 0; i < STEP_BANK[part]; i++) jobs.push(() => this.step(s, part, i));
    if (surfaces.includes('water')) {
      for (const dk of ['film', 'knee']) for (const part of Object.keys(STEP_BANK)) for (let i = 0; i < STEP_BANK[part]; i++) jobs.push(() => this.water(dk, part, i));
    }
    return jobs;
  }

  // After the plan, in this order: the body falls on the planned surfaces (the plan has the first
  // surface's only), then the steps and body falls of the map's other surfaces (src/audio_surfaces.js).
  // Not part of `queue`: loading waits for the plan, never for these; they render a frame at a time after
  // it. Replaces what an earlier map left.
  planLater(planned, others = []) {
    const jobs = [], falls = (s) => { for (let i = 0; i < FX_VARIANTS; i++) jobs.push(() => this.bodyFall(s, i)); };
    for (const s of planned.slice(1)) falls(s);
    for (const s of others) {
      if (planned.includes(s)) continue;
      jobs.push(...this.stepPlan([s]));
      falls(s);
    }
    this.later = jobs.filter(Boolean);
    return jobs.length;
  }

  pending() { return this.queue.length + this.later.length; }

  // render queued buffers for up to budget ms (the plan first); returns true while work remains
  warm(budget) {
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      const job = this.queue.length ? this.queue.shift() : this.later.shift();
      if (!job) break;
      job();
    }
    return this.pending() > 0;
  }
}
export const FX_N = FX_VARIANTS;

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// restore the punch of a heavily limited recording: hold, then an exponential decay
export function shape(src, sr, [hold, tau]) {
  const x = Float32Array.from(src), h = Math.round(hold * sr);
  for (let i = h; i < x.length; i++) x[i] *= Math.exp(-(i - h) / (tau * sr));
  return removeDC(x);
}

// drop the decoder's leading silence (MP3 encoder delay is not trimmed by every browser) and any DC
function trimOnset(b) {  // -> b itself, or a trimmed Float32Array
  const x = b.getChannelData(0);
  let pk = 0;
  for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
  let s = 0;
  while (s < x.length && Math.abs(x[s]) < pk * 0.004) s++;
  s = Math.max(0, s - Math.round(b.sampleRate * 0.001));
  if (s === 0) { removeDC(x); return b; }
  const out = new Float32Array(x.length - s);
  out.set(x.subarray(s));
  removeDC(out);
  return out;
}
