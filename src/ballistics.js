// Simulated bullets: travel time, gravity drop, drag, penetration and damage falloff.
//   game.ballistics.fire({ origin, dir, def, owner, muzzle, dmgMul })  owner: the shooter's combatant id
//   game.ballistics.update(dt) once per frame, game.ballistics.reset() at round start.
// Each bullet is advanced in sub-steps of at most SHOT.maxStepTime seconds and every sub-step is a
// segment cast against the world (Physics.raycast) and the shooter's targets (game.roster.rayHit), so nothing
// tunnels. Bullets of a shooter this client does not own (another LAN player's) are visual only: the
// shooter decides hits.
import { sideOf } from './hit_feel.js';
import * as THREE from 'three';
import { BALLISTICS as C, clamp } from './config.js';
import { falloff } from './ballistics_math.js';
import { sampleFlight } from './ballistics_flight.js';
import { enterCover, leaveCover, ricochetSurface } from './ballistics_cover.js';
import { ricochet } from './ricochet_rule.js';
import { reportPasses } from './round_pass.js';
import { FlightDebug } from './ballistics_debug.js';
import { TRACER } from './config_gunfeel.js';
import { ROUNDS, SHOT } from './config_ballistics.js';
import { rulesOf, reflectFF, isRealistic } from './rules.js';
import { realDamage, realProfile, sampleQuad } from './ballistics_real.js';
import { REAL_FLIGHT } from './config_rules.js';
import { WIND } from './config_world.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
const _hit = {}, _end = {}, _body = { point: new THREE.Vector3(), candidate: { point: new THREE.Vector3() } };
const _from = { from: { x: 0, z: 0 } };
const _fly = { dx: 0, dy: 0, dz: 0, speed: 0, energy: 0, kind: '', calibre: '', owner: 0 };

// Direction and energy at the impact, shared by the reflection rule and its visual effect.
function fillFly(b, dx, dy, dz, waterDepth) {
  _fly.waterDepth = waterDepth;
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp > 1) { _fly.dx = b.vx / sp; _fly.dy = b.vy / sp; _fly.dz = b.vz / sp; _fly.speed = sp; }
  else { _fly.dx = dx; _fly.dy = dy; _fly.dz = dz; _fly.speed = sp; }
  const pace = b.pace > 0 ? b.pace : 0;
  _fly.energy = b.frac * pace * pace;
  _fly.tracked = true; _fly.glanced = b.glanced;
  _fly.kind = b.def && b.def.id || '';
  _fly.calibre = b.profile && b.profile.calibre || _fly.kind;
  _fly.owner = b.owner;
  return _fly;
}

function newBullet() {
  return {
    on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, def: null, owner: '', profile: null, pace: 1, dragRate: 0, gravity: 0, cover: null,
    coverTime: 0, coverSurface: '', exitX: 0, exitY: 0, exitZ: 0, nx: 0, ny: 0, nz: 0, bend: 0, turn: 0, frac: 1, dist: 0, age: 0,
    pens: 0, sy: 0, shot: 0, dmgMul: 1, tracer: true, sx: 0, sz: 0, offX: 0, offY: 0, offZ: 0, lx: 0, ly: 0, lz: 0, whiz: false,
  };
}

export class Ballistics {
  constructor(game) {
    this.game = game;
    this.pool = [];
    for (let i = 0; i < C.pool; i++) this.pool.push(newBullet());
    this._hitShot = -1; this._headShot = -1;
    this.debug = game.scene && typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('debug') === 'ballistics' ? new FlightDebug(game) : null;
  }

  reset() {
    this.debug?.reset();
    for (const b of this.pool) b.on = false;
    this._hitShot = -1; this._headShot = -1;
  }

  // number of bullets in flight (for tests / debugging)
  get live() { let n = 0; for (const b of this.pool) if (b.on) n++; return n; }

