// Structural destruction: walls that explosives breach and small solid buildings that collapse in two stages.
// Owned by src/destruct.js (game.destruct.struct):
//   onMap() / reset()      a new map / a new round or match (every wall and block whole again)
//   burst(pos, o)          a burst this client owns (src/blast.js via destruct.surface)
//   onNet(msg, from)       the `b` list of a 'dx' message; sendSet(to) the whole state for a late joiner
//   update(dt)             queued bursts, the cutting jobs (a few ms a frame), flying pieces
// Authority: the host (or the only player). Structure changes move colliders, so they must happen in one order
// everywhere: a client that owns a burst near a wall asks the host ({ q: 1, b: [x, y, z, weapon] }); the host
// gathers the damage, decides, applies and sends the record; every other client applies records from the host
// only. What follows a record on every client: the wall's or block's colliders are replaced (movement,
// bullets, cover, AI sight), the AI's nav grid is patched, glass and collider-less props in the removed part
// break, the drawn world is cut (src/struct_cut.js) and dressed (src/struct_view.js).
// Visual only: the flying pieces, loose debris and dust; rain cover, baked indirect light and the minimap keep
// the intact map.
import { STRUCT as S, STRUCT_KIND } from './config_struct.js';
import { findWalls, findBlocks, planHole, wallBoxes, blockLayout, sides, holeRec, stageRec, decodeRecs, burstReq, decodeBurst } from './struct_plan.js';
import { holeOutline, prismPlanes, boxPlanes, mixSeed } from './struct_math.js';
import { CutWorld, facingArea } from './struct_cut.js';

const SLICE_MS = 2.5;      // cutting work per frame
const PENDING_MAX = 12;
const boxDist = (b, p) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minY - p.y, 0, p.y - b.maxY), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
// the share of rect a that rect b covers
const covered = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2])) / ((a[1] - a[0]) * (a[3] - a[2]));
const SAME_HOLE = 0.6;     // a new opening this much inside an existing one adds nothing

export class Structures {
  constructor(game, dx, view = null) {
    this.game = game; this.dx = dx; this.view = view;
    this.cut = new CutWorld(game);
    this.walls = []; this.blocks = []; this.wallById = new Map(); this.blockById = new Map();
    this.pending = []; this.jobs = []; this.job = null;
    this.dirty = false; this.holes = 0; this.gone = [];
    this.stats = { findMs: 0, holes: 0, stages: 0, refused: 0, maxJobMs: 0, maxSliceMs: 0 };
  }

  onMap() {
    const g = this.game, t0 = performance.now(), solids = this.dx.solids || (g.physics && g.physics.solids) || [];
    this.cut.drop();
    if (this.view) this.view.reset();
    const bounds = g.map && g.map.bounds;
    this.walls = g.physics ? findWalls(solids, g.physics, g.nav || null, bounds) : [];
    this.blocks = g.physics ? findBlocks(solids, g.physics, g.nav || null, bounds) : [];
    this.wallById = new Map(this.walls.map((w) => [w.id, w]));
    this.blockById = new Map(this.blocks.map((b) => [b.id, b]));
    this.stats.findMs = performance.now() - t0;
    this._clear();
  }
  _clear() {
    for (const w of this.walls) { w.holes = []; w.wounds = []; w.boxes = null; w.depth = null; }
    for (const b of this.blocks) { b.stage = 0; b.hp = 0; b.boxes = null; b.gone = Infinity; }
    this.pending = []; this.jobs = []; this.job = null; this.holes = 0; this.dirty = false; this.gone = [];
  }
  // a new round: the collider list and the nav grid are put back by src/destruct.js reset
  reset() {
    if (this.dirty) this._touch();
    for (const d of this.gone) { this.dx._showProp(d, true); if (d.merged) this.dx._showPane(d, true); }
    this.cut.reset();
    if (this.view) this.view.reset();
    this._clear();
    this._masks();
  }
  setWarmVisible(on) { if (this.view) this.view.setWarmVisible(on); }
  // the host leaves a wall or block alone: why (the last one is kept for tools and tests)
  _refuse(why) { this.stats.refused++; this.stats.why = why; }
  _authority() { const g = this.game; return !g.mp || !g.net || !!g.net.host; }

