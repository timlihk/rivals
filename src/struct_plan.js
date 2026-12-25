// What can be destroyed structurally on a map and how (pure: no THREE / DOM; tests in test/struct_plan.test.mjs).
//   findWalls(solids, physics, nav, bounds)    breachable walls: thin static masonry with open ground both sides
//   findBlocks(solids, physics, nav, bounds)   small free-standing solid buildings that collapse in stages
//   planHole(wall, pos, large, floor)          the collision opening a burst makes: [u0, u1, v0, v1] or null
//   holeClear(wall, rect, y, physics)          nothing else stands in that opening, on either side
//   wallBoxes(wall, holes)                     the colliders of a wall with holes in it
//   blockLayout(block, stage, epoch)           the wall stubs and rubble fill of a collapsed block at a stage
//   encode / decode records                    the `b` list of a 'dx' message
// Ids are positions in the map's collider list as built, the same on every client. A wall's frame: u along
// its length from its low end, v up from its base, the thin axis `ax` (0: x, 2: z).
import { STRUCT as S, STRUCT_FIELDS, STRUCT_KIND, STRUCT_WEAPONS, STRUCT_MSG } from './config_struct.js';
import { DAMAGE } from './config_damage.js';
import { damageClass, className } from './damage_marks.js';
import { subtractRects, mixSeed, makeRnd } from './struct_math.js';
import { findHouses, houseLayout } from './struct_house.js';

const fixed = (s) => !!s && !s.breakable && !s.vehicle && !s.stair && !s.bulletPass && !s.parts && !s.dynamic && !s.navStep && !s.noMarks;
const inside = (B, x, z, m) => !B || (x > B.minX + m && x < B.maxX - m && z > B.minZ + m && z < B.maxZ - m);
const cm = (v) => Math.round(v * 100);

// a main walkable nav node within one cell of (x, z) whose height is within `tol` of y: its height, else null
export function floorNear(nav, x, y, z, tol = 0.5) {
  if (!nav) return null;
  const ix = Math.floor((x - nav.minX) / nav.cell), iz = Math.floor((z - nav.minZ) / nav.cell);
  let best = null;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const a = ix + dx, b = iz + dz;
    if (a < 0 || b < 0 || a >= nav.nx || b >= nav.nz) continue;
    const k = b * nav.nx + a;
    for (let id = nav.cellLo[k]; id < nav.cellHi[k]; id++) {
      if (nav.dead && nav.dead[id]) continue;
      if (nav.main && !nav.main[id]) continue;
      const h = nav.nodeH[id];
      if (Math.abs(h - y) <= tol && (best === null || Math.abs(h - y) < Math.abs(best - y))) best = h;
    }
  }
  return best;
}

const wallClass = (s, ax) => { const c = damageClass(s, ax === 0 ? 0 : 4); return c < 0 ? null : className(c); };
// world point of wall coordinate (u, side): side -1 / +1 is `out` m off the low / high face
export function wallPoint(w, u, side, out) {
  const c = w.c, along = w.lo + u;
  const off = side < 0 ? (w.ax === 0 ? c.minX : c.minZ) - out : (w.ax === 0 ? c.maxX : c.maxZ) + out;
  return w.ax === 0 ? [off, along] : [along, off];
}

// Breachable walls of a map. nav may be null (then only the collision probes decide).
export function findWalls(solids, physics, nav, bounds) {
  const W = S.wall, out = [];
  solids.forEach((c, id) => {
    if (!fixed(c) || c.shell !== undefined) return; // (a hut's walls come down together: findBlocks)
    const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ, H = c.maxY - c.minY;
    const ax = dx < dz ? 0 : 2, t = Math.min(dx, dz), L = Math.max(dx, dz);
    if (t < W.thin[0] || t > W.thin[1] || L < W.minLen || H < W.minH) return;
    const cls = wallClass(c, ax);
    if (!cls || !W.classes.includes(cls)) return;
    const w = { id, c, ax, L, H, t, cls, lo: ax === 0 ? c.minZ : c.minX };
    // somewhere along it both sides must be open, playable ground
    let open = false;
    for (let u = Math.min(L / 2, 0.8); u < L && !open; u += W.sample) open = sides(w, u, c.minY + Math.min(H, 1) * 0.5, physics, nav, bounds) !== null;
    if (open) out.push(w);
  });
  return out;
}

