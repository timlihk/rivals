// Terraced ground of the Headland Park map: the 30 m elevation model of the play area turned into flat
// terraces a player and the AI can walk on. Colliders are axis-aligned boxes, so the hillside is a raster
// of level heights:
//   - one level per cell (12.2 x 12 m), 3.5 m apart, taken from the elevation model at the cell centre;
//     diagonal bands are squared off, then clamped so no two touching cells differ by more than one level;
//   - pads: small building footprints, the station hall, Blue spawn pavilion and carousel plaza take one
//     flat level under their whole footprint;
//   - stairs: <= 0.25 m risers and < 30 deg slope (14 steps x 0.45 m tread = 6.3 m run per 3.5 m level)
//     where mapped steps/footpaths cross a level change, plus connectors to join the whole walkable area.
// Pure data (no THREE / DOM): src/oceanpark_terrain.js turns it into meshes and colliders.
// Elevation: NASA / USGS SRTM 1 arc-second. Map data (c) OpenStreetMap contributors (ODbL).
import { OP_H, OP_PLAY, OP_B, OP_F, OP_T, OP_A, OP_AREA_KINDS } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { OP_GROUND as G, OP_SPAWN, OP_RIDES } from './oceanpark_config.js';
import { extent, pointInPoly } from './hk_data.js';

const DM = 0.1; // data unit (decimetre) in metres
export const pairs = (a, from) => { const out = []; for (let i = from; i + 1 < a.length; i += 2) out.push([a[i] * DM, a[i + 1] * DM]); return out; };
export const OP_BF = { part: 1, assumed: 2, roof: 4, lowRise: 8, civic: 16, glass: 32, masonry: 64, ride: 128, animal: 256, station: 512 };

// Elevation (m above sea level) from the SRTM grid, bilinear between the 30 m samples.
const HX0 = OP_H[0] * DM, HZ0 = OP_H[1] * DM, HCELL = OP_H[2] * DM, HNX = OP_H[3], HNZ = OP_H[4];
const hAt = (a, b) => OP_H[5 + b * HNX + a] * DM;
export function elevAt(x, z) {
  const fx = Math.min(HNX - 1.0001, Math.max(0, (x - HX0) / HCELL)), fz = Math.min(HNZ - 1.0001, Math.max(0, (z - HZ0) / HCELL));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  return (hAt(i, j) * (1 - u) + hAt(i + 1, j) * u) * (1 - v) + (hAt(i, j + 1) * (1 - u) + hAt(i + 1, j + 1) * u) * v;
}

// Greedy maximal rectangles of equal level over the raster: [[i0, j0, i1, j1, level], ...], indices inclusive.
export function mergeRects(k, nx, nz) {
  const used = new Uint8Array(nx * nz), out = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (used[j * nx + i]) continue;
    const v = k[j * nx + i];
    let w = 1;
    while (i + w < nx && !used[j * nx + i + w] && k[j * nx + i + w] === v) w++;
    let h = 1;
    grow: while (j + h < nz) {
      for (let q = 0; q < w; q++) if (used[(j + h) * nx + i + q] || k[(j + h) * nx + i + q] !== v) break grow;
      h++;
    }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[(j + b) * nx + i + a] = 1;
    out.push([i, j, i + w - 1, j + h - 1, v]);
  }
  return out;
}

// The risers of a stair as boxes [{ x0, z0, x1, z1, y0, y1 }], lowest first. Neighbouring treads overlap by
// OP_GROUND.treadOverlap so that a nav cell centred exactly on a tread edge still lies inside one of them.
export function stairBoxes(s) {
  const out = [], ov = G.treadOverlap;
  for (let t = 0; t < s.n; t++) {
    const a = s.edge - s.dir * (s.n - t) * G.tread - s.dir * ov, b = s.edge - s.dir * (s.n - t - 1) * G.tread + s.dir * ov;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    out.push({
      x0: s.alongX ? lo : s.c - s.w / 2, x1: s.alongX ? hi : s.c + s.w / 2,
      z0: s.alongX ? s.c - s.w / 2 : lo, z1: s.alongX ? s.c + s.w / 2 : hi,
      y0: s.yLo - 0.5, y1: s.yLo + (t + 1) * G.step / s.n,
    });
  }
  return out;
}

let cache = null;
export function oceanparkGround() { return cache || (cache = build()); }

