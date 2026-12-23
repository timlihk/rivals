// Small deterministic noise helpers for The Peak's terrain, crags and city layout (pure, no THREE).
//   hash2(x, z)          0..1 lattice hash
//   vnoise(x, z)         smooth value noise, 0..1
//   fbm(x, z, oct)       fractal sum of vnoise, 0..1
//   ridged(x, z, oct)    ridged fractal (sharp crests, soft troughs), 0..1
//   rng(seed)            linear congruential generator returning 0..1
export const hash2 = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const fade = (t) => t * t * (3 - 2 * t);

export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = fade(x - xi), fz = fade(z - zi);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function fbm(x, z, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x * f + o * 17.3, z * f - o * 9.1);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}

export function ridged(x, z, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    const n = 1 - Math.abs(vnoise(x * f + o * 31.7, z * f + o * 5.3) * 2 - 1);
    sum += amp * n * n;
    norm += amp; amp *= 0.5; f *= 2.1;
  }
  return sum / norm;
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
