// One small tiling noise texture for every Headland Park surface (generated once, 256 x 256 RGBA8, mipmapped):
//   R  smooth cloud noise, 4 periods      (tone patches, damp film, streak columns)
//   G  smooth cloud noise, 13 periods     (mottle, relief of hewn stone, moss)
//   B  fine speckle, 64 periods           (mineral grains, pores, paint chalk)
//   A  cell distance (Worley), 9 periods  (aggregate, lichen discs, chips)
// Sampling a texture keeps the surface shaders cheap on a tablet and filtered at distance (mipmaps), where the
// same patterns from arithmetic noise would alias.
import * as THREE from 'three';

const SIZE = 256;
const rnd = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const fade = (t) => t * t * (3 - 2 * t);

function lattice(u, v, period, seed) {
  const x = u * period, y = v * period, xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const at = (i, j) => rnd(((i % period) + period) % period, ((j % period) + period) % period, seed);
  const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function cloud(u, v, period, seed, octaves) {
  let sum = 0, amp = 0.5, norm = 0, p = period;
  for (let o = 0; o < octaves; o++) { sum += amp * lattice(u, v, p, seed + o * 13); norm += amp; amp *= 0.5; p *= 2; }
  return sum / norm;
}
function cells(u, v, period, seed) {
  const x = u * period, y = v * period, xi = Math.floor(x), yi = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % period) + period) % period, wy = ((cy % period) + period) % period;
    const px = cx + rnd(wx, wy, seed), py = cy + rnd(wx, wy, seed + 5);
    best = Math.min(best, Math.hypot(px - x, py - y));
  }
  return Math.min(1, best);
}

// Pixel data (exported for the unit test: every channel must tile and use its range).
export function noisePixels(size = SIZE) {
  const data = new Uint8Array(size * size * 4);
  const stretch = (v, lo, hi) => Math.min(255, Math.max(0, Math.round(((v - lo) / (hi - lo)) * 255)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, k = (y * size + x) * 4;
    data[k] = stretch(cloud(u, v, 4, 1, 5), 0.2, 0.8);
    data[k + 1] = stretch(cloud(u, v, 13, 2, 4), 0.22, 0.78);
    data[k + 2] = stretch(lattice(u, v, 64, 3) * 0.7 + lattice(u, v, 128, 4) * 0.3, 0.1, 0.9);
    data[k + 3] = stretch(cells(u, v, 9, 6), 0, 0.85);
  }
  return data;
}

let texture = null;
let cachedPx = null;
const sampleChannel = (px, u, v, ch) => {
  const fx = ((u % 1) + 1) % 1 * SIZE, fy = ((v % 1) + 1) % 1 * SIZE;
  const x0 = Math.floor(fx) & 255, y0 = Math.floor(fy) & 255;
  const x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
  const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
  const a = px[(y0 * SIZE + x0) * 4 + ch], b = px[(y0 * SIZE + x1) * 4 + ch];
  const c = px[(y1 * SIZE + x0) * 4 + ch], d = px[(y1 * SIZE + x1) * 4 + ch];
  return ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty) / 255;
};

// Matches the standing-pool mask in oceanpark_surface.js without allocating per call.
export function parkPuddle(x, z, threshold = 0.625) {
  cachedPx ||= noisePixels();
  const r = sampleChannel(cachedPx, x * 0.0137 + 0.37, z * 0.0137 + 0.37, 0);
  const g = sampleChannel(cachedPx, x * 0.058 + 0.11, z * 0.058 + 0.11, 1);
  return r * 0.62 + g * 0.38 >= threshold;
}

export function parkNoise() {
  if (texture) return texture;
  cachedPx ||= noisePixels();
  texture = new THREE.DataTexture(cachedPx, SIZE, SIZE, THREE.RGBAFormat);
  texture.name = 'Headland surface noise';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
