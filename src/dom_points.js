// Capture point placement for a map (pure: no DOM, no three.js, no network).
//
//   placePoints({ bounds, spawns: { A, B }, colliders, nodeAt, pathLen })
//     -> { ok: true, points: [{ name, x, y, z } x 3], fairness, mirrored }
//     -> { ok: false, reason, fairness }        the map is not offered in Hold mode
//
// A sits on blue's side, C on red's side, B in the middle between the two bases; on a map whose spawns mirror
// about a plane at x = mx, C is the mirror of A. Every point is on walkable ground, at least PLACE.clear m from
// any wall, at least PLACE.minSpawn m from every base spawn and at least PLACE.minPointSep m from the others.
// B's travel distance from the two bases is within PLACE.fairTol (15 %). Deterministic: the same map and the
// same callbacks always give the same three points.
//
// nodeAt(x, y, z, cells) -> { x, z, h } | null   the nav grid's nearest walkable node (src/nav.js)
// pathLen(from, to) -> metres | null             ground travel distance between two [x, y, z] points
import { PLACE } from './dom_config.js';

const OFFER = {
  noTeamSpawns: 'no-team-spawns',   // the map has no team spawns to place points between
  noNav: 'no-nav',                 // the caller gave no reachability function
  basesTooClose: 'bases-too-close',// the bases are closer than PLACE.minBaseSep: objectives would overlap
  noGround: 'no-clear-ground',     // no walkable spot with PLACE.clear m of open space inside the bounds
  noCentralPoint: 'no-centre-point', // nothing near the middle with fair travel from both bases
  noSidePoint: 'no-side-point',    // no fair spot on a team's own side
};
export { OFFER };

const dist2 = (ax, az, bx, bz) => {
  const dx = ax - bx, dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
};
const finite = (v) => Number.isFinite(v);
const notOffered = (reason, fairness = {}) => ({ ok: false, reason, fairness });

function normList(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const p of list) {
    const x = Array.isArray(p) ? p[0] : p && p.x, z = Array.isArray(p) ? p[2] : p && p.z;
    const y = Array.isArray(p) ? p[1] : p && p.y;
    if (finite(x) && finite(z)) out.push([+x, finite(y) ? +y : 0, +z]);
  }
  return out;
}

const centroid = (pts) => {
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[2]; }
  return [x / pts.length, 0, z / pts.length];
};

// --- ground travel ----------------------------------------------------------------------------------------
// Exact ground distance from one source to every nav node (Dijkstra over the nav grid's own links), so a map
// with a hundred candidates costs two graph searches instead of a hundred A* runs. The heap uses module
// scratch arrays, so repeated calls do not allocate.
const HK = [], HV = [];
let HN = 0, HKEY = 0;

function heapPush(k, v) {
  let i = HN++;
  HK[i] = k; HV[i] = v;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (HK[p] <= HK[i]) break;
    const tk = HK[p], tv = HV[p];
    HK[p] = HK[i]; HV[p] = HV[i]; HK[i] = tk; HV[i] = tv;
    i = p;
  }
}

function heapPop() {
  const topK = HK[0], topV = HV[0];
  HKEY = topK;
  if (--HN > 0) {
    HK[0] = HK[HN]; HV[0] = HV[HN];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1, r = l + 1;
      let m = i;
      if (l < HN && HK[l] < HK[m]) m = l;
      if (r < HN && HK[r] < HK[m]) m = r;
      if (m === i) break;
      const tk = HK[m], tv = HV[m];
      HK[m] = HK[i]; HV[m] = HV[i]; HK[i] = tk; HV[i] = tv;
      i = m;
    }
  }
  return topV;
}

// Distance from `from` to every node (Float64Array by node id, Infinity where unreachable). Float64 matters:
// with Float32 rounding a node could keep re-relaxing by a fraction of a millimetre and the heap grew without
// bound (found by running the placement over every map).
export function pathField(nav, from) {
  const count = (nav && nav.count) || 0;
  const out = new Float64Array(count).fill(Infinity);
  if (!count) return out;
  const s = nav.nodeAt(from[0], from[1], from[2], PLACE.snap);
  if (!s) return out;
  HN = 0;
  out[s.id] = 0;
  heapPush(0, s.id);
  while (HN > 0) {
    const id = heapPop(), d = HKEY;
    if (d > out[id]) continue; // stale entry (lazy deletion)
    for (let k = nav.linkLo[id], e = nav.linkHi[id]; k < e; k++) {
      const nd = d + nav.linkCost(id, k), m = nav.linkTo[k];
      if (nd < out[m]) { out[m] = nd; heapPush(nd, m); }
    }
  }
  return out;
}

