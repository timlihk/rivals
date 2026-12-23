// The camera while the local player is dead in team play: TEAM.orbit s of orbit
// around your own body facing the killer, then a third-person follow of a living teammate (a click / tap or
// input.spectateNext cycles; none alive: keep orbiting). main.js render() asks apply(camera, dt) first and
// uses the player's own camera when it returns false.
import * as THREE from 'three';
import { TEAM } from './config_team.js';
import { damp } from './config.js';

const ORBIT = { dist: 4.2, up: 2.2, look: 0.9, swing: 0.5, speed: 0.4 }; // m, m, m, rad, rad/s
const FOLLOW = { back: 3.6, up: 1.7, ahead: 6, lookUp: 1.3, ease: 8, pad: 0.3 }; // m, ..., 1/s, m from walls
const _p = new THREE.Vector3(), _l = new THREE.Vector3(), _c = new THREE.Vector3(), _hit = {};

export class Spectate {
  constructor(game) {
    this.game = game;
    this.on = false; this.t = 0; this.killer = 0; this.target = 0;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.snap = true;
  }

  get active() { return this.on; }

  // killerId: who to face (0: nobody); orbit false skips the orbit (a late joiner has no body yet)
  begin(killerId, orbit = true) {
    this.on = true; this.t = orbit ? 0 : TEAM.orbit; this.killer = killerId || 0; this.target = 0; this.snap = true;
  }
  end() { this.on = false; this.target = 0; }
  // the watched teammate died or left: the next one (or the orbit) from the next frame
  lost() { this.target = 0; this.snap = true; }

  _mates() {
    const R = this.game.roster, team = R.teamOf(R.localId);
    return R.list.filter((c) => c.kind !== 'local' && c.team === team && c.ent && c.ent.alive && (!c.ent.remote || c.seen)).sort((a, b) => a.id - b.id);
  }

  update(dt) {
    if (!this.on) return;
    this.t += dt;
    if (this.t < TEAM.orbit) return;
    const mates = this._mates(), g = this.game;
    const cur = mates.findIndex((c) => c.id === this.target);
    if (cur < 0 || (g.input && g.input.spectateNext && mates.length > 1)) {
      const next = mates.length ? mates[(cur + 1) % mates.length] : null;
      if ((next ? next.id : 0) !== this.target) this.snap = true;
      this.target = next ? next.id : 0;
    }
  }

  apply(cam, dt) {
    if (!this.on) return false;
    const c = this.target ? this.game.roster.get(this.target) : null;
    if (c && c.ent && c.ent.alive) this._follow(c.ent); else this._orbit();
    const k = this.snap ? 1 : 1 - Math.exp(-FOLLOW.ease * dt);
    this.snap = false;
    this.pos.lerp(_p, k); this.look.lerp(_l, k);
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    const fov = this.game.settings.fov;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = damp(cam.fov, fov, 10, dt); cam.updateProjectionMatrix(); }
    return true;
  }

  // circle the body, the killer (if any) beyond it
  _orbit() {
    const g = this.game, b = g.player.body, kc = this.killer ? g.roster.get(this.killer) : null;
    _c.set(b.x, b.y + ORBIT.look, b.z);
    let a = this.t * ORBIT.speed;
    if (kc && kc.ent) a = Math.atan2(b.x - kc.ent.body.x, b.z - kc.ent.body.z) + Math.sin(this.t * ORBIT.speed) * ORBIT.swing;
    _p.set(_c.x + Math.sin(a) * ORBIT.dist, b.y + ORBIT.up, _c.z + Math.cos(a) * ORBIT.dist);
    this._clip(_c, _p);
    if (kc && kc.ent) _l.set(kc.ent.body.x, kc.ent.body.y + 1.2, kc.ent.body.z).lerp(_c, 0.6); else _l.copy(_c);
  }

  // behind and above the teammate, looking where they look
  _follow(e) {
    const b = e.body, fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
    _c.set(b.x, b.y + FOLLOW.lookUp, b.z);
    _p.set(b.x - fx * FOLLOW.back, b.y + FOLLOW.up, b.z - fz * FOLLOW.back);
    this._clip(_c, _p);
    _l.set(b.x + fx * FOLLOW.ahead, b.y + FOLLOW.lookUp, b.z + fz * FOLLOW.ahead);
  }

  // pull the camera in front of a wall between the subject and the wanted spot
  _clip(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz) || 1;
    if (!this.game.physics.raycast(from.x, from.y, from.z, dx / len, dy / len, dz / len, len, _hit)) return;
    const t = Math.max(0.2, _hit.t - FOLLOW.pad) / len;
    to.set(from.x + dx * t, from.y + dy * t, from.z + dz * t);
  }
}