  fire(o) {
    const b = this._take(), def = o.def, dir = o.dir;
    const profile = def.calibre ? def : ROUNDS[def.id] || ROUNDS.ar;
    const v = profile.muzzleVel;
    b.on = true; b.def = def; b.owner = o.owner !== undefined ? o.owner : this.game.myId;
    b.x = o.origin.x; b.y = o.origin.y; b.z = o.origin.z;
    b.vx = dir.x * v; b.vy = dir.y * v; b.vz = dir.z * v;
    b.profile = profile; b.dragRate = profile.dragRate; b.gravity = profile.gravity; b.pace = 1; b.cover = null; b.frac = 1; b.dist = 0; b.age = 0; b.pens = 0; b.whiz = false;
    b.wet = false; b.botPassMask = 0; b.glanced = false; b.streak = null;
    b.shot = o.shot || 0; b.dmgMul = o.dmgMul || 1; b.tracer = o.tracer !== false;
    b.sx = o.origin.x; b.sy = o.origin.y; b.sz = o.origin.z;
    const m = o.muzzle || o.origin;
    b.offX = m.x - b.x; b.offY = m.y - b.y; b.offZ = m.z - b.z;
    b.lx = m.x; b.ly = m.y; b.lz = m.z;
    b.quad = false;
    const real = rulesOf(this.game).flight && realProfile(profile.calibre);
    if (real) this._real(b, real, dir);
    if (this.debug && b.owner === this.game.myId) this.debug.start(b);
    else if (this.debug?.round === b) this.debug.round = null;
    return b;
  }

  // realistic flight (src/ballistics_real.js): muzzle velocity of the round, launched at the sight's zero angle
  // above the aim line, quadratic drag against the map weather's steady wind, one gravity for every round
  _real(b, p, dir) {
    const h = Math.hypot(dir.x, dir.z), a = p.zeroAngle, ca = Math.cos(a), sa = Math.sin(a);
    const ux = h > 1e-9 ? dir.x / h : 0, uz = h > 1e-9 ? dir.z / h : 0;
    const dx = dir.x * ca - ux * dir.y * sa, dy = dir.y * ca + h * sa, dz = dir.z * ca - uz * dir.y * sa;
    const v = p.muzzleVel, w = WIND.presets[this.game.weather?.key] || WIND.presets.clear;
    b.quad = true; b.v0 = v; b.k = p.k; b.gravity = REAL_FLIGHT.gravity;
    b.windX = Math.cos(w.dir) * w.speed; b.windZ = Math.sin(w.dir) * w.speed;
    b.vx = dx * v; b.vy = dy * v; b.vz = dz * v;
  }

  _take() {
    let old = this.pool[0];
    for (const b of this.pool) { if (!b.on) return b; if (b.age > old.age) old = b; }
    return old;
  }