// A pathLen callback for placePoints from a nav grid, memoised per source point (there are two sources).
export function navPathLen(nav) {
  const fields = new Map();
  return (a, b) => {
    const key = `${a[0].toFixed(2)},${a[1].toFixed(2)},${a[2].toFixed(2)}`;
    let f = fields.get(key);
    if (!f) { f = pathField(nav, a); fields.set(key, f); }
    const n = nav.nodeAt(b[0], b[1], b[2], PLACE.snap);
    if (!n || !Number.isFinite(f[n.id])) return null;
    return f[n.id];
  };
}

// --- walls ------------------------------------------------------------------------------------------------
// Colliders bucketed into PLACE.cell metre columns so the clearance test only looks at nearby boxes.
function wallIndex(bounds, colliders) {
  const cell = PLACE.cell;
  const minX = bounds.minX, minZ = bounds.minZ;
  const nx = Math.ceil((bounds.maxX - minX) / cell) + 1;
  const nz = Math.ceil((bounds.maxZ - minZ) / cell) + 1;
  const tiles = new Array(nx * nz);
  const box = [];
  for (const c of colliders || []) {
    if (!c || !finite(c.minX) || !finite(c.maxX) || !finite(c.minZ) || !finite(c.maxZ)) continue;
    if (!finite(c.minY) || !finite(c.maxY) || c.maxY <= c.minY) continue;
    const id = box.length;
    box.push(c);
    const ix0 = Math.max(0, Math.floor((c.minX - minX) / cell)), ix1 = Math.min(nx - 1, Math.floor((c.maxX - minX) / cell));
    const iz0 = Math.max(0, Math.floor((c.minZ - minZ) / cell)), iz1 = Math.min(nz - 1, Math.floor((c.maxZ - minZ) / cell));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const k = iz * nx + ix;
      (tiles[k] || (tiles[k] = [])).push(id);
    }
  }
  return { box, tiles, nx, nz, minX, minZ, cell };
}

// Is there a wall within `r` metres of (x, z) that reaches into the body band above height h?
function blocked(index, x, h, z, r) {
  const { box, tiles, nx, nz, minX, minZ, cell } = index;
  const y0 = h + PLACE.bodyLow, y1 = h + PLACE.bodyHigh;
  const ix0 = Math.max(0, Math.floor((x - r - minX) / cell)), ix1 = Math.min(nx - 1, Math.floor((x + r - minX) / cell));
  const iz0 = Math.max(0, Math.floor((z - r - minZ) / cell)), iz1 = Math.min(nz - 1, Math.floor((z + r - minZ) / cell));
  const r2 = r * r;
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const list = tiles[iz * nx + ix];
    if (!list) continue;
    for (let k = 0; k < list.length; k++) {
      const c = box[list[k]];
      if (c.maxY <= y0 || c.minY >= y1) continue;
      const dx = x < c.minX ? c.minX - x : x > c.maxX ? x - c.maxX : 0;
      const dz = z < c.minZ ? c.minZ - z : z > c.maxZ ? z - c.maxZ : 0;
      if (dx * dx + dz * dz < r2) return true;
    }
  }
  return false;
}

// --- candidates -------------------------------------------------------------------------------------------
// Every walkable sample with PLACE.clear m of open body-level ground around it and PLACE.minSpawn m from every
// base spawn, one per nav node (a sample snapping onto a node already taken is skipped).
function candidates(o, spawns) {
  const bounds = o.bounds, index = o.wallIndex, seen = new Set(), out = [];
  const step = PLACE.sample;
  const x0 = bounds.minX + PLACE.margin, x1 = bounds.maxX - PLACE.margin;
  const z0 = bounds.minZ + PLACE.margin, z1 = bounds.maxZ - PLACE.margin;
  for (let z = z0; z <= z1; z += step) {
    for (let x = x0; x <= x1; x += step) {
      const n = o.nodeAt(x, 0, z, PLACE.snap);
      if (!n || seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.x < bounds.minX + PLACE.margin || n.x > bounds.maxX - PLACE.margin) continue;
      if (n.z < bounds.minZ + PLACE.margin || n.z > bounds.maxZ - PLACE.margin) continue;
      let near = false;
      for (const s of spawns) {
        if (dist2(n.x, n.z, s[0], s[2]) < PLACE.minSpawn) { near = true; break; }
      }
      if (near) continue;
      if (blocked(index, n.x, n.h, n.z, PLACE.clear)) continue;
      out.push({ x: n.x, y: n.h, z: n.z });
    }
  }
  return out;
}

