// Pure maths of the baked indirect-light volume (no THREE / DOM): probe grid layout, the bake's ray set,
// the L1 visibility basis, CPU trilinear sampling of the read-back volume and the eye-adaptation curve.
//
// Each probe stores, for rays w_i over the sphere with escaped-to-sky visibility V_i (or a small value
// for a blocked ray) and env-light weight w(ω) (sky above, dimmer ground below):
//   f0 = mean(w V) / wMax, f1 = 3 mean(w V ω) / wMax          (L1 projection of w V)
// and the cosine-weighted sky visibility around a normal n is the ratio
//   vis(n) = (f0 + 2/3 f1·n) / (W0 + 2/3 W1·n)                  (W = the same sums with V = 1)
// so open ground reads 1, a wall's foot or a room's floor reads the fraction of sky light that reaches it.

// n directions on a spherical Fibonacci spiral: [x0, y0, z0, x1, ...].
export function fibonacciSphere(n) {
  const out = new Float32Array(n * 3), ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * ga;
    out[i * 3] = Math.cos(a) * r; out[i * 3 + 1] = y; out[i * 3 + 2] = Math.sin(a) * r;
  }
  return out;
}

// Env-light weight of a direction: 1 above the horizon, `down` below it.
export const envWeight = (y, down) => (y >= 0 ? 1 : down);

// W0, W1 (see top) for a ray set; also the largest weight, used to normalise f.
export function basisWeights(dirs, down) {
  const n = dirs.length / 3;
  let w0 = 0, wx = 0, wy = 0, wz = 0, wMax = 0;
  for (let i = 0; i < n; i++) {
    const w = envWeight(dirs[i * 3 + 1], down);
    w0 += w; wx += w * dirs[i * 3]; wy += w * dirs[i * 3 + 1]; wz += w * dirs[i * 3 + 2];
    wMax = Math.max(wMax, w);
  }
  return { w0: w0 / n / wMax, w1: [3 * wx / n / wMax, 3 * wy / n / wMax, 3 * wz / n / wMax], wMax };
}

// L1 projection of per-ray values v_i (already multiplied by the weight): { c0, c1: [x, y, z] }.
export function projectL1(dirs, values, wMax = 1) {
  const n = values.length;
  let c0 = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    c0 += v; cx += v * dirs[i * 3]; cy += v * dirs[i * 3 + 1]; cz += v * dirs[i * 3 + 2];
  }
  return { c0: c0 / n / wMax, c1: [3 * cx / n / wMax, 3 * cy / n / wMax, 3 * cz / n / wMax] };
}

// Cosine-weighted visibility around unit normal (nx, ny, nz), clamped to 0..1.
export function visRatio(f0, f1, W, nx, ny, nz) {
  const num = f0 + (2 / 3) * (f1[0] * nx + f1[1] * ny + f1[2] * nz);
  const den = W.w0 + (2 / 3) * (W.w1[0] * nx + W.w1[1] * ny + W.w1[2] * nz);
  return Math.min(1, Math.max(0, num / Math.max(den, 1e-3)));
}

// Probe grid over a map's play area (bounds: minX/maxX/minZ/maxZ) from y0 up to topY.
// Probe (i, k, j) sits at (x0 + (i + .5) cell, y0 + (k + .5) cellY, z0 + (j + .5) cell).
export function probeGrid(bounds, topY, cfg) {
  const m = cfg.margin, cell = cfg.probeCell, cy = cfg.probeCellY;
  const x0 = Math.floor((bounds.minX - m) / cell) * cell, z0 = Math.floor((bounds.minZ - m) / cell) * cell;
  const nx = Math.ceil((bounds.maxX + m - x0) / cell), nz = Math.ceil((bounds.maxZ + m - z0) / cell);
  const ny = Math.max(2, Math.min(cfg.maxLayers, Math.ceil((topY - cfg.probeY0) / cy)));
  return { x0, y0: cfg.probeY0, z0, nx, ny, nz, cell, cellY: cy };
}

// Trilinear sample of channel `ch` (0..3) of an RGBA8 volume laid out [(j * ny + k) * nx + i] * 4,
// at world (x, y, z); returns 0..1. Outside the grid the nearest edge probe is used.
export function sampleVolume(grid, data, x, y, z, ch) {
  const fx = clampF((x - grid.x0) / grid.cell - 0.5, grid.nx), fy = clampF((y - grid.y0) / grid.cellY - 0.5, grid.ny);
  const fz = clampF((z - grid.z0) / grid.cell - 0.5, grid.nz);
  const i0 = Math.floor(fx), k0 = Math.floor(fy), j0 = Math.floor(fz);
  const i1 = Math.min(i0 + 1, grid.nx - 1), k1 = Math.min(k0 + 1, grid.ny - 1), j1 = Math.min(j0 + 1, grid.nz - 1);
  const tx = fx - i0, ty = fy - k0, tz = fz - j0;
  const row = grid.nx * 4, slab = grid.ny * row;
  const base = j0 * slab + k0 * row + i0 * 4 + ch;
  const dx = (i1 - i0) * 4, dy = (k1 - k0) * row, dz = (j1 - j0) * slab;
  return (bilinear(data, base, dx, dy, tx, ty) * (1 - tz)
    + bilinear(data, base + dz, dx, dy, tx, ty) * tz) / 255;
}

function bilinear(data, base, dx, dy, tx, ty) {
  const a = data[base] * (1 - tx) + data[base + dx] * tx;
  const b = data[base + dy] * (1 - tx) + data[base + dy + dx] * tx;
  return a * (1 - ty) + b * ty;
}
const clampF = (f, n) => Math.min(Math.max(f, 0), n - 1);

// Eye adaptation: how many EV the exposure opens up for a sky visibility `vis` seen around the eye.
export function exposureLift(vis, cfg) {
  const v = Math.max(cfg.minVis, Math.min(1, vis));
  return Math.min(cfg.maxLift, Math.max(0, -Math.log2(v) * cfg.strength));
}

// Exponential approach of `cur` toward `target` with separate rates up / down (1/s).
export function adapt(cur, target, up, down, dt) {
  const k = target > cur ? up : down;
  return cur + (target - cur) * (1 - Math.exp(-k * dt));
}

// Encode unit/sub-unit direction [-1, 1]^3 into [0, 1]^3 for RGBA8 storage and decode back.
export function encodeDir(dx, dy, dz) {
  return [dx * 0.5 + 0.5, dy * 0.5 + 0.5, dz * 0.5 + 0.5];
}
export function decodeDir(r, g, b) {
  return [r * 2 - 1, g * 2 - 1, b * 2 - 1];
}

// Non-negative Geomerics L1 irradiance reconstruction from normalized dominant direction r (|r| <= 1)
// and surface normal n: averages to 1 over the sphere, non-negative everywhere, peaks toward r.
export function geomericsL1(rx, ry, rz, nx, ny, nz) {
  const r = Math.min(1, Math.hypot(rx, ry, rz));
  if (r < 1e-4) return 1;
  const q = 0.5 * (1 + (rx * nx + ry * ny + rz * nz) / r);
  const p = 1 + 1.5 * r;
  const a = (1 - r) / (1 + r);
  return a + (1 - a) * (p + 1) * Math.pow(Math.max(q, 0), p);
}
