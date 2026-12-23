// Drone-only collision for shapes that are drawn but have no collision box (pure: reads BufferGeometry-like
// position attributes, makes no THREE objects). Players never reach a pitched roof, a gable, a truss, a
// canopy or a cut rock face, so the maps give those no box; a drone flies up there.
//
// Two passes. collectHull() runs once at map load, before the batches are merged: it keeps every drawn
// triangle inside the bounds that is not trim on a collision box (a triangle whose box fits inside one
// collision box grown by H.covered) and buckets the kept ones into H.chunk-metre columns. DroneHull then
// turns a column into boxes the first time a drone needs it, or ahead of time a few milliseconds per frame
// (warm): each kept triangle is split down to voxel size, every piece farther than H.covered from any
// collision box marks its voxel, and the marked voxels merge into boxes. Only the drone's sweep reads them:
// bullets, players, bots and navigation never do. Tuning: DRONE_HULL in src/config_specials.js.
import { DRONE, DRONE_HULL as H } from './config_specials.js';
import { mergeCells, voxelKey } from './drone_hull_merge.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const chunkOf = (v) => Math.floor(v / H.chunk);
const chunkKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

/**
 * Pass one: the drawn triangles a drone could fly through.
 * @param {Iterable<[object, Array<object>]>} batches material -> geometries (positions in world space)
 * @param {Array<object>} colliders the map's collision boxes (hull parts are used where a hull has them)
 * @param {{bounds?:{minX:number,maxX:number,minZ:number,maxZ:number}, skip?:(mat:object)=>boolean}} [opts]
 * @returns {{tris:Float32Array, chunks:Map<number, Int32Array>, near:Function, count:number}}
 */
export function collectHull(batches, colliders, opts = {}) {
  const near = colliderLookup(colliders);
  const skip = typeof opts.skip === 'function' ? opts.skip : () => false;
  const B = opts.bounds || null;
  const ceiling = ceilingOf(colliders, B);
  const kept = [];
  for (const [mat, geos] of batches) {
    if (!mat || skip(mat) || !Array.isArray(geos)) continue;
    for (const g of geos) keepPiece(g, B, ceiling, near, kept);
  }
  const tris = new Float32Array(kept);
  const lists = new Map();
  for (let t = 0, n = tris.length / 9; t < n; t++) {
    const o = t * 9;
    const x0 = Math.min(tris[o], tris[o + 3], tris[o + 6]), x1 = Math.max(tris[o], tris[o + 3], tris[o + 6]);
    const z0 = Math.min(tris[o + 2], tris[o + 5], tris[o + 8]), z1 = Math.max(tris[o + 2], tris[o + 5], tris[o + 8]);
    for (let cx = chunkOf(x0); cx <= chunkOf(x1); cx++) for (let cz = chunkOf(z0); cz <= chunkOf(z1); cz++) {
      const k = chunkKey(cx, cz);
      let l = lists.get(k);
      if (!l) lists.set(k, (l = []));
      l.push(t);
    }
  }
  const chunks = new Map();
  for (const [k, l] of lists) chunks.set(k, Int32Array.from(l));
  return { tris, chunks, near, ceiling, count: tris.length / 9 };
}

// No drone climbs higher than DRONE.maxAlt over the highest floor a collision box gives it.
function ceilingOf(colliders, B) {
  let top = 0;
  for (const c of colliders || []) {
    if (!c || c.bulletPass) continue;
    if (B && (c.maxX < B.minX || c.minX > B.maxX || c.maxZ < B.minZ || c.minZ > B.maxZ)) continue;
    if (c.maxY > top) top = c.maxY;
  }
  return top + DRONE.maxAlt + DRONE.radius + H.cell;
}

function keepPiece(g, B, ceiling, near, kept) {
  const p = g && g.attributes && g.attributes.position;
  if (!p || !(p.count >= 3)) return;
  const idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a), bx = p.getX(b), by = p.getY(b), bz = p.getZ(b);
    const cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c);
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    const y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    if (B && (x1 < B.minX - H.boundsPad || x0 > B.maxX + H.boundsPad || z1 < B.minZ - H.boundsPad || z0 > B.maxZ + H.boundsPad)) continue;
    if (x1 - x0 > H.maxSpan || z1 - z0 > H.maxSpan || y1 - y0 > H.maxSpan || y0 > ceiling) continue;
    if (near.boxCovers(x0, y0, z0, x1, y1, z1)) continue;
    kept.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  }
}

