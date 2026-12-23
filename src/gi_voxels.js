// Occupancy voxels for the indirect-light bake (pure, no THREE / DOM): the map's collider boxes plus a
// one-voxel slab at the first visible surface above every cell of the rain-cover height map (so roofs,
// awnings and other visual-only geometry block the sky too) and solid ground below y = 0.
// Layout: occ[(j * ny + k) * nx + i] for voxel (i, k, j) = x, y, z; 255 = solid.
import { isBoundaryWall, NONE } from './weather_cover.js';

export function voxelGrid(pgrid, voxel) {
  const nx = Math.ceil((pgrid.nx * pgrid.cell) / voxel), nz = Math.ceil((pgrid.nz * pgrid.cell) / voxel);
  const ny = Math.ceil((pgrid.ny * pgrid.cellY) / voxel) + 2;
  const y0 = pgrid.y0 - voxel; // one solid layer under the lowest probes
  return { x0: pgrid.x0, y0, z0: pgrid.z0, nx, ny, nz, cell: voxel, occ: new Uint8Array(nx * ny * nz) };
}

// Index range [a, b] of voxels a box [lo, hi] overlaps (conservative: thin walls never fall between voxels).
const span = (lo, hi, o, c, n) => [Math.max(0, Math.floor((lo - o) / c)), Math.min(n - 1, Math.ceil((hi - o) / c) - 1)];

export function fillBox(g, minX, minY, minZ, maxX, maxY, maxZ) {
  const [i0, i1] = span(minX, maxX, g.x0, g.cell, g.nx), [k0, k1] = span(minY, maxY, g.y0, g.cell, g.ny);
  const [j0, j1] = span(minZ, maxZ, g.z0, g.cell, g.nz);
  for (let j = j0; j <= j1; j++) {
    for (let k = k0; k <= k1; k++) {
      const row = (j * g.ny + k) * g.nx;
      for (let i = i0; i <= i1; i++) g.occ[row + i] = 255;
    }
  }
}

export function voxelizeColliders(g, colliders) {
  for (const c of colliders) {
    if (isBoundaryWall(c) || c.bulletPass) continue;
    fillBox(g, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
  }
  return g;
}

// cover: { x0, z0, cell, nx, nz, h } (src/weather_cover.js). A thin slab just below each surface height.
export function addCoverSlab(g, cover) {
  if (!cover) return g;
  for (let j = 0; j < cover.nz; j++) {
    for (let i = 0; i < cover.nx; i++) {
      const h = cover.h[j * cover.nx + i];
      if (h === NONE) continue;
      const x = cover.x0 + i * cover.cell, z = cover.z0 + j * cover.cell;
      fillBox(g, x, h - 0.15, z, x + cover.cell, h - 0.05, z + cover.cell);
    }
  }
  return g;
}

// Everything below y = floorY is solid (the ground plane under the level).
export function addGround(g, floorY = 0) {
  const kMax = Math.min(g.ny - 1, Math.floor((floorY - g.y0) / g.cell) - 1);
  for (let j = 0; j < g.nz; j++) for (let k = 0; k <= kMax; k++) g.occ.fill(255, (j * g.ny + k) * g.nx, (j * g.ny + k + 1) * g.nx);
  return g;
}

// Is world point (x, y, z) inside a solid voxel? (outside the grid: free)
export function solidAt(g, x, y, z) {
  const i = Math.floor((x - g.x0) / g.cell), k = Math.floor((y - g.y0) / g.cell), j = Math.floor((z - g.z0) / g.cell);
  if (i < 0 || k < 0 || j < 0 || i >= g.nx || k >= g.ny || j >= g.nz) return false;
  return g.occ[(j * g.ny + k) * g.nx + i] === 255;
}