function build() {
  const P = OP_PLAY, x0 = P.minX, z0 = P.minZ, nx = G.nx, nz = G.nz;
  const cx = (P.maxX - P.minX) / nx, cz = (P.maxZ - P.minZ) / nz;
  const inPlay = (x, z) => x >= P.minX && x <= P.maxX && z >= P.minZ && z <= P.maxZ;
  const cellOf = (x, z) => {
    const i = Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / cx))), j = Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / cz)));
    return j * nx + i;
  };
  // 1. elevation at the cell centres -> levels, then square off diagonal bands
  const raw = new Float32Array(nx * nz);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const e = elevAt(x0 + (i + 0.5) * cx, z0 + (j + 0.5) * cz);
    raw[j * nx + i] = e;
    if (e < lo) lo = e;
    if (e > hi) hi = e;
  }
  const level = new Int16Array(nx * nz);
  for (let q = 0; q < level.length; q++) level[q] = Math.max(0, Math.round((raw[q] - lo) / G.step));
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (level[a] === level[d] && Math.abs(level[b] - level[a]) === 1 && Math.abs(level[c] - level[a]) === 1) level[b] = level[a];
    else if (level[b] === level[c] && Math.abs(level[a] - level[b]) === 1 && Math.abs(level[d] - level[b]) === 1) level[a] = level[b];
  }
  // 2. pads under building footprints, lagoon, Blue spawn pavilion and carousel plaza
  const padId = new Int16Array(nx * nz).fill(-1), padCells = [], keepOut = [];
  const span = (loV, hiV, o, c, n, whole) => (whole
    ? [Math.max(0, Math.floor((loV - o) / c)), Math.min(n - 1, Math.floor((hiV - o) / c - 1e-6))]
    : [Math.max(0, Math.ceil((loV - o) / c - 0.5)), Math.min(n - 1, Math.floor((hiV - o) / c - 0.5))]);
  const flatten = (e, force, whole = false) => {
    const [i0, i1] = span(e.x0, e.x1, x0, cx, nx, whole), [j0, j1] = span(e.z0, e.z1, z0, cz, nz, whole);
    if (i1 < i0 || j1 < j0 || (!force && (i1 - i0 + 1) * (j1 - j0 + 1) > G.maxPadCells)) return;
    const lv = level[cellOf((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2)], cells = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells.push(j * nx + i);
    for (const q of cells) { level[q] = lv; padId[q] = padCells.length; }
    padCells.push(cells);
  };
  for (const b of OP_B) {
    const pts = pairs(b, 4), e = extent(pts);
    if (!inPlay((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2)) continue;
    keepOut.push([e.x0, e.z0, e.x1, e.z1, pts]);
    flatten(e, !!(b[2] & OP_BF.station), !!(b[2] & OP_BF.station));
  }
  for (const a of OP_A) {
    if (OP_AREA_KINDS[a[0]] !== 'water') continue;
    const pts = pairs(a, 1), e = extent(pts);
    if (!inPlay((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2)) continue;
    keepOut.push([e.x0, e.z0, e.x1, e.z1, pts]);
    flatten(e, true);
  }
  { const A = OP_SPAWN.A; keepOut.push([A.x0, A.z0, A.x1, A.z1, null]); flatten({ x0: A.x0, z0: A.z0, x1: A.x1, z1: A.z1 }, true); }
  { const C = OP_RIDES.carousel, cr = C.r + 1.2; keepOut.push([C.x - cr, C.z - cr, C.x + cr, C.z + cr, null]); }
  // 3. clamp touching cells to <= 1 level difference
  for (let pass = 0; pass < 400; pass++) {
    let changed = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) for (const [di, dj] of [[1, 0], [0, 1]]) {
      const ii = i + di, jj = j + dj;
      if (ii >= nx || jj >= nz) continue;
      const a = j * nx + i, b = jj * nx + ii, up = level[a] > level[b] ? a : b, dn = up === a ? b : a;
      if (level[up] - level[dn] <= 1) continue;
      const id = padId[up];
      if (id < 0) level[up] = level[dn] + 1;
      else for (const q of padCells[id]) level[q] = level[dn] + 1;
      changed = true;
    }
    if (!changed) break;
  }
  // 4. solid cells: building footprints, water and closed compounds
  const solid = new Uint8Array(nx * nz);
  const markPoly = (pts) => {
    const e = extent(pts);
    for (let j = Math.max(0, Math.floor((e.z0 - z0) / cz)); j <= Math.min(nz - 1, Math.floor((e.z1 - z0) / cz)); j++)
      for (let i = Math.max(0, Math.floor((e.x0 - x0) / cx)); i <= Math.min(nx - 1, Math.floor((e.x1 - x0) / cx)); i++)
        if (pointInPoly(pts, x0 + (i + 0.5) * cx, z0 + (j + 0.5) * cz)) solid[j * nx + i] = 1;
  };
  for (const t of OP_T) if (t[1] & 4) markPoly(pairs(t, 3));
  for (const b of OP_B) markPoly(pairs(b, 4));
  for (const a of OP_A) if (OP_AREA_KINDS[a[0]] === 'water') markPoly(pairs(a, 1));
  const rects = mergeRects(level, nx, nz);
  let topLevel = 0;
  for (let q = 0; q < level.length; q++) topLevel = Math.max(topLevel, level[q]);

  // 5. stairs (riser <= 0.25 m, angle < 30 deg)
  const stairs = [], stairRects = [], tried = new Set();
  const hits = (q, r) => !(r[2] <= q[0] || r[0] >= q[2] || r[3] <= q[1] || r[1] >= q[3]);
  const blocked = (r) => {
    for (const k of keepOut) {
      if (!hits(k, r)) continue;
      if (!k[4]) return true;
      const mx = (r[0] + r[2]) / 2, mz = (r[1] + r[3]) / 2;
      let inside = false;
      for (const [sx, sz] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]], [mx, mz], [mx, r[1]], [mx, r[3]], [r[0], mz], [r[2], mz]]) inside = inside || pointInPoly(k[4], sx, sz);
      if (inside) return true;
    }
    return false;
  };
  const addStair = (a, b, px, pz, kind) => {
    if (solid[a] || solid[b]) return false;
    const d = level[a] - level[b];
    if (Math.abs(d) !== 1) return false;
    const up = d > 0 ? a : b, dn = d > 0 ? b : a;
    const alongX = (a % nx) !== (b % nx);
    const axUp = alongX ? up % nx : (up / nx) | 0, axDn = alongX ? dn % nx : (dn / nx) | 0;
    const dir = Math.sign(axUp - axDn);
    const edge = alongX ? x0 + Math.max(axUp, axDn) * cx : z0 + Math.max(axUp, axDn) * cz;
    const n = Math.round(G.step / G.riser), run = n * G.tread, w = G.stairW;
    const cross = alongX ? cz : cx, p0 = alongX ? z0 + ((dn / nx) | 0) * cz : x0 + (dn % nx) * cx;
    const lim0 = p0 + w / 2 + 0.35, lim1 = p0 + cross - w / 2 - 0.35, want = alongX ? pz : px;
    for (const off of [0, 1.4, -1.4, 2.8, -2.8, 4.2, -4.2]) {
      const c = want + off;
      if (c < lim0 || c > lim1) continue;
      const s0 = Math.min(edge, edge - dir * run), s1 = Math.max(edge, edge - dir * run);
      const r = alongX ? [s0, c - w / 2, s1, c + w / 2] : [c - w / 2, s0, c + w / 2, s1];
      if (stairRects.some((q) => hits(q, r)) || blocked(r)) continue;
      stairRects.push(r);
      stairs.push({ alongX, dir, edge, c, w, n, run, yLo: G.baseY + level[dn] * G.step, kind, up, dn, rect: r });
      return true;
    }
    return false;
  };
  const ways = OP_F.map((f) => ({ kind: f[0] & 8 ? 'escalator' : f[0] & 4 ? 'steps' : 'path', pts: pairs(f, 4) }));
  const samples = [];
  for (const w of ways) {
    for (let i = 1; i < w.pts.length; i++) {
      const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 1.5));
      let prev = cellOf(ax, az);
      for (let s = 1; s <= n; s++) {
        const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n, c = cellOf(x, z);
        if (c !== prev && inPlay(x, z) && stairs.length < G.maxStairs) addStair(prev, c, x, z, w.kind);
        prev = c;
      }
      if (len > 0) for (let s = 0; s < len; s += 3) samples.push([ax + (bx - ax) * s / len, az + (bz - az) * s / len]);
    }
  }
  // 6. connector stairs until all reachable walkable cells form one component
  const parent = new Int32Array(nx * nz);
  for (let q = 0; q < parent.length; q++) parent[q] = q;
  const find = (q) => { while (parent[q] !== q) { parent[q] = parent[parent[q]]; q = parent[q]; } return q; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i;
    if (solid[q]) continue;
    if (i + 1 < nx && !solid[q + 1] && level[q] === level[q + 1]) union(q, q + 1);
    if (j + 1 < nz && !solid[q + nx] && level[q] === level[q + nx]) union(q, q + nx);
  }
  for (const s of stairs) union(s.up, s.dn);
  const footDist = new Float32Array(nx * nz).fill(1e9);
  for (let q = 0; q < footDist.length; q++) {
    const px = x0 + ((q % nx) + 0.5) * cx, pz = z0 + (((q / nx) | 0) + 0.5) * cz;
    for (const [sx, sz] of samples) footDist[q] = Math.min(footDist[q], Math.hypot(sx - px, sz - pz));
  }
  const spread = (px, pz) => {
    for (let j = Math.max(0, Math.floor((pz - G.stairSpread - z0) / cz)); j <= Math.min(nz - 1, Math.floor((pz + G.stairSpread - z0) / cz)); j++)
      for (let i = Math.max(0, Math.floor((px - G.stairSpread - x0) / cx)); i <= Math.min(nx - 1, Math.floor((px + G.stairSpread - x0) / cx)); i++) {
        const d = Math.hypot(x0 + (i + 0.5) * cx - px, z0 + (j + 0.5) * cz - pz);
        if (d < G.stairSpread) footDist[j * nx + i] += (G.stairSpread - d) * 4;
      }
  };
  for (const s of stairs) spread(s.alongX ? s.edge - s.dir * s.run / 2 : s.c, s.alongX ? s.c : s.edge - s.dir * s.run / 2);
  const size = new Int32Array(nx * nz);
  for (let guard = 0; guard < nx * nz * 2; guard++) {
    size.fill(0);
    for (let q = 0; q < size.length; q++) if (!solid[q]) size[find(q)]++;
    let best = null, bd = Infinity;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (solid[q]) continue;
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const ii = i + di, jj = j + dj;
        if (ii >= nx || jj >= nz) continue;
        const r = jj * nx + ii, key = Math.min(q, r) * nx * nz + Math.max(q, r);
        if (solid[r] || Math.abs(level[q] - level[r]) !== 1 || find(q) === find(r) || tried.has(key)) continue;
        const d = footDist[q] + footDist[r] - G.linkBias * Math.min(size[find(q)], size[find(r)]);
        if (d < bd) { bd = d; best = [q, r, x0 + (i + di * 0.5 + 0.5) * cx, z0 + (j + dj * 0.5 + 0.5) * cz, key]; }
      }
    }
    if (!best) break;
    tried.add(best[4]);
    if (addStair(best[0], best[1], best[2], best[3], 'link')) { union(best[0], best[1]); spread(best[2], best[3]); }
  }
  const closed = new Uint8Array(nx * nz);
  {
    const count = new Map();
    for (let q = 0; q < parent.length; q++) if (!solid[q]) count.set(find(q), (count.get(find(q)) || 0) + 1);
    let main = -1, most = 0;
    for (const [r, n] of count) if (n > most) { most = n; main = r; }
    for (let q = 0; q < parent.length; q++) if (!solid[q] && find(q) !== main) closed[q] = 1;
  }
  // 7. trap-cell check: any cell that can be dropped into without an exit is closed as well
  {
    const ok = new Uint8Array(nx * nz), linked = new Set();
    for (const s of stairs) { linked.add(s.up * nx * nz + s.dn); linked.add(s.dn * nx * nz + s.up); }
    for (let q = 0; q < ok.length; q++) ok[q] = !solid[q] && !closed[q] ? 1 : 0;
    for (let pass = 0; pass < nx * nz; pass++) {
      let changed = false;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const q = j * nx + i;
        if (ok[q]) continue;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          const r = jj * nx + ii;
          if (ok[r] && (level[q] >= level[r] || linked.has(q * nx * nz + r))) { ok[q] = 1; changed = true; break; }
        }
      }
      if (!changed) break;
    }
    for (let q = 0; q < ok.length; q++) if (!ok[q]) closed[q] = 1;
  }

  const yOfElev = (e) => G.baseY + e - lo;
  return {
    x0, z0, nx, nz, cx, cz, raw, level, solid, closed, lo, hi, rects, stairs, stairRects, topY: G.baseY + topLevel * G.step, cellOf, inPlay,
    levelAt: (x, z) => level[cellOf(x, z)],
    yAt: (x, z) => G.baseY + level[cellOf(x, z)] * G.step,
    groundY: (x, z) => (inPlay(x, z) ? G.baseY + level[cellOf(x, z)] * G.step : yOfElev(elevAt(x, z))),
    yOfElev, elevAt,
  };
}