// Both sides of wall w at u, about height y: the floor a hole there could stand on (the higher of the two
// sides' floors when they are within a step of each other), `undefined` when both sides are open air only,
// or null when either side is shut (solid, outside the map, or unreachable).
export function sides(w, u, y, physics, nav, bounds) {
  const W = S.wall, floors = [];
  for (const side of [-1, 1]) {
    const [x, z] = wallPoint(w, u, side, W.probe);
    if (!inside(bounds, x, z, W.inset)) return null;
    if (!physics.boxFree(x, y - 0.15, z, 0.22, 0.3)) return null;
    const g = physics.groundY(x, y, z);
    if (!(y - g < 30)) return null;
    if (nav) { const f = floorNear(nav, x, g, z, 0.6); if (f === null) return null; floors.push(f); } else floors.push(g);
  }
  return Math.abs(floors[0] - floors[1]) <= 0.45 ? Math.max(floors[0], floors[1]) : undefined;
}

// Is the opening `rect` ([u0, u1, v0, v1] in cm) free on both sides at height y, right across its width? A stair
// flank, a post or a second skin standing in part of it would leave a hole one cannot get through.
export function holeClear(w, rect, y, physics) {
  const u0 = rect[0] / 100, u1 = rect[1] / 100, in_ = Math.min(0.25, (u1 - u0) / 4);
  for (const side of [-1, 1]) for (const u of [u0 + in_, (u0 + u1) / 2, u1 - in_]) for (const out of [0.3, S.wall.probe]) {
    const [x, z] = wallPoint(w, u, side, out);
    if (!physics.boxFree(x, y - 0.15, z, 0.22, 0.3)) return false;
  }
  return true;
}

// The collision opening of a burst at pos on wall w. large: the walk-through size (true), the small one (false)
// or a size of its own ([width, height]: a loophole, which stays where it was shot and never reaches down to
// the floor). floor: the world height of the floor both sides share there (a number), or undefined for open
// air only. Integers in cm: [u0, u1, v0, v1], or null when the wall is too small there.
export function planHole(w, pos, large, floor) {
  const own = Array.isArray(large), [hw, hh] = own ? large : large ? S.hole.large : S.hole.small, gap = own ? 0.12 : S.minGap;
  const pu = (w.ax === 0 ? pos.z : pos.x) - w.lo, pv = pos.y - w.c.minY;
  let u0, u1, v0, v1;
  if (w.L <= hw + gap) { u0 = 0; u1 = w.L; }
  else {
    const c = Math.max(hw / 2, Math.min(w.L - hw / 2, pu));
    u0 = c - hw / 2; u1 = c + hw / 2;
    if (u0 < gap) u0 = 0;
    if (w.L - u1 < gap) u1 = w.L;
  }
  const fl = floor === undefined ? null : Math.max(0, floor - w.c.minY);
  if (own) { v0 = Math.max(fl === null ? 0 : fl + 0.1, Math.min(w.H - hh, pv - hh / 2)); v1 = v0 + hh; }
  else if (fl !== null && pv - fl <= S.doorReach) { v0 = fl; v1 = fl + hh; }
  else { v0 = Math.max(fl === null ? 0 : fl, pv - hh / 2); v1 = v0 + hh; }
  if (v1 > w.H - gap) v1 = w.H;
  if (v0 < gap && !own) v0 = 0;
  if (v1 - v0 < (own ? 0.2 : 0.4) || u1 - u0 < (own ? 0.2 : 0.4)) return null;
  return [cm(u0), cm(u1), cm(v0), cm(v1)];
}
// is the opening `rect` (cm) a loophole (too small for a body)?
export function isLoop(rect) { return rect[1] - rect[0] < 80 && rect[3] - rect[2] < 80; }

