// Baked ambient occlusion for the first-person weapons: the whole gun (moving parts at rest) is voxelised,
// then each vertex marches a fan of hemisphere rays through the voxels; recesses (the magwell, under the
// scope, between rail teeth, around screw heads, inside the trigger guard) come out dark. Written into the
// z component of the per-vertex gun data (weapon_kit.js), which the gun shader applies to indirect and
// (partly) direct light. Pure functions (the page-side job: weapon_ao_job.js); run once per weapon when its HD model
// is built.
// Every stage also exists as a generator (...Steps) that yields every fraction of a millisecond of work, so
// the bake can be spread over many frames (slice_job.js); the plain functions run the same code to the end.
import { drain } from './slice_job.js';

export const AO = { cell: 0.0024, reach: 0.034, dirs: 28, floor: 0.12, gamma: 1.25 };
// Work between two yields of the sliced bake: voxel-sized triangle pieces marked, vertex groups shaded,
// vertices copied.
export const AO_CHUNK = { cells: 8000, groups: 60, verts: 8000 };

// Unit directions spread over the sphere (Fibonacci lattice).
export function sphereDirs(n) {
  const out = new Float32Array(n * 3), ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * ga;
    out[i * 3] = Math.cos(a) * r; out[i * 3 + 1] = y; out[i * 3 + 2] = Math.sin(a) * r;
  }
  return out;
}

