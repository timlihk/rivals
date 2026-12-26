// Breakable world: glass panes, light props (crates, pallets) and car parts (windows, tyres, lamps).
//   game.destruct.onMap()                    after a map is built (main.js loadMap)
//   game.destruct.reset(epoch)               a new round / match: everything whole again (mode_duel.js, mode_tdm.js)
//   game.destruct.firstPane(px, py, pz, dx, dy, dz, maxT, hit, skip)   nearest intact or cracked glass for bullets
//   game.destruct.worldHit(b, solid, point, dx, dy, dz)     a bullet met a collider (src/ballistics.js)
//   game.destruct.ray(owner, def, origin, dir, maxT, solid, point)  a hitscan beam (src/weapons.js)
//   game.destruct.blast(pos, radius, dmg, owner, o)  an explosion (src/blast.js; o its options: a heavy
//                                            weapon's blast also breaks heavy props, wrecks cars, shatters panes:
//                                            src/destruct_heavy.js)
//   game.destruct.onNet(d, f) / sendSet(to)  the 'dx' message (src/net_game.js, src/lobby_host.js)
//   game.destruct.materialAt(solid, point, n) 'glass' | 'tyre' | 'lamp' | 'paint' for a hit on a car box, else null
// Authority: like player hits, the client that owns a shot (src/combatants.js isMine: its own bullets, and
// the host's AI bots) applies its damage and reports each level change; levels only go up, so every client
// ends with the same set (src/destruct_state.js). The host answers a mid-match joiner with the whole set.
// Glass is every piece of a glass batch (src/destruct_glass_scan.js): flat panes in any orientation and small
// glassware (bottles, lamp globes, display cases). See-through panes (transparent glass, or
// userData.seeThroughPane) lose their triangles so the opening is visible, facade panes keep the opaque
// shattered-window card, glassware loses its triangles. Glass that collides (def.glassCol: a balustrade
// panel, a shelter wall) keeps its collider for movement and the AI's nav; once shattered only bullets pass
// (collider.bulletPass), restored on reset.
// A broken prop leaves physics.solids (bullets, movement, AI sight) and the AI's nav grid is patched.
import * as THREE from 'three';
import { DestructState, cleanDx, dxMsg } from './destruct_state.js';
import { DESTRUCT as D } from './config_world.js';
import { NavPatcher } from './destruct_nav.js';
import { DxVisuals, dxSeed } from './destruct_fx.js';
import { Cars } from './destruct_cars.js';
import { PaneGrid } from './destruct_panes.js';
import { paneFrame } from './destruct_glass.js';
import { HeavyBlasts, heavyBlast } from './destruct_heavy.js';
import { wreckDefs, indexParts } from './destruct_wreck.js';
import { PropShade } from './destruct_shadow.js';
import { BuildingDamage } from './damage.js';
import { DamageView } from './damage_view.js';
import { DamageDebris } from './damage_debris.js';
import { LampDark } from './lamp_dark.js';
import { Structures } from './struct.js';
import { setLightMap } from './struct_light.js';
import { StructScars } from './struct_scars.js';
import { StructView } from './struct_view.js';
import { warmRealDamage } from './vehicle_real_damage.js';

const _a = new THREE.Vector3(), _c = new THREE.Vector3(), _at = new THREE.Vector3(), _n = new THREE.Vector3(), _dir = new THREE.Vector3();
const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);
const PENDING_MAX = 64;

// A 'dx' that arrives while the page has no arena yet (a late joiner straight from the menu: main.js builds
// game.destruct with the arena, after the host's 'start' and full set are already in): kept on the game and
// handed to the Destructibles built next (takeEarly), so the set is applied when that match's reset runs.
export function earlyDx(game, raw, f) {
  if (!raw || !Number.isInteger(raw.r)) return;
  if ((Array.isArray(raw.a) || Array.isArray(raw.b)) && (!game.net || f !== game.net.hostId)) return;
  if (raw.q) return;
  const q = game._dxEarly || (game._dxEarly = []);
  if (q.length < PENDING_MAX) q.push({ d: raw, f });
}

