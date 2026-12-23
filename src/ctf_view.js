// Capture the Flag on screen: the two flags and base plates in the world, the calls, and the
// HUD. Host and guests draw from the same rules state; the calls come from each flag's event counter (seq), so a
// guest announces exactly what the host decided, once, even when two snapshots arrive together.
//   begin(D)       the props placed at this match's bases and compiled (match warm-up: no program compiles in play)
//   frame(D, dt)   every frame: flags where they are (home, on a carrier's back, lying where it fell), cloth, calls, HUD
//   hide()         the props and the HUD away (between matches)
import * as THREE from 'three';
import { CTF } from './config_ctf.js';
import { FLAG, PHASE, EV_NAME } from './ctf_rules.js';
import { buildFlag, buildBase, buildMarks, waveCloth, teamColour, recolour } from './ctf_flag_mesh.js';
import { CtfHud } from './hud_ctf.js';
import { badgeOf, markersOf, placeMarker } from './hud_ctf_math.js';
import { announce, announceOvertime } from './ctf_announce.js';
import { waveLeft } from './ctf_wave.js';

const L = CTF.look;
const MARK_UP = 3.6; // m above the target for a marker (above a carried flag's cloth, so it never covers it)
const _v = new THREE.Vector3();
const BAND = { top: L.markTop, bottom: L.markBottom }; // markers stay off the score bar, badges and the bottom HUD

