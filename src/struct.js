// Structural destruction: walls that explosives breach and small solid buildings that collapse in two stages.
// Owned by src/destruct.js (game.destruct.struct):
//   onMap() / reset()      a new map / a new round or match (every wall and block whole again)
//   burst(pos, o)          a burst this client owns (src/blast.js via destruct.surface)
//   onNet(msg, from)       the `b` list of a 'dx' message; sendSet(to) the whole state for a late joiner
//   bullet(solid, p, dir, dmg)  one of this client's rounds on a wall or block (src/struct_fire.js)
//   update(dt)             queued bursts, the cutting jobs (a few ms a frame), flying pieces
// Authority: the host (or the only player). Structure changes move colliders, so they must happen in one order
// everywhere: a client that owns a burst near a wall asks the host ({ q: 1, b: [x, y, z, weapon] }); the host
// gathers the damage, decides, applies and sends the record; every other client applies records from the host
// only. What follows a record on every client: the wall's or block's colliders are replaced (movement,
// bullets, cover, AI sight), the AI's nav grid is patched, glass and collider-less props in the removed part
// break, the drawn world is cut (src/struct_cut.js) and dressed (src/struct_view.js).
// Visual only: the flying pieces, loose debris and dust; rain cover and baked indirect light keep the intact
// map. The minimap's plan is drawn again from the colliders after a change.
import { STRUCT as S, STRUCT_KIND } from './config_struct.js';
import { findWalls, findBlocks, planHole, holeClear, wallBoxes, holeRects, blockLayout, stageHp, sides, holeRec, stageRec, decodeRecs, burstReq, decodeBurst, fireQuanta, isLoop, recChunks } from './struct_plan.js';
import { FireMethods, woundSpot } from './struct_fire.js';
import { scarSpecs } from './struct_scars.js';
import { holeShape, inRing, prismPlanes, boxPlanes, mixSeed } from './struct_math.js';
import { CutWorld, facingArea, facingSides } from './struct_cut.js';
import { housePrisms, houseGone, breachOf, breachPrisms, inBreach, looseOf } from './struct_house.js';

const SLICE_MS = 2.5;      // cutting work per frame
const PENDING_MAX = 12;
const boxDist = (b, p) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minY - p.y, 0, p.y - b.maxY), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
// Where a wall's two faces are drawn along its thin axis ax: on each side of `mid`, the plane that carries the
// most area of the removed surface facing along ax; lim [lo, hi]: the collider's faces, used where nothing is drawn.
export function facePlanes(removed, ax, mid, lim) {
  const area = [new Map(), new Map()];
  for (const r of removed) for (const p of r.all || r.polys) for (let k = 1; k + 1 < p.length; k++) {
    const a = p[0], b = p[k], c = p[k + 1];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(n[0], n[1], n[2]);
    if (!(l > 0) || Math.abs(n[ax]) < 0.9 * l) continue;
    const d = Math.round(a[ax] * 200), m = area[a[ax] < mid ? 0 : 1];
    m.set(d, (m.get(d) || 0) + l);
  }
  const best = (m, fallback) => { let d = null, top = 0; for (const [k, v] of m) if (v > top) { top = v; d = k; } return d === null ? fallback : d / 200; };
  return [best(area[0], lim[0]), best(area[1], lim[1])];
}
// the share of rect a that rect b covers
const covered = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2])) / ((a[1] - a[0]) * (a[3] - a[2]));
const SAME_HOLE = 0.6;     // a new opening this much inside an existing one adds nothing
const within = (a, b) => b[0] >= a[0] && b[1] <= a[1] && b[2] >= a[2] && b[3] <= a[3]; // rect b lies in rect a
// (a shot-through hole is broken out piece by piece: most of its outline is teeth of uneven reach, not a ring)
const TEETH_LOOP = { masonry: { core: 0.22, step: [0.04, 0.15], spike: 1, gap: 0.32 }, wood: { core: 0.3, step: [0.035, 0.07], spike: 2.6, gap: 0.3 } };

