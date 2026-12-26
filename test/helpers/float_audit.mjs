// Finds drawn pieces that hang in the air. Every geometry piece and collider a map builds is treated as an
// axis-aligned box; boxes that touch (within `gap`) are joined into groups, and a group is held up when one of
// its boxes reaches the ground beneath it:
//  * fixed floor (`minY` given, the Peak test): a group none of whose boxes reaches down to `minY` floats;
//  * per-group ground (`minY` omitted, every other map): a group floats unless it reaches the lowest point of
//    the whole map, or one of its boxes touches (within `gap`) a triangle of a terrain / surface mesh. Walls,
//    ceilings, beams, floors and colliders it touches already belong to its group, so a
//    prop on an upper floor, a sign on a wall or a lamp on a rod is held by whatever holds that structure.
// Large non-box meshes (terrain, hills, sky domes, sea beds: a bounding box that would "hold" everything
// inside it) are never joined as boxes; they are the surfaces the per-group ground is read from. Foliage is
// left out on both sides (its merged batches span whole slopes). Each piece records the source file that drew
// it, so a finding can be traced and allow-listed by file and region.
import { loadMaps } from './map_harness.mjs';

const { WorldBuilder } = await import('../../src/geo.js');
// Builder plumbing and the add() wrappers that tint or batch geometry on its way in (not where it is drawn).
const SKIP_FRAME = /[/\\](geo|map_opt|destruct_registry|pier_tint|hk_tint|town_tint|props_clutter)\.js/;
const FOLIAGE = /^(peak_foliage|namwai_flora|school_flora|bridge_flora)\.js$/;
// A mesh is a terrain-like surface (read by triangle contact, not joined as a box) when it is not box-shaped and its
// bounding box is at least this big: wider than SURF_SPAN on both horizontal axes and taller than SURF_RISE.
const SURF_SPAN = 8, SURF_RISE = 0.5, EDGE = 0.15;

// The first src/ file on the stack that is not the builder plumbing, plus the callers above it (`trace`).
function siteOf(stack) {
  const frames = [];
  for (const line of stack.split('\n')) {
    const m = /src[/\\]([\w.]+\.js):(\d+)/.exec(line);
    if (m && !SKIP_FRAME.test(line)) frames.push(`${m[1]}:${m[2]}`);
  }
  if (!frames.length) return { file: '?', line: 0, trace: '?' };
  const [file, line] = frames[0].split(':');
  return { file, line: Number(line), trace: frames.slice(0, 4).join(' < ') };
}

// Builds `key` with every added geometry tagged with the file that added it. A map that draws into a scratch
// builder and adds the merged result (Central's static city) is read through the scratch builder's own pieces:
// the merged batches are marked `merged` and left out, the tagged pieces they were made from go in `scratch`.
async function buildTagged(key) {
  const orig = WorldBuilder.prototype.add, origBuild = WorldBuilder.prototype.build, origMesh = WorldBuilder.prototype._addMesh;
  const limit = Error.stackTraceLimit;
  const scratch = [], direct = [], merged = new Set();
  let inBuild = 0;
  Error.stackTraceLimit = 40;
  WorldBuilder.prototype.add = function add(mat, geo) {
    geo.userData.site ??= siteOf(new Error().stack);
    return orig.call(this, mat, geo);
  };
  WorldBuilder.prototype._addMesh = function _addMesh(geo, mat) {
    if (!inBuild) { geo.userData.site ??= siteOf(new Error().stack); direct.push(geo); }
    return origMesh.call(this, geo, mat);
  };
  WorldBuilder.prototype.build = function build() {
    const pieces = [...this.batches.values()].flat();
    inBuild++;
    try {
      const grp = origBuild.call(this);
      for (const c of grp.children) if (c.geometry) merged.add(c.geometry.attributes.position.array);
      scratch.push(...pieces);
      return grp;
    } finally { inBuild--; }
  };
  try {
    const { build } = await loadMaps();
    const { wb } = build(key);
    const added = [...wb.batches.values()].flat();
    return {
      added, // what the map added, merged batches included (the fixed-floor audit reads these)
      batches: added.filter((g) => !merged.has(g.attributes.position.array)).concat(scratch, direct),
      colliders: wb.colliders,
    };
  } finally {
    WorldBuilder.prototype.add = orig;
    WorldBuilder.prototype.build = origBuild;
    WorldBuilder.prototype._addMesh = origMesh;
    Error.stackTraceLimit = limit;
  }
}

