// Damage short of a hole (methods of Structures, src/struct.js): sustained fire and the wounds it and lighter
// explosives leave.
//   bullet(solid, p, dir, dmg)   one of this client's rounds on a wall or block: gathered per cell of the face
//                                and handed to the host in quanta (STRUCT.fire), like a burst
//   _fire / _blastWound          the host's side: the wound there grows (a record each level: every client draws
//                                the same crater, cracks and scabbed far face, src/struct_scars.js); a thin wall
//                                shot long enough opens a loophole, later the small hole
//   _takeWound(r)                a wound record from the host
//   snag(...)                    a rocket crossing an opened hut bursts in it (src/projectiles.js)
// A wound: { u, v (m in the wall's frame, or along a block's side), face, src (0 rounds, 1 a blast), level 0..3,
// seed } and, on the host only, fire (weighted damage of rounds), dmg (explosive power gathered), big, loop.
import { STRUCT as S } from './config_struct.js';
import { woundRec, fireHp, planHole, sides } from './struct_plan.js';
import { mixSeed } from './struct_math.js';

const cm = (v) => Math.round(v * 100) / 100;
const boxDist = (b, p) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minY - p.y, 0, p.y - b.maxY), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

// where a world point lies on wall or block t: { u, v, face } (see the wound record, src/config_struct.js)
export function woundSpot(t, pos) {
  const c = t.c, v = Math.max(0, Math.min(c.maxY - c.minY, pos.y - c.minY));
  if (t.L !== undefined) { // a wall: u along it, face 0 its low side, 1 its high side
    const mid = t.ax === 0 ? (c.minX + c.maxX) / 2 : (c.minZ + c.maxZ) / 2;
    return { u: Math.max(0, Math.min(t.L, (t.ax === 0 ? pos.z : pos.x) - t.lo)), v, face: (t.ax === 0 ? pos.x : pos.z) >= mid ? 1 : 0 };
  }
  const d = [pos.x - c.minX, c.maxX - pos.x, pos.z - c.minZ, c.maxZ - pos.z];
  let face = 0;
  for (let k = 1; k < 4; k++) if (d[k] < d[face]) face = k;
  const along = face < 2 ? [pos.z, c.minZ, c.maxZ] : [pos.x, c.minX, c.maxX];
  return { u: Math.max(0, Math.min(along[2] - along[1], along[0] - along[1])), v, face };
}
// the world point of a wound on face `face` (its own, or the far one of a wall) and that face's frame index
// (src/damage_marks.js FRAMES: 0 +x, 1 -x, 4 +z, 5 -z)
export function woundPoint(t, wd, face = wd.face) {
  const c = t.c, y = c.minY + wd.v;
  if (t.L !== undefined) return t.ax === 0 ? { f: face ? 0 : 1, x: face ? c.maxX : c.minX, y, z: t.lo + wd.u } : { f: face ? 4 : 5, x: t.lo + wd.u, y, z: face ? c.maxZ : c.minZ };
  return face < 2 ? { f: face ? 0 : 1, x: face ? c.maxX : c.minX, y, z: c.minZ + wd.u } : { f: face === 3 ? 4 : 5, x: c.minX + wd.u, y, z: face === 3 ? c.maxZ : c.minZ };
}

