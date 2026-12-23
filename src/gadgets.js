// Game-wide state of the round-2 weapons: freeze-ray chill per combatant id (slower movement and turning,
// frost screen edges for the player, an icy tint and frost puffs on every chilled soldier), the lightning
// bolts, the remote charges, the player's homing lock-on (tone + reticle, on any enemy in the cone) and the
// warnings when the player is the target of any enemy's lock or homing rocket.
import * as THREE from 'three';
import { CHILL, LOCK, WEAPONS, SPECIAL_FX } from './config.js';
import { ChillState } from './chill_math.js';
import { LockState, onTarget } from './homing_math.js';
import { ArcBeams } from './arc_beam.js';
import { Stickies } from './stickies.js';
import { HudSpecial } from './hud_special.js';
import { t as tr } from './menu_text.js';

const _e = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3();
const ICE = new THREE.Color(0.35, 0.75, 1.0), FROST_PUFF = new THREE.Color(0.8, 1.6, 2.2);
const WARN_GAP = { incoming: 0.22, locked: 0.3, locking: 0.6 }; // s between warning tones
const AIMED_AT = 3; // a puppet's lock flags warn only if its aim is within LOCK.cone x this of the player

// banner text for the player being targeted by a homing rocket, from the text lookup (src/text_match.js lock.*)
const WARN_KEY = { incoming: 'lock.incoming', locked: 'lock.locked', locking: 'lock.locking' };
export const lockWarnText = (threat) => (WARN_KEY[threat] ? tr(WARN_KEY[threat]) : '');

export class Gadgets {
  constructor(game) {
    this.game = game;
    this.chill = new Map(); // combatant id -> ChillState
    this.arcs = new ArcBeams(game, WEAPONS.tesla);
    this.stickies = new Stickies(game);
    this.lock = new LockState(LOCK);
    this.lockId = 0;        // the combatant the player's lock is on
    this.hud = new HudSpecial();
    this.tinted = new Map(); // soldier model -> its cloned materials (icy tint)
    this.reset();
  }

  reset() {
    this.chill.clear();
    this.stickies.clear(); this.arcs.reset(); this.lock.reset(); this.lockId = 0;
    this.hud.hideAll();
    this.beepT = 0; this.warnT = 0;
    for (const m of this.tinted.keys()) this._tint(m, 0);
  }

  // a combatant left the match: its chill, bolt and charges go with it
  forget(id) {
    const c = this.game.roster.get(id);
    if (c && c.ent && c.ent.model) this._tint(c.ent.model, 0);
    this.chill.delete(id);
    this.arcs.drop(id);
    this.stickies.forget(id);
    if (this.lockId === id) { this.lock.reset(); this.lockId = 0; }
  }

  // the chill of a combatant (made on first use); who: id (or a legacy 'player' / 'bot')
  chillOf(who) {
    const id = this.game.cid(who);
    let c = this.chill.get(id);
    if (!c) { c = new ChillState(CHILL); this.chill.set(id, c); }
    return c;
  }
  chillHit(who) { this.chillOf(who).hit(); }
  playerMoveMul() { return this.chillOf(this.game.myId).moveMul(); }

  update(dt) {
    const g = this.game, cp = this.chillOf(g.myId);
    for (const c of this.chill.values()) c.update(dt);
    g.player.turnMul = cp.turnMul();
    this.hud.setFrost(g.player.alive ? cp.level : 0);
    for (const c of g.roster.list) if (c.kind !== 'local' && c.ent && c.ent.model) this._chilled(c, dt);
    this.stickies.update(dt);
    this.arcs.update(dt);
    this._playerLock(dt);
    this._warnings(dt);
  }

  // a soldier slowed by the chill of its id: slower to move and turn, icy tint, frost puffs
  _chilled(c, dt) {
    const bot = c.ent, ch = this.chill.get(c.id), level = ch && bot.alive ? ch.level : 0;
    bot.turnMul = ch ? ch.turnMul() : 1;
    bot.chillMul = ch ? ch.moveMul() : 1;
    this._tint(bot.model, level);
    if (level > 0) this._frostPuffs(bot, dt, level);
  }

  // the player's homing lock: aimed (ADS) at an enemy's chest within the cone, clear line, in range. The lock
  // stays on its combatant while it is still on target, else moves to the enemy nearest the crosshair.
  _playerLock(dt) {
    const g = this.game, ar = g.arsenal, p = g.player, l = this.lock;
    const armed = ar.current === 'homing' && p.alive && g.state === 'live' && ar.ads > 0.6 && ar.switchDir === 0;
    const id = armed ? this._lockPick() : 0;
    if (id !== this.lockId) { l.reset(); this.lockId = id; }
    if (!armed) l.reset(); else l.update(dt, !!id);
    const c = this.lockId ? g.roster.get(this.lockId) : null;
    if (l.p <= 0 || !c) { this.hud.setLock(null, null, 0); return; }
    c.ent.chest(_c).project(g.camera);
    if (_c.z > 1) { this.hud.setLock(null, null, 0); return; }
    this.hud.setLock((_c.x + 1) * 0.5 * innerWidth, (1 - _c.y) * 0.5 * innerHeight, l.p);
    this.beepT -= dt;
    if (this.beepT <= 0) {
      this.beepT = l.locked ? LOCK.beepFast * 2 : LOCK.beepSlow - (LOCK.beepSlow - LOCK.beepFast) * l.p;
      g.audio.special(l.locked ? 'lockTone' : 'lockBeep');
    }
  }