export class Structures {
  constructor(game, dx, view = null, scars = null) {
    this.game = game; this.dx = dx; this.view = view; this.scars = scars;
    this.bySolid = new Map(); this.fireCells = new Map(); this.fireIn = 0; this.scarsDue = false;
    this.cut = new CutWorld(game);
    this.walls = []; this.blocks = []; this.wallById = new Map(); this.blockById = new Map();
    this.pending = []; this.jobs = []; this.job = null;
    this.dirty = false; this.holes = 0; this.gone = []; this.navDue = [];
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
    // the wall or block a collider belongs to (its boxes after a break carry `structOf`)
    this.bySolid = new Map();
    for (const w of this.walls) this.bySolid.set(w.c, w);
    for (const b of this.blocks) { this.bySolid.set(b.c, b); for (const q of b.members || []) this.bySolid.set(q, b); }
    this.stats.findMs = performance.now() - t0;
    if (this.view) this.view.tints.scan(g.world); // what colour each wall is drawn in: its debris has that colour
    if (this.scars) this.scars.onMap();
    this._clear();
  }
  _clear() {
    for (const w of this.walls) { w.holes = []; w.wounds = []; w.boxes = null; w.depth = null; }
    for (const b of this.blocks) { b.stage = 0; b.hp = 0; b.boxes = null; b.gone = Infinity; b.opens = {}; b.wounds = []; b.breaches = []; b.holeKey = ''; }
    this.pending = []; this.jobs = []; this.job = null; this.holes = 0; this.dirty = false; this.gone = []; this.navDue = [];
    this.fireCells = new Map(); this.fireIn = 0; this.scarsDue = false;
    if (this.scars) this.scars.reset();
  }
  // a new round: the collider list and the nav grid are put back by src/destruct.js reset
  reset() {
    if (this.dirty) this._touch();
    for (const d of this.gone) { this.dx._showProp(d, true); if (d.merged) this.dx._showPane(d, true); }
    this.cut.reset();
    if (this.view) this.view.reset();
    this._clear();
    this._masks();
    this.mapDue = S.minimap.after;
  }
  setWarmVisible(on) { if (this.view) this.view.setWarmVisible(on); if (this.scars) this.scars.setWarmVisible(on); }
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
  _req(pos, weapon) { return burstReq(pos, weapon); }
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
  // the host's decision for one burst (or for a client's quanta of sustained fire)
  _strike(pos, weapon) {
    const fire = fireQuanta(weapon);
    if (fire) { this._fire(pos, fire); return; }
    const t = this._target(pos, weapon), power = S.power[weapon] ?? S.power.other, heavy = S.heavy.includes(weapon);
    if (!t) return;
    if (t.block) {
      const b = t.block;
      b.hp += power;
      if (b.stage < 2 && b.hp >= stageHp(b, b.stage) - 1e-6) this._queueStage(b, b.stage + 1, pos);
      else if (!b.stage) this._blastWound(b, this._woundNear(b, woundSpot(b, pos), S.gather), power); // cracked, not yet down
      return;
    }
    const w = t.wall, c = w.c;
    const spot = woundSpot(w, pos), pu = spot.u, pv = spot.v;
    const wound = this._woundNear(w, spot, S.gather);
    wound.dmg += power + this._weakened(w, wound);
    if (wound.dmg < 1 - 1e-6) { this._blastWound(w, wound, power); return; }
    if (this.holes >= S.maxHoles || w.holes.filter((h) => !isLoop(h.rect)).length >= S.maxPerWall) { this._refuse('cap'); this._blastWound(w, wound, power); return; }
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
      // ... and across the whole opening (a stair flank or a post in half of it: the next place along)
      const tryRect = planHole(w, at, large, floor);
      if (tryRect && !holeClear(w, tryRect, y, g.physics)) { floor = null; continue; }
      break;
    }
    if (floor === null) { this._refuse('shut'); this._blastWound(w, wound, power); return; }
    if (!this._queueHole(w, planHole(w, at, large, floor), floor, pos)) this._blastWound(w, wound, power);
  }
  // queue the cut of opening `rect` in wall w (the host): false when it adds nothing
  _queueHole(w, rect, floor, from) {
    const c = w.c;
    if (!rect) return false;
    // a loophole the new opening reaches becomes part of it (no sliver of wall, no second outline across it)
    if (!isLoop(rect)) for (const h of w.holes) if (isLoop(h.rect) && covered(h.rect, rect) > 0) rect = [Math.min(rect[0], h.rect[0]), Math.max(rect[1], h.rect[1]), Math.min(rect[2], h.rect[2]), Math.max(rect[3], h.rect[3])];
    if (w.holes.some((h) => covered(rect, h.rect) >= SAME_HOLE)) return false;
    if (this.holes >= S.maxHoles + (isLoop(rect) ? S.maxLoops : 0)) { this._refuse('cap'); return false; }
    const flat = floor !== undefined && Math.abs(rect[2] / 100 - Math.max(0, floor - c.minY)) < 0.02 && rect[2] > 0;
    const hole = { rect, seed: mixSeed(w.id, rect[0], rect[2], this.dx.epoch) & 0x7fff, flat };
    this.jobs.push({ kind: 'hole', w, hole, from, decide: true });
    return true;
  }
  _queueStage(b, stage, from) { this.jobs.push({ kind: 'stage', b, stage, from, decide: true, open: this._openAt(b, stage, from) }); }
  // a hut is blown open where it was hit: the wall stub nearest the burst (its index in blockLayout's columns)
  _openAt(b, stage, from) {
    if (!(b.hollow || b.house) || stage !== 1 || !from) return undefined;
    const cols = blockLayout({ ...b, opens: {} }, 1, 0).cols;
    let best, bd = Infinity;
    cols.forEach((q, i) => { const d = Math.hypot((q.face.minX + q.face.maxX) / 2 - from.x, (q.face.minZ + q.face.maxZ) / 2 - from.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  // the record field that carries it (0: none)
  _openCode(b, stage) { const o = b.opens && b.opens[stage]; return Number.isInteger(o) ? o + 1 : 0; }

  // ------------------------------------------------------------------ records
  _recs() {
    const out = [];
    for (const w of this.walls) for (const h of w.holes) out.push(...holeRec(w.id, h.rect, h.seed, h.flat));
    for (const b of this.blocks) if (b.stage) out.push(...stageRec(b.id, b.stage, this._openCode(b, b.stage)));
    return out.concat(this._woundRecs());
  }
  onNet(raw, f) {
    const g = this.game;
    if (!raw || !Array.isArray(raw.b)) return;
    if (raw.q) { // a client's burst: the host decides
      if (!g.mp || !g.net || !g.net.host) return;
      const q = decodeBurst(raw.b);
      if (q && this.pending.length < PENDING_MAX && (fireQuanta(q.weapon) ? this._fireTarget(q.pos) : this._target(q.pos, q.weapon))) this.pending.push(q);
      return;
    }
    if (g.net && f !== g.net.hostId) return;
    const recs = decodeRecs(raw.b);
    if (recs) for (const r of recs) this._take(r, !!raw.w);
  }
  sendSet(to) {
    const n = this.game.net;
    if (n) for (const b of recChunks(this._recs())) n.send({ t: 'dx', r: this.dx.epoch, b, w: 1 }, to); // (a long set goes in several messages)
  }
  _send(rec) { const g = this.game; if (g.mp && g.net && g.net.open) g.net.send({ t: 'dx', r: this.dx.epoch, b: rec }); }
  // a record from the host: the colliders change at once, the picture follows when its cut is ready
  _take(r, silent) {
    if (r[0] === STRUCT_KIND.wound) { this._takeWound(r, silent); return; }
    if (r[0] === STRUCT_KIND.hole) {
      const w = this.wallById.get(r[1]), rect = r.slice(2, 6);
      if (!w || rect[1] > Math.round(w.L * 100) + 1 || rect[3] > Math.round(w.H * 100) + 1) return;
      // (the host keeps the caps; a client only bounds what it will hold)
      if (w.holes.some((h) => h.rect.every((v, k) => v === rect[k]) || within(h.rect, rect)) || w.holes.length >= 4 * S.maxPerWall || this.holes >= 4 * S.maxHoles) return;
      const hole = { rect, seed: r[6] & 0x7fff, flat: !!(r[6] & 0x8000) };
      this._commitHole(w, hole, silent);
      this.jobs.push({ kind: 'hole', w, hole, from: null, decide: false, silent, done: true });
    } else {
      const b = this.blockById.get(r[1]);
      if (!b || r[2] <= b.stage) return;
      if (r[6] > 0 && r[6] <= 4096) b.opens = { ...b.opens, [r[2]]: r[6] - 1 };
      this._commitStage(b, r[2], silent);
      this.jobs.push({ kind: 'stage', b, stage: r[2], from: null, decide: false, silent, done: true });
    }
  }

  // ------------------------------------------------------------------ what a change does to the game
  // (later: the AI's grid is patched in the next frame, not in this slice: a stage of a large house is the cut,
  // its colliders and its ruin already; for one frame the bots plan on the old grid)
  _swap(old, boxes, area, later = false) {
    const g = this.game, s = g.physics.solids;
    let at = s.length;
    for (const c of old) { const k = s.indexOf(c); if (k >= 0) { s.splice(k, 1); at = Math.min(at, k); } g.fx?.holes?.off(c); }
    s.splice(Math.min(at, s.length), 0, ...boxes);
    this.dirty = true;
    this.mapDue = S.minimap.after;
    this._touch();
    if (later) this.navDue.push(area); else this._navPatch(area);
  }
  _navPatch(area) {
    const t0 = performance.now();
    if (this.dx.nav) this.dx.nav.patch(area, S.navMargin);
    this.stats.navMs = performance.now() - t0;
  }
  // caches keyed on the collider list's length: the swept-ray grid, the loose-object contacts, each bot's near set
  _touch() {
    const g = this.game;
    if (g.physics) g.physics._g = null;
    g.fx?.contacts?.invalidate?.();
    for (const c of (g.roster && g.roster.list) || []) if (c.ent && c.ent.moveView) c.ent.moveView.count = -1;
  }
  _commitHole(w, hole, silent = false) {
    // an older opening that lies in the new one is part of it now (a loophole widened, the small hole made large)
    const kept = w.holes.filter((h) => !within(hole.rect, h.rect));
    this.holes += 1 - (w.holes.length - kept.length); this.stats.holes++;
    w.holes = kept.concat([hole]);
    // a wound the opening took is no wound any more (the host keeps what it gathered there: `shut`); the one a
    // loophole was shot through stays round it, at its last level
    const R = hole.rect, m = isLoop(R) ? 0 : 12;
    for (const q of w.wounds) {
      if (q.shut || q.u * 100 < R[0] - m || q.u * 100 > R[1] + m || q.v * 100 < R[2] - m || q.v * 100 > R[3] + m) continue;
      if (m) { q.level = 0; q.shut = true; } else if (q.level) q.level = 3;
    }
    this._scarsDue();
    const boxes = wallBoxes(w, w.holes.flatMap((h) => holeRects(h.rect, this._shape(w, h).ring))); // (what collides follows the drawn outline)
    for (const b of boxes) if (b.minY - w.c.minY >= S.minimap.under) b.overhead = true; // what is left over an opening one walks through
    this._swap(w.boxes || [w.c], boxes, w.c);
    w.boxes = boxes;
    this._breakIn(this._holeBox(w, hole), silent);
  }
  _commitStage(b, stage, silent = false, later = false) {
    const lay = blockLayout(b, stage, 0);
    this._swap(b.boxes || b.members || [b.c], lay.boxes, b.c, later);
    b.boxes = lay.boxes; b.stage = stage; b.hp = Math.max(b.hp, stageHp(b, stage - 1));
    b.wounds = []; b.breaches = []; b.holeKey = '';
    this.stats.stages++; this._scarsDue();
    const c = b.c, m = b.margin;
    // stage 1 leaves what hangs on the standing stubs; stage 2 takes everything above the heap
    b.gone = c.minY + (stage === 1 ? lay.cols.reduce((h, q) => Math.max(h, q.h), 0) : lay.fill);
    if (b.house) { const e = b.ext, r = S.block.house.outMax; this._breakIn({ minX: e.minX - r, maxX: e.maxX + r, minZ: e.minZ - r, maxZ: e.maxZ + r, minY: c.minY, maxY: c.maxY + b.over }, silent, (x, y, z) => houseGone(b, lay, x, y, z)); }
    else this._breakIn({ minX: c.minX - m, maxX: c.maxX + m, minZ: c.minZ - m, maxZ: c.maxZ + m, minY: b.gone, maxY: c.maxY + (b.over || m) }, silent);
  }
  // What hangs on the removed part goes with it, on every client: glass and collider-less props whose middle
  // lies in the volume break; fittings that never break (shutters, door leaves) are taken out of the picture
  // until the round ends; the card of an already shattered window goes too.
  _breakIn(box, silent, also = null, reach = false) {
    const dx = this.dx;
    if (!dx.defs || !dx.state) return;
    const inBox = (x, y, z) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && z >= box.minZ && z <= box.maxZ && (!also || also(x, y, z));
    const whole = [];
    dx.defs.forEach((d, i) => {
      if (!d.box || d.heavy || d.car || (d.collider && d.kind !== 'glass')) return;
      const q = d.box, mx = (q.minX + q.maxX) / 2, my = (q.minY + q.maxY) / 2, mz = (q.minZ + q.maxZ) / 2;
      // (where the removed part has a shape of its own, a fitting goes when its top is in it: no door stands over a low wall;
      // `reach`: a pane any part of which is in it goes whole, no half window hangs over a hole)
      const part = reach && d.kind === 'glass' && [0.12, 0.5, 0.88].some((a) => [0.12, 0.5, 0.88].some((e) => inBox(q.minX + (q.maxX - q.minX) * a, q.minY + (q.maxY - q.minY) * e, q.minZ + (q.maxZ - q.minZ) * a) || inBox(q.maxX - (q.maxX - q.minX) * a, q.minY + (q.maxY - q.minY) * e, q.minZ + (q.maxZ - q.minZ) * a)));
      if (!part && !inBox(mx, also ? q.maxY - 0.05 : my, mz)) return;
      if (part) whole.push(q);
      const max = dx.state.maxLevel(i);
      if (dx.state.level[i] < max) dx._raise(i, max, null, null, silent || !this.view);
      else if (!max && !d.collider && this.view && !this.gone.includes(d)) { dx._showProp(d, false); if (d.merged) dx._showPane(d, false); this.gone.push(d); }
    });
    const panes = dx.fx && dx.fx.panes;
    if (!panes || !panes.count) return;
    const m = panes.instanceMatrix.array, e = 0.06, inPane = (x, y, z) => whole.some((q) => x > q.minX - e && x < q.maxX + e && y > q.minY - e && y < q.maxY + e && z > q.minZ - e && z < q.maxZ + e);
    for (let i = 0; i < panes.count; i++) { const x = m[i * 16 + 12], y = m[i * 16 + 13], z = m[i * 16 + 14]; if (inBox(x, y, z) || inPane(x, y, z)) { m.fill(0, i * 16, i * 16 + 16); panes.instanceMatrix.needsUpdate = true; } }
  }
  _holeBox(w, hole) {
    const c = w.c, r = hole.rect, j = this._jag(hole)[1];
    const b = { minY: c.minY + r[2] / 100 - j, maxY: c.minY + r[3] / 100 + j };
    if (w.ax === 0) { b.minX = c.minX - S.slab; b.maxX = c.maxX + S.slab; b.minZ = w.lo + r[0] / 100 - j; b.maxZ = w.lo + r[1] / 100 + j; }
    else { b.minZ = c.minZ - S.slab; b.maxZ = c.maxZ + S.slab; b.minX = w.lo + r[0] / 100 - j; b.maxX = w.lo + r[1] / 100 + j; }
    return b;
  }

  // ------------------------------------------------------------------ the drawn world
  // the drawn shape of hole h of wall w: { ring, parts } (src/struct_math.js holeShape), the same on every client
  _shape(w, h) { const loop = isLoop(h.rect), T = loop ? TEETH_LOOP : S.teeth; return h.shape || (h.shape = holeShape(h.rect.map((v) => v / 100), w.L, w.H, h.seed, this._jag(h), h.flat, T[w.cls] || T.masonry)); }
  _jag(h) { return isLoop(h.rect) ? S.loopJag : S.jag; }
  // one removal prism per convex part of each hole; the first of a hole (its core) carries the whole hole's box,
  // which is what the cutter's search goes by (`sub` prisms are only carved)
  _wallPrisms(w, holes, fresh) {
    const c = w.c, w0 = (w.ax === 0 ? c.minX : c.minZ) - S.slab, w1 = (w.ax === 0 ? c.maxX : c.maxZ) + S.slab, out = [];
    const boxOf = (o) => {
      const us = o.map((p) => p[0]), vs = o.map((p) => p[1]), box = { minY: c.minY + Math.min(...vs), maxY: c.minY + Math.max(...vs) };
      if (w.ax === 0) { box.minX = w0; box.maxX = w1; box.minZ = w.lo + Math.min(...us); box.maxZ = w.lo + Math.max(...us); }
      else { box.minZ = w0; box.maxZ = w1; box.minX = w.lo + Math.min(...us); box.maxX = w.lo + Math.max(...us); }
      return box;
    };
    for (const h of holes) {
      const sh = this._shape(w, h);
      sh.parts.forEach((o, k) => out.push({ planes: prismPlanes(o, w.ax, [w.lo, c.minY], w0, w1), box: boxOf(k ? o : sh.ring), fresh: h === fresh, sub: k > 0 }));
    }
    return out;
  }
  // what a wall's cut may touch: drawn surfaces in its slab, however far they run along it
  _wallRegion(w) {
    const c = w.c, far = 1e5, b = { minX: -far, maxX: far, minY: -far, maxY: far, minZ: -far, maxZ: far };
    if (w.ax === 0) { b.minX = c.minX - S.slab; b.maxX = c.maxX + S.slab; } else { b.minZ = c.minZ - S.slab; b.maxZ = c.maxZ + S.slab; }
    return b;
  }
  _blockPrisms(b, lay) {
    if (b.house) return housePrisms(b, lay);
    const c = b.c, m = b.margin, y0 = c.minY, top = c.maxY + (b.over || m + 0.5), out = [];
    const add = (f, lo, hi) => { if (hi - lo > 1e-3) { const box = { ...f, minY: lo, maxY: hi }; out.push({ planes: boxPlanes(box), box, fresh: true }); } };
    add({ minX: c.minX - m, maxX: c.maxX + m, minZ: c.minZ - m, maxZ: c.maxZ + m }, y0 + lay.top, top);
    const r = b.roof || m;
    if (r > m) add({ minX: c.minX - r, maxX: c.maxX + r, minZ: c.minZ - r, maxZ: c.maxZ + r }, Math.max(y0 + lay.top, c.maxY - S.block.eaves), top);
    for (const col of lay.cols) add(col.box, y0 + Math.max(col.h, 0.02), y0 + lay.top);
    add(lay.inner, y0 + 0.02, y0 + lay.top);
    return out;
  }
  _blockRegion(b) {
    if (b.house) { const e = b.ext, r = Math.max(...b.outs) + 0.05, c = b.c; return { minX: e.minX - r, maxX: e.maxX + r, minY: c.minY - 0.03 - b.sunk, maxY: c.maxY + b.over, minZ: e.minZ - r, maxZ: e.maxZ + r }; }
    const c = b.c, m = Math.max(b.margin, b.roof || 0); return { minX: c.minX - m, maxX: c.maxX + m, minY: c.minY - 0.03 - (b.sunk || 0), maxY: c.maxY + (b.over || m + 0.5), minZ: c.minZ - m, maxZ: c.maxZ + m };
  }

  *_holeJob(j) {
    const { w, hole } = j, holes = j.done ? w.holes : w.holes.concat([hole]);
    const area = (hole.rect[1] - hole.rect[0]) * (hole.rect[3] - hole.rect[2]) / 1e4, ax = w.ax;
    const drawn = (out) => out.removed.reduce((s, r) => s + facingArea(r.polys, ax), 0);
    // each face on its own: with only the sum, one face cut wider than the opening (the ragged outline) passed for
    // both, and the other stayed drawn whole over a hole one could walk and shoot through
    const core = ax === 0 ? (w.c.minX + w.c.maxX) / 2 : (w.c.minZ + w.c.maxZ) / 2;
    const faces = (out) => out.removed.reduce((s, r) => { const f = facingSides(r.polys, ax, core); return [s[0] + f[0], s[1] + f[1]]; }, [0, 0]);
    const accept = j.decide ? (out) => drawn(out) >= S.cover * 2 * area && Math.min(...faces(out)) >= S.cover * area : null;
    const out = yield* this.cut.cut('w' + w.id, this._wallRegion(w), this._wallPrisms(w, holes, hole), accept);
    if (out.rejected) { this._refuse(`wall ${w.id}: drawn ${faces(out).map((v) => v.toFixed(2)).join(' + ')} of ${(2 * area).toFixed(2)} m2`); return; }
    if (!j.done) { this._commitHole(w, hole); this._send(holeRec(w.id, hole.rect, hole.seed, hole.flat)); }
    if (!this.view) return;
    // where the wall's two faces are drawn (the planes most of its surface lies in: bands and skirtings stand proud)
    const c = w.c, mid0 = ((w.ax === 0 ? c.minX : c.minZ) + (w.ax === 0 ? c.maxX : c.maxZ)) / 2;
    const [d0, d1] = facePlanes(out.removed, ax, mid0, w.ax === 0 ? [c.minX, c.maxX] : [c.minZ, c.maxZ]);
    w.depth = [d0, d1];
    w.tint ||= this.view.tints.tintOf(out.removed);
    this.view.holeRims('w' + w.id, w, w.holes.map((h) => ({ outline: this._shape(w, h).ring, flat: h.flat, seed: h.seed, v0: h.rect[2] / 100 })), w.depth);
    this._masks(this._holeBox(w, hole));
    for (const d of this.game.fx?.decals || []) if (d.visible && this.removedAt(d.position.x, d.position.y, d.position.z)) d.visible = false; // no scorch mark hangs in the hole
    if (j.silent) return;
    yield; this.cut.stats.phase = 'effects'; // (what flies and sounds starts in the next slice: the cut and the ruin fill this one)
    const r = hole.rect, u = (r[0] + r[1]) / 200, v = (r[2] + r[3]) / 200, mid = (d0 + d1) / 2, hu = (r[1] - r[0]) / 200, hv = (r[3] - r[2]) / 200;
    const at = w.ax === 0 ? { x: mid, y: c.minY + v, z: w.lo + u } : { x: w.lo + u, y: c.minY + v, z: mid };
    const from = j.from || at, side = (w.ax === 0 ? from.x - mid : from.z - mid) >= 0 ? -1 : 1;
    const n = w.ax === 0 ? { x: side, y: 0, z: 0 } : { x: 0, y: 0, z: side };
    const floor = c.minY + r[2] / 100;
    this.view.throwPieces(out.removed, j.from || { x: at.x - n.x, y: at.y, z: at.z - n.z }, this.view._tier(S.fragments), floor, hole.seed, S.fall.sheet);
    this.view.burst(at, n, w.cls, Math.sqrt(area / 2), hole.seed, floor, { span: w.ax === 0 ? [(d1 - d0) / 2, hv, hu] : [hu, hv, (d1 - d0) / 2], top: c.minY + r[3] / 100, tint: w.tint });
    this._sound(S.sound.hole[w.cls] || S.sound.hole.masonry, at, isLoop(r) ? 1 : 2);
  }
  *_stageJob(j) {
    const { b, stage } = j;
    if (j.decide && j.open !== undefined) b.opens = { ...b.opens, [stage]: j.open };
    const lay = blockLayout(b, stage, 0), c = b.c, key = 'b' + b.id;
    const walls = 2 * ((c.maxX - c.minX) + (c.maxZ - c.minZ)) * (b.H - lay.top);
    // (a house's walls may be turned any way: every upright surface counts)
    const drawn = b.house ? (out) => out.removed.reduce((s, r) => s + facingArea(r.polys, 1, 0) - facingArea(r.polys, 1, 0.3), 0) : (out) => out.removed.reduce((s, r) => s + facingArea(r.polys, 0) + facingArea(r.polys, 2), 0);
    const accept = j.decide ? (out) => drawn(out) >= S.cover * Math.max(1, walls) : null;
    // a house: its fittings go with it, and its ruin is made a slice before the cut shows
    let pre;
    const loose = b.house ? looseOf(b, lay, this.game.physics) : null;
    if (loose && this.view) loose.ready = (res) => { b.tint ||= this.view.tints.tintOf(res.removed); pre = this.view.houseRuinMesh(b, lay, mixSeed(b.id, stage)); };
    const out = yield* this.cut.cut(key, this._blockRegion(b), this._blockPrisms(b, lay), accept, loose);
    if (out.rejected) { this._refuse(`block ${b.id}: drawn ${drawn(out).toFixed(2)} of ${walls.toFixed(2)} m2`); b.hp = Math.min(b.hp, stageHp(b, stage - 1) - 0.01); b.opens = {}; return; }
    const T = this.stats.last = { apply: this.cut.stats.applyMs }; let t = performance.now(); const lap = (k) => { const n = performance.now(); T[k] = n - t; t = n; };
    if (!j.done) { this._commitStage(b, stage, false, !!b.house); this._send(stageRec(b.id, stage, this._openCode(b, stage))); }
    lap('commit');
    if (!this.view) return;
    b.tint ||= this.view.tints.tintOf(out.removed);
    if (b.house) { this.view.clear('h' + b.id); this.view.houseRuin(key, b, lay, mixSeed(b.id, stage), pre); } else this.view.blockRuin(key, b, lay, mixSeed(b.id, stage));
    lap('ruin');
    this.view.chunks.loosen({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, minY: c.minY + lay.fill + 0.1 }, c.minY);
    this._masks(this._goneBox(b));
    for (const d of this.game.fx?.decals || []) if (d.visible && this.removedAt(d.position.x, d.position.y, d.position.z)) d.visible = false; // no scorch mark hangs where a wall was
    if (j.silent) return;
    yield; this.cut.stats.phase = 'effects'; t = performance.now(); // (as in _holeJob)
    const at = { x: (c.minX + c.maxX) / 2, y: c.minY + Math.min(b.H, lay.top + 0.8), z: (c.minZ + c.maxZ) / 2 };
    // only what came down at this stage flies (the part above the previous stage's stubs went before)
    const prevTop = stage > 1 ? c.minY + blockLayout(b, stage - 1, 0).top : Infinity;
    const fresh = out.removed.map((r) => ({ mesh: r.mesh, polys: r.polys.filter((p) => p.reduce((s, v) => s + v[1], 0) / p.length < prevTop) }));
    lap('masks');
    this.view.throwPieces(fresh, stage === 1 ? j.from : null, this.view._tier(S.chunks), c.minY, mixSeed(b.id, stage, 7));
    lap('pieces');
    const size = Math.sqrt((c.maxX - c.minX) * (c.maxZ - c.minZ)) / 2;
    const span = [(c.maxX - c.minX) / 2, Math.max(0.3, (Math.min(b.H, prevTop - c.minY) - lay.fill) / 2), (c.maxZ - c.minZ) / 2];
    this.view.burst({ x: at.x, y: c.minY + lay.fill + span[1], z: at.z }, null, b.cls, Math.min(2.4, 1.2 + size * 0.45), mixSeed(b.id, stage, 3), c.minY, { span, top: c.minY + lay.top, tint: b.tint });
    lap('burst');
    this._sound(b.cls === 'wood' ? S.sound.hole.wood : S.sound.collapse, at);
    const p = this.game.player, d = p && p.body ? Math.hypot(p.body.x - at.x, p.body.z - at.z) : 99;
    if (p && d < 18) p.shake = Math.min(0.9, (p.shake || 0) + 0.35 * (1 - d / 18));
  }
  // A standing house's blast wounds are holes knocked through its wall (src/struct_house.js breachOf: drawn only,
  // derived from the wounds on every client): cut and drawn again when they change.
  _houseHoles(b, silent = false) {
    if (!b.house || b.stage) return;
    const list = b.wounds.map((wd) => breachOf(b, wd)).filter(Boolean), key = list.map((q) => q.k + ':' + q.rect.join(',')).join('|');
    if (key === b.holeKey) return;
    const fresh = list.find((q) => !b.breaches.some((o) => o.k === q.k && o.rect.every((v, i) => v === q.rect[i])));
    b.holeKey = key; b.breaches = list;
    this.jobs.push({ kind: 'breach', b, fresh, silent });
  }
  *_breachJob(j) {
    const b = j.b, list = b.breaches;
    if (b.stage || !list.length) return;
    const out = yield* this.cut.cut('b' + b.id, this._blockRegion(b), list.flatMap((q) => breachPrisms(b, q, q === j.fresh)), null);
    for (const q of list) { const boxes = breachPrisms(b, q); this._breakIn(boxes[0].box, j.silent || q !== j.fresh, (x, y, z) => inBreach(b, x, y, z), true); }
    if (!this.view) return;
    b.tint ||= this.view.tints.tintOf(out.removed);
    this.view.houseHoles('h' + b.id, b, list);
    this._masks(this._goneBox(b));
    for (const d of this.game.fx?.decals || []) if (d.visible && this.removedAt(d.position.x, d.position.y, d.position.z)) d.visible = false;
    const q = j.fresh;
    if (j.silent || !q) return;
    yield; this.cut.stats.phase = 'effects';
    const F = b.frames[q.k], u = (q.rect[0] + q.rect[1]) / 2, v = (q.rect[2] + q.rect[3]) / 2, at = { x: F.ox + F.ux * u, y: b.c.minY + v, z: F.oz + F.uz * u }, n = { x: F.nx, y: 0, z: F.nz };
    const floor = this.game.physics ? this.game.physics.groundY(at.x + n.x * 0.6, at.y, at.z + n.z * 0.6) : b.c.minY;
    this.view.throwPieces(out.removed, { x: at.x - n.x, y: at.y, z: at.z - n.z }, this.view._tier(S.fragments), floor, q.seed, S.fall.sheet);
    this.view.burst(at, n, b.cls, 0.7, q.seed, floor, { span: [0.4, (q.rect[3] - q.rect[2]) / 2, 0.4], top: b.c.minY + q.rect[3], tint: b.tint });
    this._sound(S.sound.hole[b.cls] || S.sound.hole.masonry, at, 2);
  }
  _sound(kind, at, level = 2) { const a = this.game.audio; if (a && typeof a.destruct === 'function') a.destruct(kind, level, at, this.game); }
  // wounds, cracks and settled dust are drawn again a moment after the last change (src/struct_scars.js)
  _scarsDue() { this.scarsDue = true; }
  _scarsNow() { this.scarsDue = false; if (this.scars) this.scars.set(scarSpecs(this, this.game.physics)); }

  // building damage marks are not drawn inside a hole or on a fallen wall (src/damage_view.js cutout)
  _goneBox(b) { const c = b.c, m = (b.margin || 0) + 0.5; return { minX: c.minX - m, maxX: c.maxX + m, minY: c.minY - m, maxY: c.maxY + m, minZ: c.minZ - m, maxZ: c.maxZ + m }; }
  // (box: the volume that went; only marks that reach it are cut again, a few a frame)
  _masks(box = null) {
    const view = this.dx.marks && this.dx.marks.view;
    if (!view) return;
    view.recut(this._gone || (this._gone = (x, y, z) => this.removedAt(x, y, z)), box);
    view.dirty = true;
  }
  // the breaches one walks through, as rectangles on the ground (the minimap opens the wall's line there)
  gaps() {
    const out = [];
    for (const w of this.walls) for (const h of w.holes) {
      const [u0, u1, v0, v1] = h.rect.map((v) => v / 100), c = w.c;
      if (v0 > 0.05 || v1 - v0 < S.minimap.under) continue;
      out.push(w.ax === 0 ? { minX: c.minX, maxX: c.maxX, minZ: w.lo + u0, maxZ: w.lo + u1 } : { minX: w.lo + u0, maxX: w.lo + u1, minZ: c.minZ, maxZ: c.maxZ });
    }
    return out;
  }
  // is world point (x, y, z) in a removed part of a wall or block?
  removedAt(x, y, z) {
    for (const w of this.walls) {
      if (!w.holes.length) continue;
      const c = w.c, d = w.ax === 0 ? x : z;
      if (d < (w.ax === 0 ? c.minX : c.minZ) - S.slab || d > (w.ax === 0 ? c.maxX : c.maxZ) + S.slab) continue;
      const u = (w.ax === 0 ? z : x) - w.lo, v = y - c.minY;
      for (const h of w.holes) if (inRing(this._shape(w, h).ring, u, v)) return true;
    }
    for (const b of this.blocks) {
      if (b.house) { if (b.stage ? houseGone(b, blockLayout(b, b.stage, 0), x, y, z) : inBreach(b, x, y, z)) return true; continue; }
      if (!b.stage) continue;
      const c = b.c, m = b.margin;
      if (x > c.minX - m && x < c.maxX + m && z > c.minZ - m && z < c.maxZ + m && y > b.gone && y < c.maxY + m) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ per frame
  update(dt, budget = SLICE_MS) {
    if (this.view) this.view.update(dt);
    this._flushFire(dt);
    if (this.scars) { if (this.scarsDue && !this.job && !this.jobs.length) this._scarsNow(); this.scars.update(dt); }
    // the minimap's plan follows the colliders, once a run of changes is over
    if (this.mapDue > 0 && !this.job && !this.jobs.length && (this.mapDue -= dt) <= 0) { this.mapDue = 0; this.game.hud?.minimap?.onSolids?.(); }
    if (!this.job && !this.jobs.length && this.pending.length) { const q = this.pending.shift(); this._strike(q.pos, q.weapon); }
    // (a nav patch put off by a stage takes this frame's share: the job goes on in the next)
    if (this.navDue.length) { for (const a of this.navDue.splice(0)) this._navPatch(a); if (budget !== Infinity) return; }
    const t0 = performance.now();
    let guard = 0;
    while ((this.job || this.jobs.length) && guard++ < 1e7) {
      if (!this.job) { const j = this.jobs.shift(); this.job = { gen: j.kind === 'hole' ? this._holeJob(j) : j.kind === 'breach' ? this._breachJob(j) : this._stageJob(j), t0: performance.now() }; this.stats.slices = {}; }
      const s0 = performance.now(), r = this.job.gen.next(), now = performance.now(), ph = this.cut.stats.phase || 'job';
      if (now - s0 > this.stats.maxSliceMs) this.stats.maxSliceMs = now - s0;
      if (now - s0 > (this.stats.slices[ph] || 0)) this.stats.slices[ph] = now - s0;
      if (r.done) { this.stats.maxJobMs = Math.max(this.stats.maxJobMs, now - this.job.t0); this.job = null; }
      if (now - t0 >= budget) break;
    }
  }
  // finish everything queued now (tests, tools)
  flush() { for (let i = 0; i < 64 && (this.job || this.jobs.length || this.pending.length || this.navDue.length); i++) this.update(0, Infinity); }
}
Object.assign(Structures.prototype, FireMethods);