// collapse (or restore) one triangle range of a merged batch; saved[k] keeps its original contents
function collapse(m, on, saved, k) {
  if (!m || !m.geo) return;
  const g = m.geo, attr = m.indexed ? g.index : g.attributes.position, w = m.indexed ? 1 : 3;
  const start = m.at * w, len = m.len * w;
  if (!len || !attr) return;
  if (!saved[k]) saved[k] = attr.array.slice(start, start + len);
  if (on) attr.array.set(saved[k], start);
  else attr.array.fill(m.indexed ? attr.array[start] : 0, start, start + len);
  attr.addUpdateRange(start, len);
  attr.needsUpdate = true;
}

// a segment that starts on an object's surface going out of it (slab gives zero for leaving too)
function leaving(d, px, py, pz, dx, dy, dz) {
  if (d.kind === 'glass' && d.n && d.c) {
    const n = d.n, o = (px - d.c[0]) * n[0] + (py - d.c[1]) * n[1] + (pz - d.c[2]) * n[2];
    const v = dx * n[0] + dy * n[1] + dz * n[2];
    return v >= 0 ? o >= d.t - 1e-6 : o <= -d.t + 1e-6;
  }
  const b = d.box;
  return (dx >= 0 ? px >= b.maxX : px <= b.minX) || (dy >= 0 ? py >= b.maxY : py <= b.minY) || (dz >= 0 ? pz >= b.maxZ : pz <= b.minZ);
}

const TEMPERED = { tempered: true }; // a car's windows crumble into cubes

export class Destructibles {
  constructor(game) {
    this.game = game;
    this.fx = new DxVisuals(game);
    this.state = new DestructState([]);
    this.epoch = 0; this.pending = [];
    this.byCollider = new Map();
    this.heavy = new HeavyBlasts(this);
    this.shade = new PropShade();
    this.initDamage();
    this.lamps = new LampDark(game);
    this.takeEarly();
  }
  // building damage (src/damage.js): marks and rubble on the static world; pictures only where there is a scene
  initDamage() {
    const g = this.game, scene = !!(g && g.scene);
    this.marks = new BuildingDamage(g, this, scene ? new DamageView(g) : null, scene ? new DamageDebris(g) : null);
    // breached walls and collapsing blocks (src/struct.js); its break material lives in the destruct group
    // ... and what they leave on what still stands: wounds, cracks, settled dust (src/struct_scars.js), drawn
    // like the marks, in a layer of their own over them (a wound is deeper than the chips that led to it)
    const scars = scene ? new StructScars(new DamageView(g), () => this.marks.skin, (x, y, z) => this.struct.removedAt(x, y, z)) : null;
    if (scars) { scars.view.mesh.name = 'struct scars'; scars.view.mesh.renderOrder = 1; }
    this.struct = new Structures(g, this, scene ? new StructView(g, this.fx.group) : null, scars);
    const fx = this.fx, warm = fx && fx.setWarmVisible;
    if (warm) fx.setWarmVisible = (on) => { warm.call(fx, on); this.marks.setWarmVisible(on); this.struct.setWarmVisible(on); warmRealDamage(on); }; // compiled with the rest (src/fx.js warm)
  }
  // once a frame from fx.update (src/fx.js): building damage (sends, fading marks, rubble) and the cars' wreck smoke
  update(dt) { this.fx?.update?.(dt); if (this.marks) this.marks.update(dt); this.struct?.update(dt); this.cars?.update?.(dt, this.game.fx); }
  takeEarly() {
    const q = this.game._dxEarly;
    this.game._dxEarly = null;
    if (q) for (const p of q) if (this.pending.length < PENDING_MAX) this.pending.push(p);
  }

  onMap() {
    const g = this.game, reg = g.world && g.world.userData.destruct;
    const solids = g.physics.solids;
    this.solids = solids.slice(); // as built: the order a reset restores
    const base = reg ? reg.finalize(solids) : [];
    this.cars = new Cars(g.world && g.world.userData.vehicles, solids);
    this.defs = base.concat(this.cars.defs(base.length)); // ids: panes and props in build order, then car parts
    this.defs = this.defs.concat(wreckDefs(this.cars, this.defs)); // then one wreck per car (src/destruct_wreck.js)
    indexParts(this.cars, this.defs);
    this.state = new DestructState(this.defs);
    this.byCollider = new Map();
    this.panes = new PaneGrid(this.defs);
    let nProps = 0;
    this.defs.forEach((d, i) => {
      if (d.collider) { this.byCollider.set(d.collider, i); nProps++; }
      else if (d.boxHit && !(D[d.kind] && D[d.kind].look && D[d.kind].look.shards)) nProps++;
      if (d.glassCol) { this.byCollider.set(d.glassCol, i); d.colPass = !!d.glassCol.bulletPass; }
      if (d.kind === 'glass') paneFrame(d);
    });
    this.reg = reg;
    this.nav = g.nav ? new NavPatcher(g.nav) : null;
    this.fx.onMap(this.panes.count, nProps, this.defs);
    this.shade.onMap(g.world);
    this.lamps?.onMap(this.defs);
    this.heavy.onMap(); // heavy props: which stay solid (src/destruct_heavy.js)
    setLightMap(g.mapKey); // the damage materials take this map's lamp and room light (src/struct_light.js)
    this.marks?.onMap(); // building damage: marks and rubble (src/damage.js)
    this.struct?.onMap(); // breachable walls and collapsible blocks (src/struct.js)
    // (pending messages stay: a late joiner's full set can arrive before its map is built; reset applies them)
  }

