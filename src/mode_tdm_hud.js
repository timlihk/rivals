// Team Deathmatch HUD wiring (src/hud_team.js through game.hudTeam; hud.js keeps the duel view): top bar score,
// clock and alive dots, the scoreboard while Tab / the touch SCORE button is held, spawn shield, name tags and
// the blue crosshair on a teammate. Tags: teammates (alive) always, through walls, up to TEAM.tagDist; an enemy
// only while under the crosshair, in a clear line of sight and inside the weather's visibility range. A tag
// sits at the soldier's tagAnchor (fallback: head + TAG_LIFT). Tag data is gathered TEAM.tagHz times a second.
import * as THREE from 'three';
import { TEAM } from './config_team.js';
import { rulesOf } from './rules.js';
import { rulesLabel } from './rules_ui.js';

const TAG_LIFT = 0.35;    // m above the head when a soldier has no tag anchor
const AIM_MAX = 250;      // m, farthest enemy the crosshair can name
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _h = new THREE.Vector3(), _hit = {};

export class TdmHudPart {
  _tdmHudFrame(dt) {
    const T = this.tdm, t = this.hudTeam, me = this.roster.local, myTeam = me ? me.team : -1;
    t.setScore(T.score.k[0], T.score.k[1], myTeam);
    t.setClock(this._tdmTimeLeft() / 1000);
    const alive = this._tdmAlive();
    if (this._tdmAliveChanged(alive)) t.setAlive(alive[0], alive[1]);
    const p = this.player;
    t.protect(p.alive && p.protectedUntil > this.time);
    const rows = this.input.scoreHeld ? this._tdmRows() : null;
    t.scoreboard(!!rows, rows ? { rows, score: T.score.k, clock: this._tdmTimeLeft() / 1000, rules: rulesLabel(rulesOf(this).id) } : null);
    T.tagT -= dt;
    if (T.tagT <= 0) { T.tagT = 1 / TEAM.tagHz; this._tdmTags(myTeam); }
    t.update(dt);
  }

  // [blue, red] alive flags, in id order. Both lists and the sorted roster copy are kept between frames:
  // this runs on every HUD frame.
  _tdmAlive() {
    const out = this._aliveOut || (this._aliveOut = [[], []]);
    out[0].length = 0; out[1].length = 0;
    const order = this._tdmAliveOrder();
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (c.team === 0 || c.team === 1) out[c.team].push(!!(c.ent && c.ent.alive));
    }
    return out;
  }

  // the roster in id order, rebuilt only when the roster itself changed (reset, join, leave)
  _tdmAliveOrder() {
    const list = this.roster.list;
    if (this._aliveRef !== list || this._aliveN !== list.length) {
      this._aliveRef = list; this._aliveN = list.length; this._aliveDirty = true;
      const order = this._aliveOrder || (this._aliveOrder = []);
      order.length = 0;
      for (let i = 0; i < list.length; i++) order.push(list[i]);
      order.sort((a, b) => a.id - b.id);
    }
    return this._aliveOrder;
  }

  // hudTeam.setAlive re-renders only when the flags change, but its key is a JSON string built from them
  // every call. Compare here first, so an unchanged roster costs nothing per frame.
  _tdmAliveChanged(now) {
    const sent = this._aliveSent || (this._aliveSent = [[], []]);
    let same = this._aliveDirty !== true;
    this._aliveDirty = false;
    for (let s = 0; s < 2 && same; s++) {
      const a = now[s], b = sent[s];
      same = a.length === b.length;
      for (let i = 0; same && i < a.length; i++) same = a[i] === b[i];
    }
    if (same) return false;
    for (let s = 0; s < 2; s++) {
      const a = now[s], b = sent[s];
      b.length = a.length;
      for (let i = 0; i < a.length; i++) b[i] = a[i];
    }
    return true;
  }

  // scoreboard / end-screen rows: everyone who played this match (leavers keep their row)
  _tdmRows() {
    const T = this.tdm, me = this.myId, ids = new Set([...T.names.keys(), ...Object.keys(T.score.tab).map(Number)]);
    return [...ids].sort((a, b) => a - b).map((id) => {
      const n = T.names.get(id) || { n: '?', team: -1, bot: id >= TEAM.botId0 }, c = this.roster.get(id), s = T.score.tab[id] || { k: 0, d: 0 };
      const ping = id === me ? (this.mp ? this.net.ping : null) : this.isHost ? (c && c.kind === 'remote' ? c.ping : null) : T.pings[id];
      return { id, name: n.n, team: n.team, k: s.k, d: s.d, ping: Number.isFinite(ping) ? ping : null, bot: n.bot, me: id === me, alive: !!(c && c.ent && c.ent.alive), left: !c };
    });
  }

  // the combatant the crosshair rests on: { foe: id | 0, mate: bool } (nothing behind a wall counts)
  _tdmAim(cam) {
    cam.getWorldPosition(_o); cam.getWorldDirection(_d);
    const wall = this.physics.raycast(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, AIM_MAX, _hit) ? _hit.t : AIM_MAX;
    const R = this.roster, me = R.localId, h = R.rayHit(me, _o.x, _o.y, _o.z, _d.x, _d.y, _d.z, wall);
    let mate = false, mateT = h ? h.t : wall;
    for (const c of R.list) {
      if (c.kind === 'local' || c.team !== R.teamOf(me) || !c.ent || !c.ent.alive || !c.ent.raycast) continue;
      const m = c.ent.raycast(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, mateT);
      if (m && m.t < mateT) { mate = true; mateT = m.t; }
    }
    return { foe: h && !mate ? h.c.id : 0, mate };
  }

  _tdmTagPos(c, out) {
    const a = c.ent.model && c.ent.model.tagAnchor;
    if (a) return a.getWorldPosition(out);
    return c.ent.head(out).setY(out.y + TAG_LIFT);
  }

  _tdmTags(myTeam) {
    const cam = this.camera, aim = this._tdmAim(cam), range = (this.weather && this.weather.range) || Infinity;
    const T = this.tdm, flags = rulesOf(this).hud;
    T.tagPos = T.tagPos || new Map();
    const items = [];
    cam.getWorldPosition(_o);
    for (const c of this.roster.list) {
      if (c.kind === 'local' || !c.ent || !c.ent.alive || (c.ent.remote && !c.seen)) continue;
      let pos = T.tagPos.get(c.id);
      if (!pos) { pos = new THREE.Vector3(); T.tagPos.set(c.id, pos); }
      this._tdmTagPos(c, pos);
      const dist = pos.distanceTo(_o), mate = c.team === myTeam;
      if (mate ? dist > flags.tagDist : !flags.enemyTags) continue; // realistic: near teammates only (src/config_rules.js)
      let visible = false;
      if (!mate && aim.foe === c.id && dist <= range) { c.ent.head(_h); visible = this.physics.los(_o.x, _o.y, _o.z, _h.x, _h.y, _h.z); }
      items.push({ id: c.id, name: c.name, team: c.team, mate, pos, alive: true, dist, visible });
    }
    this.hudTeam.tags(cam, items, aim.foe || null);
    this.hudTeam.crosshairMate(aim.mate && this.player.alive);
  }
}
