// Ground of the Nam Wai village map as a continuous heightfield. The 30 m elevation model is sampled
// bilinearly on a 2 m grid, then compressed toward the play-area minimum so only NW_GAME.relief metres
// of rise remain (the village is nearly flat; the backdrop keeps the real hillside). Where a 2 m step
// would be steeper than NW_GAME.maxStep the higher corner is lowered. The engine collides with boxes
// only: gentle ground shares one box per 4 m block, the nullah and any block whose corners span more
// than maxStep + quant keep a box per 2 m cell, and every top is floored to NW_GAME.quant. A foot on a
// shared box sits at most half that block's corner range, plus one quantum, under the mesh. Neighbouring
// box tops differ by at most 0.25 m. Kerbs are drawn and are not colliders.
// Pure (no THREE): src/namwai_ground.js turns the result into a mesh and colliders.
import { groundAt, pointInPoly, distToPolyline } from './namwai_geo.js';
import { NW_GAME as G, KIND } from './namwai_config.js';

const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Lower any corner that stands more than `max` above a neighbour, in place. Highs move down; lows stay,
// so a valley is not filled in and a steep hillside becomes a long ramp.
function relax(H, nx, nz, max) {
  for (let pass = 0; pass < nx + nz; pass++) {
    let changed = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      for (const [di, dj] of STEP) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const cap = H[jj * nx + ii] + max;
        if (H[q] > cap) { H[q] = cap; changed = true; }
      }
    }
    if (!changed) return;
  }
}