// True when the piece is an axis-aligned (possibly chamfered) box: every vertex lies within EDGE of one of
// the bounding box's eight corners, and all eight corners are occupied. Terrain, domes, rings, hulls,
// diagonal cables, sloped roofs and rotated boxes fail this test and are tested by exact triangle contact.
function boxShaped(tris, b) {
  let mask = 0;
  for (const t of tris) {
    for (let k = 0; k < 9; k += 3) {
      const x = t[k], y = t[k + 1], z = t[k + 2];
      const lx = x - b.minX < EDGE, hx = b.maxX - x < EDGE;
      const ly = y - b.minY < EDGE, hy = b.maxY - y < EDGE;
      const lz = z - b.minZ < EDGE, hz = b.maxZ - z < EDGE;
      if (!(lx || hx) || !(ly || hy) || !(lz || hz)) return false;
      for (const ix of lx && hx ? [0, 1] : [lx ? 0 : 1]) {
        for (const iy of ly && hy ? [0, 2] : [ly ? 0 : 2]) {
          for (const iz of lz && hz ? [0, 4] : [lz ? 0 : 4]) mask |= 1 << (ix | iy | iz);
        }
      }
    }
  }
  return mask === 0xff;
}

// World-space triangles of a mesh, as flat [ax, ay, az, bx, by, bz, cx, cy, cz] arrays, split into connected
// pieces (triangles sharing a vertex position, to 1 mm): a batch merged before it was added falls apart into
// the boxes, posts and panels it was merged from.
function piecesOfMesh(g) {
  const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
  const at = (k) => (idx ? idx.getX(k) : k);
  const weld = new Map(), parent = [];
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const idOf = (v) => {
    const key = `${Math.round(p.getX(v) * 1e3)},${Math.round(p.getY(v) * 1e3)},${Math.round(p.getZ(v) * 1e3)}`;
    if (!weld.has(key)) { weld.set(key, parent.length); parent.push(parent.length); }
    return weld.get(key);
  };
  const tris = [];
  for (let k = 0; k + 2 < n; k += 3) {
    const vs = [at(k), at(k + 1), at(k + 2)], ids = vs.map(idOf);
    const t = [];
    for (const v of vs) t.push(p.getX(v), p.getY(v), p.getZ(v));
    tris.push({ t, id: ids[0] });
    for (const i of ids.slice(1)) { const a = find(ids[0]), c = find(i); if (a !== c) parent[a] = c; }
  }
  const byRoot = new Map();
  for (const { t, id } of tris) {
    const r = find(id);
    if (!byRoot.has(r)) byRoot.set(r, []);
    byRoot.get(r).push(t);
  }
  return [...byRoot.values()];
}

const triBounds = (tris) => {
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const t of tris) {
    for (let k = 0; k < 9; k += 3) {
      b.minX = Math.min(b.minX, t[k]); b.maxX = Math.max(b.maxX, t[k]);
      b.minY = Math.min(b.minY, t[k + 1]); b.maxY = Math.max(b.maxY, t[k + 1]);
      b.minZ = Math.min(b.minZ, t[k + 2]); b.maxZ = Math.max(b.maxZ, t[k + 2]);
    }
  }
  return b;
};