// Occupancy grid over a list of triangle soups (Float32Array xyz, non-indexed, same space).
export const voxelize = (soups, cell) => drain(voxelizeSteps(soups, cell));
export function* voxelizeSteps(soups, cell) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of soups) {
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < mn[0]) mn[0] = x; if (x > mx[0]) mx[0] = x;
      if (y < mn[1]) mn[1] = y; if (y > mx[1]) mx[1] = y;
      if (z < mn[2]) mn[2] = z; if (z > mx[2]) mx[2] = z;
      if (i % (AO_CHUNK.verts * 12) === 0) yield;
    }
  }
  const pad = cell * 3, o = mn.map((v) => v - pad);
  const n = mx.map((v, k) => Math.max(1, Math.ceil((v + pad - o[k]) / cell)));
  const grid = new Uint8Array(n[0] * n[1] * n[2]);
  const mark = (x, y, z) => {
    const i = Math.floor((x - o[0]) / cell), j = Math.floor((y - o[1]) / cell), k = Math.floor((z - o[2]) / cell);
    if (i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2]) grid[(k * n[1] + j) * n[0] + i] = 1;
  };
  const st = new Float64Array(9 * 64), lim2 = (cell * 0.8) ** 2;
  let work = 0;
  for (const p of soups) {
    for (let t = 0; t < p.length; t += 9) {
      if (work > AO_CHUNK.cells) { work = 0; yield; }
      // split at the longest edge until every edge is shorter than a cell (cheap on long slivers)
      for (let k = 0; k < 9; k++) st[k] = p[t + k];
      let sp = 1;
      while (sp > 0) {
        const b = --sp * 9;
        const ax = st[b], ay = st[b + 1], az = st[b + 2], bx = st[b + 3], by = st[b + 4], bz = st[b + 5], cx = st[b + 6], cy = st[b + 7], cz = st[b + 8];
        const lab = (bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2, lbc = (cx - bx) ** 2 + (cy - by) ** 2 + (cz - bz) ** 2, lca = (ax - cx) ** 2 + (ay - cy) ** 2 + (az - cz) ** 2;
        const m = Math.max(lab, lbc, lca);
        work++;
        if (m <= lim2 || sp >= 62) { mark(ax, ay, az); mark(bx, by, bz); mark(cx, cy, cz); mark((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3); continue; }
        // longest edge u->v (offsets into the triangle), w opposite: push (u, mid, w) and (mid, v, w)
        const [u, v, w] = m === lab ? [0, 3, 6] : m === lbc ? [3, 6, 0] : [6, 0, 3];
        const hx = (st[b + u] + st[b + v]) / 2, hy = (st[b + u + 1] + st[b + v + 1]) / 2, hz = (st[b + u + 2] + st[b + v + 2]) / 2;
        const vx = st[b + v], vy = st[b + v + 1], vz = st[b + v + 2], wx = st[b + w], wy = st[b + w + 1], wz = st[b + w + 2];
        const ux = st[b + u], uy = st[b + u + 1], uz = st[b + u + 2];
        let o2 = b; // first child overwrites the parent slot
        st[o2] = ux; st[o2 + 1] = uy; st[o2 + 2] = uz; st[o2 + 3] = hx; st[o2 + 4] = hy; st[o2 + 5] = hz; st[o2 + 6] = wx; st[o2 + 7] = wy; st[o2 + 8] = wz;
        o2 = b + 9;
        st[o2] = hx; st[o2 + 1] = hy; st[o2 + 2] = hz; st[o2 + 3] = vx; st[o2 + 4] = vy; st[o2 + 5] = vz; st[o2 + 6] = wx; st[o2 + 7] = wy; st[o2 + 8] = wz;
        sp += 2;
      }
    }
  }
  return { grid, n, o, cell };
}

function occupied(V, x, y, z) {
  const i = Math.floor((x - V.o[0]) / V.cell), j = Math.floor((y - V.o[1]) / V.cell), k = Math.floor((z - V.o[2]) / V.cell);
  if (i < 0 || j < 0 || k < 0 || i >= V.n[0] || j >= V.n[1] || k >= V.n[2]) return false;
  return V.grid[(k * V.n[1] + j) * V.n[0] + i] === 1;
}

// Occlusion (1 = open) at a point with unit normal, against the voxel grid.
export function aoAt(V, dirs, px, py, pz, nx, ny, nz, reach = AO.reach) {
  const c = V.cell, steps = Math.max(2, Math.ceil(reach / c));
  const off = c * 2.2, sx = px + nx * off, sy = py + ny * off, sz = pz + nz * off;
  let occ = 0, sum = 0;
  for (let d = 0; d < dirs.length; d += 3) {
    const dx = dirs[d], dy = dirs[d + 1], dz = dirs[d + 2], cos = dx * nx + dy * ny + dz * nz;
    if (cos < 0.25) continue;
    sum += cos;
    for (let s = 1; s <= steps; s++) {
      const t = s * c;
      if (occupied(V, sx + dx * t, sy + dy * t, sz + dz * t)) { const f = 1 - t / reach; occ += cos * (0.35 + 0.65 * f); break; }
    }
  }
  return sum > 0 ? 1 - occ / sum : 1;
}

// Vertices grouped by position quantised to 1 / q (as weapon_kit.js groupByPosition, in slices):
// ids sorted by group, group g = ids[start[g] .. start[g + 1]).
export function* groupSteps(pos, q) {
  const nv = pos.length / 3;
  let size = 16; while (size < nv * 2) size <<= 1;
  const mask = size - 1, tab = new Int32Array(size).fill(-1), key = new Int32Array(nv * 3), grp = new Int32Array(nv), rep = new Int32Array(nv);
  let ng = 0;
  for (let v = 0; v < nv; v++) {
    if (v && v % AO_CHUNK.verts === 0) yield;
    const ix = Math.round(pos[v * 3] * q), iy = Math.round(pos[v * 3 + 1] * q), iz = Math.round(pos[v * 3 + 2] * q);
    key[v * 3] = ix; key[v * 3 + 1] = iy; key[v * 3 + 2] = iz;
    let h = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & mask;
    for (;;) {
      const e = tab[h];
      if (e < 0) { tab[h] = ng; rep[ng] = v; grp[v] = ng++; break; }
      const r = rep[e];
      if (key[r * 3] === ix && key[r * 3 + 1] === iy && key[r * 3 + 2] === iz) { grp[v] = e; break; }
      h = (h + 1) & mask;
    }
  }
  yield;
  const start = new Int32Array(ng + 1);
  for (let v = 0; v < nv; v++) start[grp[v] + 1]++;
  for (let g = 0; g < ng; g++) start[g + 1] += start[g];
  const fill = start.slice(0, ng), ids = new Int32Array(nv);
  for (let v = 0; v < nv; v++) ids[fill[grp[v]]++] = v;
  return { start, ids };
}

// AO per vertex for one triangle soup (pos / nrm Float32Array in the grid's space). Vertices sharing a
// position and normal are evaluated once.
export const bakeSoup = (V, pos, nrm, dirs) => drain(bakeSoupSteps(V, pos, nrm, dirs));
export function* bakeSoupSteps(V, pos, nrm, dirs) {
  const nv = pos.length / 3, out = new Float32Array(nv);
  const { start, ids } = yield* groupSteps(pos, 4e3);
  yield;
  for (let g = 0; g + 1 < start.length; g++) {
    if (g % AO_CHUNK.groups === 0) yield;
    const done = [];
    for (let k = start[g]; k < start[g + 1]; k++) {
      const v = ids[k], nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
      let val = -1;
      for (const e of done) if (e[0] * nx + e[1] * ny + e[2] * nz > 0.96) { val = e[3]; break; }
      if (val < 0) {
        val = aoAt(V, dirs, pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], nx, ny, nz);
        val = AO.floor + (1 - AO.floor) * Math.pow(Math.max(0, val), AO.gamma);
        done.push([nx, ny, nz, val]);
      }
      out[v] = val;
    }
  }
  return out;
}

// The bake proper, pure: items [{ P, N, bake }] (gun-space positions / normals of every mesh; all of them occlude,
// those with bake set are shaded). Returns one AO array per item (null where bake is not set). Also what a
// background thread runs (geo_worker.js).
export function* aoBakeSteps(items) {
  const V = yield* voxelizeSteps(items.map((it) => it.P), AO.cell), dirs = sphereDirs(AO.dirs), out = [];
  for (const it of items) out.push(it.bake ? yield* bakeSoupSteps(V, it.P, it.N, dirs) : null);
  return out;
}