// The collision opening of a hole as rectangles (cm): its plain rect and, row by row, how far the drawn outline
// `ring` ([u, v] m, src/struct_math.js holeShape) reaches at that height, so that what collides follows what is
// drawn to within S.fringe.row / 2 up and S.fringe.snap / 2 along (the same on every client: the ring is)
export function holeRects(rect, ring) {
  const F = S.fringe, out = [rect];
  if (!F || !ring || isLoop(rect)) return out;
  const vs = ring.map((p) => p[1]), v0 = Math.min(...vs), v1 = Math.max(...vs), n = Math.max(1, Math.round((v1 - v0) / F.row)), snap = (u) => Math.round(u / F.snap) * F.snap;
  for (let j = 0; j < n; j++) {
    const a = v0 + (v1 - v0) * j / n, e = v0 + (v1 - v0) * (j + 1) / n, v = (a + e) / 2, xs = [];
    for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; if ((p[1] > v) !== (q[1] > v)) xs.push(p[0] + (q[0] - p[0]) * (v - p[1]) / (q[1] - p[1])); }
    xs.sort((x, y) => x - y);
    for (let i = 0; i + 1 < xs.length; i += 2) { const r = [cm(snap(xs[i])), cm(snap(xs[i + 1])), cm(a), cm(e)]; if (r[1] > r[0] && r[3] > r[2]) out.push(r); }
  }
  return out;
}

// the colliders of wall w with `holes` ([u0, u1, v0, v1] in cm) cut out of it: plain boxes carrying its tags
export function wallBoxes(w, holes) {
  const c = w.c, rects = subtractRects(w.L, w.H, holes.map((h) => h.map((v) => v / 100)));
  return rects.filter((r) => r[1] - r[0] > 0.02 && r[3] - r[2] > 0.02).map((r) => {
    const b = { ...c, minY: c.minY + r[2], maxY: c.minY + r[3], structOf: c };
    if (w.ax === 0) { b.minZ = w.lo + r[0]; b.maxZ = w.lo + r[1]; } else { b.minX = w.lo + r[0]; b.maxX = w.lo + r[1]; }
    return b;
  });
}

