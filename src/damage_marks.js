// Damage marks on the static world (pure: no THREE / DOM; tests in test/damage_marks.test.mjs).
// A mark is a crater, a chipped patch or a scorch on one axis-aligned face of a collider that never moves or
// breaks (a wall, a floor, a ceiling). It changes nothing but the picture: colliders, nav and sightlines stay.
//   planBlast(physics, pos, weapon, o)   the marks a burst at pos leaves on the faces around it
//   ChipCounter                          sustained fire on one cell of a masonry face -> a growing chip mark
//   MarkStore                            the round's marks in one order every client agrees on, capped
//   encodeMarks / decodeMarks            the wire form ('dx' { m: [...] }, src/damage.js), checked on the way in
// A record: { x, y, z, f, r, c, k, seed, u0, u1, v0, v1, s }: the centre on the face, the face (0 +x, 1 -x,
// 2 +y, 3 -y, 4 +z, 5 -z), the radius, the damage class (DAMAGE.classes), the kind (MARK_KIND), a seed for the
// pattern, the drawn area around the centre in the face frame (u along, v up the face) and the stamp
// (deciseconds of server time) that orders marks: the oldest is evicted first, the same one everywhere.
// Records are rounded to their wire precision when made, so the shooter draws exactly what the others draw.
import { DAMAGE, MARK_FIELDS, MARK_KIND } from './config_damage.js';
import { impactFinish } from './impact_material.js';

const B = DAMAGE.blast;
export const CLASS_CODES = Object.values(DAMAGE.classes);
const CLASS_NAME = Object.fromEntries(Object.entries(DAMAGE.classes).map(([k, v]) => [v, k]));
export const className = (c) => CLASS_NAME[c] || null;

// face frames: n out of the face, u along it, v up it (u x v = n); on walls v is world up
export const FRAMES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
// the face an axis normal points out of, or -1 for a slanted one
export function faceOf(nx, ny, nz) {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  if (ax > 0.9) return nx > 0 ? 0 : 1;
  if (ay > 0.9) return ny > 0 ? 2 : 3;
  if (az > 0.9) return nz > 0 ? 4 : 5;
  return -1;
}
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;

// the face of box b as a rectangle in its own frame: [u0, u1, v0, v1]
export function faceRect(b, f) {
  const F = FRAMES[f], xs = [b.minX, b.maxX], ys = [b.minY, b.maxY], zs = [b.minZ, b.maxZ];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const u = dot(F.u, x, y, z), v = dot(F.v, x, y, z);
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return [u0, u1, v0, v1];
}

// May this collider carry marks? Not when it moves, breaks, is a vehicle, a stair ramp (drawn as steps, not
// as its box), glass or lets bullets through; skip(solid) adds the caller's own exclusions (breakable props).
export function markable(solid, skip = null) {
  if (!solid || solid.dynamic || solid.breakable || solid.vehicle || solid.stair || solid.bulletPass || solid.noDecal || solid.noMarks) return false;
  if (solid.material === 'glass' || solid.surface === 'glass' || solid.surface === 'water') return false;
  return !(skip && skip(solid));
}
// The damage class code of face f of a collider, or -1 when the face takes no marks.
export function damageClass(solid, f) {
  const fin = solid.damageFinish || impactFinish(solid.surface, solid, f === 2 || f === 3 ? 1 : 0);
  const name = (f === 2 ? DAMAGE.finish.floor : DAMAGE.finish.wall)[solid.damageFinish || fin];
  return name ? DAMAGE.classes[name] : -1;
}