// Boxes the audit joins. With `surfaces` (the per-group ground), every mesh is split into connected pieces and
// a big piece that is not box-shaped goes to `surfaces` as triangles instead of being joined as a box.
function piecesOf(wb, surfaces) {
  const out = [];
  {
    for (const g of surfaces ? wb.batches : wb.added) {
      const site = g.userData.site || { file: '?', line: 0 };
      if (FOLIAGE.test(site.file)) continue;
      if (!surfaces) {
        g.computeBoundingBox();
        const { min, max } = g.boundingBox;
        out.push({ minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z, site, drawn: true });
        continue;
      }
      for (const tris of piecesOfMesh(g)) {
        const b = triBounds(tris);
        const big = b.maxX - b.minX > SURF_SPAN && b.maxZ - b.minZ > SURF_SPAN && b.maxY - b.minY > SURF_RISE;
        if (big && !boxShaped(tris, b)) { for (const t of tris) surfaces.push(t); continue; }
        out.push({ ...b, site, drawn: true });
      }
    }
  }
  for (const c of wb.colliders) out.push({ ...c, site: { file: 'collider', line: 0 }, drawn: false });
  return out;
}

const touches = (a, b, gap) => a.minX - gap <= b.maxX && b.minX - gap <= a.maxX
  && a.minY - gap <= b.maxY && b.minY - gap <= a.maxY && a.minZ - gap <= b.maxZ && b.minZ - gap <= a.maxZ;

