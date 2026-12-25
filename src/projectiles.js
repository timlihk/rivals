// Projectiles in flight (moved out of main.js): GOLIATH rockets (slight drop, smoke trail, big blast),
// plasma bolts (straight, energy hit) and crossbow bolts (real drop; they stay stuck in what they hit).
// Frost orbs, ricochet discs and homing rockets add their own behaviour from projectile_kinds.js.
// owner: the shooter's combatant id. The owner's client resolves hits on the shooter's targets
// (roster.rayHit); other clients fly a visual copy that just stops on whatever it meets.
// LAN: the player's shots carry an id ('proj' id, s); when one of their rockets blows up the owner sends
// 'pboom' { id, p, s } and the other side's copy (keyed by s and id), if still flying, explodes there.
// A remote copy is flown forward by the message's age on arrival (advance(), net_sync.js ffSeconds).
import * as THREE from 'three';
import { hookTree } from './gi_shader.js';
import { EFFECTS, NET } from './config.js';
import { ROCKET_TRAIL as TRAIL } from './fx_look.js';
import { TILE } from './fx_atlas.js';
import { buildArrow, buildBolt, buildRocket } from './models.js';
import { compileAsyncCapped } from './load_warm.js';
import { blast } from './blast.js';
import { isArmed, impactDamage } from './ballistics_arm.js';
import { KIND_LIFE, isSpecialKind, kindMesh, kindUpdate, discBounce, kindDamage, canHitShooter, kindHitFx } from './projectile_kinds.js';

const _hit = {}, _v = new THREE.Vector3(), _dir = new THREE.Vector3(), _h = new THREE.Vector3();
const _fly = { dx: 0, dy: 0, dz: 0, speed: 0, energy: 1, kind: '', calibre: '', owner: 0 };
function flyOf(p) {
  _fly.dx = _dir.x; _fly.dy = _dir.y; _fly.dz = _dir.z; _fly.speed = p.vel.length();
  _fly.energy = 1; _fly.kind = p.kind; _fly.calibre = p.kind; _fly.owner = p.owner;
  return _fly;
}
const NEG_Z = new THREE.Vector3(0, 0, -1);
const LIFE = { rocket: 6, bolt: 2.2, arrow: 4 };
const PLASMA = [0.5, 3.4, 2.2], PLASMA_HIT = [0.5, 3.2, 2.0];
const SKIN = 0.05;
const r2 = (v) => Math.round(v * 100) / 100;

// rockets and homing rockets blow up on contact and at the end of their life
const explodes = (p) => p.kind === 'rocket' || p.kind === 'homing';