/** Pass two, per column, on demand. */
export class DroneHull {
  /** @param {{tris:Float32Array, chunks:Map<number, Int32Array>, near:Function}} source collectHull() */
  constructor(source) {
    this.src = source;
    this.done = new Map(); // chunk key -> boxes
    this.pending = [...source.chunks.keys()];
    this._sorted = null;
  }

  get complete() { return this.pending.length === 0; }

  /**
   * The drone-only boxes whose column overlaps [x0,x1] x [z0,z1]; columns not built yet are built now.
   * @returns {number} the new length of out (boxes are written from index n0)
   */
  boxesIn(x0, z0, x1, z1, out, n0 = 0) {
    let n = n0;
    for (let cx = chunkOf(x0); cx <= chunkOf(x1); cx++) for (let cz = chunkOf(z0); cz <= chunkOf(z1); cz++) {
      const boxes = this.chunk(chunkKey(cx, cz));
      for (let i = 0; i < boxes.length; i++) out[n++] = boxes[i];
    }
    return n;
  }

  chunk(key) {
    let boxes = this.done.get(key);
    if (boxes) return boxes;
    const list = this.src.chunks.get(key);
    boxes = list ? buildChunk(this.src, key, list) : EMPTY;
    this.done.set(key, boxes);
    return boxes;
  }

  /**
   * Build columns ahead of need, nearest to (x, z) first, until budgetMs has passed.
   * @returns {number} columns built
   */
  warm(x, z, budgetMs) {
    if (!this.pending.length) return 0;
    const t0 = now();
    const cx = chunkOf(x), cz = chunkOf(z);
    if (this._sorted !== cx * 65536 + cz) {
      const d = (k) => { const kx = Math.floor(k / 65536) - 32768, kz = (k % 65536) - 32768; return (kx - cx) ** 2 + (kz - cz) ** 2; };
      this.pending = this.pending.filter((k) => !this.done.has(k)).sort((a, b) => d(b) - d(a));
      this._sorted = cx * 65536 + cz;
    }
    let built = 0;
    while (this.pending.length && now() - t0 < budgetMs) {
      const k = this.pending.pop();
      if (this.done.has(k)) continue;
      this.chunk(k); built++;
    }
    return built;
  }
}

const EMPTY = Object.freeze([]);

function buildChunk(src, key, list) {
  const kx = Math.floor(key / 65536) - 32768, kz = (key % 65536) - 32768;
  const area = { x0: kx * H.chunk, z0: kz * H.chunk, x1: (kx + 1) * H.chunk, z1: (kz + 1) * H.chunk, y1: src.ceiling };
  const cells = new Set(), T = src.tris;
  for (let i = 0; i < list.length; i++) {
    const o = list[i] * 9;
    splitTri(T[o], T[o + 1], T[o + 2], T[o + 3], T[o + 4], T[o + 5], T[o + 6], T[o + 7], T[o + 8], src.near, cells, area);
  }
  return Object.freeze(mergeCells(cells, H.cell).map(inset));
}

// A sample point sits anywhere inside its voxel, so a merged box overstates the surface by up to a voxel.
// Pulling each face in by H.inset of a voxel centres the error; a box may collapse to a plane, which still
// stops the drone (the sweep grows every box by the drone's radius).
function inset(b) {
  const k = H.cell * H.inset;
  const ax = (lo, hi) => (hi - lo > 2 * k ? [lo + k, hi - k] : [(lo + hi) / 2, (lo + hi) / 2]);
  const [minX, maxX] = ax(b.minX, b.maxX), [minY, maxY] = ax(b.minY, b.maxY), [minZ, maxZ] = ax(b.minZ, b.maxZ);
  return { minX, maxX, minY, maxY, minZ, maxZ, droneOnly: true };
}