const byPoint = (a, b) => a.x - b.x || a.z - b.z;

// Keep the best `most` candidates in proxy order that pass a real ground-travel test. `checked` is kept for
// the "not offered" report: it says how close the map came, which is what a map author needs to know.
function search(list, proxy, accept, most, checks) {
  list.sort(proxy);
  const pass = [], checked = [];
  for (const c of list) {
    if (pass.length >= most || checked.length >= checks) break;
    checked.push(c);
    if (accept(c)) pass.push(c);
  }
  return { pass, checked };
}

const best = (list, score) => {
  let out = null;
  for (const c of list) if (!out || score(c) < score(out)) out = c;
  return out;
};

const fairnessOf = (db, dr) => {
  const hi = Math.max(db, dr);
  return hi > 0 ? Math.abs(db - dr) / hi : 1;
};
const travelNote = (c) => (c && c.db !== undefined
  ? { blue: +c.db.toFixed(1), red: +c.dr.toFixed(1), fair: +fairnessOf(c.db, c.dr).toFixed(3) }
  : null);

// The team spawns mirror about a plane at x = mx: every mirrored spawn has a partner this close.
export function mirrorAxis(A, B, tol = PLACE.mirrorTol) {
  if (!A.length || !B.length) return null;
  const mids = [];
  for (const a of A) {
    let best = null, bd = Infinity;
    for (const b of B) {
      const d = dist2(a[0], a[2], b[0], b[2]);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) mids.push((a[0] + best[0]) / 2);
  }
  mids.sort((p, q) => p - q);
  const x = mids[mids.length >> 1];
  const paired = (P, Q) => P.every((p) => Q.some((q) => dist2(x - p[0], p[2], q[0], q[2]) <= tol));
  return paired(A, B) && paired(B, A) ? { x } : null;
}