export const blastPower = (weapon) => DAMAGE.power[weapon] ?? DAMAGE.power.other;
const cm = (v) => Math.round(v * 100) / 100;
const mm = (v) => Math.round(v * 1000) / 1000;
export function hashSeed(x, y, z, s) {
  let h = (Math.imul(Math.round(x * 100) | 0, 73856093) ^ Math.imul(Math.round(y * 100) | 0, 19349663) ^ Math.imul(Math.round(z * 100) | 0, 83492791) ^ Math.imul(s | 0, 2654435761)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h & 0xffff;
}

// A record centred at point p on face f of box b, radius r, drawn out to `ext` (clipped to the face).
// null when the face is too narrow to carry it.
export function markOn(b, f, p, r, c, k, ext, s) {
  const F = FRAMES[f], [fu0, fu1, fv0, fv1] = faceRect(b, f);
  if (fu1 - fu0 < B.minFace || fv1 - fv0 < B.minFace) return null;
  // the centre is kept on the face; the drawn area stops at the face's edges
  const pu = Math.min(fu1, Math.max(fu0, dot(F.u, p.x, p.y, p.z))), pv = Math.min(fv1, Math.max(fv0, dot(F.v, p.x, p.y, p.z)));
  const plane = f === 0 ? b.maxX : f === 1 ? b.minX : f === 2 ? b.maxY : f === 3 ? b.minY : f === 4 ? b.maxZ : b.minZ;
  const ax = f >> 1;
  const pt = [0, 0, 0];
  for (let i = 0; i < 3; i++) pt[i] = i === ax ? plane : F.u[i] * pu + F.v[i] * pv;
  // a wall mark's area hugs its soot: narrower, short below, tall above (DAMAGE.blast.wall); a floor's is square
  const W = f < 2 || f > 3 ? B.wall : null, sc = ext / B.extent;
  const eu = W ? sc * W.side : ext, ed = W ? sc * W.down : ext, ev = W ? sc * W.up : ext;
  const rec = {
    x: cm(pt[0]), y: cm(pt[1]), z: cm(pt[2]), f, r: mm(r), c, k, seed: hashSeed(pt[0], pt[1], pt[2], s),
    u0: cm(Math.max(-eu, fu0 - pu)), u1: cm(Math.min(eu, fu1 - pu)), v0: cm(Math.max(-ed, fv0 - pv)), v1: cm(Math.min(ev, fv1 - pv)), s,
  };
  return rec.u1 - rec.u0 >= B.minFace && rec.v1 - rec.v0 >= B.minFace ? rec : null;
}

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// The marks a burst of `weapon` at pos leaves: faces found by rays along the six axes (the perpendicular foot
// of each nearby wall, floor and ceiling the burst sees), nearest first, at most B.maxFaces. o: { stamp,
// skip(solid), normal ({x,y,z} of the surface the burst hit: its ray is tried first) }
export function planBlast(physics, pos, weapon, o = {}) {
  const power = blastPower(weapon), reach = B.sootReach * power, hit = {}, found = new Map();
  for (const [dx, dy, dz] of DIRS) {
    const ox = pos.x - dx * B.back, oy = pos.y - dy * B.back, oz = pos.z - dz * B.back;
    if (!physics.raycast(ox, oy, oz, dx, dy, dz, reach + B.back, hit) || !hit.solid) continue;
    const f = faceOf(hit.nx, hit.ny, hit.nz), d = Math.max(0, hit.t - B.back);
    if (f < 0 || !markable(hit.solid, o.skip)) continue;
    const key = hit.solid;
    const prev = found.get(key);
    if (prev && prev.some((e) => e.f === f && e.d <= d)) continue;
    const list = (prev || []).filter((e) => e.f !== f);
    list.push({ solid: hit.solid, f, d, p: { x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t } });
    found.set(key, list);
  }
  const cands = [...found.values()].flat().sort((a, b) => a.d - b.d).slice(0, B.maxFaces);
  const out = [];
  for (const e of cands) {
    const c = damageClass(e.solid, e.f);
    if (c < 0) continue;
    const rec = blastMark(e, c, power, o.stamp | 0);
    if (rec) out.push(rec);
  }
  return out;
}
function blastMark(e, c, power, s) {
  const full = (e.f === 2 ? B.groundRadius : B.radius) * power, craterReach = B.reach * power;
  if (e.d < craterReach) {
    const k = 1 - e.d / craterReach, r = full * (B.near + (1 - B.near) * k);
    if (r >= B.minRadius) return markOn(e.solid, e.f, e.p, r, c, MARK_KIND.blast, r * B.extent, s);
  }
  const k = Math.max(0, 1 - e.d / (B.sootReach * power)), r = Math.max(B.sootMin, B.sootRadius * power * k);
  return markOn(e.solid, e.f, e.p, r, c, MARK_KIND.soot, r * B.extent, s);
}

// Rounds on one cell of a masonry face: the shooter's client counts them and makes one chip mark per level.
export class ChipCounter {
  constructor() { this.cells = new Map(); }
  clear() { this.cells.clear(); }
  // a round of `dmg` hit face f of solid at p; returns a new or larger chip record, else null
  hit(solid, f, p, dmg, stamp) {
    const C = DAMAGE.chips, c = damageClass(solid, f);
    if (c < 0 || !C.classes.some((n) => DAMAGE.classes[n] === c)) return null;
    const F = FRAMES[f], u = dot(F.u, p.x, p.y, p.z), v = dot(F.v, p.x, p.y, p.z), w = dot(F.n, p.x, p.y, p.z);
    const key = `${f}|${Math.round(w * 50)}|${Math.floor(u / C.cell)}|${Math.floor(v / C.cell)}`;
    let cell = this.cells.get(key);
    if (!cell) {
      if (this.cells.size >= C.maxCells) this.cells.delete(this.cells.keys().next().value);
      cell = { n: 0, level: 0, p: { x: p.x, y: p.y, z: p.z } };
      this.cells.set(key, cell);
    }
    cell.n += Math.max(0, dmg) / C.roundDmg;
    let level = cell.level;
    while (level < C.levels.length && cell.n >= C.levels[level]) level++;
    if (level === cell.level) return null;
    cell.level = level;
    const r = C.radius[level - 1];
    return markOn(solid, f, cell.p, r, c, MARK_KIND.chip, r * B.extent * 0.6, stamp | 0);
  }
}

// ---------------------------------------------------------------- the store
// order: stamp, then position, face, kind, seed (a total order: any two clients sort the same set the same way)
export function cmpMark(a, b) {
  return a.s - b.s || a.x - b.x || a.y - b.y || a.z - b.z || a.f - b.f || a.k - b.k || a.seed - b.seed || a.r - b.r;
}
const samePlace = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.f === b.f && a.k === b.k;
// does crater `top` cover mark `m`? Same face, same plane, centre inside DAMAGE.marks.cover of its radius: the
// newer crater blew the older surface away (and bounds the overdraw where rockets keep landing on one spot)
const covers = (top, m) => top.k === MARK_KIND.blast && top.f === m.f && cmpMark(top, m) > 0
  && Math.abs(dot(FRAMES[m.f].n, top.x - m.x, top.y - m.y, top.z - m.z)) < 0.05
  && Math.hypot(top.x - m.x, top.y - m.y, top.z - m.z) < DAMAGE.marks.cover * top.r;

// is mark `m` crowded out? DAMAGE.marks.crowd newer craters on its face and plane within crowdR of it: the
// wall there is already wrecked, and it bounds how many drawn layers overlap a point (the overdraw) however
// rockets land. Defined on the set, not the arrival order, so every client keeps the same marks.
const near = (a, m) => a.f === m.f && Math.abs(dot(FRAMES[m.f].n, a.x - m.x, a.y - m.y, a.z - m.z)) < 0.05
  && Math.hypot(a.x - m.x, a.y - m.y, a.z - m.z) < DAMAGE.marks.crowdR;
const crowded = (list, m) => {
  let n = 0;
  for (const o of list) if (o !== m && o.k === MARK_KIND.blast && cmpMark(o, m) > 0 && near(o, m) && ++n >= DAMAGE.marks.crowd) return true;
  return false;
};

export class MarkStore {
  constructor(cap = DAMAGE.marks.cap) { this.cap = cap; this.list = []; this.version = 0; this.evicted = []; }
  clear() { this.list = []; this.version++; this.evicted = []; }
  // add one record; true when the set changed. A chip at the same place as an existing one replaces it only
  // when larger; an identical record (a repeat, the host's full set) changes nothing.
  add(rec) {
    let list = this.list;
    const at = list.findIndex((m) => samePlace(m, rec) && (rec.k === MARK_KIND.chip || m.s === rec.s));
    if (at >= 0) {
      const m = list[at];
      if (rec.k !== MARK_KIND.chip || rec.r <= m.r) return false;
      list = list.slice(0, at).concat(list.slice(at + 1));
    }
    if (list.some((m) => covers(m, rec))) return false; // already blown away by a newer crater
    const under = list.filter((m) => covers(rec, m));
    if (under.length) list = list.filter((m) => !under.includes(m));
    let i = list.length;
    while (i > 0 && cmpMark(list[i - 1], rec) > 0) i--;
    const all = list.slice(0, i).concat([rec], list.slice(i));
    if (crowded(all, rec)) return false;
    const thick = all.filter((m) => near(rec, m) && crowded(all, m));
    const next = thick.length ? all.filter((m) => !thick.includes(m)) : all;
    // over the cap: the oldest go (they fade out on screen); a record older than a full store is not kept
    const drop = Math.max(0, next.length - this.cap), gone = next.slice(0, drop);
    if (gone.includes(rec) && at < 0) return false;
    this.evicted = this.evicted.concat(under, thick, gone.filter((m) => m !== rec));
    this.list = next.slice(drop);
    this.version++;
    return true;
  }
  takeEvicted() { const e = this.evicted; this.evicted = []; return e; }
}

// ---------------------------------------------------------------- wire
const LIM = { pos: 100000, r: 3000, ext: 800, seed: 0xffff, stamp: 2147483647 };
const WIRE_KINDS = [MARK_KIND.blast, MARK_KIND.chip, MARK_KIND.soot]; // (the other kinds are derived on every client: src/struct_scars.js)
export function encodeMarks(recs) {
  const out = [];
  for (const m of recs) out.push(Math.round(m.x * 100), Math.round(m.y * 100), Math.round(m.z * 100), m.f, Math.round(m.r * 1000), m.c, m.k, m.seed,
    Math.round(m.u0 * 100), Math.round(m.u1 * 100), Math.round(m.v0 * 100), Math.round(m.v1 * 100), m.s);
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// the records of a wire list, or null when any of it is malformed (the whole message is dropped)
export function decodeMarks(a, max = DAMAGE.marks.cap) {
  if (!Array.isArray(a) || a.length % MARK_FIELDS || a.length > max * MARK_FIELDS) return null;
  const out = [];
  for (let i = 0; i < a.length; i += MARK_FIELDS) {
    const [x, y, z, f, r, c, k, seed, u0, u1, v0, v1, s] = a.slice(i, i + MARK_FIELDS);
    if (![x, y, z].every((v) => isInt(v, -LIM.pos, LIM.pos)) || !isInt(f, 0, 5) || !isInt(r, 1, LIM.r)) return null;
    if (!CLASS_CODES.includes(c) || !WIRE_KINDS.includes(k) || !isInt(seed, 0, LIM.seed) || !isInt(s, 0, LIM.stamp)) return null;
    if (!isInt(u0, -LIM.ext, 0) || !isInt(u1, 0, LIM.ext) || !isInt(v0, -LIM.ext, 0) || !isInt(v1, 0, LIM.ext)) return null;
    out.push({ x: x / 100, y: y / 100, z: z / 100, f, r: r / 1000, c, k, seed, u0: u0 / 100, u1: u1 / 100, v0: v0 / 100, v1: v1 / 100, s });
  }
  return out;
}
