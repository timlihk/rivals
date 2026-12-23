// Pure sound recipes for the bank (src/audio_bank.js): gun layers (mechanical click, low thump, a
// synthesised body when there is no recording), bullet crack / whizz / ricochet and bullet impacts per
// material. Each returns a Float32Array at sample rate sr; rnd is a seeded generator (src/audio_dsp.js).
import { sec, white, brown, filter, sweep, envAD, fadeOut, mix, normalize, modes, glide, nwave, grains, removeDC, saturate } from './audio_dsp.js';

// mechanical layer: the bolt / hammer / action. A tick of bright noise and a few inharmonic metal modes.
export function mechClick(sr, rnd, [f, tau, gain]) {
  const n = sec(sr, 0.09), x = modes(n, sr, [[f, tau, 0.6], [f * 1.47, tau * 0.7, 0.45], [f * 2.09, tau * 0.5, 0.3], [f * 2.71, tau * 0.35, 0.2], [f * 0.52, tau * 1.3, 0.25]], rnd, 0.04);
  const tick = envAD(filter(white(n, rnd), 'hp', 2500, 0.7, sr), sr, 0.0002, 0.0015);
  mix(x, tick, 0.9);
  // a second, softer contact a few ms later (carrier hitting home)
  const d = sec(sr, 0.004 + rnd() * 0.006), echo = envAD(filter(white(n, rnd), 'bp', f * 0.8, 1.5, sr), sr, 0.0003, tau * 0.4);
  mix(x, echo, 0.35, d);
  return normalize(x, gain);
}

// the chest punch of a nearby shot: a falling sine plus a puff of low noise (expanding powder gas)
export function thump(sr, rnd, [f0, f1, tau, gain]) {
  const n = sec(sr, Math.min(0.6, tau * 6 + 0.05)), x = glide(n, sr, f0 * (1 + (rnd() - 0.5) * 0.08), f1, tau, 0, 0.0015);
  const puff = envAD(filter(filter(brown(n, rnd), 'lp', 260, 0.7, sr), 'hp', 30, 0.7, sr), sr, 0.002, tau * 0.8);
  mix(x, puff, 0.6);
  removeDC(x);
  return normalize(x, gain);
}

// fallback gun body when the recording cannot be decoded: muzzle-blast N-wave, a burst of filtered noise
// with a resonant barrel band, soft-clipped like a recorder pushed past its headroom
export function gunBody(sr, rnd, weight = 1) {
  const n = sec(sr, 0.45), x = nwave(n, sr, 0.6 + weight * 0.5, 0);
  const burst = envAD(filter(white(n, rnd), 'bp', 1100 / Math.sqrt(weight), 0.5, sr), sr, 0.0004, 0.025 * weight);
  mix(x, burst, 1.3);
  const low = envAD(filter(brown(n, rnd), 'lp', 400, 0.7, sr), sr, 0.001, 0.06 * weight);
  mix(x, low, 0.9);
  const tail = envAD(filter(white(n, rnd), 'lp', 2200, 0.5, sr), sr, 0.01, 0.09 * weight, sec(sr, 0.01));
  mix(x, tail, 0.25);
  saturate(normalize(x, 1), 2.2);
  return normalize(fadeOut(x, sr, 0.1), 0.9);
}

// supersonic crack: the bullet's N-wave (ms long, grows with miss distance), a ground-reflected copy and
// the hiss of the turbulent wake
export function crack(sr, rnd, ms) {
  const n = sec(sr, 0.16), x = nwave(n, sr, ms, sec(sr, 0.001));
  mix(x, nwave(n, sr, ms * 1.1, 0), 0.4, sec(sr, 0.0035 + rnd() * 0.002));
  const hiss = envAD(filter(white(n, rnd), 'hp', 3500, 0.6, sr), sr, 0.0005, 0.018);
  mix(x, hiss, 0.25, sec(sr, 0.001));
  filter(x, 'hp', 400, 0.7, sr);
  return normalize(x, 0.95);
}

// subsonic / projectile flyby: band-passed air rush that falls in pitch as it passes (Doppler)
export function whiz(sr, rnd) {
  const n = sec(sr, 0.32), x = white(n, rnd);
  sweep(x, 'bp', 4200, 900, 3.2, sr);
  for (let i = 0; i < n; i++) { const t = i / n; x[i] *= Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 2); }
  return normalize(x, 0.8);
}

