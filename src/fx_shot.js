// What a shot looks like from outside the gun, for every shooter: the local player (first person: only
// the world light, smoke and barrel heat here; the flash and cases come from src/viewmodel_fx.js) and every
// remote player or bot (third person: a varied 1-2 frame flash, its light, smoke, cases from the port).
// Barrel heat builds with sustained fire per shooter and lets a thin wisp curl up from the muzzle once the
// shooting stops, drifting with the wind (Particles.wind, set from the weather in fx.js).
import * as THREE from 'three';
import { WORLD_FLASH, MUZZLE_LIGHT, muzzleWorldPeak } from './muzzle_light.js';
import { MUZZLE_LIGHT_TUNE } from './config_lighting.js';
import { FLASH, GUNS, SMOKE } from './config_gunfeel.js';
import { TILE } from './fx_atlas.js';
import { castThis } from './gun_rules.js';
import { tierValue, FX_TABLET } from './config_fx_tablet.js';
import { isLookHigh, FLASH_SEEN, flashSeen } from './fx_look.js';

const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _mLive = new THREE.Vector3();
const _st = { known: false, alive: true, life: null, weapon: null, ent: null };
const UP = new THREE.Vector3(0, 1, 0);
const O = { pos: _p, vel: _v, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0, tile: 0, stretch: 0, frames: 0, rotVel: 0, wind: 0, rot: undefined, fadeIn: 0, open: 1, warm: 0, warmDur: 0.15 };
const SMOKE_COL = new THREE.Color(0.62, 0.62, 0.62), WISP_COL = new THREE.Color(0.7, 0.7, 0.72);
const HEATS = 24; // shooters tracked for barrel heat at once
const MAX_STEP = 0.1; // s, the largest dt one update may advance
const _hitProbe = {};
const WARM = new THREE.Color(...MUZZLE_LIGHT_TUNE.warmTint), _fc = new THREE.Color(), _core = new THREE.Color();
const COLS = {};
for (const [k, f] of Object.entries(FLASH)) {
  const light = new THREE.Color(Math.min(1, f.col[0] / 3), Math.min(1, f.col[1] / 3), Math.min(1, f.col[2] / 3));
  if (!f.ring) light.lerp(WARM, MUZZLE_LIGHT_TUNE.warmBlend);
  COLS[k] = { flash: new THREE.Color(f.col[0], f.col[1], f.col[2]), light };
}

// Nearest wall distance around the muzzle (only runs on shot events, 0 cost at rest).
function muzzleClearance(ph, p, d, r, u) {
  const reach = MUZZLE_LIGHT_TUNE.clearanceProbe;
  if (!ph || typeof ph.raycast !== 'function') return reach;
  let near = reach;
  const cast = (dx, dy, dz) => { if (ph.raycast(p.x, p.y, p.z, dx, dy, dz, near, _hitProbe) && _hitProbe.t < near) near = _hitProbe.t; };
  cast(d.x, d.y, d.z);
  cast(r.x, r.y, r.z);
  cast(-r.x, -r.y, -r.z);
  cast(u.x, u.y, u.z);
  return near;
}

function opts() {
  O.additive = false; O.gravity = 0; O.drag = 0; O.stretch = 0; O.frames = 0; O.rotVel = 0; O.wind = 0; O.rot = undefined; O.fadeIn = 0; O.alpha = 1;
  O.open = 1; O.warm = 0; O.warmDur = 0.15;
  return O;
}
const frames = (f) => f.frames[0] + Math.floor(Math.random() * (f.frames[1] - f.frames[0] + 1));