export const FireMethods = {
  // ------------------------------------------------------------------ the shooter's side
  bullet(solid, p, dir, dmg) {
    const t = this.bySolid.get(solid.structOf || solid);
    if (!t || !(dmg > 0) || (t.stage || 0) >= 1) return;
    const F = S.fire, id = t.id, k = (v) => Math.floor(v / F.cell);
    const key = `${id}:${k(p.x)}:${k(p.y)}:${k(p.z)}`;
    let cell = this.fireCells.get(key);
    if (!cell) {
      if (this.fireCells.size >= 48) this.fireCells.delete(this.fireCells.keys().next().value);
      this.fireCells.set(key, cell = { sum: 0, n: 0, x: 0, y: 0, z: 0 });
    }
    // (where its rounds land on average: the loophole opens where the fire was held)
    cell.n++; cell.x += (p.x - cell.x) / cell.n; cell.y += (p.y - cell.y) / cell.n; cell.z += (p.z - cell.z) / cell.n;
    cell.sum += dmg * (dmg >= F.heavyAt ? F.heavyMul : 1);
  },
  _flushFire(dt) {
    if (!this.fireCells.size || (this.fireIn -= dt) > 0) return;
    const F = S.fire, g = this.game;
    this.fireIn = F.every;
    for (const [key, cell] of this.fireCells) {
      const q = Math.min(F.maxQuanta, Math.floor(cell.sum / F.quantum));
      if (q < 1) continue;
      cell.sum -= q * F.quantum;
      const pos = { x: cell.x, y: cell.y, z: cell.z }, weapon = 'fire' + q;
      if (this._authority()) { if (this.pending.length < 8) this.pending.push({ pos, weapon }); }
      else if (g.net && g.net.open) g.net.send({ t: 'dx', r: this.dx.epoch, q: 1, b: this._req(pos, weapon) }, g.net.hostId);
      if (cell.sum < 1) this.fireCells.delete(key);
    }
  },

  // ------------------------------------------------------------------ the host's side
  // the wall or block whose face a round at pos struck
  _fireTarget(pos) {
    let best = null, bd = 0.14;
    for (const b of this.blocks) { if (b.stage >= 1) continue; const d = boxDist(b.c, pos); if (d < bd) { best = b; bd = d; } }
    for (const w of this.walls) { const d = boxDist(w.c, pos); if (d < bd) { best = w; bd = d; } }
    return best;
  },
  // the wound of t within `gather` of (u, v) (on that side of a block), or a new one
  // (live: not one an opening has taken; rounds beside a hole start a wound of their own)
  _woundNear(t, spot, gather, live = false) {
    const wall = t.L !== undefined;
    let wd = t.wounds.find((q) => (wall || q.face === spot.face) && !(live && q.shut) && Math.hypot(q.u - spot.u, q.v - spot.v) <= gather);
    if (!wd) { wd = { u: cm(spot.u), v: cm(spot.v), face: spot.face, src: 0, level: 0, fire: 0, dmg: 0, big: false, loop: false, seed: mixSeed(t.id, Math.round(spot.u * 100), Math.round(spot.v * 100), this.dx.epoch) }; t.wounds = t.wounds.concat([wd]); }
    return wd;
  },
  _woundCount() { let n = 0; for (const t of this.walls) n += t.wounds.filter((q) => q.level > 0).length; for (const t of this.blocks) n += t.wounds.filter((q) => q.level > 0).length; return n; },
  // the host raises a wound's level: the record goes to everyone
  _raise(t, wd, level, src) {
    if (wd.shut || level <= wd.level || (!wd.level && this._woundCount() >= S.wound.max)) return;
    wd.level = level; wd.src = wd.src || src;
    this.stats.wounds = (this.stats.wounds || 0) + 1;
    this._send(woundRec(t.id, wd.u, wd.v, wd.level, wd.face, wd.src, wd.seed));
    this._scarsDue();
    if (t.house) this._houseHoles(t);
  },
  // q quanta of sustained fire at pos
  _fire(pos, q) {
    const t = this._fireTarget(pos), F = S.fire;
    if (!t) return;
    const spot = woundSpot(t, pos), wd = this._woundNear(t, spot, S.wound.gather, true), wall = t.L !== undefined;
    wd.fire += q * F.quantum;
    if (!wall) { this._raise(t, wd, wd.fire >= F.blockLevels[1] ? 2 : wd.fire >= F.blockLevels[0] ? 1 : 0, 0); return; }
    const hp = fireHp(t), share = wd.fire / (Number.isFinite(hp) ? hp : F.hp.concrete * F.hpThick[1] * 2);
    this._raise(t, wd, share >= F.levels[1] ? 2 : share >= F.levels[0] ? 1 : 0, 0);
    if (!Number.isFinite(hp) || share < 1) return;
    if (!wd.loop && !wd.big) { wd.loop = true; this._open(t, wd, pos, S.hole.loop); }
    else if (share >= F.widen && !wd.big) { wd.big = true; this._open(t, wd, pos, false); }
  },
  // an explosive that did not open the wall leaves it wounded at once; rounds before it count for part of a blast
  _blastWound(t, wd, power) {
    if (power >= 0.3) this._raise(t, wd, Math.min(3, Math.max(S.wound.blast, wd.level)), 1);
  },
  _weakened(w, wd) {
    const hp = fireHp(w);
    if (wd.weak || !Number.isFinite(hp) || wd.fire < hp) return 0;
    wd.weak = true;
    return S.fire.weaken;
  },
  // queue an opening of `size` (planHole's `large`) at wound wd of wall w; pos: where the damage came from
  _open(w, wd, pos, size) {
    const g = this.game, c = w.c, loop = Array.isArray(size);
    const at = w.ax === 0 ? { x: pos.x, y: c.minY + wd.v, z: w.lo + wd.u } : { x: w.lo + wd.u, y: c.minY + wd.v, z: pos.z };
    const y = loop ? at.y : Math.max(c.minY + Math.min(S.wall.chest, w.H * 0.5), Math.min(c.maxY - 0.1, at.y));
    const floor = sides(w, Math.max(0.3, Math.min(w.L - 0.3, wd.u)), y, g.physics, g.nav || null, g.map && g.map.bounds);
    if (floor === null) { this._refuse('shut'); return; }
    this._queueHole(w, planHole(w, at, size, floor), floor, pos);
  },

  // ------------------------------------------------------------------ records
  _woundRecs() {
    const out = [];
    for (const t of [...this.walls, ...this.blocks]) for (const q of t.wounds) if (q.level > 0) out.push(...woundRec(t.id, q.u, q.v, q.level, q.face, q.src, q.seed));
    return out;
  },
  _takeWound(r, silent = false) {
    const t = this.wallById.get(r[1]) || this.blockById.get(r[1]);
    if (!t || (t.stage || 0) >= 1) return;
    const u = r[2] / 100, v = r[3] / 100, face = r[5] & 7, c = t.c;
    if (v > c.maxY - c.minY + 0.01 || (t.L !== undefined ? u > t.L + 0.01 || face > 1 : u > Math.max(c.maxX - c.minX, c.maxZ - c.minZ) + 0.01)) return;
    const old = t.wounds.find((q) => q.u === u && q.v === v && q.face === face);
    if (old) { if (r[4] <= old.level) return; old.level = r[4]; old.src = old.src || (r[5] & 8 ? 1 : 0); }
    else {
      if (this._woundCount() >= S.wound.max) return;
      t.wounds = t.wounds.concat([{ u, v, face, src: r[5] & 8 ? 1 : 0, level: r[4], seed: r[6], fire: 0, dmg: 0, big: false, loop: false }]);
    }
    this._scarsDue();
    if (t.house) this._houseHoles(t, silent);
  },

  // ------------------------------------------------------------------ an opened hut
  // Where along a rocket's step (from p along unit d, at most maxT) it meets what is left inside an opened hut:
  // the middle of its way through the hut's inside (it bursts among the fallen roof), or -1. Without this a
  // rocket flew in at the breach and out over the low stubs, and the hut stood.
  snag(px, py, pz, dx, dy, dz, maxT) {
    for (const b of this.blocks) {
      if (!b.hollow || b.stage !== 1) continue;
      const c = b.c, m = Math.min(b.t || 0.1, 0.3);
      let t0 = 0, t1 = Infinity;
      for (const [o, d, lo, hi] of [[px, dx, c.minX + m, c.maxX - m], [py, dy, c.minY + 0.05, c.maxY], [pz, dz, c.minZ + m, c.maxZ - m]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t1 = -1; break; } continue; }
        const a = (lo - o) / d, e = (hi - o) / d;
        t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
      }
      if (t1 <= t0) continue;
      // the point of its way nearest the hut's middle, kept inside it
      const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2, h = dx * dx + dz * dz;
      const tm = Math.max(t0, Math.min(t1, h > 1e-9 ? ((cx - px) * dx + (cz - pz) * dz) / h : t0));
      if (tm <= maxT) return tm;
    }
    return -1;
  },
};