// ricochet: a deflected, tumbling bullet's whine (falling pitch with flutter) after the hit
export function ricochet(sr, rnd) {
  const n = sec(sr, 0.55), x = new Float32Array(n), f0 = 2600 + rnd() * 1600, f1 = f0 * (0.45 + rnd() * 0.15);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, f = f0 * Math.pow(f1 / f0, t) * (1 + 0.03 * Math.sin(2 * Math.PI * (23 + rnd() * 0.5) * i / sr));
    ph += 2 * Math.PI * f / sr;
    x[i] = Math.sin(ph) * Math.min(1, i / (sr * 0.004)) * Math.exp(-t * 3.2);
  }
  const air = whiz(sr, rnd);
  mix(x, air, 0.35);
  const hit = envAD(filter(white(n, rnd), 'hp', 2000, 0.7, sr), sr, 0.0002, 0.004);
  mix(x, hit, 0.8);
  return normalize(x, 0.8);
}

// bullet impacts per material (src/impact_material.js names)
const IMPACT_RECIPES = {
  concrete(sr, rnd, n) {
    const x = envAD(filter(white(n, rnd), 'bp', 2400, 0.6, sr), sr, 0.0002, 0.006);
    mix(x, envAD(filter(brown(n, rnd), 'lp', 700, 0.7, sr), sr, 0.0005, 0.02), 0.6);
    mix(x, filter(grains(n, sr, rnd, 26, 0.18, sec(sr, 0.01), 0.0008, 0.4), 'hp', 1500, 0.7, sr), 0.35);
    return x;
  },
  metal(sr, rnd, n) {
    const f = 1800 + rnd() * 1500, x = modes(n, sr, [[f, 0.12, 0.5], [f * 1.58, 0.08, 0.35], [f * 2.33, 0.05, 0.3], [f * 3.1, 0.03, 0.2], [f * 0.61, 0.16, 0.2]], rnd, 0.05);
    mix(x, envAD(filter(white(n, rnd), 'hp', 3000, 0.7, sr), sr, 0.0002, 0.003), 0.9);
    return x;
  },
  wood(sr, rnd, n) {
    const f = 380 + rnd() * 220, x = modes(n, sr, [[f, 0.03, 0.6], [f * 2.3, 0.018, 0.35], [f * 3.9, 0.01, 0.2]], rnd, 0.06);
    mix(x, envAD(filter(white(n, rnd), 'bp', 1800, 0.8, sr), sr, 0.0003, 0.008), 0.7);
    mix(x, filter(grains(n, sr, rnd, 10, 0.08, sec(sr, 0.006), 0.0006, 0.3), 'hp', 2500, 0.7, sr), 0.3);
    return x;
  },
  dirt(sr, rnd, n) {
    const x = envAD(filter(brown(n, rnd), 'lp', 900, 0.7, sr), sr, 0.001, 0.03);
    mix(x, filter(grains(n, sr, rnd, 40, 0.25, sec(sr, 0.01), 0.001, 0.35), 'bp', 2500, 0.5, sr), 0.4);
    return x;
  },
  glass(sr, rnd, n) {
    const x = modes(n, sr, [[4200 + rnd() * 900, 0.09, 0.4], [6100, 0.07, 0.3], [7900, 0.05, 0.25], [3100, 0.1, 0.2]], rnd, 0.08);
    mix(x, filter(grains(n, sr, rnd, 45, 0.35, sec(sr, 0.005), 0.0025, 0.4), 'hp', 3000, 0.7, sr), 0.6);
    mix(x, envAD(filter(white(n, rnd), 'hp', 2500, 0.7, sr), sr, 0.0002, 0.006), 0.8);
    return x;
  },
  water(sr, rnd, n) {
    const x = envAD(filter(white(n, rnd), 'bp', 1400, 0.5, sr), sr, 0.002, 0.05);
    for (let k = 0; k < 6; k++) mix(x, glide(sec(sr, 0.04), sr, 900 + rnd() * 900, 2200 + rnd() * 1500, 0.01), 0.18, sec(sr, 0.02 + rnd() * 0.2));
    return x;
  },
  flesh(sr, rnd, n) {
    const x = envAD(filter(brown(n, rnd), 'lp', 500, 0.8, sr), sr, 0.001, 0.035);
    mix(x, envAD(filter(white(n, rnd), 'bp', 900, 1, sr), sr, 0.0008, 0.015), 0.5);
    return x;
  },
  rubber(sr, rnd, n) {
    const x = envAD(filter(brown(n, rnd), 'lp', 600, 0.7, sr), sr, 0.0008, 0.02);
    mix(x, envAD(filter(white(n, rnd), 'bp', 1200, 1, sr), sr, 0.0005, 0.006), 0.4);
    return x;
  },
};
export const IMPACT_MATERIALS = Object.keys(IMPACT_RECIPES);

export function impact(sr, rnd, material) {
  const r = IMPACT_RECIPES[material] || IMPACT_RECIPES.concrete, n = sec(sr, material === 'glass' || material === 'metal' ? 0.45 : 0.3);
  const x = r(sr, rnd, n);
  filter(x, 'hp', 70, 0.7, sr);
  return normalize(fadeOut(x, sr, 0.05), 0.85);
}