// Solid blocks that can collapse.
export function findBlocks(solids, physics, nav, bounds) {
  const B = S.block, out = [], G = B.ground, mass = (o) => !o.breakable && !o.vehicle && !o.dynamic && !o.bulletPass && o.maxY - o.minY >= G.deep; // (terrain is tagged `parts`)
  solids.forEach((c, id) => {
    if (!fixed(c) || c.shell !== undefined) return;
    const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ, H = c.maxY - c.minY;
    if (Math.min(dx, dz) <= Math.max(B.side[0], S.wall.thin[1]) || Math.max(dx, dz) > B.side[1] || H < B.height[0] || H > B.height[1]) return;
    const low = H <= B.low;
    if (!inside(bounds, c.minX, c.minZ, 0) || !inside(bounds, c.maxX, c.maxZ, 0)) return;
    const cls = wallClass(c, 0);
    if (!cls || !B.classes.includes(cls)) return;
    // nothing rests on it, runs into it or stands inside it, and something carries the ground under it
    let under = false, wide = false; // (wide: taken by one of the wider rules: terrain, a low block's roof)
    for (const o of solids) {
      if (o === c) continue;
      const ox = Math.min(o.maxX, c.maxX) - Math.max(o.minX, c.minX), oz = Math.min(o.maxZ, c.maxZ) - Math.max(o.minZ, c.minZ);
      // (a collider that only touches its side makes it part of a larger building: left alone)
      if (ox <= -0.06 || oz <= -0.06) continue;
      // (what carries a low block is a floor, far larger than it: not a box it was put on; terrain built of deep
      // columns may stand a little over the base of what is set into it)
      if (o.maxY <= c.minY + (G && mass(o) ? G.over : 0.12)) { if (o.maxY > c.minY + 0.12) wide = true; if (o.maxY >= c.minY - 0.12 && ox > dx - 0.1 && oz > dz - 0.1 && (!low || (o.maxX - o.minX) * (o.maxZ - o.minZ) >= B.floor)) under = true; continue; }
      // (a low block may stand against others as low: a row of barriers, each on its own)
      if (o.minY < c.maxY + 0.08 && !(low && fixed(o) && o.maxY <= c.minY + B.low + 0.1 && o.minY >= c.minY - 0.12 && (ox < 0.06 || oz < 0.06))) return;
    }
    const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    // ... or the terrain's columns carry it between them, each smaller than it
    if (!under && G) under = wide = [[c.minX + 0.1, c.minZ + 0.1], [c.maxX - 0.1, c.minZ + 0.1], [c.minX + 0.1, c.maxZ - 0.1], [c.maxX - 0.1, c.maxZ - 0.1], [cx, cz]]
      .every(([x, z]) => solids.some((o) => o !== c && mass(o) && x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ && o.maxY <= c.minY + G.over && o.maxY >= c.minY - G.gap));
    if (!under) return;
    let free = 0;
    for (const [x, z] of [[c.minX - 0.7, cz], [c.maxX + 0.7, cz], [cx, c.minZ - 0.7], [cx, c.maxZ + 0.7]]) if (nav ? floorNear(nav, x, c.minY, z) !== null : physics.boxFree(x, c.minY + 0.1, z, 0.3, 1.6)) free++;
    if (free < (low ? B.lowSides : B.sides)) return;
    // nobody walks on its roof (a way up to somewhere, a vantage point players rely on); a low block one can
    // only hop onto and off again is no way to anywhere
    if (nav && floorNear(nav, cx, c.maxY, cz, 0.3) !== null && roofLinked(nav, c)) { if (!low || !B.lowRoof || roofLinked(nav, c, B.lowRoof)) return; wide = true; }
    // the dressing round it goes with it: the widest margin no other collider reaches into
    const clear = (m, y0, y1) => !solids.some((o) => o !== c && o.maxY > y0 && o.minY < y1 && o.maxX > c.minX - m && o.minX < c.maxX + m && o.maxZ > c.minZ - m && o.minZ < c.maxZ + m);
    const list = low ? B.lowMargin : B.margin;
    let margin = list[0];
    for (const m of list) { if (!clear(m, c.minY + 0.15, c.maxY + m)) break; margin = m; }
    // a roof that overhangs: at the top the cut reaches further out, as far as no other collider stands there
    let roof = margin;
    if (!low) for (const m of B.roof) { if (m > roof && clear(m, c.maxY - B.eaves, c.maxY + 1)) roof = m; else if (m > roof) break; }
    out.push({ id, c, cls, H, margin, roof, wide });
  });
  // within the cap: first what the narrow rules take, then huts, then houses, then what only the wider rules take
  const first = out.filter((b) => !b.wide).slice(0, B.maxPerMap), shells = findShells(solids, nav, physics, bounds, B.maxPerMap - first.length);
  const houses = findHouses(solids, physics, nav, bounds, B.house.max, { fixed, inside, floorNear, classOf: (s) => wallClass(s, 0), taken: new Set(out.map((b) => b.id)) });
  return first.concat(shells, houses, out.filter((b) => b.wide).slice(0, Math.max(0, B.maxPerMap - first.length - shells.length - Math.min(houses.length, B.house.capShare))));
}
// Hollow structures that collapse: the wall colliders one hut was built of (src/prefabs.js tags them `shell`),
// taken together as a block with nothing inside. Its id is its first wall's.
function findShells(solids, nav, physics, bounds, room) {
  const B = S.block, HO = B.hollow, groups = new Map(), out = [];
  solids.forEach((c, id) => { if (c.shell === undefined) return; let g = groups.get(c.shell); if (!g) groups.set(c.shell, g = { id, members: [] }); g.members.push(c); });
  for (const g of groups.values()) {
    const P = g.members;
    if (out.length >= room || !P.every(fixed)) continue;
    const c = { minX: Math.min(...P.map((q) => q.minX)), maxX: Math.max(...P.map((q) => q.maxX)), minY: Math.min(...P.map((q) => q.minY)), maxY: Math.max(...P.map((q) => q.maxY)),
      minZ: Math.min(...P.map((q) => q.minZ)), maxZ: Math.max(...P.map((q) => q.maxZ)), surface: P[0].surface, bulletPass: false };
    const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ, H = c.maxY - c.minY;
    if (Math.min(dx, dz) < HO.side[0] || Math.max(dx, dz) > HO.side[1] || H < B.height[0] || H > B.height[1]) continue;
    if (!inside(bounds, c.minX, c.minZ, 0) || !inside(bounds, c.maxX, c.maxZ, 0)) continue;
    const cls = wallClass(P[0], 0);
    if (!cls || !HO.classes.includes(cls)) continue;
    // nothing else stands in it, on it or against it
    const reach = (m, y0, y1) => solids.some((o) => !P.includes(o) && o.maxY > y0 && o.minY < y1 && o.maxX > c.minX - m && o.minX < c.maxX + m && o.maxZ > c.minZ - m && o.minZ < c.maxZ + m);
    if (reach(0.06, c.minY + 0.12, c.maxY + 0.08)) continue;
    const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    let free = 0;
    for (const [x, z] of [[c.minX - 0.7, cz], [c.maxX + 0.7, cz], [cx, c.minZ - 0.7], [cx, c.maxZ + 0.7]]) if (nav ? floorNear(nav, x, c.minY, z) !== null : physics.boxFree(x, c.minY + 0.1, z, 0.3, 1.6)) free++;
    if (free < HO.sides) continue;
    let margin = HO.margin[0];
    for (const m of HO.margin) { if (reach(m, c.minY + 0.15, c.maxY + m)) break; margin = m; }
    out.push({ id: g.id, c, cls, H, margin, roof: margin, members: P, hollow: true, t: Math.min(...P.map((q) => Math.min(q.maxX - q.minX, q.maxZ - q.minZ))) });
  }
  return out;
}
// A hut's stubs: each wall that stood on the ground in pieces HO.column long, as thick as the wall (a stub is
// always part of a wall that stood, so the doorway stays open and nothing is added); a wall that hung (the
// lintel) leaves none. At stage 1 the pieces within HO.breach m of piece b.opens[1] are gone.
function hollowCols(b, k, m, rnd, cols) {
  const B = S.block, HO = B.hollow, c = b.c, cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
  for (const q of b.members) {
    const alongX = q.maxX - q.minX >= q.maxZ - q.minZ, a0 = alongX ? q.minX : q.minZ, a1 = alongX ? q.maxX : q.maxZ;
    const sign = (alongX ? (q.minZ + q.maxZ) / 2 < cz : (q.minX + q.maxX) / 2 < cx) ? -1 : 1, ground = q.minY <= c.minY + 0.3;
    const n = ground ? Math.max(1, Math.round((a1 - a0) / HO.column)) : 1, open = k === 1 ? Math.floor(rnd() * n) : -1;
    for (let i = 0; i < n; i++) {
      const p0 = a0 + (a1 - a0) * i / n, p1 = a0 + (a1 - a0) * (i + 1) / n;
      const share = HO.stub[k][0] + rnd() * (HO.stub[k][1] - HO.stub[k][0]);
      let h = ground ? Math.min(B.stubMax[k], Math.round(share * b.H * 20) / 20) : 0;
      if (k === 1 && (rnd() < B.gapShare || i === open)) h = 0;
      const face = alongX ? { minX: p0, maxX: p1, minZ: q.minZ, maxZ: q.maxZ } : { minX: q.minX, maxX: q.maxX, minZ: p0, maxZ: p1 };
      const box = alongX ? { ...face, minZ: sign < 0 ? q.minZ - m : q.minZ, maxZ: sign < 0 ? q.maxZ : q.maxZ + m } : { ...face, minX: sign < 0 ? q.minX - m : q.minX, maxX: sign < 0 ? q.maxX : q.maxX + m };
      cols.push({ h, box, face, n: alongX ? [0, sign] : [sign, 0] });
    }
  }
  const at = k === 0 && b.opens ? cols[b.opens[1]] : null;
  if (!at) return;
  const mid = (f) => [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2], [ox, oz] = mid(at.face);
  for (const q of cols) { const [x, z] = mid(q.face); if (Math.hypot(x - ox, z - oz) <= HO.breach) q.h = 0; }
}
// is a node on the block's roof linked with one that is not on it (a route over it) and stands at least `rise`
// above the roof (-Infinity: any)?
function roofLinked(nav, c, rise = -Infinity) {
  const x0 = Math.max(0, Math.floor((c.minX - nav.minX) / nav.cell)), x1 = Math.min(nav.nx - 1, Math.floor((c.maxX - nav.minX) / nav.cell));
  const z0 = Math.max(0, Math.floor((c.minZ - nav.minZ) / nav.cell)), z1 = Math.min(nav.nz - 1, Math.floor((c.maxZ - nav.minZ) / nav.cell));
  const on = (id) => { const x = nav.x(id), z = nav.z(id); return x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && Math.abs(nav.nodeH[id] - c.maxY) < 0.1; };
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
    const k = iz * nav.nx + ix;
    for (let id = nav.cellLo[k]; id < nav.cellHi[k]; id++) {
      if (!on(id)) continue;
      for (let l = nav.linkLo[id]; l < nav.linkHi[id]; l++) { const m = nav.linkTo[l]; if (!on(m) && Math.abs(nav.nodeH[m] - c.maxY) <= 1.1 && nav.nodeH[m] - c.maxY >= rise) return true; }
    }
  }
  return false;
}