  // the id of the enemy to lock onto now (0: none on target)
  _lockPick() {
    const g = this.game, p = g.player;
    p.eyePos(_e); p.aimDir(_d);
    let best = 0, bestDot = -2;
    for (const c of g.roster.targetsOf(g.myId)) {
      c.ent.chest(_c);
      const dx = _c.x - _e.x, dy = _c.y - _e.y, dz = _c.z - _e.z;
      if (!onTarget(_d.x, _d.y, _d.z, dx, dy, dz, LOCK.cone, LOCK.range) || !g.physics.los(_e.x, _e.y, _e.z, _c.x, _c.y, _c.z)) continue;
      if (c.id === this.lockId) return c.id;
      const dot = (_d.x * dx + _d.y * dy + _d.z * dz) / (Math.hypot(dx, dy, dz) || 1);
      if (dot > bestDot) { bestDot = dot; best = c.id; }
    }
    return best;
  }

  // is the player being locked onto, or chased by a homing rocket? (by any enemy: an AI bot of this client
  // whose foe is the player, or a puppet with lock flags whose aim points at the player)
  _threat() {
    const g = this.game, me = g.myId;
    if (g.proj.list.some((q) => q.kind === 'homing' && q.target === me)) return 'incoming';
    if (!g.player.alive) return null;
    let t = null;
    for (const c of g.roster.list) {
      const bot = c.ent;
      if (c.kind === 'local' || !bot || !bot.alive || !g.roster.hostile(c.id, me)) continue;
      const s = bot.remote ? this._remoteLock(bot) : bot.lock && bot.current === 'homing' && bot.foe === g.player ? (bot.lock.locked ? 'locked' : bot.lock.locking ? 'locking' : null) : null;
      if (s === 'locked') return s;
      if (s) t = s;
    }
    return t;
  }
  _remoteLock(bot) {
    const fx = bot.remoteFx | 0;
    if (!(fx & 48)) return null;
    bot.eye(_e); this.game.player.chest(_c);
    const cp = Math.cos(bot.pitch);
    _f.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
    if (!onTarget(_f.x, _f.y, _f.z, _c.x - _e.x, _c.y - _e.y, _c.z - _e.z, LOCK.cone * AIMED_AT, LOCK.range)) return null;
    return fx & 32 ? 'locked' : 'locking';
  }

  _warnings(dt) {
    const g = this.game, t = this._threat();
    this.warnT -= dt;
    if (!t) { this.hud.setWarn(null); return; }
    this.hud.setWarn(lockWarnText(t), t !== 'locking' && (g.time * 6) % 2 < 0.5);
    if (this.warnT <= 0) { this.warnT = WARN_GAP[t]; g.audio.special('warn'); }
  }

  // icy tint on a soldier model: its own copies of the materials (made once), emissive pushed to ice
  _tint(model, level) {
    const k = level * SPECIAL_FX.frostTint;
    let list = this.tinted.get(model);
    if (k <= 0 && !list) return;
    if (!list) {
      list = [];
      const copies = new Map();
      model.root.traverse((o) => {
        if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.emissive) return;
        // Material.clone drops custom shader hooks. Losing the atlas, GI and
        // team keys compiles new physical variants while the effect is live.
        const source = o.material;
        let m = copies.get(source);
        if (!m) {
          m = source.clone();
          m.onBeforeCompile = source.onBeforeCompile;
          m.customProgramCacheKey = source.customProgramCacheKey;
          copies.set(source, m);
          list.push({ m, e: m.emissive.clone(), c: m.color.clone() });
        }
        o.material = m;
      });
      this.tinted.set(model, list);
    }
    if (k <= 0 && list.k === 0) return;
    list.k = k;
    for (const t of list) {
      t.m.emissive.copy(t.e).lerp(ICE, k * 0.6);
      t.m.color.copy(t.c).lerp(ICE, k * 0.5);
    }
  }

  _frostPuffs(bot, dt, level) {
    const g = this.game;
    bot.puffT = (bot.puffT || 0) - dt;
    if (bot.puffT > 0) return;
    bot.puffT = 0.12 / Math.max(0.3, level);
    bot.chest(_c);
    _c.x += (Math.random() - 0.5) * 0.5; _c.y += (Math.random() - 0.5) * 1.0; _c.z += (Math.random() - 0.5) * 0.5;
    g.fx.spawn({ pos: _c, vel: _d.set(0, -0.3, 0), life: 0.7, size0: 0.15, size1: 0.35, color: FROST_PUFF, additive: true, map: g.fx.S.glow });
  }
}
