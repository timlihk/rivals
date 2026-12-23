// Hold's on-screen surface: the point badges, the in-point bar, edge chevrons and the world markers.
// Both the host and a guest draw from the decoded snapshot, so the calls (captured, contested, lead)
// come from a diff of two snapshots. The old debug line is not created.
import { DOM } from './dom_config.js';
import { HoldMarkers } from './hold_markers.js';
import {
  HoldHud, createHoldModel, fillHoldModel, captureBarRect, edgeIndicators,
  copyHoldSnap, diffHoldEvents, noteHoldBoard,
} from './hud_hold.js';

export class HoldView {
  constructor(game) {
    this.game = game;
    this.markers = new HoldMarkers(game);
    this.hud = null;
    this.model = createHoldModel();
    this.prev = null;
    this.now = null;
    this.counts = [[0, 0], [0, 0], [0, 0]];
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 75 };
    this.view = { w: 1, h: 1 };
    this.barRect = null;
    this.layoutKey = '';
    this.edges = [];
    this.events = [];
  }

  _ensureHud() {
    if (this.hud || typeof document === 'undefined') return;
    this.hud = new HoldHud(document);
  }

  _layout() {
    if (typeof window === 'undefined') return;
    const g = this.game;
    const touch = !!(document.body && document.body.classList.contains('touch'));
    const profile = g.input && g.input.touchPrefs;
    const preset = (profile && profile.preset) || 'standard';
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    const key = w + 'x' + h + (touch ? 't' : 'd') + preset + (profile && profile.mirror ? 'm' : '');
    if (key === this.layoutKey && this.barRect) return;
    this.layoutKey = key;
    this.view.w = w; this.view.h = h;
    this.barRect = captureBarRect(this.view, {
      touch, preset, team: true,
      profile: profile || { extra: 'phone', preset, layout: {}, mirror: false },
    });
  }

  sync(state, dt) {
    if (!state) { this.hide(); return; }
    const g = this.game;
    const D = g.dom;
    const list = g.roster && g.roster.list ? g.roster.list : [];
    const both = D && D.board
      ? noteHoldBoard(D.board, list, state, dt || 0, DOM.radius, this.counts)
      : [0, 0, 0];
    this.markers.sync(state, dt || 0, both);
    if (!this.now) this.now = copyHoldSnap(state, both, null);
    else copyHoldSnap(state, both, this.now);
    if (this.prev) diffHoldEvents(this.prev, this.now, this.events);
    else this.events.length = 0;
    if (!this.prev) this.prev = copyHoldSnap(state, both, null);
    else copyHoldSnap(state, both, this.prev);
    this._announce(this.events);
    this._ensureHud();
    if (!this.hud) return;
    const pl = g.player;
    const body = pl && pl.body;
    const local = g.roster && g.roster.local;
    const me = body && local ? { team: local.team, x: body.x, z: body.z } : null;
    fillHoldModel(state, me, this.counts, this.model);
    this._layout();
    if (body) {
      this.cam.x = body.x; this.cam.y = body.y + (typeof pl.eyeY === 'function' ? pl.eyeY() : 1.6); this.cam.z = body.z;
      this.cam.yaw = pl.yaw || 0; this.cam.pitch = pl.pitch || 0; this.cam.roll = pl.roll || 0;
      this.cam.fov = pl.fov || 75;
    }
    const edges = edgeIndicators(this.cam, state.points, this.view, this.edges);
    // The capture bar already names the point you are standing in. A 0 m chevron there sits on the weapon.
    if (me) {
      const r2 = DOM.radius * DOM.radius;
      for (let i = 0; i < edges.length; i++) {
        const p = state.points[i];
        const dx = me.x - p[0], dz = me.z - p[2];
        if (dx * dx + dz * dz <= r2) edges[i].onScreen = true;
      }
    }
    this.hud.show(true);
    this.hud.tick(dt || 0);
    this.hud.paint(this.model, this.model.bar.on ? this.barRect : null, edges);
  }

  _announce(events) {
    if (!events.length) return;
    const g = this.game;
    if (this.hud) this.hud.setCall(events[events.length - 1]);
    const feed = g.hudTeam;
    for (let i = 0; i < events.length; i++) {
      if (feed) feed.feed({ text: events[i] });
      const a = g.audio;
      if (a && typeof a.ui === 'function') a.ui();
    }
  }

  // Kept so a caller that still asks for the old debug line does not recreate it.
  line() {}

  hide() {
    this.markers.hide();
    if (this.hud) this.hud.show(false);
    this.prev = null;
    this.layoutKey = '';
  }
}