  reset(epoch = 0) {
    this.epoch = epoch | 0;
    const g = this.game;
    if (!this.defs) return;
    const s = g.physics.solids;
    if (s.length !== this.solids.length || this.struct?.dirty) { s.length = 0; for (const c of this.solids) s.push(c); }
    let coneBroken = false;
    for (let i = 0; i < this.defs.length; i++) {
      if (!this.state.level[i]) continue;
      const d = this.defs[i];
      if (d.collider) { this._showProp(d, true); if (d.merged) this._showPane(d, true); this.shade?.prop(d, true, this._propMesh(d)); }
      else if (d.seeThrough && this.state.level[i] >= this.state.maxLevel(i)) this._showPane(d, true);
      if (!d.collider && d.shade) this.shade?.prop(d, true, this._propMesh(d)); // a light prop with no collider: its vertices come back too
      if (d.coneIdx !== undefined) coneBroken = true;
      if (d.glassCol) d.glassCol.bulletPass = d.colPass;
    }
    if (coneBroken && g.looseCones) g.looseCones.reset();
    if (this.nav) this.nav.restore();
    this.cars.reset();
    this.state.reset();
    this.fx.reset();
    this.lamps?.reset();
    this.heavy?.reset();
    this.marks?.reset();
    this.struct?.reset();
    const keep = [];
    for (const p of this.pending) {
      if (p.d.r === this.epoch) {
        if (p.d.b) { this.struct?.onNet(p.d, p.f); continue; }
        if (p.d.m) { this.marks?.onNet(p.d); continue; }
        const d = cleanDx(p.d, this.state); if (d) this._take(d);
      } else if (p.d.r > this.epoch) keep.push(p);
    }
    this.pending = keep;
  }

  // ------------------------------------------------------------------ damage in
  _mine(owner) { const R = this.game.roster; return !R || R.isMine(owner); }
  _live() { const st = this.game.state; return st === 'live' || st === 'roundEnd'; }
  _bulletDmg(b) { return (b.def.dmg || 0) * (b.frac || 1) * (b.dmgMul || 1); }

  // Nearest unshattered pane for the flight resolver. The destructive effect is
  // applied only after comparing this contact with the world and combatants.
  firstPane(px, py, pz, dx, dy, dz, maxT, hit, skip) {
    const grid = this.panes;
    if (!grid || !grid.count || !this._live()) return false;
    const n = grid.cast(px, py, pz, dx, dy, dz, maxT);
    let id = -1, near = maxT;
    for (let k = 0; k < n; k++) {
      const i = grid.ids[k], t = grid.ts[k], d = this.defs[i];
      if (t > near || d.box === skip || this.state.level[i] >= this.state.maxLevel(i)) continue;
      // slab reports zero when leaving the object as well as when entering it.
      if (t === 0 && leaving(d, px, py, pz, dx, dy, dz)) continue;
      id = i; near = t;
    }
    if (id < 0) return false;
    const d = this.defs[id];
    hit.t = near; hit.solid = d.box; hit.pane = id;
    if (d.kind === 'glass') {
      const n = d.n, s = n[0] * dx + n[1] * dy + n[2] * dz > 0 ? -1 : 1;
      hit.nx = n[0] * s; hit.ny = n[1] * s; hit.nz = n[2] * s;
    } else { hit.nx = -dx; hit.ny = -dy; hit.nz = -dz; }
    return true;
  }