export class ShotFx {
  constructor(fx) {
    this.fx = fx;
    this.heat = [];
    for (let i = 0; i < HEATS; i++) this.heat.push({ id: null, life: null, weapon: null, heat: 0, since: 99, x: 0, y: 0, z: 0, acc: 0 });
    this.tokens = 1; // barrel-heat wisps per second, all shooters together (see update)
    this.q = null;
    this.wispRate = tierValue(FX_TABLET.wisps, 'high', undefined, false);
    this._gen = 0;
    this._jobs = [];
    this._ejectFn = (job) => {
      if (!job) return;
      try {
        if (job.gen !== this._gen) return;
        this._state(job.id, _st);
        if (_st.known) {
          if (!_st.alive) return;
          if (_st.life !== null && job.life !== null && _st.life !== job.life) return;
          if (_st.weapon !== null && job.weapon !== null && _st.weapon !== job.weapon) return;
          const ent = _st.ent;
          if (ent) {
            if (typeof ent.model?.muzzleWorld === 'function') {
              ent.model.muzzleWorld(_mLive);
              if (Number.isFinite(_mLive.x + _mLive.y + _mLive.z)) job.m.copy(_mLive);
            }
            if (Number.isFinite(ent.yaw)) {
              const pitch = Number.isFinite(ent.pitch) ? ent.pitch : 0, cp = Math.cos(pitch);
              job.d.set(-Math.sin(ent.yaw) * cp, Math.sin(pitch), -Math.cos(ent.yaw) * cp).normalize();
            }
            if (ent.body) {
              job.vx = ent.body.vx || 0;
              job.vz = ent.body.vz || 0;
            }
          }
        }
        this._eject(job.m, job.d, job.vx, job.vz, job.g);
      } finally {
        job.id = null; job.life = null; job.weapon = null; job.g = null;
        this._jobs.push(job);
      }
    };
  }

  _takeJob() {
    return this._jobs.pop() || { id: null, life: null, weapon: null, gen: 0, m: new THREE.Vector3(), d: new THREE.Vector3(), vx: 0, vz: 0, g: null };
  }

  _state(id, out) {
    const g = this.fx.game;
    const c = id != null && g?.roster?.get ? g.roster.get(id) : null;
    if (c) {
      out.known = true;
      out.ent = c.ent || null;
      out.life = Number.isFinite(c.life) ? c.life : (Number.isFinite(c.ent?.life) ? c.ent.life : null);
      out.alive = c.ent ? c.ent.alive !== false : true;
      out.weapon = c.kind === 'local' ? (g.arsenal?.current ?? null) : (c.ent?.current ?? null);
      return out;
    }
    if (g && id != null && g.myId !== undefined && id === g.myId && (g.player || g.arsenal)) {
      out.known = true;
      out.ent = g.player || null;
      out.life = Number.isFinite(g.player?.life) ? g.player.life : null;
      out.alive = g.player ? g.player.alive !== false : true;
      out.weapon = g.arsenal?.current ?? null;
      return out;
    }
    out.known = false; out.alive = true; out.life = null; out.weapon = null; out.ent = null;
    return out;
  }

  // The wisp budget of this graphics tier: without it 24 hot shooters asked for 24 * SMOKE.wispRate = 336
  // puffs a second of 1.2-2 s life, which is the whole particle pool of a tablet and all of its fill rate.
  setQuality(q) { this.q = q; this.wispRate = tierValue(FX_TABLET.wisps, q, undefined, false); }