// Coarse xz grid of item indices, so only neighbours are compared. Items wider than MAX_CELLS cells go to
// `huge` instead and are compared with everything.
const MAX_CELLS = 4096;
function gridOf(items, box, cell) {
  const grid = new Map(), huge = [];
  items.forEach((it, i) => {
    const b = box(it);
    const x0 = Math.floor(b.minX / cell), x1 = Math.floor(b.maxX / cell), z0 = Math.floor(b.minZ / cell), z1 = Math.floor(b.maxZ / cell);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_CELLS) { huge.push(i); return; }
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = `${gx},${gz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    }
  });
  grid.huge = huge;
  return grid;
}

// Union-find over the boxes.
function groups(boxes, gap, cell = 4) {
  const parent = boxes.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a, c) => {
    const ra = find(a), rc = find(c);
    if (ra !== rc && touches(boxes[a], boxes[c], gap)) parent[ra] = rc;
  };
  const grid = gridOf(boxes, (b) => ({ minX: b.minX - gap, maxX: b.maxX + gap, minZ: b.minZ - gap, maxZ: b.maxZ + gap }), cell);
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) for (let c = a + 1; c < list.length; c++) join(list[a], list[c]);
  }
  for (const h of grid.huge) for (let i = 0; i < boxes.length; i++) if (i !== h) join(h, i);
  const byRoot = new Map();
  boxes.forEach((b, i) => {
    const r = find(i);
    if (!byRoot.has(r)) byRoot.set(r, []);
    byRoot.get(r).push(b);
  });
  return [...byRoot.values()];
}

const bounds = (members) => members.reduce((b, m) => ({
  minX: Math.min(b.minX, m.minX), minY: Math.min(b.minY, m.minY), minZ: Math.min(b.minZ, m.minZ),
  maxX: Math.max(b.maxX, m.maxX), maxY: Math.max(b.maxY, m.maxY), maxZ: Math.max(b.maxZ, m.maxZ),
}), { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity });

// Triangle / box overlap by the separating axis test (box axes, triangle normal, the nine edge cross products).
function triBox(t, b) {
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, cz = (b.minZ + b.maxZ) / 2;
  const hx = (b.maxX - b.minX) / 2, hy = (b.maxY - b.minY) / 2, hz = (b.maxZ - b.minZ) / 2;
  const v = [[t[0] - cx, t[1] - cy, t[2] - cz], [t[3] - cx, t[4] - cy, t[5] - cz], [t[6] - cx, t[7] - cy, t[8] - cz]];
  const h = [hx, hy, hz];
  for (let k = 0; k < 3; k++) {
    if (Math.min(v[0][k], v[1][k], v[2][k]) > h[k] || Math.max(v[0][k], v[1][k], v[2][k]) < -h[k]) return false;
  }
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
  const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  const e = [sub(v[1], v[0]), sub(v[2], v[1]), sub(v[0], v[2])];
  const axes = [cross(e[0], e[1])];
  for (const ed of e) for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) axes.push(cross(u, ed));
  for (const a of axes) {
    if (Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2]) < 1e-12) continue;
    const p = v.map((w) => dot(w, a)), r = hx * Math.abs(a[0]) + hy * Math.abs(a[1]) + hz * Math.abs(a[2]);
    if (Math.min(...p) > r || Math.max(...p) < -r) return false;
  }
  return true;
}

// True when the box (grown by `gap`) touches a triangle of a terrain / surface mesh.
function onSurface(m, tris, grid, cell, gap) {
  const b = { minX: m.minX - gap, minY: m.minY - gap, minZ: m.minZ - gap, maxX: m.maxX + gap, maxY: m.maxY + gap, maxZ: m.maxZ + gap };
  const seen = new Set();
  for (let gx = Math.floor(b.minX / cell); gx <= Math.floor(b.maxX / cell); gx++) {
    for (let gz = Math.floor(b.minZ / cell); gz <= Math.floor(b.maxZ / cell); gz++) {
      for (const i of grid.get(`${gx},${gz}`) || []) {
        if (seen.has(i)) continue;
        seen.add(i);
        if (triBox(tris[i], b)) return true;
      }
    }
  }
  for (const i of grid.huge || []) {
    if (triBox(tris[i], b)) return true;
  }
  return false;
}

const describe = (members) => {
  const drawn = members.filter((m) => m.drawn);
  return {
    files: [...new Set(drawn.map((m) => m.site.file))],
    sites: [...new Set(drawn.map((m) => `${m.site.file}:${m.site.line}`))],
    traces: [...new Set(drawn.map((m) => m.site.trace))],
    box: bounds(members),
  };
};

// Groups of drawn pieces that touch nothing reaching the ground: [{ files, sites, box }].
// With `minY`, the ground is that one height; without it, the ground is read under each group.
export async function floatingGroups(key, { minY, gap = 0.05 } = {}) {
  const wb = await buildTagged(key);
  if (minY !== undefined) {
    return groups(piecesOf(wb, null), gap)
      .filter((members) => members.some((m) => m.drawn) && bounds(members).minY > minY)
      .map(describe);
  }
  const tris = [], cell = 4;
  const boxes = piecesOf(wb, tris);
  let floor = bounds(boxes).minY;
  for (const t of tris) floor = Math.min(floor, t[1], t[4], t[7]);
  const triGrid = gridOf(tris, (t) => ({
    minX: Math.min(t[0], t[3], t[6]), maxX: Math.max(t[0], t[3], t[6]),
    minZ: Math.min(t[2], t[5], t[8]), maxZ: Math.max(t[2], t[5], t[8]),
  }), cell);
  return groups(boxes, gap)
    .filter((members) => members.some((m) => m.drawn))
    .filter((members) => {
      const box = bounds(members);
      if (box.minY <= floor + gap) return false;
      return !members.some((m) => onSurface(m, tris, triGrid, cell, gap));
    })
    .map(describe);
}

// True when the group lies inside an allow-listed region drawn only by the allow-listed file (or files).
export const allowedBy = (group, allow) => allow.some(({ file, region: [x0, y0, z0, x1, y1, z1] }) => group.files.every((f) => [file].flat().includes(f))
  && group.box.minX >= x0 && group.box.maxX <= x1 && group.box.minY >= y0 && group.box.maxY <= y1
  && group.box.minZ >= z0 && group.box.maxZ <= z1);

// One line per group, for test messages and audit files.
export const fmtGroup = (g) => `${g.sites.join(', ')} at x ${g.box.minX.toFixed(2)}..${g.box.maxX.toFixed(2)} `
  + `y ${g.box.minY.toFixed(2)}..${g.box.maxY.toFixed(2)} z ${g.box.minZ.toFixed(2)}..${g.box.maxZ.toFixed(2)}`;

// The boxes and surface triangles the per-group audit works from (for probing a finding by hand).
export async function mapPieces(key) {
  const wb = await buildTagged(key);
  const tris = [];
  return { boxes: piecesOf(wb, tris), tris };
}