// --- public API -------------------------------------------------------------------------------------------
export function placePoints(o = {}) {
  const bounds = o.bounds;
  const spawns = o.spawns || {};
  const A = normList(spawns.A), B = normList(spawns.B);
  if (!bounds || !finite(bounds.minX) || !finite(bounds.maxX) || !A.length || !B.length) return notOffered(OFFER.noTeamSpawns);
  if (typeof o.nodeAt !== 'function' || typeof o.pathLen !== 'function') return notOffered(OFFER.noNav);
  const blue = centroid(A), red = centroid(B);
  const baseSep = dist2(blue[0], blue[2], red[0], red[2]);
  if (!(baseSep >= PLACE.minBaseSep)) return notOffered(OFFER.basesTooClose, { baseSep: +baseSep.toFixed(1) });
  const allSpawns = [...A, ...B];
  const ctx = { ...o, blue, red, baseSep, allSpawns, wallIndex: wallIndex(bounds, o.colliders) };
  const list = candidates(ctx, allSpawns);
  if (!list.length) return notOffered(OFFER.noGround, { baseSep: +baseSep.toFixed(1) });
  for (const c of list) {
    c.sb = dist2(c.x, c.z, blue[0], blue[2]); // straight-line proxies, refined by real paths below
    c.sr = dist2(c.x, c.z, red[0], red[2]);
  }
  const travel = (c) => {
    if (c.db !== undefined) return c;
    const db = ctx.pathLen(blue, [c.x, c.y, c.z]), dr = ctx.pathLen(red, [c.x, c.y, c.z]);
    c.db = db === null ? Infinity : db;
    c.dr = dr === null ? Infinity : dr;
    return c;
  };
  // B: near the middle of the two bases, fair travel both ways.
  const mid = [(blue[0] + red[0]) / 2, (blue[2] + red[2]) / 2];
  const reach = PLACE.centreFrac * baseSep;
  const central = list.filter((c) => dist2(c.x, c.z, mid[0], mid[1]) <= reach);
  if (!central.length) return notOffered(OFFER.noCentralPoint, { baseSep: +baseSep.toFixed(1) });
  const midScore = (c) => dist2(c.x, c.z, mid[0], mid[1]) + Math.abs(c.sb - c.sr);
  const bTest = search(central, (p, q) => midScore(p) - midScore(q) || byPoint(p, q), (c) => {
    travel(c);
    return c.db >= PLACE.bMinTravel && c.dr >= PLACE.bMinTravel && fairnessOf(c.db, c.dr) <= PLACE.fairTol;
  }, 6, PLACE.pathChecks);
  const bPass = bTest.pass;
  if (!bPass.length) {
    const near = best(bTest.checked, (c) => fairnessOf(c.db, c.dr) + (c.db < PLACE.bMinTravel || c.dr < PLACE.bMinTravel ? 1 : 0));
    const reachable = bTest.checked.filter((c) => Number.isFinite(c.db) && Number.isFinite(c.dr)).length;
    return notOffered(OFFER.noCentralPoint, {
      baseSep: +baseSep.toFixed(1), candidates: list.length, central: central.length,
      checked: bTest.checked.length, reachable, closest: travelNote(near),
    });
  }
  bPass.sort((p, q) => midScore(p) - midScore(q) || fairnessOf(p.db, p.dr) - fairnessOf(q.db, q.dr) || byPoint(p, q));
  const Bpt = bPass[0];
  // A and C: PLACE.sideFrac of the way out from their own base, on their own side by ground travel.
  const target = Math.min(baseSep * PLACE.sideFrac, baseSep / 2 - PLACE.minPointSep / 2);
  const side = (isBlue) => {
    const pool = list.filter((c) => c !== Bpt
      && dist2(c.x, c.z, Bpt.x, Bpt.z) >= PLACE.minPointSep
      && (isBlue ? c.sb < c.sr : c.sr < c.sb));
    const near = (c) => Math.abs((isBlue ? c.sb : c.sr) - target);
    const score = (c) => Math.abs((isBlue ? c.db : c.dr) - target)
      + PLACE.sideWeight * Math.abs((isBlue ? c.dr : c.db) - (baseSep - target));
    const test = search(pool, (p, q) => near(p) - near(q) || byPoint(p, q), (c) => {
      travel(c);
      const mine = isBlue ? c.db : c.dr, theirs = isBlue ? c.dr : c.db;
      return mine < theirs && Math.abs(mine - target) <= target * PLACE.sideBand
        && dist2(c.x, c.z, Bpt.x, Bpt.z) >= PLACE.minPointSep;
    }, 6, PLACE.pathChecks);
    if (!test.pass.length) {
      const closest = best(test.checked, (c) => Math.abs((isBlue ? c.db : c.dr) - target));
      return { pt: null, note: { side: isBlue ? 'A' : 'C', candidates: list.length, pool: pool.length, closest: travelNote(closest), target: +target.toFixed(1) } };
    }
    test.pass.sort((p, q) => score(p) - score(q) || byPoint(p, q));
    return { pt: test.pass[0], note: null };
  };
  const aSide = side(true);
  if (!aSide.pt) return notOffered(OFFER.noSidePoint, { baseSep: +baseSep.toFixed(1), ...aSide.note });
  const Apt = aSide.pt;
  const axis = mirrorAxis(A, B);
  let Cpt = null, mirrored = false;
  if (axis) {
    const mx = axis.x - Apt.x, mz = Apt.z;
    for (const c of list) {
      if (c === Bpt || dist2(c.x, c.z, Bpt.x, Bpt.z) < PLACE.minPointSep) continue;
      if (dist2(c.x, c.z, Apt.x, Apt.z) < PLACE.minPointSep) continue;
      if (dist2(c.x, c.z, mx, mz) > PLACE.mirrorSnap) continue;
      travel(c);
      if (!(c.dr < c.db)) continue;
      const d = dist2(c.x, c.z, mx, mz);
      if (!Cpt || d < Cpt.d) Cpt = { c, d };
    }
  }
  if (Cpt) Cpt = Cpt.c;
  // A mirrored point is used only when the ground travel is symmetric too (a map whose spawns mirror can
  // still have a one-sided building); otherwise C is chosen on its own.
  if (Cpt && fairnessOf(Apt.db, Cpt.dr) <= PLACE.fairTol) mirrored = true;
  else {
    const cSide = side(false);
    if (!cSide.pt) return notOffered(OFFER.noSidePoint, { baseSep: +baseSep.toFixed(1), ...cSide.note });
    Cpt = cSide.pt;
  }
  travel(Apt); travel(Cpt);
  const points = [
    { name: 'A', x: Apt.x, y: Apt.y, z: Apt.z },
    { name: 'B', x: Bpt.x, y: Bpt.y, z: Bpt.z },
    { name: 'C', x: Cpt.x, y: Cpt.y, z: Cpt.z },
  ];
  const fairness = {
    baseSep: +baseSep.toFixed(1),
    travel: {
      A: { blue: +Apt.db.toFixed(1), red: +Apt.dr.toFixed(1) },
      B: { blue: +Bpt.db.toFixed(1), red: +Bpt.dr.toFixed(1) },
      C: { blue: +Cpt.db.toFixed(1), red: +Cpt.dr.toFixed(1) },
    },
    balanceB: +fairnessOf(Bpt.db, Bpt.dr).toFixed(3),
    balanceAC: +fairnessOf(Apt.db, Cpt.dr).toFixed(3),
    sep: {
      AB: +dist2(points[0].x, points[0].z, points[1].x, points[1].z).toFixed(1),
      BC: +dist2(points[1].x, points[1].z, points[2].x, points[2].z).toFixed(1),
      CA: +dist2(points[2].x, points[2].z, points[0].x, points[0].z).toFixed(1),
    },
    candidates: list.length,
    mirrored,
    mirrorX: axis ? +axis.x.toFixed(1) : null,
  };
  return { ok: true, points, fairness };
}

