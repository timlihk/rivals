// Paint weather onto a dry footstep buffer. A zero climate (dry ground, or rain
// under a roof) returns the same array. Anything else is a copy: the bank buffer
// is never written. The first STEP_WEATHER.matchMs is scaled back to the dry
// RMS, so average loudness stays put while the spectrum and the tail change.
// The snow crunch after that window is what lengthens the decay.
import { STEP_WEATHER } from './config_steps.js';
import { STEP_CLASS } from './step_climate.js';

// Integer mix, not a linear ramp: consecutive samples have to be uncorrelated
// or the splash and the snow crunch collapse to a hum.
function hash(i) {
  let h = Math.imul(i + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1;
}

function rms(x, n) {
  let e = 0;
  for (let i = 0; i < n; i++) e += x[i] * x[i];
  return Math.sqrt(e / Math.max(1, n));
}

function peak(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; }
  return p;
}

const quiet = (c) => (c.wet || 0) < 1e-4 && (c.snow || 0) < 1e-4 && (c.thin || 0) < 1e-4 && (c.puddle || 0) < 1e-4;

// one-pole lowpass blend. mix 0 leaves x alone, 1 replaces it with the lowpass.
function dull(x, y, sr, hz, mix) {
  if (mix < 0.001) return;
  const a = 1 - Math.exp(-2 * Math.PI * hz / sr);
  let lp = 0;
  for (let i = 0; i < y.length; i++) { lp += a * (y[i] - lp); y[i] = y[i] * (1 - mix) + lp * mix; }
}

export function colourStep(x, sr, c, surface, stair = false) {
  if (!c || (quiet(c) && !stair)) return x;
  const cls = STEP_CLASS[surface] || STEP_CLASS.concrete;
  if (cls.skip && !stair) return x;
  const W = STEP_WEATHER;
  const wet = c.wet || 0, snow = c.snow || 0, thin = c.thin || 0, puddle = c.puddle || 0;
  const y = new Float32Array(x);
  const n = y.length;
  const snowAmt = snow + thin * 0.55;
  if (snowAmt > 0.001) {
    const cut = cls.ring ? W.snowCut.ring : cls.hard ? W.snowCut.hard : W.snowCut.soft;
    const muf = snow * (cls.ring ? W.snowMuf.ring : cls.hard ? W.snowMuf.hard : W.snowMuf.soft) + thin * W.snowMuf.thin;
    dull(x, y, sr, cut, Math.min(1, muf));
    const th = W.thump * snowAmt, sq = W.squeak * (thin + snow * 0.25);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (t > W.matchMs / 1000) break;
      y[i] += Math.sin(2 * Math.PI * 78 * t) * Math.exp(-t / 0.035) * th;
      if ((i % Math.round(sr * 0.013)) === 0) y[i] += hash(i + 17) * Math.exp(-t / 0.018) * sq;
    }
  }
  if (wet > 0.001 || puddle > 0.001) {
    if (cls.grit) dull(x, y, sr, W.gritHz, Math.min(1, W.gritWet * wet));
    const slap = (cls.squelch ? W.squelchSlap : W.slap) * wet;
    const squ = cls.squelch ? W.squelch * wet : 0;
    const bright = cls.bright ? W.bright * wet : 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (t > 0.08) break;
      const nse = hash(i + 9);
      if (t < 0.008) y[i] += nse * slap * (1 - t / 0.008);
      if (squ) y[i] += Math.sin(2 * Math.PI * 160 * t) * Math.exp(-t / 0.055) * squ;
      if (bright && t < 0.01) y[i] += nse * bright * Math.exp(-t / 0.003);
    }
  }
  if (stair && surface === 'metal' && snow < W.stairSnow) {
    const g = W.stair * (1 - snow / W.stairSnow);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (t > 0.18) break;
      const e = Math.exp(-t / 0.055);
      y[i] += (Math.sin(2 * Math.PI * 1860 * t) * 0.6 + Math.sin(2 * Math.PI * 2740 * t) * 0.4) * e * g;
    }
  }
  const w = Math.min(n, x.length, Math.round(sr * W.matchMs / 1000));
  const ra = rms(x, w), rb = rms(y, w);
  if (ra > 1e-8 && rb > 1e-8) { const k = ra / rb; for (let i = 0; i < w; i++) y[i] *= k; }
  // Splash sits after the match, so it is real extra high-frequency energy and
  // not scaled back out. Its level is a fraction of the peak (see STEP_WEATHER).
  if ((wet > 0.001 || puddle > 0.001) && !cls.squelch && !cls.skip) {
    const pk = peak(y);
    const damp = cls.damp ? W.dampSplash : 1;
    const splash = pk * (W.splash * wet + W.puddle * puddle) * damp;
    const a = 1 - Math.exp(-2 * Math.PI * W.splashHz / sr);
    let lp = 0;
    const end = Math.min(n, Math.round(sr * 0.09));
    for (let i = Math.round(sr * 0.012); i < end; i++) {
      const t = i / sr - 0.012;
      const nse = hash(i + 21);
      lp += a * (nse - lp);
      y[i] += (nse - lp) * splash * Math.exp(-t / 0.02);
    }
  }
  if (snowAmt > 0.001) {
    const pk = peak(y);
    const depth = Math.max(snow, thin * 0.7);
    const noise = pk * Math.pow(10, (W.tailDb + snow * W.tailDeep) / 20) * depth;
    const hold = pk * W.tailHold * Math.max(snow, thin * 0.4);
    const start = w;
    const cut = cls.ring || cls.hard ? 480 + (1 - snow) * 420 : 700;
    const a = 1 - Math.exp(-2 * Math.PI * cut / sr);
    const tau = 0.05 + snow * 0.13;
    let lp = 0;
    const fadeN = Math.round(sr * 0.03);
    for (let i = start; i < n; i++) {
      const t = (i - start) / sr;
      const e = Math.exp(-t / tau) * Math.min(1, (n - i) / fadeN);
      lp += a * (hash(i) - lp);
      y[i] += (lp * noise + Math.sin(2 * Math.PI * 74 * (i / sr)) * hold) * e;
    }
  }
  return y;
}