export class Projectiles {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.stuck = [];
    this.nextId = 1;
  }

  // target: combatant id a homing rocket chases. id: LAN id (remote copies use the shooter's)
  spawn(kind, pos, vel, def, owner, target = null, id = 0) {
    const g = this.game, mesh = this._mesh(kind);
    mesh.traverse((o) => { o.userData.noAO = true; if (o.isMesh) o.castShadow = kind === 'arrow'; });
    mesh.position.copy(pos);
    mesh.quaternion.setFromUnitVectors(NEG_Z, _dir.copy(vel).normalize());
    g.scene.add(mesh);
    const p = { id: id || (g.roster.isMine(owner) ? this.nextId++ : 0), kind, def, mesh, pos: pos.clone(), vel: vel.clone(), life: LIFE[kind] || KIND_LIFE[kind] || 3, trail: 0, owner, target, bounces: 0, age: 0, travel: 0 };
    this.list.push(p);
    return p;
  }

  // fly one projectile on its own for t s (a remote copy catching up with the shooter's real one)
  advance(p, t) {
    for (let left = t; left > 1e-4; left -= NET.ffStep) {
      if (this._tick(p, Math.min(NET.ffStep, left))) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); return; }
    }
  }

  // another player's rocket (shooter s) went off on their screen
  boom(s, id, at, quiet = false) {
    const i = this.list.findIndex((p) => p.owner === s && p.id === id && !this.game.roster.isMine(s));
    if (i < 0) return;
    const p = this.list[i];
    this.list.splice(i, 1);
    p.pos.set(at[0], at[1], at[2]);
    if (!isArmed(p.travel, p.def)) { this.game.scene.remove(p.mesh); return; } // never armed: no blast
    this._end(p, quiet ? null : p.pos, null);
  }

  // One template per kind, built on first use; each shot gets a clone that shares its geometry and
  // materials (nothing here disposes or edits them), so firing builds no new geometry.
  _mesh(kind) {
    const cache = this._templates || (this._templates = new Map());
    let t = cache.get(kind);
    if (!t) { t = this._build(kind); cache.set(kind, t); }
    return t.clone();
  }

  _build(kind) {
    const g = this.game;
    if (kind === 'arrow') return buildArrow(g.MM);
    if (isSpecialKind(kind)) return kindMesh(g, kind);
    if (kind !== 'rocket') return buildBolt(PLASMA, g.S.glow);
    const mesh = buildRocket(g.MM);
    const sm = new THREE.SpriteMaterial({ map: g.S.glow, color: new THREE.Color(3.5, 1.8, 0.5), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const fl = new THREE.Sprite(sm);
    fl.scale.set(0.7, 0.7, 1); fl.position.z = 0.22;
    mesh.add(fl);
    return mesh;
  }

  async warm(target, allowSpecial = false, deadlineMs = 1000) {
    const g = this.game, r = g?.renderer;
    if (!r || !g.scene || !g.camera) return false;
    const kinds = allowSpecial ? ['rocket', 'bolt', 'arrow', 'frost', 'disc', 'homing'] : ['rocket', 'bolt', 'arrow'];
    const tmp = new THREE.Group();
    if (typeof g.camera.getWorldDirection === 'function') {
      g.camera.getWorldDirection(_dir);
      tmp.position.copy(g.camera.position).addScaledVector(_dir, 1.5);
    }
    tmp.scale.setScalar(1e-4);
    tmp.userData.noAO = true;
    for (const k of kinds) {
      const m = this._mesh(k);
      m.traverse(o => { o.userData.noAO = true; if (o.isMesh || o.isSprite) { o.frustumCulled = false; if (o.isMesh) o.castShadow = k === 'arrow'; } });
      tmp.add(m);
    }
    if (g.gi) hookTree(tmp);
    g.scene.add(tmp);
    const prev = r.getRenderTarget();
    try {
      await compileAsyncCapped(r, tmp, g.camera, target, deadlineMs, g.scene);
      if (target) { r.setRenderTarget(target); r.render(g.scene, g.camera); }
      return true;
    } catch { return false; }
    finally { r.setRenderTarget(prev); g.scene.remove(tmp); }
  }

  clear() {
    for (const p of this.list) this.game.scene.remove(p.mesh);
    for (const m of this.stuck) this.game.scene.remove(m);
    this.list.length = 0; this.stuck.length = 0;
  }

  update(dt) {
    const fx = this.game?.fx;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (this._tick(p, dt)) this.list.splice(i, 1);
      else if (explodes(p) && fx?.trackRocket) fx.trackRocket(p.pos, p.vel, p.id || i + 1);
    }
  }

  // one step of one projectile; true when it is finished (the caller takes it off the list)
  _tick(p, dt) {
    p.life -= dt;
    p.vel.y -= (p.def.gravity || 0) * dt;
    if (this._step(p, dt)) return true;
    if (p.life <= 0) { this._end(p, explodes(p) ? p.pos : null, null); return true; }
    if (p.kind !== 'bolt' && p.kind !== 'disc') p.mesh.quaternion.setFromUnitVectors(NEG_Z, _dir.copy(p.vel).normalize());
    if (p.kind === 'rocket') this._trail(p, dt);
    else if (isSpecialKind(p.kind)) kindUpdate(this, p, dt);
    return false;
  }

  // cast this frame's segment; returns true when the projectile is finished
  _step(p, dt) {
    const g = this.game, sp = p.vel.length(), step = sp * dt;
    const dx = p.vel.x / sp, dy = p.vel.y / sp, dz = p.vel.z / sp;
    let maxT = step, world = false, who = null, zone = null, point = null;
    if (g.physics.raycast(p.pos.x, p.pos.y, p.pos.z, dx, dy, dz, step + SKIN, _hit)) { maxT = Math.max(0, _hit.t - SKIN); world = true; }
    // an armed rocket crossing a hut that has been blown open bursts among what is left in it (src/struct_fire.js snag)
    let snag = false;
    if (explodes(p) && isArmed(p.travel, p.def)) { const st = g.destruct?.struct?.snag?.(p.pos.x, p.pos.y, p.pos.z, dx, dy, dz, maxT) ?? -1; if (st >= 0 && st < maxT) { maxT = st; world = true; snag = true; } }
    // the shooter's targets, plus the shooter itself for a disc that has bounced (its own client only)
    const R = g.roster, h = R.rayHit(p.owner, p.pos.x, p.pos.y, p.pos.z, dx, dy, dz, maxT);
    if (h) { maxT = h.t; who = h.c; zone = h.zone; point = h.point; }
    const sc = canHitShooter(p) && R.isMine(p.owner) ? R.get(p.owner) : null;
    const sh = sc && sc.ent && sc.ent.raycast(p.pos.x, p.pos.y, p.pos.z, dx, dy, dz, maxT);
    if (sh) { maxT = sh.t; who = sc; zone = sh.zone; point = sh.point; }
    const water=g.fx.water;
    const wet=water?.path(p.pos.x,p.pos.y,p.pos.z,dx,dy,dz,who ? maxT : world ? Math.min(step,_hit.t) : step);
    if (water && water.entry<Infinity) {
      _v.copy(p.pos).addScaledVector(_dir.set(dx,dy,dz),water.entry);
      g.fx.impact(_v,0,1,0,'water',false);
    }
    if (!who && !world) {
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.travel += step;
      if (wet) p.vel.multiplyScalar(Math.exp(-wet));
      return false;
    }
    _v.set(p.pos.x + dx * maxT, p.pos.y + dy * maxT, p.pos.z + dz * maxT);
    _dir.set(dx, dy, dz);
    if (explodes(p)) {
      // a rocket that has not flown its arming distance only hits what it touches: no blast at all
      const armed = isArmed(p.travel + maxT, p.def);
      if (armed) this._end(p, _v.addScaledVector(_dir, -0.15), world && !who && !snag ? _hit : null);
      else {
        if (who) this._impact(p, who, zone, _v);
        else g.fx.impact(_v, _hit.nx, _hit.ny, _hit.nz, _hit.solid ? _hit.solid.surface : 'wood', false, _hit.solid, flyOf(p));
        g.scene.remove(p.mesh);
      }
      return true;
    }
    if (!who && discBounce(g, p, _hit)) { p.pos.copy(_v); p.mesh.position.copy(_v); return false; }
    if (who && who.kind === 'local') this._hitPlayer(p, who, _v);
    else if (who) this._hitBot(p, who, zone, point);
    else this._hitWorld(p, _v);
    if (!(p.kind === 'arrow' && !who)) g.scene.remove(p.mesh);
    return true;
  }

  _end(p, at, surf) {
    const g = this.game;
    g.scene.remove(p.mesh);
    if (!at) return;
    if (g.mp && p.id && g.roster.isMine(p.owner)) g.net.send({ t: 'pboom', id: p.id, s: p.owner, p: [r2(at.x), r2(at.y), r2(at.z)] });
    const d = p.def;
    blast(this.game, at, { radius: d.radius, dmg: d.dmg, owner: p.owner, weapon: d.id, selfMul: d.selfMul ?? 0.5, big: true, normal: surf ? { x: surf.nx, y: surf.ny, z: surf.nz } : null });
  }

  // an unarmed round that hit a body: direct damage only, no blast (src/ballistics_arm.js)
  _impact(p, c, zone, at) {
    const g = this.game, d = p.def, mul = c.id === p.owner ? 1 : g.roster.dmgMul(p.owner);
    const zm = zone === 'head' ? d.head : zone === 'limb' ? d.limb : 1;
    g.fx.energyHit(at, -_dir.x, -_dir.y, -_dir.z, PLASMA_HIT);
    g.audio.special('thunk', g.distTo(at.x, at.z), g.panTo(at.x, at.z));
    if (c.kind === 'local') {
      if (!g.roster.isMine(p.owner) || g.state !== 'live') return;
      g.hit(c.id, impactDamage(d) * zm * mul, zone, at, d.id, p.owner, {});
      return;
    }
    if (!g.roster.isMine(p.owner)) return;
    const ar = g.arsenal;
    if (p.owner === g.myId) { ar.hits++; if (zone === 'head') ar.heads++; ar.dealt += impactDamage(d) * zm * mul; }
    g.hit(c.id, impactDamage(d) * zm * mul, zone, at, d.id, p.owner, {});
  }

  // a bot: the AI, a remote human's puppet, or the AI's own disc coming back (c: the victim's combatant)
  _hitBot(p, c, zone, point) {
    const g = this.game, d = p.def, ar = g.arsenal;
    const dmg = kindDamage(p) * (zone === 'head' ? d.head : zone === 'limb' ? d.limb : 1) * (c.id === p.owner ? 1 : g.roster.dmgMul(p.owner));
    if (p.kind === 'arrow') this._arrowFlesh(point);
    else if (isSpecialKind(p.kind)) kindHitFx(g, p, point, -_dir.x, -_dir.y, -_dir.z);
    else g.fx.energyHit(point, -_dir.x, -_dir.y, -_dir.z, PLASMA_HIT);
    if (!g.roster.isMine(p.owner)) return;
    if (p.owner === g.myId) { ar.hits++; if (zone === 'head') ar.heads++; ar.dealt += dmg; }
    g.hit(c.id, dmg, zone, point, d.id, p.owner, { chill: p.kind === 'frost' && c.id !== p.owner });
  }

  // the local player: an enemy's shot, or the player's own disc coming back
  _hitPlayer(p, c, at) {
    const g = this.game, pl = c.ent, d = p.def;
    if (p.kind === 'arrow') this._arrowFlesh(at);
    else if (isSpecialKind(p.kind)) kindHitFx(g, p, at, -_dir.x, -_dir.y, -_dir.z);
    else g.fx.energyHit(at, -_dir.x, -_dir.y, -_dir.z, PLASMA_HIT);
    if (!g.roster.isMine(p.owner) || g.state !== 'live') return;
    const zone = pl.hitZone(at.y), zm = zone === 'head' ? d.head : zone === 'limb' ? d.limb : 1;
    const self = p.owner === c.id, sc = g.roster.get(p.owner), mul = self ? 1 : g.roster.dmgMul(p.owner);
    if (self) g.lastHurtInfo = { weapon: d.id, self: true };
    g.hit(c.id, kindDamage(p) * zm * mul, zone, at, d.id, p.owner, { chill: p.kind === 'frost', from: sc && sc.ent ? sc.ent.body : pl.body });
  }

  _hitWorld(p, at) {
    const g = this.game;
    if (isSpecialKind(p.kind)) { kindHitFx(g, p, at, _hit.nx, _hit.ny, _hit.nz); return; }
    if (p.kind !== 'arrow') {
      g.fx.energyHit(at, _hit.nx, _hit.ny, _hit.nz, PLASMA_HIT);
      g.fx.decal(at, _hit.nx, _hit.ny, _hit.nz, 0.16, g.D.scorch);
      return;
    }
    // the bolt buries its head in the surface and stays there, shaft along its flight
    p.mesh.position.copy(at).addScaledVector(_dir, EFFECTS.boltSink);
    p.mesh.quaternion.setFromUnitVectors(NEG_Z, _dir);
    this.stuck.push(p.mesh);
    if (this.stuck.length > EFFECTS.stuckBolts) g.scene.remove(this.stuck.shift());
    g.fx.impact(at, _hit.nx, _hit.ny, _hit.nz, _hit.solid ? _hit.solid.surface : 'wood', false, _hit.solid, flyOf(p));
    g.audio.special('thunk', g.distTo(at.x, at.z), g.panTo(at.x, at.z));
  }

  _arrowFlesh(at) {
    const g = this.game;
    g.fx.sparks(at, _v.set(-_dir.x, 0.3, -_dir.z), 4, this._red || (this._red = new THREE.Color(0.6, 0.05, 0.03)));
    g.audio.special('thunk', g.distTo(at.x, at.z), g.panTo(at.x, at.z));
  }

  // thick white motor smoke that hangs in the air, and the glowing exhaust
  _trail(p, dt) {
    const fx = this.game.fx;
    // Puffs are laid by distance flown (a fast rocket used to leave a row of separate beads), each as wide as
    // the gap to the next, in the photographed smoke of the particle atlas, lit and blown like any other smoke.
    const gap = TRAIL.gap[fx.quality] || TRAIL.gap.tablet, sp = p.vel.length(), G = TRAIL.glow;
    _dir.copy(p.vel).divideScalar(sp || 1);
    const smoke = this._smoke || (this._smoke = new THREE.Color(...TRAIL.color));
    const wind = fx.sourceWind ? fx.sourceWind(p.pos) : 1, open = fx.sourceOpen ? fx.sourceOpen(p.pos) : 1;
    p.trail -= sp * dt;
    for (let back = -p.trail, n = 0; p.trail <= 0 && n < 8; p.trail += gap, back -= gap, n++) {
      _v.copy(p.pos).addScaledVector(_dir, -0.3 - Math.max(0, back));
      const r = () => (Math.random() - 0.5) * TRAIL.spread;
      fx.spawn({ pos: _v, vel: _h.set(-_dir.x * TRAIL.kick + r(), -_dir.y * TRAIL.kick + r() + TRAIL.rise, -_dir.z * TRAIL.kick + r()), life: TRAIL.life[0] + Math.random() * TRAIL.life[1],
        size0: gap * TRAIL.size0, size1: TRAIL.size1[0] + Math.random() * TRAIL.size1[1], color: smoke, alpha: TRAIL.alpha, drag: TRAIL.drag, hold: TRAIL.hold,
        tile: n & 1 ? TILE.billow : TILE.vapour, rotVel: (Math.random() - 0.5) * 1.2, gravity: -0.12, wind, open, warm: 0.5, warmDur: 0.12 });
    }
    if (p.trail <= 0) p.trail = gap; // a long stall: do not owe the rest
    _v.copy(p.pos).addScaledVector(_dir, -0.3);
    fx.spawn({ pos: _v, life: G.life, size0: G.size[0], size1: G.size[1], color: this._glow || (this._glow = new THREE.Color(...G.color)), additive: true, map: fx.S.glow });
  }
}