// What stands of block b at `stage` (1: roof and upper walls down, 2: rubble): the stub columns round its
// edge ({ box, h }: box the footprint out to the dressing margin, face the part on the block itself, h its
// height above the base, 0 when gone), the rubble fill's height, and the colliders. The same on every client.
// A hollow block (a hut: b.hollow) leaves only what stood: stubs as thick as its walls and only where a wall
// stood (not across its door), no fill (nothing is ever added where somebody inside could stand); at stage 1
// the column b.opens[1] and the next are gone too (where it was hit: the host's choice, carried in the record).
export function blockLayout(b, stage, epoch = 0) {
  if (b.house) return houseLayout(b, stage, epoch);
  const B = S.block, HO = b.hollow ? B.hollow : null, c = b.c, k = stage - 1, H = b.H, m = b.margin;
  const t = HO ? b.t : Math.min(B.shell, Math.min(c.maxX - c.minX, c.maxZ - c.minZ) * 0.3), stub = HO ? HO.stub : B.stub;
  const rnd = makeRnd(mixSeed(b.id, stage, epoch) * 7919 + 13);
  const cols = [];
  const strip = (axis, at, sign, a0, a1, ends) => { // a strip of columns along one side (ends: its end columns take the corners' dressing)
    const n = Math.max(1, Math.round((a1 - a0) / (HO ? HO.column : B.column)));
    // rubble has a way in on every side wide enough for the AI's grid: two columns side by side are gone
    const open = stage === 2 ? Math.floor(rnd() * n) : -1;
    for (let i = 0; i < n; i++) {
      const p0 = a0 + (a1 - a0) * i / n, p1 = a0 + (a1 - a0) * (i + 1) / n;
      const share = stub[k][0] + rnd() * (stub[k][1] - stub[k][0]);
      let h = Math.min(B.stubMax[k], Math.round(share * H * 20) / 20);
      if (stage === 2 && (rnd() < B.gapShare || i === open || i === (open + 1) % n)) h = 0;
      const inner = at - sign * t, outer = at + sign * m, lo = Math.min(inner, outer), hi = Math.max(inner, outer);
      const fLo = Math.min(inner, at), fHi = Math.max(inner, at);
      const end = (p, edge) => (!ends ? p : Math.abs(p - edge[0]) < 1e-6 ? p - m : Math.abs(p - edge[1]) < 1e-6 ? p + m : p);
      const q0 = end(p0, [a0, a1]), q1 = end(p1, [a0, a1]);
      const col = axis === 'x'
        ? { h, box: { minX: lo, maxX: hi, minZ: q0, maxZ: q1 }, face: { minX: fLo, maxX: fHi, minZ: p0, maxZ: p1 }, n: [sign, 0] }
        : { h, box: { minX: q0, maxX: q1, minZ: lo, maxZ: hi }, face: { minX: p0, maxX: p1, minZ: fLo, maxZ: fHi }, n: [0, sign] };
      cols.push(col);
    }
  };
  // the two x sides run the whole depth; the z sides fit between them
  if (!HO) {
    strip('x', c.minX, -1, c.minZ, c.maxZ, true); strip('x', c.maxX, 1, c.minZ, c.maxZ, true);
    strip('z', c.minZ, -1, c.minX + t, c.maxX - t, false); strip('z', c.maxZ, 1, c.minX + t, c.maxX - t, false);
  } else hollowCols(b, k, m, rnd, cols);
  const stand = cols.filter((q) => q.h > 0), lowest = stand.length ? Math.min(...stand.map((q) => q.h)) : 0;
  const fill = HO ? 0 : stage === 1 ? Math.max(0.3, lowest - B.fill[0]) : B.fill[1];
  const top = Math.max(fill, ...cols.map((q) => q.h));
  const inner = { minX: c.minX + t, maxX: c.maxX - t, minZ: c.minZ + t, maxZ: c.maxZ - t };
  const tag = { surface: c.surface, bulletPass: false, structOf: c };
  if (c.impactFinish) tag.impactFinish = c.impactFinish;
  const boxes = stand.filter((q) => q.h > 0.12).map((q) => ({ ...tag, ...q.face, minY: c.minY, maxY: c.minY + q.h }));
  if (fill > 0) boxes.push({ ...tag, ...inner, minY: c.minY, maxY: c.minY + fill });
  // a large heap is a mound: its middle stands a step higher than its rim
  let core = null;
  const M = B.mound, ix = inner.maxX - inner.minX, iz = inner.maxZ - inner.minZ;
  if (stage === 2 && !HO && Math.min(ix, iz) >= M.minSide) {
    const ex = Math.max(M.insetMin, ix * M.inset), ez = Math.max(M.insetMin, iz * M.inset);
    core = { minX: inner.minX + ex, maxX: inner.maxX - ex, minZ: inner.minZ + ez, maxZ: inner.maxZ - ez, rise: M.rise };
    boxes.push({ ...tag, minX: core.minX, maxX: core.maxX, minZ: core.minZ, maxZ: core.maxZ, minY: c.minY, maxY: c.minY + fill + M.rise });
  }
  return { cols, fill, top, inner, core, boxes };
}

