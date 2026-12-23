// The radio around a callout: a key-up click with a squelch burst, a faint static bed while the line lasts and a
// release tail, rendered once (warm(), in the match warm-up) into buffers and played on the game's UI bus, so a
// line costs two or three buffer sources and gains, never a decode. The samples are made here, in code.
//   renderRadio(kind, cfg, rnd) -> Float32Array   pure (tests): 'in' | 'out' | 'bed'
//   new Radio(audioSys): warm(), keyIn(vol), keyOut(vol), bed(vol) -> stop function
import { VOICE_RADIO } from './config_voice.js';

// one-pole coefficient for a cutoff f at sample rate r
const pole = (f, r) => Math.exp(-2 * Math.PI * f / r);

export function renderRadio(kind, cfg = VOICE_RADIO, rnd = Math.random) {
  const r = cfg.rate;
  const secs = kind === 'in' ? cfg.clickSecs : kind === 'out' ? cfg.tailSecs : cfg.bedSecs;
  const n = Math.max(1, Math.round(secs * r)), out = new Float32Array(n);
  const hp = pole(cfg.bandLo, r), lp = pole(cfg.bandHi, r), norm = Math.tanh(cfg.drive);
  let lo = 0, hi = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / r;
    const w = rnd() * 2 - 1;
    lo = hp * lo + (1 - hp) * w;          // low-passed copy, subtracted: the high-pass
    const band = w - lo;
    hi = lp * hi + (1 - lp) * band;       // then the low-pass: a band of squelch noise
    let env;
    if (kind === 'in') env = (t < 0.004 ? 1.6 : 0) + Math.exp(-t / 0.025);
    else if (kind === 'out') env = Math.exp(-t / 0.06) + (t > secs - 0.012 ? 1.4 : 0);
    else env = 0.6 + 0.4 * Math.sin(2 * Math.PI * 3.1 * t) * Math.sin(2 * Math.PI * 0.7 * t);
    const x = 0.95 * Math.tanh(cfg.drive * hi * env * 3) / norm; // under full scale
    out[i] = 0.5 * (x + prev); prev = x;  // a soft smoothing of the clipped edge
  }
  if (kind === 'bed') { const f = Math.min(n >> 1, Math.round(r * 0.02)); for (let i = 0; i < f; i++) { const g = i / f; out[i] *= g; out[n - 1 - i] *= g; } }
  return out;
}

export class Radio {
  constructor(sys, cfg = VOICE_RADIO) {
    this.sys = sys; this.cfg = cfg;
    this.buf = null;
  }

  ready() { return !!(this.buf && this.sys && this.sys.ctx && this.sys.uiBus); }

  warm() {
    const ctx = this.sys && this.sys.ctx;
    if (this.buf || !ctx || !ctx.createBuffer) return;
    const make = (kind) => {
      const data = renderRadio(kind, this.cfg);
      const b = ctx.createBuffer(1, data.length, this.cfg.rate);
      b.copyToChannel ? b.copyToChannel(data, 0) : b.getChannelData(0).set(data);
      return b;
    };
    this.buf = { in: make('in'), out: make('out'), bed: make('bed') };
  }

  _play(buf, gain, loop) {
    if (!this.ready() || gain <= 0.001) return null;
    const ctx = this.sys.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.loop = !!loop;
    g.gain.value = gain;
    s.connect(g); g.connect(this.sys.uiBus);
    s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) { /* already */ } };
    s.start();
    return s;
  }

  keyIn(vol) { this._play(this.buf && this.buf.in, this.cfg.inGain * vol, false); }
  keyOut(vol) { this._play(this.buf && this.buf.out, this.cfg.outGain * vol, false); }

  // the static under a line; returns the function that ends it
  bed(vol) {
    const s = this._play(this.buf && this.buf.bed, this.cfg.bedGain * vol, true);
    return () => { if (s) { try { s.stop(); } catch (e) { /* stopped */ } } };
  }
}
