// Frame statistics of the lookdev bench panel (?bench=1): avg / median / p99 / worst of frame times in ms.
// Reuses the ?perf=1 statistics (src/perf_stats.js); nothing here mutates its input.
import { frameStats } from './perf_stats.js';

export function quantileOf(xs, q) {
  const s = xs.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo);
}

const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

export function benchStats(xs) {
  const f = frameStats(xs);
  return { n: f.n, avg: f.avg, median: r2(quantileOf(xs, 0.5)), p99: r2(quantileOf(xs, 0.99)), worst: f.worst, low1: f.low1 };
}

// A fixed-size ring of recent samples (the panel shows the last `size` frames). Returns a new array.
export const pushRing = (ring, v, size) => (ring.length >= size ? [...ring.slice(ring.length - size + 1), v] : [...ring, v]);

// Seeded PRNG (mulberry32) for ?seed=: the same seed gives the same spread cones, debris and layout jitter.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