// Longest-edge bisection down to voxel size, kept inside the column. A piece whose box is trim on one
// collision box is dropped whole; a small piece with every corner on a box is trim where two boxes meet.
const _stack = [];
function splitTri(ax, ay, az, bx, by, bz, cx, cy, cz, near, cells, A) {
  let leaves = 0;
  _stack.length = 0;
  _stack.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  while (_stack.length) {
    const z3 = _stack.pop(), y3 = _stack.pop(), x3 = _stack.pop(), z2 = _stack.pop(), y2 = _stack.pop(), x2 = _stack.pop();
    const z1 = _stack.pop(), y1 = _stack.pop(), x1 = _stack.pop();
    const lx = Math.min(x1, x2, x3), hx = Math.max(x1, x2, x3), lz = Math.min(z1, z2, z3), hz = Math.max(z1, z2, z3);
    if (hx < A.x0 || lx >= A.x1 || hz < A.z0 || lz >= A.z1 || Math.min(y1, y2, y3) > A.y1) continue;
    if (near.boxCovers(lx, Math.min(y1, y2, y3), lz, hx, Math.max(y1, y2, y3), hz)) continue;
    const a = (x2 - x1) ** 2 + (y2 - y1) ** 2 + (z2 - z1) ** 2;
    const b = (x3 - x2) ** 2 + (y3 - y2) ** 2 + (z3 - z2) ** 2;
    const c = (x1 - x3) ** 2 + (y1 - y3) ** 2 + (z1 - z3) ** 2;
    const m = Math.max(a, b, c);
    if (m <= H.trimEdge * H.trimEdge && near(x1, y1, z1) <= H.covered && near(x2, y2, z2) <= H.covered && near(x3, y3, z3) <= H.covered) continue;
    if (m <= H.sample * H.sample || ++leaves > H.maxLeaves) {
      mark((x1 + x2 + x3) / 3, (y1 + y2 + y3) / 3, (z1 + z2 + z3) / 3, near, cells, A);
      continue;
    }
    if (m === a) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, mz = (z1 + z2) / 2; _stack.push(x1, y1, z1, mx, my, mz, x3, y3, z3, mx, my, mz, x2, y2, z2, x3, y3, z3); }
    else if (m === b) { const mx = (x2 + x3) / 2, my = (y2 + y3) / 2, mz = (z2 + z3) / 2; _stack.push(x1, y1, z1, x2, y2, z2, mx, my, mz, x1, y1, z1, mx, my, mz, x3, y3, z3); }
    else { const mx = (x3 + x1) / 2, my = (y3 + y1) / 2, mz = (z3 + z1) / 2; _stack.push(x1, y1, z1, x2, y2, z2, mx, my, mz, mx, my, mz, x2, y2, z2, x3, y3, z3); }
  }
}

function mark(x, y, z, near, cells, A) {
  if (x < A.x0 || x >= A.x1 || z < A.z0 || z >= A.z1) return;
  const key = voxelKey(Math.floor(x / H.cell), Math.floor(y / H.cell), Math.floor(z / H.cell));
  if (cells.has(key) || near(x, y, z) <= H.covered) return;
  cells.add(key);
}

// Distance from a point to the nearest collision box (capped: only "is it within H.covered" matters), and a
// test of whether a whole box sits inside one collision box grown by H.covered.
function colliderLookup(colliders) {
  const boxes = [];
  for (const c of colliders || []) {
    if (c && c.parts) for (const q of c.parts) boxes.push(q);
    else if (c) boxes.push(c);
  }
  const size = H.lookupCell, k = H.covered, map = new Map();
  boxes.forEach((b, i) => {
    for (let gx = Math.floor((b.minX - k) / size); gx <= Math.floor((b.maxX + k) / size); gx++) {
      for (let gz = Math.floor((b.minZ - k) / size); gz <= Math.floor((b.maxZ + k) / size); gz++) {
        const key = gx * 65536 + gz;
        let l = map.get(key);
        if (!l) map.set(key, (l = []));
        l.push(i);
      }
    }
  });
  const far = k + 1;
  const dist = (x, y, z) => {
    const l = map.get(Math.floor(x / size) * 65536 + Math.floor(z / size));
    if (!l) return far;
    let best = far;
    for (let i = 0; i < l.length; i++) {
      const b = boxes[l[i]];
      const dx = Math.max(b.minX - x, 0, x - b.maxX), dy = Math.max(b.minY - y, 0, y - b.maxY), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < best) { best = d; if (d <= k) break; } // only "within H.covered or not" is ever asked
    }
    return best;
  };
  const boxCovers = (x0, y0, z0, x1, y1, z1) => {
    const l = map.get(Math.floor(x0 / size) * 65536 + Math.floor(z0 / size));
    if (!l) return false;
    for (let i = 0; i < l.length; i++) {
      const b = boxes[l[i]];
      if (x0 >= b.minX - k && x1 <= b.maxX + k && y0 >= b.minY - k && y1 <= b.maxY + k && z0 >= b.minZ - k && z1 <= b.maxZ + k) return true;
    }
    return false;
  };
  return Object.assign(dist, { boxCovers });
}