// Everything a placed point must satisfy, re-checked from the map data: [] when the placement is valid.
// `points` is [{ name, x, y, z }]; returns [{ code, pt, value }] with the failing rule.
export function validatePoints(o = {}, points) {
  const spawns = o.spawns || {};
  const A = normList(spawns.A), B = normList(spawns.B);
  const all = [...A, ...B];
  const out = [];
  if (!Array.isArray(points) || points.length !== 3) return [{ code: 'point-count', value: points && points.length }];
  if (!A.length || !B.length) return [{ code: OFFER.noTeamSpawns }];
  const blue = centroid(A), red = centroid(B);
  const baseSep = dist2(blue[0], blue[2], red[0], red[2]);
  if (baseSep < PLACE.minBaseSep) out.push({ code: OFFER.basesTooClose, value: +baseSep.toFixed(1) });
  const index = o.bounds ? wallIndex(o.bounds, o.colliders) : null;
  for (let i = 0; i < 3; i++) {
    const p = points[i];
    if (!p || !finite(p.x) || !finite(p.z)) { out.push({ code: 'missing-point', pt: i }); continue; }
    if (typeof o.nodeAt === 'function') {
      const n = o.nodeAt(p.x, 0, p.z, PLACE.snap);
      if (!n || Math.abs(n.h - p.y) > PLACE.ySlop) out.push({ code: 'not-walkable', pt: i, value: n ? n.h : null });
    }
    if (index && blocked(index, p.x, p.y, p.z, PLACE.clear)) out.push({ code: 'no-clearance', pt: i });
    let near = Infinity;
    for (const s of all) near = Math.min(near, dist2(p.x, p.z, s[0], s[2]));
    if (near < PLACE.minSpawn) out.push({ code: 'near-spawn', pt: i, value: +near.toFixed(1) });
    if (o.pathLen) {
      const db = o.pathLen(blue, [p.x, p.y, p.z]), dr = o.pathLen(red, [p.x, p.y, p.z]);
      if (db === null || dr === null) out.push({ code: 'unreachable', pt: i });
      if (i === 1 && db !== null && dr !== null) {
        const f = fairnessOf(db, dr);
        if (f > PLACE.fairTol + 1e-9) out.push({ code: 'unfair-centre', pt: i, value: +f.toFixed(3) });
        if (db < PLACE.bMinTravel || dr < PLACE.bMinTravel) out.push({ code: 'centre-too-near-base', pt: i });
      }
    }
  }
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const p = points[i], q = points[j];
    if (!p || !q || !finite(p.x) || !finite(q.x)) continue;
    const d = dist2(p.x, p.z, q.x, q.z);
    if (d < PLACE.minPointSep - 1e-9) out.push({ code: 'points-too-close', pt: i, other: j, value: +d.toFixed(1) });
  }
  return out;
}