// B: play bounds. corridors: [{ pts, width, kind }]. cuts: the open channel (metres, see NW_GAME.nullah).
// yards: [{ pts, closed, pad }] packed earth around houses and routes.
// -> { x0, z0, nx, nz, cell, heightAt, kindAt, levelAt, boxTop, flights, top }
export function buildGround(B, corridors, cuts = [], yards = []) {
  const cell = G.raster, m = G.margin;
  const x0 = Math.floor((B.minX - m) / cell) * cell, z0 = Math.floor((B.minZ - m) / cell) * cell;
  const nx = Math.ceil((B.maxX + m - x0) / cell), nz = Math.ceil((B.maxZ + m - z0) / cell);
  const cxn = nx + 1, czn = nz + 1;
  const H = new Float32Array(cxn * czn);
  const at = (i, j) => H[j * cxn + i];
  for (let j = 0; j < czn; j++) for (let i = 0; i < cxn; i++) H[j * cxn + i] = groundAt(x0 + i * cell, z0 + j * cell);
  // The 30 m model rises about 20 m across this village. Keep gentle relief with a two-slope curve:
  // modest 42% grade on the lower valley floor (gives natural depth for the south nullah) and 14%
  // above the knee, so lanes stay walkable and nearly level while the backdrop keeps the real hills.
  let rawLo = Infinity;
  for (let j = 0; j < czn; j++) for (let i = 0; i < cxn; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) continue;
    rawLo = Math.min(rawLo, at(i, j));
  }
  const knee = G.reliefKnee || 4.0, loS = G.reliefLow || 0.42, hiS = G.reliefHigh || 0.14;
  for (let q = 0; q < H.length; q++) {
    const dh = Math.max(0, H[q] - rawLo);
    H[q] = dh <= knee ? dh * loS : knee * loS + (dh - knee) * hiS;
  }
  relax(H, cxn, czn, G.maxStep);

  // The menu figure stands at y = 0 (main.js _menuPose). Trim by menuPad so the flat north verge
  // around show/park sits right at y = 0.00 m (0 cm sink) while every corner stays >= G.floorMin.
  const pad = G.menuPad || 0;
  let top = 0;
  for (let q = 0; q < H.length; q++) { H[q] = Math.max(G.floorMin, H[q] - pad); if (H[q] > top) top = H[q]; }

  const kind = new Uint8Array(nx * nz);
  const X = (i) => x0 + (i + 0.5) * cell, Z = (j) => z0 + (j + 0.5) * cell;
  for (const y of yards) paintYard(kind, y, x0, z0, nx, nz, cell);
  for (const c of corridors) paintRoute(kind, c, x0, z0, nx, nz, cell);
  const nul = cuts[0];
  if (nul) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const px = X(i), pz = Z(j);
      if (px > nul.x0 && px < nul.x1 && pz > nul.z0 && pz < nul.z1) kind[j * nx + i] = KIND.water;
    }
  }

  // Collision slabs. A 4 m block whose corners stay within one step shares one top, so a gentle slope
  // is a few slabs rather than a box per sample. The channel keeps a sample each, or the ditch disappears.
  // The mesh still uses every corner. A foot is at most half a block's corner range under the mesh.
  const tops = new Float32Array(nx * nz);
  const surf = new Uint8Array(nx * nz);
  const yC = (i, j) => at(Math.min(nx, i), Math.min(nz, j));
  const cut = cuts[0];
  const inCut = (i, j) => {
    if (!cut) return false;
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    return x >= cut.x0 - 1 && x <= cut.x1 + 1 && z >= cut.z0 && z <= cut.z1;
  };
  const rank = [0, 2, 3, 1, 4]; // earth, lane, road, yard, water
  for (let j = 0; j < nz; j += 2) for (let i = 0; i < nx; i += 2) {
    const w = Math.min(2, nx - i), d = Math.min(2, nz - j);
    let ditch = false, sk = 0;
    for (let dj = 0; dj < d; dj++) for (let di = 0; di < w; di++) {
      const k = kind[(j + dj) * nx + i + di];
      if (k === KIND.water || inCut(i + di, j + dj)) ditch = true;
      if (rank[k] > rank[sk]) sk = k;
    }
    const range = Math.max(yC(i, j), yC(i + w, j), yC(i, j + d), yC(i + w, j + d)) - Math.min(yC(i, j), yC(i + w, j), yC(i, j + d), yC(i + w, j + d));
    if (ditch || range > G.maxStep + G.quant) {
      for (let dj = 0; dj < d; dj++) for (let di = 0; di < w; di++) {
        const q = (j + dj) * nx + i + di;
        const avg = (yC(i + di, j + dj) + yC(i + di + 1, j + dj) + yC(i + di, j + dj + 1) + yC(i + di + 1, j + dj + 1)) / 4;
        tops[q] = Math.max(G.floorMin, Math.floor(avg / G.quant + 1e-6) * G.quant);
        surf[q] = kind[q];
      }
    } else {
      const avg = (yC(i, j) + yC(i + w, j) + yC(i, j + d) + yC(i + w, j + d)) / 4;
      const top = Math.max(G.floorMin, Math.floor(avg / G.quant + 1e-6) * G.quant);
      for (let dj = 0; dj < d; dj++) for (let di = 0; di < w; di++) {
        const q = (j + dj) * nx + i + di;
        tops[q] = top;
        surf[q] = sk;
      }
    }
  }

  // A shared 4 m slab can sit a whole quantum above the next sample. Pull the higher top down so
  // orthogonal neighbours stay within 0.20 m (the engine will not step up more than 0.25 m).
  const cap = G.quant * 2;
  for (let pass = 0; pass < nx + nz; pass++) {
    let changed = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      for (const [di, dj] of STEP) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const lim = tops[jj * nx + ii] + cap;
        if (tops[q] > lim + 1e-6) { tops[q] = lim; changed = true; }
      }
    }
    if (!changed) break;
  }

  const clampI = (x) => Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / cell)));
  const clampJ = (z) => Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / cell)));
  const heightAt = (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    const i = Math.max(0, Math.min(nx - 1, Math.floor(fx))), j = Math.max(0, Math.min(nz - 1, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  return {
    x0, z0, nx, nz, cell, kind, tops, surf, corners: H, cxn, top, flights: [],
    heightAt,
    // Centimetres, so a caller that still compares levels sees a change only when the ground moves 1 cm.
    levelAt: (x, z) => Math.round(heightAt(x, z) * 100),
    kindAt: (x, z) => kind[clampJ(z) * nx + clampI(x)],
    boxTop: (x, z) => tops[clampJ(z) * nx + clampI(x)],
  };
}

function paintYard(kind, y, x0, z0, nx, nz, cell) {
  const pad = y.pad, line = y.closed ? [...y.pts, y.pts[0]] : y.pts;
  let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
  for (const [x, z] of y.pts) { xa = Math.min(xa, x); xb = Math.max(xb, x); za = Math.min(za, z); zb = Math.max(zb, z); }
  const i0 = Math.max(0, Math.floor((xa - pad - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((xb + pad - x0) / cell));
  const j0 = Math.max(0, Math.floor((za - pad - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((zb + pad - z0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const q = j * nx + i;
    if (kind[q] !== KIND.earth) continue;
    const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell;
    if ((y.closed && pointInPoly(y.pts, px, pz)) || distToPolyline(line, px, pz) <= pad) kind[q] = KIND.yard;
  }
}

// Road wins over a lane where they cross. Cells whose centre is inside half the mapped width.
function paintRoute(kind, c, x0, z0, nx, nz, cell) {
  const half = c.width / 2;
  let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
  for (const [x, z] of c.pts) { xa = Math.min(xa, x); xb = Math.max(xb, x); za = Math.min(za, z); zb = Math.max(zb, z); }
  const i0 = Math.max(0, Math.floor((xa - half - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((xb + half - x0) / cell));
  const j0 = Math.max(0, Math.floor((za - half - z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((zb + half - z0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell;
    if (distToPolyline(c.pts, px, pz) > half) continue;
    const q = j * nx + i;
    if (c.kind === KIND.road || kind[q] !== KIND.road) kind[q] = c.kind;
  }
}