export class CtfView {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'ctf';
    this.palette = '';
    this.flags = null; this.bases = null; this.beams = null;
    this.hud = null; this.t = 0;
    this.seq = [-1, -1]; this.phase = PHASE.live;
    this.calls = []; this.list = []; this.places = [{}, {}];
  }

  _build() {
    if (this.flags) { this._palette(); return; }
    const pal = (this.game.hudTeam && this.game.hudTeam.palette) || 'standard';
    this.palette = pal;
    const col = [teamColour(0, pal), teamColour(1, pal)];
    this.flags = [0, 1].map((t) => buildFlag(t, col[t]));
    this.bases = [0, 1].map((t) => buildBase(col[t]));
    // a dropped flag's column and ring, a carried flag's thin column
    this.beams = [0, 1].map((t) => buildMarks(col[t]));
    for (let t = 0; t < 2; t++) { const m = this.beams[t]; this.group.add(this.bases[t], this.flags[t].root, m.drop, m.ring, m.carry); }
  }

  begin(D) {
    this._build();
    const scene = this.game.scene;
    if (scene && this.group.parent !== scene) scene.add(this.group);
    for (let t = 0; t < 2; t++) {
      const b = D.bases[t];
      this.bases[t].position.set(b[0], b[1], b[2]);
      for (const m of Object.values(this.beams[t])) m.visible = true; // seen once by _warm, placed by _place
      this.flags[t].root.visible = true; this.flags[t].floor.visible = true;
    }
    this.group.visible = true;
    this._warm();
    this.seq = D.st.flags.map((f) => f.seq);
    this.phase = D.st.phase;
    this.calls.length = 0;
    this._place(D);
  }

  // every material of the props compiled now, behind the loading overlay, with the scene's lights and fog
  _warm() {
    const r = this.game.renderer, cam = this.game.camera, scene = this.game.scene;
    if (!r || !cam || !scene || typeof r.compile !== 'function') return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), prev = r.getRenderTarget();
    try { r.setRenderTarget(rt); r.compile(this.group, cam, scene); } catch (e) { /* the first frame compiles them */ }
    finally { r.setRenderTarget(prev); rt.dispose(); }
  }

  // the entity carrying flag `t`, or null
  _carrier(f) {
    const c = f.by ? this.game.roster.get(f.by) : null;
    return c && c.ent && c.ent.body ? c : null;
  }

  _place(D) {
    const st = D.st, g = this.game;
    for (let t = 0; t < 2; t++) {
      const f = st.flags[t], F = this.flags[t], root = F.root, mk = this.beams[t];
      root.rotation.set(0, 0, 0); root.scale.setScalar(1);
      mk.drop.visible = false; mk.ring.visible = false; mk.carry.visible = false; F.floor.visible = f.s === FLAG.carried;
      this.bases[t].userData.beam.visible = f.s === FLAG.home;
      if (f.s === FLAG.carried) {
        const c = this._carrier(f);
        const local = c && c.kind === 'local' && !(g.spectate && g.spectate.active);
        root.visible = !!c && !local && !!c.ent.alive;
        if (!root.visible) continue;
        const e = c.ent, b = e.body, yaw = e.yaw || 0;
        root.position.set(b.x + Math.sin(yaw) * L.backBehind, b.y + L.backUp, b.z + Math.cos(yaw) * L.backBehind);
        root.rotation.set(0, yaw - Math.PI / 2, -0.12); // the cloth trails behind the carrier
        root.scale.setScalar(L.backScale);
        mk.carry.visible = true;
        const cam = g.camera, d = cam ? cam.position.distanceTo(root.position) : 0;
        const k = Math.min(1, Math.max(0, (d - L.carryNear) / (L.carryFar - L.carryNear)));
        F.floor.material.color.copy(F.floor.userData.colour).multiplyScalar(1 + (L.carryFloor - 1) * k);
        mk.carry.position.set(root.position.x, root.position.y + L.poleH * L.backScale, root.position.z);
      } else if (f.s === FLAG.dropped) {
        root.visible = true;
        root.position.set(f.x, f.y, f.z);
        root.rotation.set(0, t * 1.3 + 0.4, L.droppedTilt);
        mk.drop.visible = true; mk.ring.visible = true;
        mk.drop.position.set(f.x, f.y, f.z); mk.ring.position.set(f.x, f.y, f.z);
        mk.ring.scale.setScalar(1 + 0.18 * Math.sin(this.t * 4)); // a slow pulse draws the eye
      } else {
        root.visible = true;
        root.position.set(st.bases[t][0], st.bases[t][1] + L.plateH, st.bases[t][2]);
        root.rotation.set(0, t ? Math.PI : 0, 0);
      }
    }
  }

  // the team colours follow the accessibility palette, also when it changes mid-match
  _palette() {
    const pal = (this.game.hudTeam && this.game.hudTeam.palette) || 'standard';
    if (pal === this.palette) return;
    this.palette = pal;
    for (let t = 0; t < 2; t++) recolour(this.flags[t], this.bases[t], this.beams[t], teamColour(t, pal));
  }

  frame(D, dt) {
    if (!this.flags) return;
    this._palette();
    this.t += dt;
    this._place(D);
    const st = D.st;
    for (let t = 0; t < 2; t++) {
      const f = st.flags[t];
      if (this.flags[t].root.visible) waveCloth(this.flags[t], this.t, t * 2.1, f.s === FLAG.carried ? 1.4 : f.s === FLAG.dropped ? 0.25 : 1);
    }
    this._calls(st);
    this._hud(D, dt);
  }

  _calls(st) {
    if (!this.hud && typeof document !== 'undefined') this.hud = new CtfHud(document);
    const myId = this.game.roster ? this.game.roster.localId : 0;
    for (let t = 0; t < 2; t++) {
      const f = st.flags[t];
      if (f.seq === this.seq[t]) continue;
      this.seq[t] = f.seq;
      const ev = EV_NAME[f.ev] || '';
      const key = announce(this.game, this.hud, t, ev, f.evId === myId && f.evId > 0);
      this.game.callouts?.onFlag(t, ev, f.evId); // a team-mate's own line (src/callouts.js)
      if (key) this.calls.push(key);
    }
    if (st.phase === PHASE.overtime && this.phase !== PHASE.overtime) { announceOvertime(this.game, this.hud); this.calls.push('ctfOvertime'); }
    this.phase = st.phase;
    if (this.calls.length > 20) this.calls.splice(0, this.calls.length - 20);
  }

  _hud(D, dt) {
    const H = this.hud, g = this.game;
    if (!H) return;
    const st = D.st, me = g.roster && g.roster.local, myId = g.roster ? g.roster.localId : 0, myTeam = me ? me.team : -1;
    H.show(g.state === 'live');
    H.tick(dt);
    H.paintBadges([badgeOf(st, 0, myId), badgeOf(st, 1, myId)]);
    // dead: your own wave, the death card's count (the next one when it is under CTF.waveMin away)
    const dead = g.tdm && g.tdm.dead && g.tdm.dead.hold;
    H.paintWave(dead ? Math.max(0, dead.minAt - g.time) : waveLeft(st.us / 1e6, CTF.wave));
    const carrying = myTeam >= 0 && st.flags[1 - myTeam].s === FLAG.carried && st.flags[1 - myTeam].by === myId;
    H.paintCarry(carrying, myTeam >= 0 && st.flags[myTeam].s === FLAG.home);
    const posOf = (id) => { const c = g.roster.get(id); return c && c.ent && c.ent.alive && c.ent.body ? c.ent.body : null; };
    const marks = markersOf({ st, myTeam, myId, known: D.known, now: g.time, ping: !D.realistic && CTF.ping > 0, posOf });
    this.list.length = 0;
    const cam = g.camera, view = { w: window.innerWidth || 1, h: window.innerHeight || 1 };
    if (cam && g.player && g.player.body) {
      const pb = g.player.body;
      for (let i = 0; i < marks.length && i < 2; i++) {
        const m = marks[i], dist = Math.hypot(m.x - pb.x, m.y - pb.y, m.z - pb.z);
        if (dist < L.markHide) continue; // standing on it: no marker (it would clamp onto the score box)
        _v.set(m.x, m.y + MARK_UP, m.z).applyMatrix4(cam.matrixWorldInverse);
        const behind = _v.z > 0;
        _v.set(m.x, m.y + MARK_UP, m.z).project(cam);
        this.list.push({ ...m, dist, place: placeMarker(_v, behind, view, 44, this.places[i], BAND) });
      }
    }
    H.paintMarkers(this.list);
  }

  debug() {
    return {
      calls: [...this.calls], markers: this.list.map((m) => ({ key: m.key, kind: m.kind, on: !!m.place.onScreen, dist: Math.round(m.dist) })),
      flags: this.flags ? this.flags.map((f) => ({ visible: f.root.visible, x: +f.root.position.x.toFixed(2), y: +f.root.position.y.toFixed(2), z: +f.root.position.z.toFixed(2) })) : null,
    };
  }

  hide() {
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.hud) { this.hud.show(false); this.hud.setCall('', ''); }
  }
}
