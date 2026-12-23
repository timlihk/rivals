// Voxel set -> boxes for src/drone_hull.js (pure). Runs along x, then equal runs on neighbouring z rows, then
// equal slabs on neighbouring layers. Keys pack (ix, iy, iz) into one safe integer.

const OFF = 1 << 17, SPAN = 1 << 18, YOFF = 2048;

export function voxelKey(ix, iy, iz) { return ((iy + YOFF) * SPAN + (iz + OFF)) * SPAN + (ix + OFF); }

export function unpackVoxel(k) {
  const ix = (k % SPAN) - OFF, rest = Math.floor(k / SPAN);
  return { ix, iz: (rest % SPAN) - OFF, iy: Math.floor(rest / SPAN) - YOFF };
}

/**
 * @param {Set<number>|Array<number>} cells voxel keys (voxelKey)
 * @param {number} size voxel edge, metres
 * @returns {Array<{minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number,droneOnly:true}>}
 */
export function mergeCells(cells, size) {
  const keys = [...cells].sort((a, b) => a - b);
  const runs = [];
  for (let i = 0; i < keys.length;) {
    const { ix, iy, iz } = unpackVoxel(keys[i]);
    let j = i + 1, end = ix;
    while (j < keys.length && keys[j] === keys[j - 1] + 1) { end++; j++; }
    runs.push({ iy, iz0: iz, iz1: iz, ix0: ix, ix1: end });
    i = j;
  }
  return growLayers(growRows(runs)).map((s) => ({
    minX: s.ix0 * size, maxX: (s.ix1 + 1) * size, minY: s.iy0 * size, maxY: (s.iy1 + 1) * size,
    minZ: s.iz0 * size, maxZ: (s.iz1 + 1) * size, droneOnly: true,
  }));
}

function growRows(runs) {
  const open = new Map(), out = [];
  for (const r of runs) {
    const key = r.iy + ':' + r.ix0 + ':' + r.ix1;
    const prev = open.get(key);
    if (prev && prev.iz1 === r.iz0 - 1) { open.set(key, { ...prev, iz1: r.iz0 }); out[prev.at] = open.get(key); continue; }
    const row = { iy: r.iy, ix0: r.ix0, ix1: r.ix1, iz0: r.iz0, iz1: r.iz1, at: out.length };
    open.set(key, row);
    out.push(row);
  }
  return out;
}

function growLayers(rows) {
  const sorted = rows.slice().sort((a, b) => a.iy - b.iy);
  const open = new Map(), out = [];
  for (const r of sorted) {
    const key = r.ix0 + ':' + r.ix1 + ':' + r.iz0 + ':' + r.iz1;
    const prev = open.get(key);
    if (prev && prev.iy1 === r.iy - 1) { open.set(key, { ...prev, iy1: r.iy }); out[prev.at] = open.get(key); continue; }
    const s = { ix0: r.ix0, ix1: r.ix1, iz0: r.iz0, iz1: r.iz1, iy0: r.iy, iy1: r.iy, at: out.length };
    open.set(key, s);
    out.push(s);
  }
  return out;
}
