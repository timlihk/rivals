// Destruction state of a map's breakable objects (pure: no THREE / DOM; tests in test/destruct.test.mjs).
// Every object has a kind and an axis-aligned box. Damage accumulates per object and maps to a level
// (0 intact; glass 1 cracked / 2 shattered; glassware, crates and pallets 1 broken; tyres 1 flat; lamps 1 out).
// Levels only ever go up, so reports from several clients merge to the same result in any order
// (the higher level wins); a reported level also raises the object's damage to that level's threshold, so
// the next local hit continues from there. Ids are the registration order of the map build, identical on
// every client.
//   dmg -> level: levelFor(kind, dmg)          the network form: cleanDx(d, state)
import { DESTRUCT as D } from './config_world.js';

export const THRESHOLDS = {
  glass: [D.glass.crack, D.glass.shatter],
  vglass: [D.vglass.crack, D.vglass.shatter],
  crate: [D.crate.break],
  pallet: [D.pallet.break],
  tyre: [D.tyre.flat],
  lamp: [D.lamp.out],
  glassware: [D.glassware.break],
  bin: [D.bin.break],
  tyreStack: [D.tyreStack.break],
  pot: [D.pot.break],
  crockery: [D.crockery.break],
  can: [D.can.break],
  sign: [D.sign.break],
  cone: [D.cone.break],
  chair: [D.chair.break],
  smallTable: [D.smallTable.break],
  fruitCrate: [D.fruitCrate.break],
  marketGoods: [D.marketGoods.break],
  screen: [D.screen.break],
  lampFit: [D.lampFit.break],
  // heavy props (only a heavy blast breaks them: src/destruct_heavy.js) and a wrecked car (src/destruct_wreck.js)
  ...Object.fromEntries(Object.entries(D.heavy.props).map(([k, v]) => [k, [v.break]])),
  wreck: [D.wreck.burnt],
};
export const KINDS = Object.keys(THRESHOLDS);
export const maxLevelOf = (kind) => (THRESHOLDS[kind] ? THRESHOLDS[kind].length : 0);

export function levelFor(kind, dmg) {
  const t = THRESHOLDS[kind];
  if (!t || !(dmg > 0)) return 0;
  let l = 0;
  while (l < t.length && dmg >= t[l]) l++;
  return l;
}

export class DestructState {
  // defs: [{ kind, box: { minX, minY, minZ, maxX, maxY, maxZ } }]
  constructor(defs) {
    this.defs = defs;
    this.n = defs.length;
    this.dmg = new Float32Array(this.n);
    this.level = new Uint8Array(this.n);
  }
  reset() { this.dmg.fill(0); this.level.fill(0); }
  valid(i) { return Number.isInteger(i) && i >= 0 && i < this.n; }
  maxLevel(i) { return this.valid(i) ? maxLevelOf(this.defs[i].kind) : 0; }
  // add damage; returns the new level when it went up, else -1
  damage(i, amount) {
    if (!this.valid(i) || !(amount > 0) || this.level[i] >= this.maxLevel(i)) return -1;
    this.dmg[i] += amount;
    const l = levelFor(this.defs[i].kind, this.dmg[i]);
    if (l <= this.level[i]) return -1;
    this.level[i] = l;
    return l;
  }
  // a level reported by another client (or a snapshot); true when it raised this object's level
  raise(i, s) {
    if (!this.valid(i) || !Number.isInteger(s) || s <= this.level[i] || s > this.maxLevel(i)) return false;
    this.level[i] = s;
    const t = THRESHOLDS[this.defs[i].kind][s - 1];
    if (this.dmg[i] < t) this.dmg[i] = t;
    return true;
  }
  // every object above level 0 as a flat list [id, level, id, level, ...] (ascending ids)
  snapshot() {
    const out = [];
    for (let i = 0; i < this.n; i++) if (this.level[i]) out.push(i, this.level[i]);
    return out;
  }
  count(kind, level = 1) {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.defs[i].kind === kind && this.level[i] >= level) c++;
    return c;
  }
}

// --------------------------------------------------------------- network ('dx')
// { t: 'dx', r, i, s, p? }  one object reached level s (p: the hit point, for the crack decal)
// { t: 'dx', r, a: [i, s, ...] }  the full set (from the host to a player who joins mid-match)
// r: the round / match the change belongs to (a late message from an earlier round is dropped).
// net_validate.js checks the shape (integers, list length); cleanDx checks it against the map's objects:
// ids in range, levels the kind can reach, the point near the object. Returns a clean copy or null.
const NEAR = 0.6; // m, how far outside its object a reported hit point may be
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
function nearBox(b, p) {
  return p[0] >= b.minX - NEAR && p[0] <= b.maxX + NEAR && p[1] >= b.minY - NEAR && p[1] <= b.maxY + NEAR && p[2] >= b.minZ - NEAR && p[2] <= b.maxZ + NEAR;
}
export function cleanDx(d, state) {
  if (!d || d.t !== 'dx' || !state || !isInt(d.r, 0, 1e9)) return null;
  if (Array.isArray(d.a)) {
    if (d.a.length % 2 || d.a.length > state.n * 2) return null;
    const a = [];
    for (let k = 0; k < d.a.length; k += 2) {
      const i = d.a[k], s = d.a[k + 1];
      if (!state.valid(i) || !isInt(s, 1, state.maxLevel(i))) return null;
      a.push(i, s);
    }
    return { t: 'dx', r: d.r, a };
  }
  if (!state.valid(d.i) || !isInt(d.s, 1, state.maxLevel(d.i))) return null;
  const out = { t: 'dx', r: d.r, i: d.i, s: d.s };
  if (d.v !== undefined) {
    if (!Array.isArray(d.v) || d.v.length !== 3 || !d.v.every(n => Number.isFinite(n) && Math.abs(n) <= 1)) return null;
    out.v = d.v.slice();
  }
  if (d.p !== undefined) {
    const p = d.p;
    if (!Array.isArray(p) || p.length !== 3 || !p.every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
    if (!nearBox(state.defs[d.i].box, p)) return null;
    out.p = [p[0], p[1], p[2]];
  }
  return out;
}
// the message for one change (p rounded to centimetres)
export function dxMsg(r, i, s, p, dir) {
  const m = { t: 'dx', r, i, s };
  if (p) m.p = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100];
  if (dir) m.v = [dir.x, dir.y, dir.z].map(n => Math.round(Math.max(-1, Math.min(1, n)) * 100) / 100);
  return m;
}