  // ------------------------------------------------------------------ bursts
  burst(pos, o = {}) {
    const weapon = o.frag ? 'grenade' : (o.weapon || 'other'), g = this.game;
    if (!this._target(pos, weapon)) return;
    if (this._authority()) { if (this.pending.length < PENDING_MAX) this.pending.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, weapon }); }
    else if (g.net && g.net.open) g.net.send({ t: 'dx', r: this.dx.epoch, q: 1, b: burstReq(pos, weapon) }, g.net.hostId);
  }
  // the block or wall a burst of `weapon` at pos damages: { block } | { wall } | null
  _target(pos, weapon) {
    const heavy = S.heavy.includes(weapon);
    let best = null, bd = Infinity;
    for (const b of this.blocks) {
      if (b.stage >= 2) continue;
      const d = boxDist(b.c, pos);
      if (d <= S.block.reach && d < bd) { best = { block: b }; bd = d; }
    }
    if (best) return best;
    const reach = heavy ? S.reach.heavy : S.reach.light;
    for (const w of this.walls) {
      const d = boxDist(w.c, pos);
      if (d <= reach && d < bd) { best = { wall: w }; bd = d; }
    }
    return best;
  }
  // could a burst at height y, u metres along wall w, open it? (room and a way on both sides: tools, tests)
  openAt(w, u, y) { const g = this.game; return sides(w, u, y, g.physics, g.nav || null, g.map && g.map.bounds) !== null; }
  // the host's decision for one burst
  _strike(pos, weapon) {
    const t = this._target(pos, weapon), power = S.power[weapon] ?? S.power.other, heavy = S.heavy.includes(weapon);
    if (!t) return;
    if (t.block) {
      const b = t.block;
      b.hp += power;
      if (b.stage < 2 && b.hp >= S.block.hp[b.stage] - 1e-6) this._queueStage(b, b.stage + 1, pos);
      return;
    }
    const w = t.wall, c = w.c;
    if (this.holes >= S.maxHoles || w.holes.length >= S.maxPerWall) { this._refuse('cap'); return; }
    const pu = Math.max(0, Math.min(w.L, (w.ax === 0 ? pos.z : pos.x) - w.lo)), pv = Math.max(0, Math.min(w.H, pos.y - c.minY));
    let wound = w.wounds.find((q) => Math.hypot(q.u - pu, q.v - pv) <= S.gather);
    if (!wound) { wound = { u: pu, v: pv, dmg: 0, big: false }; w.wounds.push(wound); }
    wound.dmg += power;
    if (wound.dmg < 1 - 1e-6) return;
    wound.dmg -= 1;
    const large = heavy || wound.big;
    wound.big = true;
    // room on both sides is judged at chest height (a grenade on the floor lies beside skirtings and kerbs)
    const g = this.game, y = Math.max(c.minY + Math.min(S.wall.chest, w.H * 0.5), Math.min(c.maxY - 0.1, pos.y));
    // the opening goes where there is room on both sides: at the burst, or up to S.wall.shift along the wall from it
    let floor = null, at = pos;
    for (const du of S.wall.shift) {
      floor = sides(w, Math.max(0.3, Math.min(w.L - 0.3, pu + du)), y, g.physics, g.nav || null, g.map && g.map.bounds);
      if (floor === null) continue;
      at = w.ax === 0 ? { x: pos.x, y: pos.y, z: pos.z + du } : { x: pos.x + du, y: pos.y, z: pos.z };
      break;
    }
    if (floor === null) { this._refuse('shut'); return; }
    const rect = planHole(w, at, large, floor);
    if (!rect || w.holes.some((h) => covered(rect, h.rect) >= SAME_HOLE)) return;
    const flat = floor !== undefined && Math.abs(rect[2] / 100 - Math.max(0, floor - c.minY)) < 0.02 && rect[2] > 0;
    const hole = { rect, seed: mixSeed(w.id, rect[0], rect[2], this.dx.epoch) & 0x7fff, flat };
    this.jobs.push({ kind: 'hole', w, hole, from: pos, decide: true });
  }
  _queueStage(b, stage, from) { this.jobs.push({ kind: 'stage', b, stage, from, decide: true }); }

  // ------------------------------------------------------------------ records
  _recs() {
    const out = [];
    for (const w of this.walls) for (const h of w.holes) out.push(...holeRec(w.id, h.rect, h.seed, h.flat));
    for (const b of this.blocks) if (b.stage) out.push(...stageRec(b.id, b.stage, 0));
    return out;
  }
  onNet(raw, f) {
    const g = this.game;
    if (!raw || !Array.isArray(raw.b)) return;
    if (raw.q) { // a client's burst: the host decides
      if (!g.mp || !g.net || !g.net.host) return;
      const q = decodeBurst(raw.b);
      if (q && this.pending.length < PENDING_MAX && this._target(q.pos, q.weapon)) this.pending.push(q);
      return;
    }
    if (g.net && f !== g.net.hostId) return;
    const recs = decodeRecs(raw.b);
    if (recs) for (const r of recs) this._take(r, !!raw.w);
  }
  sendSet(to) {
    const n = this.game.net, b = this._recs();
    if (n && b.length) n.send({ t: 'dx', r: this.dx.epoch, b, w: 1 }, to);
  }
  _send(rec) { const g = this.game; if (g.mp && g.net && g.net.open) g.net.send({ t: 'dx', r: this.dx.epoch, b: rec }); }
  // a record from the host: the colliders change at once, the picture follows when its cut is ready
  _take(r, silent) {
    if (r[0] === STRUCT_KIND.hole) {
      const w = this.wallById.get(r[1]), rect = r.slice(2, 6);
      if (!w || rect[1] > Math.round(w.L * 100) + 1 || rect[3] > Math.round(w.H * 100) + 1) return;
      if (w.holes.some((h) => h.rect.every((v, k) => v === rect[k])) || w.holes.length >= S.maxPerWall || this.holes >= S.maxHoles) return;
      const hole = { rect, seed: r[6] & 0x7fff, flat: !!(r[6] & 0x8000) };
      this._commitHole(w, hole, silent);
      this.jobs.push({ kind: 'hole', w, hole, from: null, decide: false, silent, done: true });
    } else {
      const b = this.blockById.get(r[1]);
      if (!b || r[2] <= b.stage) return;
      this._commitStage(b, r[2], silent);
      this.jobs.push({ kind: 'stage', b, stage: r[2], from: null, decide: false, silent, done: true });
    }
  }

  // ------------------------------------------------------------------ what a change does to the game
  _swap(old, boxes, area) {
    const g = this.game, s = g.physics.solids;
    let at = s.length;
    for (const c of old) { const k = s.indexOf(c); if (k >= 0) { s.splice(k, 1); at = Math.min(at, k); } g.fx?.holes?.off(c); }
    s.splice(Math.min(at, s.length), 0, ...boxes);
    this.dirty = true;
    this._touch();
    if (this.dx.nav) this.dx.nav.patch(area, S.navMargin);
  }
  // caches keyed on the collider list's length: the swept-ray grid, the loose-object contacts, each bot's near set
  _touch() {
    const g = this.game;
    if (g.physics) g.physics._g = null;
    g.fx?.contacts?.invalidate?.();
    for (const c of (g.roster && g.roster.list) || []) if (c.ent && c.ent.moveView) c.ent.moveView.count = -1;
  }
  _commitHole(w, hole, silent = false) {
    w.holes = w.holes.concat([hole]);
    this.holes++; this.stats.holes++;
    const boxes = wallBoxes(w, w.holes.map((h) => h.rect));
    this._swap(w.boxes || [w.c], boxes, w.c);
    w.boxes = boxes;
    this._breakIn(this._holeBox(w, hole), silent);
  }
  _commitStage(b, stage, silent = false) {
    const lay = blockLayout(b, stage, 0);
    this._swap(b.boxes || [b.c], lay.boxes, b.c);
    b.boxes = lay.boxes; b.stage = stage; b.hp = Math.max(b.hp, S.block.hp[stage - 1]);
    this.stats.stages++;
    const c = b.c, m = b.margin;
    // stage 1 leaves what hangs on the standing stubs; stage 2 takes everything above the heap
    b.gone = c.minY + (stage === 1 ? lay.cols.reduce((h, q) => Math.max(h, q.h), 0) : lay.fill);
    this._breakIn({ minX: c.minX - m, maxX: c.maxX + m, minZ: c.minZ - m, maxZ: c.maxZ + m, minY: b.gone, maxY: c.maxY + m }, silent);
  }
  // What hangs on the removed part goes with it, on every client: glass and collider-less props whose middle
  // lies in the volume break; fittings that never break (shutters, door leaves) are taken out of the picture
  // until the round ends; the card of an already shattered window goes too.
  _breakIn(box, silent) {
    const dx = this.dx;
    if (!dx.defs || !dx.state) return;
    const inBox = (x, y, z) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && z >= box.minZ && z <= box.maxZ;
    dx.defs.forEach((d, i) => {
      if (!d.box || d.heavy || d.car || (d.collider && d.kind !== 'glass')) return;
      const q = d.box;
      if (!inBox((q.minX + q.maxX) / 2, (q.minY + q.maxY) / 2, (q.minZ + q.maxZ) / 2)) return;
      const max = dx.state.maxLevel(i);
      if (dx.state.level[i] < max) dx._raise(i, max, null, null, silent || !this.view);
      else if (!max && !d.collider && this.view && !this.gone.includes(d)) { dx._showProp(d, false); if (d.merged) dx._showPane(d, false); this.gone.push(d); }
    });
    const panes = dx.fx && dx.fx.panes;
    if (!panes || !panes.count) return;
    const m = panes.instanceMatrix.array;
    for (let i = 0; i < panes.count; i++) if (inBox(m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14])) { m.fill(0, i * 16, i * 16 + 16); panes.instanceMatrix.needsUpdate = true; }
  }
  _holeBox(w, hole) {
    const c = w.c, r = hole.rect, j = S.jag[1];
    const b = { minY: c.minY + r[2] / 100 - j, maxY: c.minY + r[3] / 100 + j };
    if (w.ax === 0) { b.minX = c.minX - S.slab; b.maxX = c.maxX + S.slab; b.minZ = w.lo + r[0] / 100 - j; b.maxZ = w.lo + r[1] / 100 + j; }
    else { b.minZ = c.minZ - S.slab; b.maxZ = c.maxZ + S.slab; b.minX = w.lo + r[0] / 100 - j; b.maxX = w.lo + r[1] / 100 + j; }
    return b;
  }

  // ------------------------------------------------------------------ the drawn world
  _outline(w, h) { return h.outline || (h.outline = holeOutline(h.rect.map((v) => v / 100), w.L, w.H, h.seed, S.jag, h.flat)); }
  _wallPrisms(w, holes, fresh) {
    const c = w.c, w0 = (w.ax === 0 ? c.minX : c.minZ) - S.slab, w1 = (w.ax === 0 ? c.maxX : c.maxZ) + S.slab;
    return holes.map((h) => {
      const o = this._outline(w, h), us = o.map((p) => p[0]), vs = o.map((p) => p[1]);
      const box = { minY: c.minY + Math.min(...vs), maxY: c.minY + Math.max(...vs) };
      if (w.ax === 0) { box.minX = w0; box.maxX = w1; box.minZ = w.lo + Math.min(...us); box.maxZ = w.lo + Math.max(...us); }
      else { box.minZ = w0; box.maxZ = w1; box.minX = w.lo + Math.min(...us); box.maxX = w.lo + Math.max(...us); }
      return { planes: prismPlanes(o, w.ax, [w.lo, c.minY], w0, w1), box, fresh: h === fresh };
    });
  }
  // what a wall's cut may touch: drawn surfaces in its slab, however far they run along it
  _wallRegion(w) {
    const c = w.c, far = 1e5, b = { minX: -far, maxX: far, minY: -far, maxY: far, minZ: -far, maxZ: far };
    if (w.ax === 0) { b.minX = c.minX - S.slab; b.maxX = c.maxX + S.slab; } else { b.minZ = c.minZ - S.slab; b.maxZ = c.maxZ + S.slab; }
    return b;
  }
  _blockPrisms(b, lay) {
    const c = b.c, m = b.margin, y0 = c.minY, top = c.maxY + m + 0.5, out = [];
    const add = (f, lo, hi) => { if (hi - lo > 1e-3) { const box = { ...f, minY: lo, maxY: hi }; out.push({ planes: boxPlanes(box), box, fresh: true }); } };
    add({ minX: c.minX - m, maxX: c.maxX + m, minZ: c.minZ - m, maxZ: c.maxZ + m }, y0 + lay.top, top);
    for (const col of lay.cols) add(col.box, y0 + Math.max(col.h, 0.02), y0 + lay.top);
    add(lay.inner, y0 + 0.02, y0 + lay.top);
    return out;
  }
  _blockRegion(b) { const c = b.c, m = b.margin; return { minX: c.minX - m, maxX: c.maxX + m, minY: c.minY - 0.03, maxY: c.maxY + m + 0.5, minZ: c.minZ - m, maxZ: c.maxZ + m }; }

  *_holeJob(j) {
    const { w, hole } = j, holes = j.done ? w.holes : w.holes.concat([hole]);
    const area = (hole.rect[1] - hole.rect[0]) * (hole.rect[3] - hole.rect[2]) / 1e4, ax = w.ax;
    const drawn = (out) => out.removed.reduce((s, r) => s + facingArea(r.polys, ax), 0);
    const accept = j.decide ? (out) => drawn(out) >= S.cover * 2 * area : null;
    const out = yield* this.cut.cut('w' + w.id, this._wallRegion(w), this._wallPrisms(w, holes, hole), accept);
    if (out.rejected) { this._refuse(`wall ${w.id}: drawn ${drawn(out).toFixed(2)} of ${(2 * area).toFixed(2)} m2`); return; }
    if (!j.done) { this._commitHole(w, hole); this._send(holeRec(w.id, hole.rect, hole.seed, hole.flat)); }
    if (!this.view) return;
    // where the wall's faces are drawn: the lining spans them
    const c = w.c;
    let d0 = w.ax === 0 ? c.minX : c.minZ, d1 = w.ax === 0 ? c.maxX : c.maxZ;
    for (const r of out.removed) for (const p of r.polys) for (const v of p) { const q = v[ax]; if (q < d0) d0 = q; if (q > d1) d1 = q; }
    w.depth = w.depth ? [Math.min(w.depth[0], d0), Math.max(w.depth[1], d1)] : [d0, d1];
    this.view.holeRims('w' + w.id, w, w.holes.map((h) => ({ outline: this._outline(w, h), flat: h.flat, seed: h.seed, v0: h.rect[2] / 100 })), w.depth);
    this._masks();
    for (const d of this.game.fx?.decals || []) if (d.visible && this.removedAt(d.position.x, d.position.y, d.position.z)) d.visible = false; // no scorch mark hangs in the hole
    if (j.silent) return;
    const r = hole.rect, u = (r[0] + r[1]) / 200, v = (r[2] + r[3]) / 200, mid = (d0 + d1) / 2;
    const at = w.ax === 0 ? { x: mid, y: c.minY + v, z: w.lo + u } : { x: w.lo + u, y: c.minY + v, z: mid };
    const from = j.from || at, side = (w.ax === 0 ? from.x - mid : from.z - mid) >= 0 ? -1 : 1;
    const n = w.ax === 0 ? { x: side, y: 0, z: 0 } : { x: 0, y: 0, z: side };
    const floor = c.minY + r[2] / 100;
    this.view.throwPieces(out.removed, j.from || { x: at.x - n.x, y: at.y, z: at.z - n.z }, this.view._tier(S.fragments), floor, hole.seed);
    this.view.burst(at, n, w.cls, Math.sqrt(area / 2), hole.seed, floor);
    this._sound(S.sound.hole, at);
  }
  *_stageJob(j) {
    const { b, stage } = j, lay = blockLayout(b, stage, 0), c = b.c, key = 'b' + b.id;
    const walls = 2 * ((c.maxX - c.minX) + (c.maxZ - c.minZ)) * (b.H - lay.top);
    const drawn = (out) => out.removed.reduce((s, r) => s + facingArea(r.polys, 0) + facingArea(r.polys, 2), 0);
    const accept = j.decide ? (out) => drawn(out) >= S.cover * Math.max(1, walls) : null;
    const out = yield* this.cut.cut(key, this._blockRegion(b), this._blockPrisms(b, lay), accept);
    if (out.rejected) { this._refuse(`block ${b.id}: drawn ${drawn(out).toFixed(2)} of ${walls.toFixed(2)} m2`); b.hp = Math.min(b.hp, S.block.hp[stage - 1] - 0.01); return; }
    if (!j.done) { this._commitStage(b, stage); this._send(stageRec(b.id, stage, 0)); }
    if (!this.view) return;
    this.view.blockRuin(key, b, lay, mixSeed(b.id, stage));
    this._masks();
    if (j.silent) return;
    const at = { x: (c.minX + c.maxX) / 2, y: c.minY + Math.min(b.H, lay.top + 0.8), z: (c.minZ + c.maxZ) / 2 };
    // only what came down at this stage flies (the part above the previous stage's stubs went before)
    const prevTop = stage > 1 ? c.minY + blockLayout(b, stage - 1, 0).top : Infinity;
    const fresh = out.removed.map((r) => ({ mesh: r.mesh, polys: r.polys.filter((p) => p.reduce((s, v) => s + v[1], 0) / p.length < prevTop) }));
    this.view.throwPieces(fresh, stage === 1 ? j.from : null, this.view._tier(S.chunks), c.minY, mixSeed(b.id, stage, 7));
    const size = Math.sqrt((c.maxX - c.minX) * (c.maxZ - c.minZ)) / 2;
    this.view.burst(at, null, b.cls, Math.min(2.6, 1.2 + size * 0.45), mixSeed(b.id, stage, 3), c.minY);
    this.view.burst({ x: at.x, y: c.minY + 0.5, z: at.z }, null, b.cls, Math.min(2.2, 1 + size * 0.3), mixSeed(b.id, stage, 5), c.minY);
    this._sound(S.sound.collapse, at);
    const p = this.game.player, d = p && p.body ? Math.hypot(p.body.x - at.x, p.body.z - at.z) : 99;
    if (p && d < 18) p.shake = Math.min(0.9, (p.shake || 0) + 0.35 * (1 - d / 18));
  }
  _sound(kind, at) { const a = this.game.audio; if (a && typeof a.destruct === 'function') a.destruct(kind, 1, at, this.game); }

  // building damage marks are not drawn inside a hole or on a fallen wall (src/damage_view.js cutout)
  _masks() {
    const view = this.dx.marks && this.dx.marks.view;
    if (!view) return;
    view.cutout = (x, y, z) => this.removedAt(x, y, z);
    view.masks = new Map(); view.slots = []; view.dirty = true;
  }
  // is world point (x, y, z) in a removed part of a wall or block?
  removedAt(x, y, z) {
    for (const w of this.walls) {
      if (!w.holes.length) continue;
      const c = w.c, d = w.ax === 0 ? x : z;
      if (d < (w.ax === 0 ? c.minX : c.minZ) - S.slab || d > (w.ax === 0 ? c.maxX : c.maxZ) + S.slab) continue;
      const u = (w.ax === 0 ? z : x) - w.lo, v = y - c.minY;
      for (const h of w.holes) {
        const o = this._outline(w, h);
        let inside = true;
        for (let i = 0; i < o.length && inside; i++) { const a = o[i], b = o[(i + 1) % o.length]; if ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]) < 0) inside = false; }
        if (inside) return true;
      }
    }
    for (const b of this.blocks) {
      if (!b.stage) continue;
      const c = b.c, m = b.margin;
      if (x > c.minX - m && x < c.maxX + m && z > c.minZ - m && z < c.maxZ + m && y > b.gone && y < c.maxY + m) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ per frame
  update(dt, budget = SLICE_MS) {
    if (this.view) this.view.update(dt);
    if (!this.job && !this.jobs.length && this.pending.length) { const q = this.pending.shift(); this._strike(q.pos, q.weapon); }
    const t0 = performance.now();
    let guard = 0;
    while ((this.job || this.jobs.length) && guard++ < 1e7) {
      if (!this.job) { const j = this.jobs.shift(); this.job = { gen: j.kind === 'hole' ? this._holeJob(j) : this._stageJob(j), t0: performance.now() }; }
      const s0 = performance.now(), r = this.job.gen.next(), now = performance.now();
      if (now - s0 > this.stats.maxSliceMs) this.stats.maxSliceMs = now - s0;
      if (r.done) { this.stats.maxJobMs = Math.max(this.stats.maxJobMs, now - this.job.t0); this.job = null; }
      if (now - t0 >= budget) break;
    }
  }
  // finish everything queued now (tests, tools)
  flush() { for (let i = 0; i < 64 && (this.job || this.jobs.length || this.pending.length); i++) this.update(0, Infinity); }
}
