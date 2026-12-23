// Narrow trenches a player can drop into and not climb out of (tests and tools/bughunt2-trench.mjs).
// The top surface of every 0.25 m cell is the highest collider top over it; a cell is a trench cell when, along
// x or along z, both sides rise more than `drop` m above it within `width` m and at least one rim is ground of
// the main walkable area (so a player can walk to its edge) while the cell itself is not.
const CELL = 0.25;

function topAt(physics, x, z, list) {
  list.length = 0;
  physics.boxesNear(x - 0.01, z - 0.01, x + 0.01, z + 0.01, list);
  let top = -Infinity;
  for (const s of list) if (x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ && s.maxY > top) top = s.maxY;
  return top;
}

function onMain(nav, x, y, z) {
  const id = nav.nodeIdAt(x, y, z, 2);
  if (id < 0 || !nav.main[id]) return false;
  const n = nav.node(id);
  return Math.abs(n.h - y) < 0.5 && Math.hypot(n.x - x, n.z - z) < 1.2;
}

export function topGrid(physics, bounds) {
  const nx = Math.floor((bounds.maxX - bounds.minX) / CELL), nz = Math.floor((bounds.maxZ - bounds.minZ) / CELL);
  const top = new Float32Array(nx * nz), list = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) top[j * nx + i] = topAt(physics, bounds.minX + (i + 0.5) * CELL, bounds.minZ + (j + 0.5) * CELL, list);
  return { nx, nz, top, bounds };
}

// Can a player standing on cell (x, z) get back to the main walkable area? Flood over the top surface: a step to
// a neighbour cell may rise at most `climb` m (the highest mantle) and drop any amount; reaching ground of the
// main area within `radius` m is a way out.
export function escapes(grid, nav, x, z, { climb = 2.1, radius = 40 } = {}) {
  const { nx, nz, top, bounds } = grid;
  const i0 = Math.floor((x - bounds.minX) / CELL), j0 = Math.floor((z - bounds.minZ) / CELL);
  const seen = new Uint8Array(nx * nz), queue = [j0 * nx + i0], lim = Math.ceil(radius / CELL);
  seen[queue[0]] = 1;
  while (queue.length) {
    const c = queue.pop(), i = c % nx, j = (c - i) / nx, t = top[c];
    if (onMain(nav, bounds.minX + (i + 0.5) * CELL, t, bounds.minZ + (j + 0.5) * CELL)) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz || Math.abs(a - i0) > lim || Math.abs(b - j0) > lim) continue;
      const k = b * nx + a;
      if (seen[k] || !Number.isFinite(top[k]) || top[k] - t > climb) continue;
      seen[k] = 1; queue.push(k);
    }
  }
  return false;
}

export function trenchCells(physics, bounds, { drop = 2, width = 1.2, nav = null, grid = topGrid(physics, bounds) } = {}) {
  const { nx, nz, top } = grid;
  const reach = Math.ceil(width / CELL);
  const out = [];
  const rimOf = (i, j, di, dj, t) => {
    for (let k = 1; k <= reach; k++) {
      const a = i + di * k, b = j + dj * k;
      if (a < 0 || b < 0 || a >= nx || b >= nz) return null;
      const v = top[b * nx + a];
      if (v > t + drop) return { i: a, j: b, y: v };
    }
    return null;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const t = top[j * nx + i];
    if (!Number.isFinite(t)) continue;
    for (const [di, dj] of [[1, 0], [0, 1]]) {
      const r1 = rimOf(i, j, di, dj, t), r2 = r1 && rimOf(i, j, -di, -dj, t);
      if (!r1 || !r2) continue;
      const x = bounds.minX + (i + 0.5) * CELL, z = bounds.minZ + (j + 0.5) * CELL;
      if (nav) {
        if (onMain(nav, x, t, z)) continue;
        const rim = [r1, r2].some((r) => onMain(nav, bounds.minX + (r.i + 0.5) * CELL, r.y, bounds.minZ + (r.j + 0.5) * CELL));
        if (!rim) continue;
      }
      out.push({ x: +x.toFixed(3), z: +z.toFixed(3), floor: +t.toFixed(2), rim: +Math.min(r1.y, r2.y).toFixed(2) });
      break;
    }
  }
  return out;
}

// neighbouring cells (within 0.3 m) grouped, largest first
export function clusters(cells) {
  const left = new Set(cells.map((_, k) => k)), out = [];
  while (left.size) {
    const [seed] = left; left.delete(seed);
    const group = [cells[seed]], queue = [cells[seed]];
    while (queue.length) {
      const c = queue.pop();
      for (const k of [...left]) {
        const d = cells[k];
        if (Math.abs(d.x - c.x) < 0.3 && Math.abs(d.z - c.z) < 0.3) { left.delete(k); group.push(d); queue.push(d); }
      }
    }
    const xs = group.map((c) => c.x), zs = group.map((c) => c.z);
    out.push({ n: group.length, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs),
      floor: Math.min(...group.map((c) => c.floor)), rim: Math.min(...group.map((c) => c.rim)) });
  }
  return out.sort((a, b) => b.n - a.n);
}
