// The team ping on a running page (rules and numbers: src/ping.js). One instance per game (src/main.js), stepped
// every frame. Middle mouse, V or the touch PING button marks the aimed point; the marker goes to this page and, as
// { t: 'mark' } addressed to their member ids only, to the people on the same team. Bot team-mates need no message.
// What arrives is checked in src/net_validate.js (shape, owner) and src/net_validate_play.js (team, map, rate).
// Drawn by PingTags (src/hud_tags.js) in the world and by src/hud_minimap.js on the minimap.
import * as THREE from 'three';
import { PING, pingMsg, recipients, sendOk, addPing, livePings, aimPoint } from './ping.js';
import { PingTags } from './hud_tags.js';
import { formatKey } from './keybind_text.js';
import { t } from './menu_text.js';

const _o = new THREE.Vector3(), _d = new THREE.Vector3();
const r2 = (v) => Math.round(v * 100) / 100;

export class Pings {
  constructor(game) {
    this.g = game;
    this.list = [];            // live markers: [{ s, x, y, z, at, until }] (game seconds)
    this.lastSend = -Infinity; // ms: this page's last ping
    this.on = false;
    this.hinted = null;        // the match the key hint was shown in
    this.liveId = null; this.liveAt = 0; // the match that went live, and when (game seconds)
    this.sent = 0; this.got = 0; // counters for tests
    this.view = null;
  }

  // a team session with the local player on a team
  _active() {
    const g = this.g, T = g.tdm, me = g.roster && g.roster.local;
    return PING.on && !!T && !T.over && !!me && me.team >= 0 && (g.state === 'live' || g.state === 'countdown');
  }

  step() {
    const g = this.g, on = this._active();
    if (on !== this.on) {
      this.on = on;
      g.input?.setActionEnabled?.('ping', on);
      if (!on) this.clear();
    }
    if (!on) return;
    const inp = g.input, p = g.player;
    if (p.alive && !g.paused && !p.pilotLocked) {
      if (this.hinted !== g.tdm.id && g.state === 'live' && !g.tdm.counting && !g.tdm.yard) {
        if (this.liveId !== g.tdm.id) { this.liveId = g.tdm.id; this.liveAt = g.time; }
        if (g.time - this.liveAt >= PING.hintAfter && !this._goalUp()) { this.hinted = g.tdm.id; this._hint(); }
      }
      if (inp.btnPressed[1] || inp.hit(PING.key) || inp.hit('ping')) this.place();
    }
    if (this.list.length && this.list[0].until <= g.time) this.list = livePings(this.list, g.time);
    if (!this.view) this.view = new PingTags(document.getElementById('hud') || document.body, g);
    this.view.update(g.camera, this.list, g.roster, g.time);
  }

  // the match goal's line (src/hud_goal.js) lies where the toast shows: the hint waits until it has gone
  _goalUp() {
    const e = this._goal || (this._goal = document.getElementById('goalHud'));
    return !!e && !e.classList.contains('hidden');
  }

  // once a match: which key it is (the touch button names itself)
  _hint() {
    const g = this.g;
    if (g.touchMode || !g.roster.list.some((c) => c.kind !== 'local' && c.team === g.roster.local.team)) return;
    const b = g.keybinds || {}, key = formatKey(b.ping || PING.key);
    const mouseFree = !Object.values(b).includes('Mouse1'); // the middle button, unless the player gave it to something else
    g.hud.toast(t('ping.hint', { k: mouseFree ? t('ping.mouse', { k: key }) : key }), 5000);
  }

  // mark the point under the crosshair; -> the point, or null (too soon, or nothing to mark)
  place() {
    const g = this.g, now = performance.now();
    if (!this.on || !sendOk(this.lastSend, now)) return null;
    g.camera.getWorldPosition(_o); g.camera.getWorldDirection(_d);
    const at = aimPoint(g.physics, _o, _d, g.map && g.map.bounds);
    if (!at) return null;
    const point = { x: r2(at.x), y: r2(at.y), z: r2(at.z) };
    this.lastSend = now;
    this._add(g.myId, point);
    const to = recipients(g.roster, g.myId);
    if (to.length && g.net && g.net.peer) { g.net.send(pingMsg(g.myId, point, g.tdm.id), to); this.sent++; }
    return point;
  }

  // a team-mate's ping, already checked (src/net_game.js)
  onNet(d) {
    if (!this.on) return;
    this.got++;
    this._add(d.s, { x: d.p[0], y: d.p[1], z: d.p[2] });
  }

  _add(s, point) {
    const g = this.g;
    this.list = addPing(this.list, { s, ...point }, g.time);
    g.audio?.ui?.(true); // the soft tick of the menus
  }

  clear() { this.list = []; this.view?.clear(); }
}
