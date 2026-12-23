// Building damage: what explosions and sustained fire do to the static world (walls, floors, ceilings), which
// stays solid (no collider, nav cell, route or sightline changes). Owned by src/destruct.js:
//   onMap() / reset()            a new map / a new round or match (every mark, chip count and chunk goes)
//   blast(pos, o)                a burst this client owns (src/blast.js via destruct.surface: every explosive,
//                                frags included): craters on the faces around it (src/damage_marks.js planBlast)
//   bullet(solid, p, dir, dmg)   one of this client's rounds hit a static collider: masonry chips grow
//   onNet(msg) / sendSet(to)     the 'dx' message's `m` list (records, src/damage_marks.js encodeMarks);
//                                the host hands a late joiner the whole set (w: 1, chunks placed at rest)
//   update(dt)                   batched sends, fading marks, flying chunks (src/fx.js update)
// Authority is the shooter's, as for every other destruction: the client that owns a burst (or a round)
// makes the records and sends them; everyone, the shooter included, applies the same rounded records, keeps
// them in one order (the stamp) and drops the oldest over DAMAGE.marks.cap. Pictures: src/damage_view.js
// (the marks, one draw) and src/damage_debris.js (chunks and dust, one draw).
import { DAMAGE, MARK_KIND } from './config_damage.js';
import { planBlast, ChipCounter, MarkStore, encodeMarks, decodeMarks, faceOf } from './damage_marks.js';
import { fitMark } from './damage_skin.js';
import { buildSkin } from './damage_skin_three.js';

const GLASSY = new Set(['glass', 'glassware', 'screen', 'vglass']); // destructible kinds a mark never covers

const STAMP_WRAP = 2147483647;

export class BuildingDamage {
  constructor(game, dx, view = null, debris = null) {
    this.game = game; this.dx = dx;
    this.store = new MarkStore();
    this.chips = new ChipCounter();
    this.out = []; this.flushIn = 0;
    this.view = view; this.debris = debris;
    this.skin = null;
    this.seen = 0; // store version the view last drew
  }
  onMap() {
    const w = this.game.world;
    const t0 = performance.now();
    const glass = (this.dx && this.dx.defs || []).filter((d) => GLASSY.has(d.kind) && d.box).map((d) => d.box);
    this.skin = buildSkin(w, glass); // where the world is drawn: marks lie on it, never on glass (src/damage_skin.js)
    this.skinMs = performance.now() - t0;
    if (this.view) this.view.onMap(this.skin);
    if (this.debris) this.debris.onMap();
    this.reset();
  }
  reset() {
    this.store.clear(); this.store.takeEvicted();
    this.chips.clear();
    this.out = []; this.flushIn = 0;
    if (this.view) this.view.reset();
    if (this.debris) this.debris.reset();
    this.seen = this.store.version;
  }

  _stamp() {
    const n = this.game.net;
    const t = n && typeof n.serverNow === 'function' ? n.serverNow() : (globalThis.performance ? performance.now() : Date.now());
    return Math.floor(t / 100) % STAMP_WRAP;
  }
  _skip(solid) { return !!(this.dx && this.dx.byCollider && this.dx.byCollider.has(solid)); }
  _fit(rec) { return this.skin ? fitMark(this.skin, rec) : rec; }

  // a burst this client owns (the caller checked ownership and that the round is live)
  blast(pos, o = {}) {
    const ph = this.game.physics;
    if (!ph || !pos) return;
    const weapon = o.frag ? 'grenade' : o.weapon;
    const recs = planBlast(ph, pos, weapon, { stamp: this._stamp(), skip: (s) => this._skip(s) }).map((r) => this._fit(r)).filter(Boolean);
    this._local(recs, pos);
  }
  // the marks a burst of `weapon` at pos would leave, without making them (tools, tests)
  plan(pos, weapon = 'bazooka') {
    const ph = this.game.physics;
    return ph ? planBlast(ph, pos, weapon, { stamp: 0, skip: (s) => this._skip(s) }).map((r) => this._fit(r)).filter(Boolean) : [];
  }
  // one of this client's rounds on a static collider (not a breakable object, not a car)
  bullet(solid, p, dir, dmg) {
    if (!solid || !p) return;
    const f = faceAt(solid, p, dir);
    if (f < 0) return;
    const rec = this.chips.hit(solid, f, p, dmg, this._stamp());
    const fitted = rec && this._fit(rec);
    if (fitted) this._local([fitted], null);
  }
  setWarmVisible(on) { if (this.view) this.view.setWarmVisible(on); if (this.debris) this.debris.setWarmVisible(on); }
  _local(recs, at) {
    if (!recs.length) return;
    this._take(recs, false, at);
    const g = this.game;
    if (g.mp && g.net && g.net.open) this.out = this.out.concat(recs);
  }
  // records in (local or from the wire): the new ones throw their chunks and dust unless silent
  _take(recs, silent, at = null) {
    const fresh = recs.filter((r) => this.store.add(r));
    if (!fresh.length) return;
    if (this.debris) for (const r of fresh) if (r.k !== MARK_KIND.soot) this.debris.fromMark(r, silent, at);
    if (this.view) this.view.dirty = true;
  }

  onNet(raw) {
    const recs = raw && decodeMarks(raw.m);
    if (recs) this._take(recs, !!raw.w);
  }
  sendSet(to) {
    const n = this.game.net;
    if (!n || !this.store.list.length) return;
    n.send({ t: 'dx', r: this.dx.epoch, m: encodeMarks(this.store.list), w: 1 }, to);
  }

  update(dt) {
    if (this.out.length) {
      this.flushIn -= dt;
      if (this.flushIn <= 0) {
        const g = this.game;
        if (g.net && g.net.open) g.net.send({ t: 'dx', r: this.dx.epoch, m: encodeMarks(this.out.slice(0, DAMAGE.marks.cap)) });
        this.out = [];
        this.flushIn = DAMAGE.marks.flush;
      }
    }
    if (this.view) this.view.update(dt, this.store);
    if (this.debris) this.debris.update(dt);
  }
}

// the face of axis-aligned box c that point p (where a round travelling along dir met it) lies on, or -1
export function faceAt(c, p, dir) {
  const e = 0.012;
  const cand = [];
  if (Math.abs(p.x - c.maxX) < e) cand.push(0);
  if (Math.abs(p.x - c.minX) < e) cand.push(1);
  if (Math.abs(p.y - c.maxY) < e) cand.push(2);
  if (Math.abs(p.y - c.minY) < e) cand.push(3);
  if (Math.abs(p.z - c.maxZ) < e) cand.push(4);
  if (Math.abs(p.z - c.minZ) < e) cand.push(5);
  if (!cand.length) return -1;
  if (cand.length === 1 || !dir) return cand[0];
  // an edge: the face the round came in against
  const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  return cand.reduce((b, f) => (N[f][0] * dir.x + N[f][1] * dir.y + N[f][2] * dir.z < N[b][0] * dir.x + N[b][1] * dir.y + N[b][2] * dir.z ? f : b));
}
export { faceOf };
