// Sample-level synthesis helpers for the pre-rendered sound bank (no Web Audio, no THREE / DOM, so the
// recipes run in Node tests and in tools/audio-check.mjs). Every function writes into Float32Arrays;
// randomness comes from a seeded generator so a bank is reproducible.

// mulberry32: fast seeded PRNG, returns () => [0, 1)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const sec = (sr, s) => Math.max(1, Math.round(sr * s));

// RBJ biquad coefficients: type 'lp' | 'hp' | 'bp' | 'peak' | 'lowshelf' | 'highshelf'
export function coeffs(type, f, q, sr, gainDb = 0) {
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q);
  const A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'hp': b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; break;
    case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; break;
    case 'peak': b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; break;
    case 'lowshelf': case 'highshelf': {
      const s = 2 * Math.sqrt(A) * al, k = type === 'lowshelf' ? -1 : 1;
      b0 = A * ((A + 1) - k * (A - 1) * cs + s); b1 = 2 * k * A * ((A - 1) - k * (A + 1) * cs); b2 = A * ((A + 1) - k * (A - 1) * cs - s);
      a0 = (A + 1) + k * (A - 1) * cs + s; a1 = -2 * k * ((A - 1) + k * (A + 1) * cs); a2 = (A + 1) + k * (A - 1) * cs - s;
      break;
    }
    default: b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; // 'lp'
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

// filter x in place (fixed coefficients); from..to sample range
export function filter(x, type, f, q, sr, gainDb = 0, from = 0, to = x.length) {
  const [b0, b1, b2, a1, a2] = coeffs(type, f, q, sr, gainDb);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = from; i < to; i++) {
    const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

// filter with a cutoff that glides exponentially from f0 to f1 over the buffer (coefficients every 32 samples)
export function sweep(x, type, f0, f1, q, sr) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, c = null;
  const n = x.length;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) c = coeffs(type, f0 * Math.pow(f1 / f0, i / n), q, sr);
    const v = x[i], y = c[0] * v + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

export function white(n, rnd) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
  return x;
}

// brown(ish) noise: leaky-integrated white, normalised to about +-1
export function brown(n, rnd) {
  const x = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) { v = v * 0.985 + (rnd() * 2 - 1) * 0.15; x[i] = v; }
  return normalize(x, 1);
}

// multiply by an envelope: linear attack (s), then exponential decay with time constant tau (s)
export function envAD(x, sr, attack, tau, from = 0) {
  const a = Math.max(1, sr * attack), k = Math.exp(-1 / Math.max(1, sr * tau));
  let g = 1;
  for (let i = 0; i < x.length; i++) {
    if (i < from) { x[i] = 0; continue; }
    const j = i - from;
    if (j < a) x[i] *= j / a;
    else { g *= k; x[i] *= g; }
  }
  return x;
}

// fade the last `s` seconds to zero (raised cosine)
export function fadeOut(x, sr, s) {
  const n = Math.min(x.length, sec(sr, s)), o = x.length - n;
  for (let i = 0; i < n; i++) x[o + i] *= 0.5 + 0.5 * Math.cos(Math.PI * i / n);
  return x;
}

// add src * gain into dst starting at sample `at`
export function mix(dst, src, gain = 1, at = 0) {
  const n = Math.min(src.length, dst.length - at);
  for (let i = Math.max(0, -at); i < n; i++) dst[at + i] += src[i] * gain;
  return dst;
}

export function peak(x) { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; }

export function normalize(x, target = 0.9) {
  const p = peak(x);
  if (p > 0) { const k = target / p; for (let i = 0; i < x.length; i++) x[i] *= k; }
  return x;
}

export function removeDC(x) {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i];
  const m = s / Math.max(1, x.length);
  for (let i = 0; i < x.length; i++) x[i] -= m;
  return x;
}

// soft saturation (tanh-like), drive >= 1; keeps the peak below 1
export function saturate(x, drive) {
  const k = 1 / Math.tanh(drive);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) * k;
  return x;
}

// modal synthesis: decaying sinusoids. modes: [[freqHz, decayTau s, amp], ...]; jitter scales the frequencies
export function modes(n, sr, list, rnd, jitter = 0.02, at = 0) {
  const x = new Float32Array(n);
  for (const [f0, tau, amp] of list) {
    const f = f0 * (1 + (rnd() * 2 - 1) * jitter), w = 2 * Math.PI * f / sr, k = Math.exp(-1 / (sr * tau));
    let g = amp, ph = rnd() * Math.PI * 2;
    for (let i = at; i < n; i++) { x[i] += Math.sin(ph) * g; ph += w; g *= k; if (g < 1e-5) break; }
  }
  return x;
}

// a sine whose pitch glides f0 -> f1 (exponential) with an attack / decay envelope: thumps and booms
export function glide(n, sr, f0, f1, tau, at = 0, attack = 0.002) {
  const x = new Float32Array(n), m = n - at;
  let ph = 0;
  for (let i = at; i < n; i++) {
    const j = i - at, f = f0 * Math.pow(f1 / f0, j / m);
    ph += 2 * Math.PI * f / sr;
    const e = Math.min(1, j / Math.max(1, sr * attack)) * Math.exp(-j / (sr * tau));
    x[i] = Math.sin(ph) * e;
  }
  return x;
}

// an N-wave (sonic boom of a passing bullet): +1 to -1 linear ramp of `ms` milliseconds with sharp edges
export function nwave(n, sr, ms, at = 0) {
  const x = new Float32Array(n), len = Math.max(2, Math.round(sr * ms / 1000));
  for (let i = 0; i < len && at + i < n; i++) x[at + i] = 1 - 2 * i / (len - 1);
  return x;
}

// sparse random clicks (grains): count impulses spread over `span` s with exponentially falling level;
// each grain is a tiny decaying burst. Used for gravel crunch, debris, droplets.
export function grains(n, sr, rnd, count, span, at = 0, tau = 0.0012, fall = 0.5) {
  const x = new Float32Array(n), gl = sec(sr, tau * 5);
  for (let g = 0; g < count; g++) {
    const u = rnd(), t = at + Math.floor(Math.pow(u, 1.6) * span * sr);
    const amp = (0.3 + 0.7 * rnd()) * Math.exp(-u * span / Math.max(1e-3, fall * span));
    const k = Math.exp(-1 / (sr * tau));
    let e = amp;
    for (let i = 0; i < gl && t + i < n; i++) { x[t + i] += (rnd() * 2 - 1) * e; e *= k; }
  }
  return x;
}