  // o: { id, weapon, muzzle, dir, firstPerson, vx, vz }  (dir unit; vx / vz shooter velocity for the cases)
  fire(o) {
    const g = GUNS[o.weapon], f = g && g.flash ? FLASH[g.flash] : null;
    if (!f) return;
    const fx = this.fx, m = o.muzzle, d = o.dir;
    _r.crossVectors(d, UP); if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0); _r.normalize();
    _u.crossVectors(_r, d);
    const col = COLS[g.flash];
    const wet = fx.game?.mapKey === 'pier';
    if (f.light > 0 && (o.firstPerson || (fx.remoteMuzzles && fx.game?.camera?.position.distanceToSquared(m) <= WORLD_FLASH.remoteRangeSq))) {
      _w.copy(m).addScaledVector(d, 0.12);
      const clearance = muzzleClearance(fx.physics, _w, d, _r, _u);
      const peak = muzzleWorldPeak(f.light, {
        exposure: fx.game?.renderer?.toneMappingExposure,
        clearance,
        firstPerson: !!o.firstPerson,
        pier: wet,
        heavy: g.flash === 'launcher',
      });
      fx.flash(_w, col.light, peak, Math.min(f.lightDist, WORLD_FLASH.range),
        f === FLASH.suppressed ? MUZZLE_LIGHT.suppressedSeconds : MUZZLE_LIGHT.seconds, !!o.firstPerson, o.firstPerson ? 2 : 1);
    }
    if (!o.firstPerson) this._flash(m, d, f, col.flash);
    if (f.smoke > 0) this._puff(m, d, f, !!o.firstPerson);
    this._state(o.id, _st);
    const life = o.life !== undefined ? o.life : _st.life;
    const heat = this._heat(o.id, life, o.weapon, m, f.heat);
    if (o.firstPerson) this.localHeat = heat;
    if (!o.firstPerson && g.casing) this._case(o, g, life);
  }

  // third-person flash: a star facing the camera plus jets along the barrel (or out of a muzzle brake)
  _flash(m, d, f, col0) {
    const p = this.fx.particles, real = f.size * (0.75 + Math.random() * 0.5) * 1.6;
    // Seen from outside, in daylight, the flash has to beat a sunlit wall: brighter gas and a small white-hot core at
    // the muzzle that keeps a few pixels far away. Both stay small against the shooter (flashSeen, src/fx_look.js).
    const cam = this.fx.game?.camera?.position, dist = cam ? cam.distanceTo(m) : 0, near = cam && dist < FLASH_SEEN.near;
    // The eye on the gun (a drone pilot's camera sits a hand's width above its muzzle): a real-size flash would be a
    // star over the middle of the picture, where the target is. There it is a small one-frame flicker at the gun.
    const seen = near ? null : flashSeen(real, dist), s = near ? real * FLASH_SEEN.nearScale : real * seen.scale, col = _fc.copy(col0).multiplyScalar(near ? FLASH_SEEN.nearGain : f.ring ? FLASH_SEEN.gain : seen.gain);
    const n = near ? 1 : frames(f);
    if (!f.ring && !near) {
      opts(); O.color = _core.copy(col0).multiplyScalar(FLASH_SEEN.core); O.additive = true; O.frames = n; O.life = 0.2; O.tile = TILE.glow;
      _p.copy(m).addScaledVector(d, s * 0.12); _v.set(0, 0, 0);
      O.size0 = O.size1 = seen.core;
      p.spawn(O);
    }
    opts(); O.color = col; O.additive = true; O.frames = n; O.life = 0.2;
    _p.copy(m).addScaledVector(d, s * 0.2); _v.set(0, 0, 0);
    O.tile = f.ring ? TILE.ring : Math.random() < 0.5 ? TILE.flash : TILE.flash2; O.size0 = O.size1 = f.ring && seen ? Math.max(s, seen.core) : s; // an energy ring has no core: the ring itself keeps a few pixels
    p.spawn(O);
    if (f.jets > 0) {
      const len = s * f.jets * (0.8 + Math.random() * 0.5), wd = s * 0.45;
      opts(); O.color = col; O.additive = true; O.frames = n; O.life = 0.2; O.tile = TILE.flame;
      _p.copy(m).addScaledVector(d, len * 0.45); _v.copy(d);
      O.size0 = O.size1 = wd; O.stretch = len - wd; // velocity is a unit vector: the streak is len long
      p.spawn(O);
    }
    if (f.side > 0) {
      for (const sg of [-1, 1]) {
        opts(); O.color = col; O.additive = true; O.frames = n; O.life = 0.2; O.tile = TILE.flame;
        const len = f.side * (0.8 + Math.random() * 0.4) * (seen ? seen.scale : 1), wd = s * 0.3;
        _p.copy(m).addScaledVector(_r, sg * len * 0.45); _v.copy(_r).multiplyScalar(sg);
        O.size0 = O.size1 = wd; O.stretch = len - wd; // velocity is a unit vector: the streak is len long
        p.spawn(O);
      }
    }
    for (let i = 0; i < f.sparks; i++) {
      opts(); O.color = col; O.additive = true; O.tile = TILE.streak; O.life = 0.08 + Math.random() * 0.1;
      _p.copy(m); _v.copy(d).multiplyScalar(14 + Math.random() * 10).addScaledVector(_r, (Math.random() - 0.5) * 6).addScaledVector(_u, (Math.random() - 0.5) * 6);
      O.size0 = 0.012; O.size1 = 0.006; O.stretch = 0.012; O.gravity = 4;
      p.spawn(O);
    }
  }

  _puff(m, d, f, firstPerson = false) {
    const p = this.fx.particles, k = f.smoke, fp = firstPerson ? 1.25 : 1;
    opts(); O.color = SMOKE_COL; O.tile = TILE.vapour;
    _p.copy(m).addScaledVector(d, 0.05); _v.copy(d).multiplyScalar(1.4 + Math.random()).setY(_v.y + 0.35);
    O.life = SMOKE.puffLife * (0.8 + k * 0.6) * (firstPerson ? 1.3 : 1); O.size0 = SMOKE.puffSize[0] * fp; O.size1 = SMOKE.puffSize[1] * fp * (0.6 + k * 0.6);
    O.alpha = SMOKE.puffAlpha * (0.5 + k * 0.6) * (firstPerson ? 1.2 : 1); O.drag = 3; O.rotVel = (Math.random() - 0.5) * 1.5; O.wind = 0.5 * this.fx.sourceWind(_p);
    O.open = this.fx.sourceOpen ? this.fx.sourceOpen(_p) : 1;
    p.spawn(O);
    // High tier: a second, slower drift of smoke just past the muzzle reads against the sunlit world.
    if (firstPerson && isLookHigh(this.fx.quality)) {
      opts(); O.color = SMOKE_COL; O.tile = TILE.billow;
      _p.copy(m).addScaledVector(d, 0.16 + Math.random() * 0.08); _v.copy(d).multiplyScalar(0.9).setY(0.5 + Math.random() * 0.3);
      O.life = SMOKE.puffLife * (1.1 + k * 0.5); O.size0 = SMOKE.puffSize[0] * 1.2; O.size1 = SMOKE.puffSize[1] * 1.5 * (0.7 + k * 0.5);
      O.alpha = SMOKE.puffAlpha * (0.45 + k * 0.45); O.drag = 2.4; O.rotVel = (Math.random() - 0.5) * 1.1; O.wind = 0.5 * this.fx.sourceWind(_p);
      O.open = this.fx.sourceOpen ? this.fx.sourceOpen(_p) : 1;
      p.spawn(O);
    }
    // A narrow, fast gas front drops out before the cooler exhaust lifts.
    O.tile=TILE.wisp; O.life=.19; O.size0=.08; O.size1=.32*k+.10;
    O.alpha=.24; O.drag=6; O.stretch=.028;
    _v.copy(d).multiplyScalar(3.8); p.spawn(O);
  }

  _heat(id, life, weapon, m, add) {
    let h = null, coldest = null;
    for (const e of this.heat) {
      if (e.id === id && life !== null && e.life !== null && e.life !== life) {
        e.heat = 0; e.id = null; e.life = null; e.weapon = null; e.acc = 0;
        if (this.localHeat === e) this.localHeat = null;
      }
      if (e.id === id && e.life === life && e.weapon === weapon) { h = e; break; }
      if (!coldest || (e.id === null && coldest.id !== null) || (e.id !== null && coldest.id !== null && e.heat < coldest.heat)) coldest = e;
    }
    if (!h) { h = coldest; h.id = id; h.life = life; h.weapon = weapon; h.heat = 0; h.acc = 0; }
    h.heat = Math.min(SMOKE.heatMax, h.heat + add);
    h.since = 0;
    h.x = m.x; h.y = m.y; h.z = m.z;
    return h;
  }

  // the local player's muzzle moves with the view: keep its wisp at the gun (src/weapons.js)
  follow(id, m, weapon = undefined, life = undefined) {
    this._state(id, _st);
    if (_st.known && !_st.alive) return false;
    const w = weapon !== undefined ? weapon : _st.weapon;
    const l = life !== undefined ? life : _st.life;
    for (const e of this.heat) {
      if (e.id === id && e.heat > 0 && (w === null || e.weapon === w) && (l === null || e.life === l)) {
        e.x = m.x; e.y = m.y; e.z = m.z;
        return true;
      }
    }
    return false;
  }
  hot(id, weapon = undefined, life = undefined) {
    this._state(id, _st);
    if (_st.known && !_st.alive) return false;
    const w = weapon !== undefined ? weapon : _st.weapon;
    const l = life !== undefined ? life : _st.life;
    for (const e of this.heat) {
      if (e.id === id && e.heat > SMOKE.wispMin && (w === null || e.weapon === w) && (l === null || e.life === l)) return true;
    }
    return false;
  }

  // a spent case from a third-person gun: port a little behind the muzzle, thrown to the shooter's right
  _case(o, g, life = null) {
    if (g.when === 'cycle') {
      const job = this._takeJob();
      job.id = o.id ?? null; job.life = life; job.weapon = o.weapon ?? null; job.gen = this._gen;
      job.m.copy(o.muzzle); job.d.copy(o.dir); job.vx = o.vx || 0; job.vz = o.vz || 0; job.g = g;
      if (this.fx.game) this.fx.game.later(g.cycleAt || 0.3, this._ejectFn, job);
      else this._ejectFn(job);
      return;
    }
    if (g.when === 'shot') {
      if (!castThis(g, this.fx.quality)) return;
      this._eject(o.muzzle, o.dir, o.vx || 0, o.vz || 0, g);
    }
  }

  _eject(m, d, vx, vz, g) {
    _r.crossVectors(d, UP); if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0); _r.normalize();
    _p.copy(m).addScaledVector(d, -(g.tpLen || 0.4)).addScaledVector(_r, 0.03);
    const e = g.eject || [2, 1.4, 0.3];
    _v.copy(_r).multiplyScalar(e[0] * (0.8 + Math.random() * 0.4)).addScaledVector(UP, e[1] * (0.8 + Math.random() * 0.4)).addScaledVector(d, -e[2]);
    _v.x += vx; _v.z += vz;
    this.fx.casings.eject(g.casing, _p, _v);
  }

  update(dt) {
    if (!(dt > 0)) dt = 0; else if (dt > MAX_STEP) dt = MAX_STEP;
    if (this.fx.quality !== this.q) this.setQuality(this.fx.quality);
    const p = this.fx.particles;
    this.tokens = Math.min(this.tokens + dt * this.wispRate, 1 + dt * this.wispRate);
    for (const h of this.heat) {
      if (h.id === null || h.heat <= 0) continue;
      h.since += dt;
      h.heat = Math.max(0, h.heat - SMOKE.heatDecay * dt);
      this._state(h.id, _st);
      if (_st.known) {
        if (!_st.alive || (_st.life !== null && h.life !== null && h.life !== _st.life)) {
          h.heat = 0; h.id = null; h.life = null; h.weapon = null; h.acc = 0;
          if (this.localHeat === h) this.localHeat = null;
          continue;
        }
        if (h.heat <= 0) {
          if (this.localHeat === h) this.localHeat = null;
          continue;
        }
        if (_st.weapon !== null && h.weapon !== null && h.weapon !== _st.weapon) continue;
      } else if (h.heat <= 0) {
        if (this.localHeat === h) this.localHeat = null;
        continue;
      }
      if (h.since < 0.15 || h.heat < SMOKE.wispMin) continue;
      h.acc += dt * SMOKE.wispRate * h.heat;
      if (h.acc > 2) h.acc = 2; // no burst after a frame in which the budget was spent
      while (h.acc >= 1) {
        if (this.tokens < 1) break; // the tier's budget is spent: keep the acc, try again next frame
        this.tokens -= 1;
        h.acc -= 1;
        opts(); O.color = WISP_COL; O.tile = TILE.wisp;
        _p.set(h.x, h.y + 0.02, h.z); _v.set((Math.random() - 0.5) * 0.08, SMOKE.wispRise * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.08);
        O.life = SMOKE.wispLife[0] + Math.random() * (SMOKE.wispLife[1] - SMOKE.wispLife[0]);
        O.size0 = SMOKE.wispSize[0]; O.size1 = SMOKE.wispSize[1]; O.alpha = SMOKE.wispAlpha * Math.min(1, h.heat * 2);
        O.rot = (Math.random()-.5)*.9; O.rotVel = (Math.random() - 0.5) * 1.2; O.wind = this.fx.sourceWind(_p); O.fadeIn = 0.15; O.drag = 0.4;
        O.open = this.fx.sourceOpen ? this.fx.sourceOpen(_p) : 1;
        p.spawn(O);
        // a hot gun also gives off a soft grey haze that hangs about the muzzle: this is what shows in daylight
        if (h.heat > SMOKE.hazeMin && (this._haze = !this._haze) && this.tokens >= 1) { // it spends from the same tier budget
          this.tokens -= 1;
          O.tile = TILE.vapour; O.size0 = SMOKE.hazeSize[0]; O.size1 = SMOKE.hazeSize[1] * (0.7 + Math.random() * 0.6); O.alpha = SMOKE.hazeAlpha * h.heat; O.fadeIn = 0.3;
          p.spawn(O);
        }
      }
    }
  }

  clear() {
    this._gen++;
    this.localHeat = null;
    for (const h of this.heat) { h.id = null; h.life = null; h.weapon = null; h.heat = 0; h.acc = 0; h.since = 99; }
    this.tokens = 1;
  }
}
