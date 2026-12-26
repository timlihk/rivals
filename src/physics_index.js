// Which colliders can a moving body touch? An XZ grid over the hulls of a Physics world, for its movement
// loops (_overlapAt, _supportBelow, _moveAxis, the swept move of src/physics_swept.js).
//
// Those loops walked every collider of the map for each probe, several probes a substep. The colliders are
// plain objects of many different shapes, and reading a number field of such objects makes V8 allocate a
// fresh heap number per read (the note at Physics._raySlabs): 140 to 270 KB of garbage a frame for the
// player alone on the large maps. The loops now visit only the hulls of the grid cells under the probe,
// reject them on a flat copy of their XZ bounds, and read the live object of the few that are left, in the
// order of the collider list: the same tests on the same numbers, so every result is unchanged.
//
// The index is kept on the ray grid object (Physics._grid), so it is dropped with it: when the collider
// list changes length, or a mutator clears physics._g (src/struct.js _touch). The Y bounds are always read
// from the live collider. A list rewritten in place at the same length is noticed when a rewritten slot
// comes up as a candidate (hullsNear returns -1 and the caller rebuilds).
const CELL = 4;        // m, smallest cell
const MAX_SIDE = 128;  // cells per side at most
const WIDE = 64;       // a hull over more cells than this is kept in one list instead of in every cell
export const INDEX_MIN = 48; // worlds with fewer colliders keep the plain loop (bot move views, test worlds)

export function buildHullIndex(solids) {
  const n = solids.length, xz = new Float64Array(n * 4);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const c = solids[i];
    const a = c.minX, b = c.maxX, d = c.minZ, e = c.maxZ;
    xz[o] = a; xz[o + 1] = b; xz[o + 2] = d; xz[o + 3] = e;
    if (!(b - a < 1024 && e - d < 1024)) continue; // a ground slab to the horizon does not size the grid
    if (a < minX) minX = a; if (b > maxX) maxX = b;
    if (d < minZ) minZ = d; if (e > maxZ) maxZ = e;
  }
  if (!(maxX >= minX)) { minX = minZ = 0; maxX = maxZ = 1; }
  const cell = Math.max(CELL, (maxX - minX) / MAX_SIDE, (maxZ - minZ) / MAX_SIDE), inv = 1 / cell;
  const nx = Math.max(1, Math.floor((maxX - minX) * inv) + 1), nz = Math.max(1, Math.floor((maxZ - minZ) * inv) + 1);
  const ix = { solids, refs: solids.slice(), count: n, xz, x0: minX, z0: minZ, inv, nx, nz, lo: null, idx: null, wide: null,
    stamp: new Uint32Array(n), tick: 0, out: new Int32Array(n), n: 0, q0: -1, q1: -1, q2: -1, q3: -1 };
  const span = new Int32Array(n * 4), lo = new Int32Array(nx * nz + 1), wide = [];
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const cx0 = cellOf(xz[o], minX, inv, nx), cx1 = cellOf(xz[o + 1], minX, inv, nx);
    const cz0 = cellOf(xz[o + 2], minZ, inv, nz), cz1 = cellOf(xz[o + 3], minZ, inv, nz);
    span[o] = cx0; span[o + 1] = cx1; span[o + 2] = cz0; span[o + 3] = cz1;
    if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > WIDE) { wide.push(i); span[o] = -1; continue; }
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) lo[cz * nx + cx + 1]++;
  }
  for (let c = 0; c < nx * nz; c++) lo[c + 1] += lo[c];
  const idx = new Int32Array(lo[nx * nz]), fill = lo.slice(0, nx * nz);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    if (span[o] < 0) continue;
    for (let cz = span[o + 2]; cz <= span[o + 3]; cz++) for (let cx = span[o]; cx <= span[o + 1]; cx++) idx[fill[cz * nx + cx]++] = i;
  }
  ix.lo = lo; ix.idx = idx; ix.wide = Int32Array.from(wide);
  return ix;
}

// the cell of a coordinate, clamped into the grid (NaN and -Infinity give 0, +Infinity the last cell)
function cellOf(v, v0, inv, n) {
  const c = Math.floor((v - v0) * inv);
  return c >= n ? n - 1 : c > 0 ? c : 0;
}

// The hulls whose cells the rectangle [x0, x1] x [z0, z1] touches: their indices into the collider list,
// ascending, in ix.out[0 .. n). Returns n, or -1 when the list no longer holds the hulls the index was
// built from.
export function hullsNear(ix, x0, z0, x1, z1) {
  const cx0 = cellOf(x0, ix.x0, ix.inv, ix.nx), cx1 = cellOf(x1, ix.x0, ix.inv, ix.nx);
  const cz0 = cellOf(z0, ix.z0, ix.inv, ix.nz), cz1 = cellOf(z1, ix.z0, ix.inv, ix.nz);
  const out = ix.out, solids = ix.solids, refs = ix.refs;
  let n = ix.n;
  if (cx0 !== ix.q0 || cx1 !== ix.q1 || cz0 !== ix.q2 || cz1 !== ix.q3) {
    ix.q0 = cx0; ix.q1 = cx1; ix.q2 = cz0; ix.q3 = cz1;
    const wide = ix.wide, lo = ix.lo, idx = ix.idx, stamp = ix.stamp, nx = ix.nx;
    n = 0;
    if (cx0 === cx1 && cz0 === cz1) {
      // one cell (nearly every probe of a standing or walking body): merge two ascending lists
      const c = cz0 * nx + cx0;
      let a = 0, b = lo[c];
      const an = wide.length, bn = lo[c + 1];
      while (a < an && b < bn) out[n++] = wide[a] < idx[b] ? wide[a++] : idx[b++];
      while (a < an) out[n++] = wide[a++];
      while (b < bn) out[n++] = idx[b++];
    } else {
      const tick = ix.tick = (ix.tick + 1) >>> 0 || 1;
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * nx + cx;
        for (let k = lo[c], e = lo[c + 1]; k < e; k++) {
          const i = idx[k];
          if (stamp[i] !== tick) { stamp[i] = tick; out[n++] = i; }
        }
      }
      // ascending (insertion sort: a few short ascending runs), then the wide hulls merged in from the back
      for (let k = 1; k < n; k++) {
        const v = out[k];
        let j = k - 1;
        while (j >= 0 && out[j] > v) { out[j + 1] = out[j]; j--; }
        out[j + 1] = v;
      }
      let a = wide.length - 1, b = n - 1, w = n + wide.length - 1;
      n += wide.length;
      while (a >= 0) out[w--] = b >= 0 && out[b] > wide[a] ? out[b--] : wide[a--];
    }
    ix.n = n;
  }
  for (let k = 0; k < n; k++) { const i = out[k]; if (solids[i] !== refs[i]) { ix.q0 = -1; return -1; } }
  return n;
}