// the damage that brings block b to stage k + 1 (a house takes more than a kiosk)
export const stageHp = (b, k) => S.block.hp[k] * (b.house ? S.block.house.hp : 1);

// ---------------------------------------------------------------- wire
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// a hole's seed carries `flat` (it stands on a floor: a straight threshold) in its top bit
export const holeRec = (wall, rect, seed, flat) => [STRUCT_KIND.hole, wall, rect[0], rect[1], rect[2], rect[3], (seed & 0x7fff) | (flat ? 0x8000 : 0)];
export const stageRec = (block, stage, seed) => [STRUCT_KIND.collapse, block, stage, 0, 0, 0, seed & 0xffff];
// a wound: (u, v) m on face `face` of wall or block `id`, level 1..3, src 0 rounds / 1 a blast
export const woundRec = (id, u, v, level, face, src, seed) => [STRUCT_KIND.wound, id, cm(u), cm(v), level, (face & 7) | (src ? 8 : 0), seed & 0xffff];
// records of a wire list (arrays of STRUCT_FIELDS integers), or null when any part is malformed
export function decodeRecs(a, max = STRUCT_MSG) {
  if (!Array.isArray(a) || a.length % STRUCT_FIELDS || a.length > max * STRUCT_FIELDS) return null;
  const out = [];
  for (let i = 0; i < a.length; i += STRUCT_FIELDS) {
    const r = a.slice(i, i + STRUCT_FIELDS);
    if (!isInt(r[1], 0, 65535) || !isInt(r[6], 0, 0xffff)) return null;
    if (r[0] === STRUCT_KIND.hole) { if (!isInt(r[2], 0, 100000) || !isInt(r[3], r[2] + 1, 100000) || !isInt(r[4], 0, 100000) || !isInt(r[5], r[4] + 1, 100000)) return null; }
    else if (r[0] === STRUCT_KIND.collapse) { if (!isInt(r[2], 1, 2) || r[3] || r[4] || r[5]) return null; }
    else if (r[0] === STRUCT_KIND.wound) { if (!isInt(r[2], 0, 100000) || !isInt(r[3], 0, 100000) || !isInt(r[4], 1, 3) || !isInt(r[5], 0, 15) || (r[5] & 7) > 3) return null; }
    else return null;
    out.push(r);
  }
  return out;
}
// a list of records as the `b` lists of as many messages as it takes (STRUCT_MSG records each)
export function recChunks(list) {
  const out = [], n = STRUCT_MSG * STRUCT_FIELDS;
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}
// a request to the host: one burst [x, y, z (cm), weapon code]
export const burstReq = (pos, weapon) => [cm(pos.x), cm(pos.y), cm(pos.z), Math.max(0, STRUCT_WEAPONS.indexOf(weapon))];
export function decodeBurst(a) {
  if (!Array.isArray(a) || a.length !== 4 || !a.slice(0, 3).every((v) => isInt(v, -10000000, 10000000)) || !isInt(a[3], 0, STRUCT_WEAPONS.length - 1)) return null;
  return { pos: { x: a[0] / 100, y: a[1] / 100, z: a[2] / 100 }, weapon: STRUCT_WEAPONS[a[3]] };
}
// quanta of sustained fire a weapon name stands for ('fire3' -> 3), 0 for an explosive
export const fireQuanta = (weapon) => { const q = typeof weapon === 'string' && weapon.startsWith('fire') ? +weapon.slice(4) : 0; return Number.isInteger(q) && q >= 1 && q <= S.fire.maxQuanta ? q : 0; };
// weighted damage that shoots a loophole through wall w (STRUCT.fire), Infinity when it is too thick or of no class that opens
export function fireHp(w) {
  const F = S.fire, hp = F.hp[w.cls];
  if (!hp || w.t > F.thin) return Infinity;
  return hp * Math.max(F.hpThick[0], Math.min(F.hpThick[1], w.t / 0.2));
}
export const lookOf = (cls) => S.look[cls] || S.look.concrete;
export const chunkColour = (cls) => (DAMAGE.look[cls] || DAMAGE.look.concrete).chunk;