  bullet(b, px, py, pz, dx, dy, dz, maxT) {
    if (!this.panes || !this.panes.count || !this._live() || !this._mine(b.owner)) return;
    const n = this.panes.cast(px, py, pz, dx, dy, dz, maxT + 0.06);
    for (let k = 0; k < n; k++) {
      const i = this.panes.ids[k], t = this.panes.ts[k];
      if (t <= 0 || this._blastOnly(i)) continue; // t <= 0: the segment starts inside this pane, the previous one crossed it
      _a.set(px + dx * t, py + dy * t, pz + dz * t);
      this.damage(i, this._bulletDmg(b), _a, _dir.set(dx, dy, dz));
    }
  }

  worldHit(b, solid, point, dx, dy, dz) {
    if (!solid || !this._live() || !this._mine(b.owner)) return;
    this._hitSolid(solid, point, _dir.set(dx, dy, dz), this._bulletDmg(b));
  }

  ray(owner, def, origin, dir, maxT, solid, point) {
    if (!this._live()) return;
    const mine = this._mine(owner), dmg = def.dmg || 0;
    const n = mine && this.panes ? this.panes.cast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT + 0.06) : 0;
    for (let k = 0; k < n; k++) if (!this._blastOnly(this.panes.ids[k])) this.damage(this.panes.ids[k], dmg, _a.copy(origin).addScaledVector(dir, this.panes.ts[k]), dir);
    if (solid && mine) this._hitSolid(solid, point, dir, dmg);
  }

  blast(pos, radius, dmg, owner, o = null) {
    if (this.defs && this._live()) this.fx.blastAt?.(pos, radius); // every client: a pane a blast takes leaves no blades (looks only)
    if (!this.defs || !this._live() || !this._mine(owner)) return;
    if (heavyBlast(o) && this.heavy) this.heavy.blast(pos, radius, () => this._blast(pos, radius, dmg));
    else this._blast(pos, radius, dmg);
  }
  // any burst, frags included (src/blast.js): the marks it leaves on walls, floors and ceilings (src/damage.js)
  surface(pos, o) {
    if (!o || !this._live() || !this._mine(o.owner)) return;
    this.marks?.blast(pos, o);
    this.struct?.burst(pos, o); // a wall breached, a block brought down (src/struct.js: the host decides)
  }
  _blast(pos, radius, dmg) {
    const ph = this.game.physics, r2 = radius * radius;
    for (let i = 0; i < this.defs.length; i++) {
      if (this.state.level[i] >= this.state.maxLevel(i)) continue;
      const b = this.defs[i].box;
      const cx = Math.max(b.minX, Math.min(b.maxX, pos.x)), cy = Math.max(b.minY, Math.min(b.maxY, pos.y)), cz = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
      const d2 = (cx - pos.x) ** 2 + (cy - pos.y) ** 2 + (cz - pos.z) ** 2;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2), k = 1 - d / radius;
      // line of sight to a point just short of the object (its own box must not count as cover)
      const back = Math.min(0.15, d * 0.5) / Math.max(d, 1e-3);
      const seen = d < 0.3 || ph.los(pos.x, pos.y, pos.z, cx + (pos.x - cx) * back, cy + (pos.y - cy) * back, cz + (pos.z - cz) * back)
        || (this.heavy && this.heavy.open && this.heavy.seesBody(pos, b)); // a rocket on the floor beside a prop
      _a.set(cx, cy, cz);
      this.damage(i, dmg * D.blastMul * k * (seen ? 1 : D.blastCover), _a, _dir.set(cx - pos.x, cy - pos.y, cz - pos.z).normalize());
    }
  }

  // A modelled vehicle (src/vehicle_models.js) collides as a plain box and its glass stands a little inside it:
  // the shot goes on `reach` metres from where it stopped and damages the first whole pane on that line.
  _shellPanes(point, dir, dmg, reach) {
    const n = this.panes.cast(point.x, point.y, point.z, dir.x, dir.y, dir.z, reach);
    let id = -1, near = Infinity;
    for (let k = 0; k < n; k++) {
      const i = this.panes.ids[k], t = this.panes.ts[k];
      if (t < near && this.state.level[i] < this.state.maxLevel(i) && !this._blastOnly(i)) { id = i; near = t; }
    }
    if (id >= 0) this.damage(id, dmg, _a.set(point.x + dir.x * near, point.y + dir.y * near, point.z + dir.z * near), dir);
  }

  // a building part only a blast breaks (DESTRUCT[kind].blastOnly: awnings, condensers)
  _blastOnly(i) { const d = this.defs && this.defs[i]; return !!(d && D[d.kind] && D[d.kind].blastOnly); }
  _hitSolid(solid, point, dir, dmg) {
    const i = this.byCollider.get(solid);
    if (i !== undefined) { this.damage(i, dmg, point, dir); return; }
    if (solid.paneShell && this.panes) this._shellPanes(point, dir, dmg, solid.paneShell);
    if (!solid.vehicle) { if (this.marks && !this.struct?.removedAt(point.x, point.y, point.z)) this.marks.bullet(solid, point, dir, dmg); this.struct?.bullet(solid, point, dir, dmg); return; } // masonry chips (src/damage.js); a wall shot through in time (src/struct_fire.js)
    _n.set(-dir.x, -dir.y, -dir.z);
    const hit = this.cars.partAt(solid, point, this._faceNormal(solid, point, _n));
    if (!hit) return;
    const pi = hit.car.parts.findIndex((p) => p.key === hit.key);
    if (pi < 0) return;
    const id = hit.car.ids[pi];
    const p = hit.car.parts[pi].kind === 'vglass' ? this.cars.glassAt(hit.car, hit.key, point, dir) : point;
    this.damage(id, dmg, p, dir);
  }
  // the face of an axis-aligned box a surface point lies on
  _faceNormal(c, p, fallback) {
    const e = 0.01;
    if (Math.abs(p.x - c.minX) < e) return _n.set(-1, 0, 0);
    if (Math.abs(p.x - c.maxX) < e) return _n.set(1, 0, 0);
    if (Math.abs(p.z - c.minZ) < e) return _n.set(0, 0, -1);
    if (Math.abs(p.z - c.maxZ) < e) return _n.set(0, 0, 1);
    if (Math.abs(p.y - c.maxY) < e) return _n.set(0, 1, 0);
    return fallback;
  }

  // local damage to object i (hit at p, travelling along dir); reports a level change online
  damage(i, amount, p, dir) {
    if (this.heavy && !this.heavy.allows(i)) return; // heavy props: heavy blasts only (src/destruct_heavy.js)
    const l = this.state.damage(i, amount);
    if (l < 0) return;
    // Applying the break reuses scratch vectors. Capture the wire point and
    // impulse first and render the same rounded input on the shooter.
    const msg = dxMsg(this.epoch, i, l, p, dir);
    this._apply(i, l, msg.p ? _a.fromArray(msg.p) : null, msg.v ? _dir.fromArray(msg.v) : null);
    const g = this.game;
    if (g.mp && g.net && g.net.open) g.net.send(msg);
  }

  // ------------------------------------------------------------------ network
  onNet(raw, f) {
    // only the host sends the whole set; a client without a net object (menu, teardown) ignores it too
    if (!raw || (Array.isArray(raw.a) && (!this.game.net || f !== this.game.net.hostId))) return;
    if (raw.b) { // structural records, or a client's burst for the host (src/struct.js)
      if (raw.r === this.epoch) this.struct?.onNet(raw, f);
      else if (!raw.q && Number.isInteger(raw.r) && raw.r > this.epoch && this.pending.length < PENDING_MAX) this.pending.push({ d: raw, f });
      return;
    }
    if (raw.m) { // building damage marks (src/damage.js): this round's now, a later round's when it starts
      if (raw.r === this.epoch) this.marks?.onNet(raw);
      else if (Number.isInteger(raw.r) && raw.r > this.epoch && this.pending.length < PENDING_MAX) this.pending.push({ d: raw });
      return;
    }
    // a later round / match: kept (shape-checked by net_validate.js) and checked against the map it belongs
    // to when reset() starts that round, since this client may not have built that map yet
    if (raw.r !== this.epoch) { if (Number.isInteger(raw.r) && raw.r > this.epoch && this.pending.length < PENDING_MAX) this.pending.push({ d: raw }); return; }
    const d = cleanDx(raw, this.state);
    if (d) this._take(d);
  }
  _take(d) {
    if (d.a) { for (let k = 0; k < d.a.length; k += 2) this._raise(d.a[k], d.a[k + 1], null, null, true); return; }
    this._raise(d.i, d.s, d.p ? _a.fromArray(d.p) : null, d.v ? _dir.fromArray(d.v) : null, false);
  }
  _raise(i, s, p, dir = null, silent = false) {
    const from = this.state.level[i];
    if (!this.state.raise(i, s)) return;
    // levels skipped on the way (a cracked pane reported shattered) are applied in order
    for (let l = from + 1; l <= s; l++) this._apply(i, l, p, dir, silent, s);
  }
  sendSet(to) {
    const g = this.game;
    if (!g.net || !this.defs) return;
    g.net.send({ t: 'dx', r: this.epoch, a: this.state.snapshot() }, to);
    this.marks?.sendSet(to);
    this.struct?.sendSet(to);
  }

  // ------------------------------------------------------------------ effects of a level
  _apply(i, level, p, dir, silent = false, targetLevel = level) {
    const def = this.defs[i];
    if (def.heavy) { this.heavy.apply(i, def, level, p, dir, silent); return; }
    if (def.kind === 'glass') this._pane(i, def, level, p, dir, silent, targetLevel);
    else if (def.kind === 'glassware') this._ware(i, def, p, dir, silent);
    else if (def.collider || def.boxHit) this._breakProp(i, def, dir, silent, p);
    else if (def.car) this._carPart(i, def, level, p, dir, silent, targetLevel);
    if (def.kind === 'lampFit' || def.kind === 'glassware') this.lamps?.onBreak(i, def, silent);
    if (silent) return;
    const a = this.game.audio;
    if (a && typeof a.destruct === 'function') a.destruct(def.kind, level, p || this._centre(def), this.game); // optional hook for the audio module
  }
  _centre(def) { const b = def.box; return _c.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2); }

  // seed of the effects of one level change: the same on every client that applies the same message
  _seed(i, level) { return dxSeed(i, level, this.epoch); }

  _pane(i, def, level, p, dir, silent = false, targetLevel = level) {
    paneFrame(def);
    const n = _n.fromArray(def.n);
    if (dir && n.dot(dir) > 0) n.negate();
    _c.set(def.c[0], def.c[1], def.c[2]);
    _at.copy(p || _c);
    if (level === 1) {
      if (silent && targetLevel > 1) return;
      // the crack sits on the face the round came in by
      const off = (_at.x - _c.x) * n.x + (_at.y - _c.y) * n.y + (_at.z - _c.z) * n.z;
      _at.addScaledVector(n, def.t - off);
      this.fx.crack(i, _at, n, 0.42 + (i % 5) * 0.06, i * 1.7, def);
      return;
    }
    this.fx.clearCracks(i);
    // A see-through pane opens a real hole (its triangles leave the merged glass batch); facade glass with a
    // closed room behind keeps the opaque shattered-window card.
    if (def.seeThrough) this._showPane(def, false);
    // what stays in the frame: a see-through pane keeps glass only, facade glass gets the dark room behind it
    if (def.seeThrough) this.fx.remnant?.(def, i, p);
    else this.fx.shatterPane(def, this._faces(def), i, p);
    if (def.glassCol) def.glassCol.bulletPass = true; // movement and nav keep the collider; bullets pass the opening
    if (!silent) this.fx.shards(_c, def, def.w, def.h, dir, this._seed(i, level), p);
  }
  // glassware (a bottle, a lamp globe, a display case) breaks as a whole: its triangles go, shards fly
  _ware(i, def, p, dir, silent = false) {
    this._showPane(def, false);
    if (def.glassCol) def.glassCol.bulletPass = true;
    if (silent) return;
    const b = def.box, size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 0.1), hgt = Math.max(b.maxY - b.minY, 0.1);
    this.fx.shards(this._centre(def), null, size, hgt, dir, this._seed(i, 1), p);
  }
  // which faces of a pane are open air (a pane set into a facade gets the broken look outside only)
  _faces(def) {
    const ph = this.game.physics, [x, y, z] = def.c, n = def.n, k = 0.2;
    const inside = (px, py, pz) => !ph.boxFree(px - 0.01, py - 0.01, pz - 0.01, 0.01, 0.02);
    const out = [];
    for (const f of [1, -1]) if (!inside(x + n[0] * f * k, y + n[1] * f * k, z + n[2] * f * k)) out.push(f);
    return out.length ? out : [1, -1];
  }

  _breakProp(i, def, dir, silent = false, p = null) {
    this._showProp(def, false);
    if (def.merged) this._showPane(def, false); // a light prop in the shared batches (src/destruct_registry.js light)
    if (def.coneIdx !== undefined && this.game.looseCones) {
      const lc = this.game.looseCones, body = lc.bodies[def.coneIdx];
      if (body) { body.active = false; body.p.y = -999; }
      for (const m of lc.meshes) { m.setMatrixAt(def.coneIdx, ZERO_MAT); m.instanceMatrix.needsUpdate = true; }
    }
    if (def.collider) {
      const s = this.game.physics.solids, k = s.indexOf(def.collider);
      if (k >= 0) s.splice(k, 1);
      if (this.nav) this.nav.patch(def.collider, D.navMargin);
    }
    this.shade?.prop(def, false, this._propMesh(def)); // its sun shadow and contact patch go too
    const look = D[def.kind] && D[def.kind].look;
    if (look && look.shards) {
      if (!silent) {
        const b = def.box, size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 0.1), hgt = Math.max(b.maxY - b.minY, 0.1);
        this.fx.shards(this._centre(def), null, size, hgt, dir, this._seed(i, 1), p);
      }
    } else this.fx.breakProp(def.collider || def.box, this._seed(i, 1), dir, silent, look, def.collider?.surface || null);
  }
  _propMesh(def) { return this.reg && this.reg.meshes ? this.reg.meshes.get(def.mat) : null; }
  // collapse (or restore) a prop's triangles in the twin batch
  _showProp(def, on) {
    const mesh = this.reg && this.reg.meshes && this.reg.meshes.get(def.mat);
    if (!mesh || !def.range) return;
    const [start, count, indexed] = def.range, g = mesh.geometry;
    const attr = indexed ? g.index : g.attributes.position, w = indexed ? 1 : 3;
    if (!def.saved) def.saved = attr.array.slice(start * w, (start + count) * w);
    if (on) attr.array.set(def.saved, start * w);
    else attr.array.fill(indexed ? attr.array[start] : 0, start * w, (start + count) * w);
    attr.addUpdateRange(start * w, count * w);
    attr.needsUpdate = true;
  }

  // collapse (or restore) a see-through pane's or a glassware's triangles in the merged batch it was built
  // into (def.merged: src/destruct_glass_scan.js mergedRange)
  _showPane(def, on) {
    if (def.extra) def.extra.forEach((m, k) => collapse(m, on, def.savedExtra ||= [], k));
    const m = def.merged;
    if (!m || !m.geo) return;
    const g = m.geo, attr = m.indexed ? g.index : g.attributes.position, w = m.indexed ? 1 : 3;
    const start = m.at * w, len = m.len * w;
    if (!len || !attr) return;
    if (!def.saved) def.saved = attr.array.slice(start, start + len);
    if (on) attr.array.set(def.saved, start);
    else attr.array.fill(m.indexed ? attr.array[start] : 0, start, start + len);
    attr.addUpdateRange(start, len);
    attr.needsUpdate = true;
  }

  _carPart(i, def, level, p, dir, silent = false, targetLevel = level) {
    const car = def.car, part = def.part;
    if (part.kind === 'tyre') this.game.fx?.holes?.off(car.col);
    this.cars.setPart(car, part, level, silent);
    if (silent && !(part.kind === 'vglass' && level === 1 && targetLevel === 1)) return;
    const centre = this._centre(def);
    const at = p || centre;
    if (part.kind === 'vglass') {
      if (level === 1) { this.fx.crack(i, at, this.cars.glassNormal(car, part.key), 0.38, i * 2.3); return; }
      this.fx.clearCracks(i);
      this.fx.shards(centre, null, 0.5, 0.35, dir, this._seed(i, level), p, TEMPERED);
    } else if (part.kind === 'lamp') this.fx.shards(centre, null, 0.25, 0.12, dir, this._seed(i, level), p);
  }

  // ------------------------------------------------------------------ queries
  // the impact material of a hit on a car box (for bullet-hole decals / impact effects), else null
  materialAt(solid, point, n) {
    if (!solid || !solid.vehicle || !this.cars) return null;
    const hit = this.cars.partAt(solid, point, n);
    if (!hit) return 'paint';
    return hit.key.startsWith('tyre') ? 'tyre' : hit.key === 'head' || hit.key === 'tail' ? 'lamp' : 'glass';
  }
  // ids and levels of everything not intact (tests / tools)
  snapshot() { return this.state.snapshot(); }
}