  update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.on) this._advance(b, dt);
    }
  }

  _advance(b, dt) {
    const life = b.quad ? REAL_FLIGHT.life : C.life;
    let left = Math.min(dt, life - b.age), zero = 0;
    while (left > 1e-9 && b.on) {
      const h = Math.min(left, SHOT.maxStepTime);
      const x = b.x, y = b.y, z = b.z;
      const inside = b.cover;
      const used = inside ? this._inside(b, h) : this._flight(b, h);
      if (b.tracer && !inside) this._tracer(b);
      if (inside) { b.lx = b.x; b.ly = b.y; b.lz = b.z; }
      this.debug?.segment(b, x, y, z);
      left -= used;
      if (b.quad && used <= 1e-9 && ++zero > 64) b.on = false;
      if (b.dist >= C.maxDist || b.y < (this.game.fx.water?.floor ?? -30)) b.on = false;
    }
    b.age += dt;
    if (b.age >= life) b.on = false;
  }

  _contact(b, dx, dy, dz, len, skip) {
    const g = this.game;
    _hit.pane = -1;
    const world = g.physics.raycast(b.x, b.y, b.z, dx, dy, dz, len, _hit, true, skip);
    const pane = g.destruct?.firstPane(b.x, b.y, b.z, dx, dy, dz, world ? _hit.t : len, _hit, skip);
    return world || pane;
  }

  _flight(b, h) {
    const g = this.game, x = b.x, y = b.y, z = b.z;
    if (b.quad) sampleQuad(b, h, _end); else sampleFlight(b, h, _end);
    const len = Math.hypot(_end.x - x, _end.y - y, _end.z - z);
    if (!len) { b.on = false; return h; }
    const dx = (_end.x - x) / len, dy = (_end.y - y) / len, dz = (_end.z - z) / len;
    const water = g.fx.water?.cast(x,y,z,dx,dy,dz,len);
    const atWater = water && water.start < 1e-7;
    const wet = atWater && !water.film; // a film on paving splashes but carries negligible drag
    const speed = wet ? Math.hypot(b.vx,b.vy,b.vz) : 0;
    const rate = wet ? b.profile.muzzleVel / SHOT.waterRange : b.dragRate;
    const cutoff = wet ? Math.max(0,(speed - b.profile.muzzleVel * SHOT.waterMinSpeed) / rate) : Infinity;
    // In liquid, exponential drag in time loses speed linearly per metre travelled.
    const travel = wet ? -speed * Math.expm1(-rate * h) / rate : len;
    const boundary = atWater ? water.end : water?.start ?? Infinity;
    const max = Math.min(travel, boundary, cutoff, C.maxDist - b.dist);
    const contact = this._contact(b, dx, dy, dz, max, null);
    const near = contact ? _hit.t : max;
    const R = g.roster;
    const body = R.rayHit(b.owner, x, y, z, dx, dy, dz, near, R.ff || this._reflect(), _body);
    const t = body ? body.t : near;
    if (atWater && !b.wet && water.surface && t > 0)
      g.fx.impact(_a.set(x,y,z), 0,1,0, 'water', !!b.def.vapor, null, fillFly(b,dx,dy,dz,water.depth));
    b.wet = !!atWater;
    let used;
    if (wet) {
      const keep = Math.max(SHOT.waterMinSpeed, 1-rate*t/speed);
      used = t === travel ? h : -Math.log(keep)/rate;
      b.vx *= keep; b.vy *= keep; b.vz *= keep; b.frac *= keep*keep;
    }
    g.looseCones?.shot(x,y,z,dx,dy,dz,t);
    const authority = !g.mp || R.isMine(b.owner);
    if (authority) {
      g.squad?.passingRound?.(b, x, y, z, dx, dy, dz, t, body?.c.id);
      if (g.mp) reportPasses(g, b, x, y, z, dx, dy, dz, t, body?.c.id);
    }
    const listener = R.local;
    // every client flies every round, so each hears its own crack; the flinch of a remote round comes by 'pass'
    if (!b.whiz && listener?.ent.alive && !(listener.ent.protectedUntil > g.time) && listener.id !== body?.c.id && R.hostile(b.owner, listener.id, false))
      this._whiz(b, listener.ent, x, y, z, dx, dy, dz, t, authority);
    if (body) {
      const owned = R.isMine(b.owner);
      const hiddenFromBot = owned && b.pens && R.get(b.owner)?.kind === 'bot' &&
        !g.physics.los(b.sx, b.sy, b.sz, body.point.x, body.point.y, body.point.z);
      if (owned && !hiddenFromBot) this._hit(b, body, dx, dz);
      else {
        b.on = false; b.x = body.point.x; b.y = body.point.y; b.z = body.point.z; b.dist += t;
        if (!hiddenFromBot && body.c.kind !== 'local' && body.zone !== 'turret') this._flesh(b, body.point, dx, dz);
      }
      return h;
    }
    b.dist += t;
    if (!wet && !contact && t === len) {
      b.x = _end.x; b.y = _end.y; b.z = _end.z;
      b.vx = _end.vx; b.vy = _end.vy; b.vz = _end.vz; b.pace = _end.pace;
      return h;
    }
    // Invert the fraction of the drag-integrated chord. Only contacts split a tick.
    if (!wet && b.quad) { used = h * t / len; sampleQuad(b, used, b); } // a near-straight chord: time in proportion
    else if (!wet) {
      const f = t / len;
      used = rate ? -Math.log1p(Math.expm1(-rate * h) * f) / rate : h * f;
      sampleFlight(b, used, b);
    }
    b.x = x + dx * t; b.z = z + dz * t;
    // Vertical faces have an exact horizontal arrival time. Keep the sampled
    // height unless the chord grazed the edge, where the swept contact wins.
    if (wet || !contact || _hit.ny || b.y < _hit.solid.minY || b.y > _hit.solid.maxY) b.y = y + dy * t;
    if (contact) this._entry(b, dx, dy, dz);
    else if (wet && water.bed && t === boundary) {
      b.on = false;
      g.fx.impact(_a.set(b.x,b.y,b.z), 0,1,0, 'dirt', false, null, fillFly(b,dx,dy,dz));
    }
    else if (t === cutoff || b.dist >= C.maxDist) b.on = false;
    return used;
  }

  _entry(b, dx, dy, dz) {
    const g = this.game, c = _hit.solid, pane = _hit.pane;
    const surface = pane >= 0 ? 'glass' : c.surface;
    this.debug?.mark(b, false);
    _a.set(b.x, b.y, b.z);
    g.fx.impact(_a, _hit.nx, _hit.ny, _hit.nz, surface, !!b.def.vapor, c, fillFly(b, dx, dy, dz));
    if (pane < 0) g.destruct?.worldHit(b, c, _a, dx, dy, dz);
    else if (g.roster.isMine(b.owner)) g.destruct.damage(pane, b.def.dmg * b.frac * b.dmgMul, _a, _n.set(dx, dy, dz));
    if (enterCover(b, c, surface, _hit, dx, dy, dz)) return;
    if (b.glanced) { b.on = false; return; }
    const input = fillFly(b, dx, dy, dz);
    input.x = b.x; input.y = b.y; input.z = b.z;
    input.nx = _hit.nx; input.ny = _hit.ny; input.nz = _hit.nz;
    input.surface = ricochetSurface(surface, c);
    const glance = ricochet(input);
    if (!glance.bounce) { b.on = false; return; }
    b.glanced = true; b.tracer = true;
    b.vx = glance.dx * glance.speed; b.vy = glance.dy * glance.speed; b.vz = glance.dz * glance.speed;
    b.frac = glance.energy; b.pace = 1;
    b.x += _hit.nx * SHOT.exitSkin; b.y += _hit.ny * SHOT.exitSkin; b.z += _hit.nz * SHOT.exitSkin;
  }

  _inside(b, h) {
    const used = Math.min(h, b.coverTime), speed = Math.hypot(b.vx, b.vy, b.vz);
    const dx = b.vx / speed, dy = b.vy / speed, dz = b.vz / speed, len = speed * used;
    // A second solid can begin inside a crate (a crate flush against masonry).
    // A buried contact stops the round at that face and still damages the prop.
    if (this._contact(b, dx, dy, dz, len, b.cover) && _hit.t < len) {
      const t = _hit.t;
      b.x += dx * t; b.y += dy * t; b.z += dz * t; b.dist += t;
      this._entry(b, dx, dy, dz); b.on = false; b.cover = null;
      return used;
    }
    b.x += b.vx * used; b.y += b.vy * used; b.z += b.vz * used;
    b.dist += len; b.coverTime -= used;
    if (b.coverTime <= 0) {
      b.x = b.exitX; b.y = b.exitY; b.z = b.exitZ;
      this.game.fx.impact(_a.set(b.x, b.y, b.z), b.nx, b.ny, b.nz, b.coverSurface, false, b.cover, fillFly(b, dx, dy, dz));
      this.debug?.mark(b, true);
      leaveCover(b);
    }
    return used;
  }

  _flesh(b, p, dx, dz) {
    _n.set(-dx, 0, -dz);
    if (_n.lengthSq() < 1e-8) _n.set(0, 0, 1);
    _n.normalize();
    this.game.fx.impact(p, _n.x, 0, _n.z, 'flesh', false, null, fillFly(b, dx, 0, dz));
  }

  // h: { c, t, zone, point } from roster.rayHit
  _hit(b, h, dx, dz) {
    const g = this.game, d = b.def, c = h.c;
    if (h.zone === 'drone') {
      const dmg = d.dmg * falloff(d, b.dist + h.t) * b.frac * b.dmgMul;
      b.on = false; b.dist += h.t;
      b.x = h.point.x; b.y = h.point.y; b.z = h.point.z;
      if (this._reflect() && !g.roster.hostile(b.owner, c.id, false)) { g.hit(b.owner, dmg, 'body', h.point, d.id, b.owner, { reflected: true }); return; }
      g.hit(c.id, dmg, 'drone', h.point, d.id, b.owner, { drone: true });
      return;
    }
    const dd = rulesOf(g).damage ? realDamage(d) : d; // realistic lethality table (src/config_rules.js)
    const zm = h.zone === 'head' ? dd.head : h.zone === 'limb' ? dd.limb : 1;
    const dmg = dd.dmg * zm * falloff(dd, b.dist + h.t) * b.frac * b.dmgMul;
    b.on = false; b.dist += h.t;
    b.x = h.point.x; b.y = h.point.y; b.z = h.point.z;
    if (this._reflect() && !g.roster.hostile(b.owner, c.id, false)) { g.hit(b.owner, dmg, 'body', h.point, d.id, b.owner, { reflected: true }); return; }
    if (h.zone === 'turret') { const k = Math.hypot(dx, dz) || 1; g.fx.impact(h.point, -dx / k, 0, -dz / k, 'metal', false); g.hit(c.id, dmg, 'turret', h.point, d.id, b.owner); return; } // a sentry (src/streaks_play.js)
    if (c.kind === 'local') {
      _from.from.x = b.sx; _from.from.z = b.sz;
      g.hit(c.id, dmg, h.zone, h.point, d.id, b.owner, _from); return;
    }
    if (!b.pens || b.owner !== g.myId) this._flesh(b, h.point, dx, dz);
    if (b.owner === g.myId && g.state === 'live' && c.ent.alive) {
      const ar = g.arsenal;
      if (b.shot !== this._hitShot) { ar.hits++; this._hitShot = b.shot; }
      if (h.zone === 'head' && b.shot !== this._headShot) { ar.heads++; this._headShot = b.shot; }
      ar.dealt += dmg;
    }
    g.hit(c.id, dmg, h.zone, h.point, d.id, b.owner, b.pens ? { covered:true } : undefined);
  }

  // realistic team play with friendly fire on: a teammate stops the round and the shooter takes the damage
  _reflect() { return reflectFF(this.game); }

  _whiz(b, p, px, py, pz, dx, dy, dz, maxT, owned = true) {
    if (b.whiz || !p.head) return;
    p.head(_b);
    const t = (_b.x - px) * dx + (_b.y - py) * dy + (_b.z - pz) * dz;
    if (t < 0 || t > maxT) return;
    const cx = px + dx * t, cy = py + dy * t, cz = pz + dz * t;
    const mx = cx - _b.x, my = cy - _b.y, mz = cz - _b.z;
    if (mx * mx + my * my + mz * mz > C.passHear * C.passHear) return;
    const distance = Math.hypot(mx, my, mz), flinch = owned && distance <= C.whizDist;
    if (isRealistic(this.game)) {
      if (!this.game.physics.los(_b.x, _b.y, _b.z, cx, cy, cz)) return;
      if (flinch && p.nearMiss) p.nearMiss(1 - distance / C.whizDist, sideOf(mx, mz, p.yaw));
    } else if (flinch && p.nearMiss && this.game.physics.los(_b.x, _b.y, _b.z, cx, cy, cz)) {
      p.nearMiss(1 - distance / C.whizDist, sideOf(mx, mz, p.yaw));
    }
    b.whiz = true;
    this.game.audio.whiz(clamp((mx * Math.cos(p.yaw) - mz * Math.sin(p.yaw)) * 1.5, -1, 1), distance, cx, cy, cz, Math.hypot(b.vx, b.vy, b.vz));
  }

  // streak from where the bullet was drawn last frame to where it is now; it starts at the muzzle
  // and converges onto the true path over the first few metres
  _tracer(b) {
    const k = b.on && !b.pens && !b.glanced ? Math.max(0, 1 - b.dist / C.tracerConverge) : 0;
    _b.set(b.x + b.offX * k, b.y + b.offY * k, b.z + b.offZ * k);
    _a.set(b.lx, b.ly, b.lz);
    if (b.def.vapor && this.game.trails) this.game.trails.add(_a, _b, k > 0);
    const l = _a.distanceTo(_b);
    const exposure = Math.min(TRACER.length, Math.hypot(b.vx,b.vy,b.vz)*TRACER.shutter);
    if (l > exposure) _a.lerp(_b, 1 - exposure/l);
    b.lx = _b.x; b.ly = _b.y; b.lz = _b.z;
    const pellet = b.def.pellets > 1;
    b.streak = this.game.fx.tracer(_a,_b,pellet ? TRACER.pelletWidth : TRACER.width,
      pellet ? TRACER.pelletLife : TRACER.life,null,b,b.streak);
  }
}
