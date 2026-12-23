// Large-map seek aid: after a long spell without contact, a compass pip at the top of the screen
// shows roughly where the opponent was at the last ping, and the AI gets the same coarse hint about
// the player. Works the same in solo and LAN (each side checks contact from its own copy of both
// positions, no network messages). Small maps never show it. Pure parts live in src/pacing.js.
import * as THREE from 'three';
import { PACING as P, damp } from './config.js';
import { PacingClock, relBearing, stripPos } from './pacing.js';
import { jitterXZ } from './bot_perception.js';
import { hintBots } from './bot_team.js';
import { rulesOf } from './rules.js';

const _e = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _j = { x: 0, z: 0 }, _s = { x: 0, edge: false };

export class Seek {
  constructor(game) {
    this.game = game;
    this.clock = new PacingClock(P);
    this.alpha = 0;
    this.reset();
  }

  reset() {
    this.clock.reset();
    this.contact = true; this.checkT = 0;
    this.x = 0; this.z = 0;
    this.alpha = 0;
    this.game.hud.setSeek(0);
  }

  // realistic: no pip and no hint for the AI either (the same rules for both)
  get enabled() { return !!(this.game.map && this.game.map.large) && rulesOf(this.game).hud.seek; }

  update(dt) {
    const g = this.game, live = g.state === 'live' && this.enabled;
    if (live) {
      this.checkT -= dt;
      if (this.checkT <= 0) { this.checkT = 1 / P.contactHz; this.contact = this._contact(); }
      if (this.clock.step(dt, this.contact)) this._ping();
    }
    const want = live && this.clock.active ? 1 : 0;
    if (!want && this.alpha < 0.01) { if (this.alpha) { this.alpha = 0; g.hud.setSeek(0); } return; }
    this.alpha = damp(this.alpha, want, 4 / P.pipFade, dt);
    const p = g.player;
    stripPos(relBearing(p.body.x, p.body.z, p.yaw, this.x, this.z), P.stripFov, _s);
    g.hud.setSeek(this.alpha, _s.x, _s.edge, Math.hypot(this.x - p.body.x, this.z - p.body.z));
  }

  // the opponents to look for: the duel's one, or every living enemy in team play
  _foes() {
    const g = this.game;
    return g.mode !== 'duel' ? g.roster.targetsOf(g.myId).map((c) => c.ent) : [g.bot];
  }

  // contact: the player dead (or no enemy left), hurt a moment ago, or a clear line to an opponent
  _contact() {
    const g = this.game, p = g.player, phys = g.physics, foes = this._foes().filter((b) => b.alive);
    if (!p.alive || !foes.length || g.time - p.lastHurt < 1.5) return true;
    p.eyePos(_e);
    return foes.some((b) => { b.eye(_h); b.chest(_c); return phys.los(_e.x, _e.y, _e.z, _h.x, _h.y, _h.z) || phys.los(_e.x, _e.y, _e.z, _c.x, _c.y, _c.z); });
  }

  // the pip's target: the duel's opponent, or the nearest living enemy in team play
  _target() {
    const g = this.game, p = g.player.body;
    let best = g.mode !== 'duel' ? null : g.bot, bd = Infinity;
    if (g.mode !== 'duel') for (const b of this._foes()) { const d = Math.hypot(b.body.x - p.x, b.body.z - p.z); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  // where the opponent roughly is now; every AI bot of this client learns as much about its nearest enemy
  _ping() {
    const g = this.game, bot = this._target();
    if (bot) { jitterXZ(_j, bot.body.x, bot.body.z, P.hintErr, Math.random); this.x = _j.x; this.z = _j.z; }
    hintBots(g, P.hintConf, P.hintErr); // bot_team.js (puppets have no AI to hint)
  }
}
