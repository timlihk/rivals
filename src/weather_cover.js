// Rain cover height map (pure, no THREE / DOM). A grid over the play area plus a margin holds, per cell,
// the height of the first surface a falling drop meets: the top of the highest collider whose footprint
// contains the cell centre (the same answer as a ray cast straight down at that point). Precipitation
// stops there, splashes land there, and anything below it is "under cover" (dry, muffled rain).
// Cells with no surface hold NONE. Row j covers z = z0 + (j + 0.5) * cell; index = j * nx + i.

export const NONE = -1000;
// Invisible boundary walls (very tall, very thin) are not roofs: a drop would stop on a 0.4 m strip.
export const isBoundaryWall = (c) => c.maxY - c.minY >= 15 && Math.min(c.maxX - c.minX, c.maxZ - c.minZ) <= 0.5;

export function makeGrid(bounds, cell, margin) {
  const x0 = bounds.minX - margin, z0 = bounds.minZ - margin;
  const nx = Math.max(1, Math.ceil((bounds.maxX - bounds.minX + 2 * margin) / cell));
  const nz = Math.max(1, Math.ceil((bounds.maxZ - bounds.minZ + 2 * margin) / cell));
  const h = new Float32Array(nx * nz).fill(NONE);
  return { x0, z0, cell, nx, nz, h };
}

// Raise every cell whose centre lies inside a collider's footprint to that collider's top.
export function rasterColliders(grid, colliders, skip = isBoundaryWall) {
  const { x0, z0, cell, nx, nz, h } = grid;
  for (let k = 0; k < colliders.length; k++) {
    const c = colliders[k];
    if (skip && skip(c)) continue;
    // centres x0 + (i + 0.5) * cell inside [minX, maxX]
    const i0 = Math.max(0, Math.ceil((c.minX - x0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((c.maxX - x0) / cell - 0.5));
    const j0 = Math.max(0, Math.ceil((c.minZ - z0) / cell - 0.5)), j1 = Math.min(nz - 1, Math.floor((c.maxZ - z0) / cell - 0.5));
    if (i0 > i1 || j0 > j1) continue;
    for (let j = j0; j <= j1; j++) {
      const row = j * nx;
      for (let i = i0; i <= i1; i++) if (c.maxY > h[row + i]) h[row + i] = c.maxY;
    }
  }
  return grid;
}

// Merge another height field of the same size (e.g. a top-down render of visual-only roofs) by maximum.
export function mergeMax(grid, heights) {
  const h = grid.h, n = Math.min(h.length, heights.length);
  for (let i = 0; i < n; i++) if (heights[i] > h[i]) h[i] = heights[i];
  return grid;
}

export function buildCover(bounds, colliders, cell, margin) {
  return rasterColliders(makeGrid(bounds, cell, margin), colliders);
}

// Height of the first surface above (x, z); NONE outside the grid or where nothing is.
export function heightAt(grid, x, z) {
  const i = Math.floor((x - grid.x0) / grid.cell), j = Math.floor((z - grid.z0) / grid.cell);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return NONE;
  return grid.h[j * grid.nx + i];
}

// Is a point at height y under something (a roof, a deck, a container) with `clear` m to spare?
export function isCovered(grid, x, y, z, clear = 0.3) {
  return heightAt(grid, x, z) > y + clear;
}

// Fraction 0..1 of five points (centre and four at radius r) that are covered: a smooth "how sheltered"
// value for muffling rain and fading screen drops as the player walks under an edge.
export function shelter(grid, x, y, z, r = 1.2) {
  let n = isCovered(grid, x, y, z) ? 1 : 0;
  n += isCovered(grid, x + r, y, z) ? 1 : 0;
  n += isCovered(grid, x - r, y, z) ? 1 : 0;
  n += isCovered(grid, x, y, z + r) ? 1 : 0;
  n += isCovered(grid, x, y, z - r) ? 1 : 0;
  return n / 5;
}

// Decode a top-down render (RGBA8, two bytes of height in r/g, b = 255 where something was drawn) into
// a height field in grid order. Pixel row 0 of the read-back is the +z edge (the camera's screen-up is
// -z), so grid row j comes from pixel row nz - 1 - j. y = lo + (r * 256 + g) / 65535 * (hi - lo).
export function decodeTopDown(pixels, nx, nz, lo, hi) {
  const out = new Float32Array(nx * nz).fill(NONE), span = hi - lo;
  for (let j = 0; j < nz; j++) {
    const src = (nz - 1 - j) * nx;
    for (let i = 0; i < nx; i++) {
      const p = (src + i) * 4;
      if (pixels[p + 2] < 128) continue;
      out[j * nx + i] = lo + ((pixels[p] * 256 + pixels[p + 1]) / 65535) * span;
    }
  }
  return out;
}
