// Procedural stereo impulse responses for the two shared reverbs (pure; src/config_audio.js IR):
// discrete early reflections (walls, buildings, rock faces, ground) and an exponentially decaying,
// progressively darker diffuse tail. `density` < 1 makes the tail grainy (sparse distant echoes outdoors).
import { rng, sec, white, sweep, filter, mix } from './audio_dsp.js';

export function impulse(sr, P, seed = 7) {
  const rnd = rng(seed), n = sec(sr, P.dur), chans = [];
  for (let c = 0; c < 2; c++) {
    const x = white(n, rnd), pre = sec(sr, P.pre), k = 6.91 / (P.rt60 * sr);
    for (let i = 0; i < n; i++) {
      const j = i - pre;
      if (j < 0) { x[i] = 0; continue; }
      let g = Math.exp(-k * j);
      if (P.density < 1 && rnd() > P.density) g *= 0.15; // grainy tail
      x[i] *= g * Math.min(1, j / (sr * 0.006));
    }
    sweep(x, 'lp', P.lp * 2.2, P.lp * 0.45, 0.6, sr);
    for (const [d, g, lp] of P.echoes) {
      const at = sec(sr, d * (1 + (c ? 0.07 : -0.05) * rnd())), e = new Float32Array(sec(sr, 0.004));
      for (let i = 0; i < e.length; i++) e[i] = (1 - i / e.length) * (rnd() * 0.5 + 0.75) * (i % 2 ? -0.3 : 1);
      filter(e, 'lp', lp, 0.7, sr);
      mix(x, e, g * 6, at);
    }
    chans.push(x);
  }
  return chans;
}
