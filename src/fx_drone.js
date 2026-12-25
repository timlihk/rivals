// What a drone does to the air and the ground, and how one that has been shot down goes out (visual only, made
// on every page from what that page already knows: the drawn drones' records and the shot-down place).
//   * downwash: a hover within reach of the ground blows a low ring of dust outward under the rotors;
//   * the wreck: the airframe falls where it was hit, tumbling, on one motor's worth of dark smoke with the odd
//     spark, strikes the ground with a puff and a few bits, and lies there a few seconds.
import * as THREE from 'three';
import { DRONE_FX as D } from './fx_look.js';
import { TILE } from './fx_atlas.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _hit = {};
const DUST = new THREE.Color(...D.wash.tone), SOOT = new THREE.Color(...D.wreck.smoke), SPARK = new THREE.Color(4.2, 2.2, 0.7), GREY = [0.05, 0.055, 0.06];
const tierOf = (t, q) => t[q] ?? t.medium;

export class DroneFx {
  // make: (team) -> Object3D with userData.pose(rec, angle) (the world drone model); may be null (tests, low tiers)
  constructor(fx, make = null) {
    this.fx = fx; this.make = make;
    this.seen = []; // per drawn record: last place and speed
    this.wrecks = Array.from({ length: D.wreck.pool }, () => ({ on: false, mesh: null, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, yaw: 0, pitch: 0, roll: 0, t: 0, lain: -1, acc: 0, team: 0 }));
  }

  // records: [{ on, x, y, z, pitch, yaw, roll, team }] as drawn this frame
  // own: { x, y, z } of the local pilot's drone when it flies (never drawn on its own page), else null
  update(dt, records, physics, own = null) {
    const step = dt > 0 ? Math.min(dt, 0.1) : 0;
    if (records) for (let i = 0; i < records.length; i++) {
      const r = records[i], s = this.seen[i] || (this.seen[i] = { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, acc: 0, team: 0 });
      if (!r.on) { s.on = false; continue; }
      if (s.on && step > 0) { s.vx = (r.x - s.x) / step; s.vy = (r.y - s.y) / step; s.vz = (r.z - s.z) / step; }
      s.on = true; s.x = r.x; s.y = r.y; s.z = r.z; s.team = r.team || 0; s.yaw = r.yaw || 0;
      if (physics) this._wash(s, step, physics);
    }
    const o = this.own || (this.own = { on: false, x: 0, y: 0, z: 0, acc: 0 });
    if (own && physics && !(records || []).some((r) => r.on && (r.x - own.x) ** 2 + (r.y - own.y) ** 2 + (r.z - own.z) ** 2 < 0.25)) { o.x = own.x; o.y = own.y; o.z = own.z; this._wash(o, step, physics); }
    for (const w of this.wrecks) if (w.on) this._fall(w, step, physics);
  }

  _wash(s, step, physics) {
    const W = D.wash, rate = tierOf(W.rate, this.fx.quality);
    if (!(rate > 0) || !physics.raycast(s.x, s.y, s.z, 0, -1, 0, W.reach, _hit) || !(_hit.ny > 0.5)) return;
    const k = 1 - _hit.t / W.reach, gy = s.y - _hit.t;
    s.acc += step * rate * k;
    while (s.acc >= 1) {
      s.acc -= 1;
      const a = Math.random() * Math.PI * 2, r = W.ring[0] + Math.random() * W.ring[1], out = W.speed * (0.6 + Math.random() * 0.7) * (0.4 + 0.6 * k);
      _p.set(s.x + Math.cos(a) * r, gy + W.lift, s.z + Math.sin(a) * r);
      _v.set(Math.cos(a) * out, 0.5 + Math.random() * 0.6, Math.sin(a) * out);
      this.fx.particles.spawn({ pos: _p, vel: _v, life: W.life[0] + Math.random() * W.life[1], size0: W.size[0], size1: W.size[1] * (0.7 + Math.random() * 0.6), color: DUST,
        alpha: W.alpha * (0.4 + 0.6 * k), drag: W.drag, gravity: 0, tile: Math.random() < 0.5 ? TILE.billow : TILE.vapour, fadeIn: 0.2, rotVel: (Math.random() - 0.5) * 1.2 });
    }
  }

  // A drone was shot down at pos: the nearest drawn drone's speed and heading carry over into the fall.
  down(pos) {
    if (!pos || !Number.isFinite(pos.x + pos.y + pos.z)) return null;
    let s = null, best = D.wreck.match * D.wreck.match;
    for (const c of this.seen) { if (!c) continue; const d = (c.x - pos.x) ** 2 + (c.y - pos.y) ** 2 + (c.z - pos.z) ** 2; if (d < best) { best = d; s = c; } }
    const w = this.wrecks.find((c) => !c.on) || this.wrecks.reduce((a, b) => (a.t > b.t ? a : b));
    const K = D.wreck;
    w.on = true; w.x = pos.x; w.y = pos.y; w.z = pos.z; w.t = 0; w.lain = -1; w.acc = 0; w.team = s ? s.team : 0;
    w.vx = (s ? s.vx : 0) * K.carry; w.vy = Math.min(1.5, (s ? s.vy : 0) * K.carry); w.vz = (s ? s.vz : 0) * K.carry;
    w.yaw = s ? s.yaw || 0 : 0; w.pitch = 0; w.roll = 0;
    w.rx = (Math.random() < 0.5 ? -1 : 1) * K.spin * (0.6 + Math.random() * 0.8); w.rz = (Math.random() - 0.5) * 2 * K.spin;
    if (!w.mesh && this.make) { w.mesh = this.make(w.team); if (w.mesh) this.fx.group.add(w.mesh); }
    return w;
  }

  _fall(w, step, physics) {
    const K = D.wreck, fx = this.fx;
    w.t += step;
    if (w.lain < 0) {
      w.vy -= K.gravity * step; const drag = Math.exp(-K.drag * step); w.vx *= drag; w.vz *= drag;
      const dy = w.vy * step;
      // the ground (or a roof) under it this step
      if (physics && dy < 0 && physics.raycast(w.x, w.y, w.z, 0, -1, 0, -dy + K.rest, _hit)) { w.y -= Math.max(0, _hit.t - K.rest); this._crash(w); }
      else { w.x += w.vx * step; w.y += dy; w.z += w.vz * step; w.pitch += w.rx * step; w.roll += w.rz * step; if (w.t > K.maxFall) this._crash(w); }
      w.acc += step * tierOf(K.rate, fx.quality);
      while (w.lain < 0 && w.acc >= 1) {
        w.acc -= 1; _p.set(w.x, w.y, w.z);
        _v.set(w.vx * 0.2 + (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.5, w.vz * 0.2 + (Math.random() - 0.5) * 0.5);
        fx.particles.spawn({ pos: _p, vel: _v, life: K.life[0] + Math.random() * K.life[1], size0: K.size[0], size1: K.size[1] * (0.7 + Math.random() * 0.6), color: SOOT, alpha: K.alpha,
          drag: 0.8, gravity: -0.3, tile: Math.random() < 0.5 ? TILE.billow : TILE.vapour, fadeIn: 0.15, rotVel: (Math.random() - 0.5) * 1.4 });
        if (Math.random() < K.sparks) fx.particles.spawn({ pos: _p, vel: _v.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3), life: 0.35, size0: 0.02, size1: 0.01, color: SPARK, additive: true, gravity: 9.81, tile: TILE.streak, stretch: 0.03 });
      }
    } else if (w.t - w.lain > K.lie) w.on = false;
    else if (w.t - w.lain < K.smoulder && Math.random() < step * 6) {
      _p.set(w.x, w.y + 0.05, w.z);
      fx.particles.spawn({ pos: _p, vel: _v.set(0, 0.5, 0), life: 1.6, size0: 0.08, size1: 0.6, color: SOOT, alpha: K.alpha * 0.7, drag: 0.6, gravity: -0.3, tile: TILE.vapour, fadeIn: 0.2 });
    }
    const m = w.mesh;
    if (m) {
      m.visible = w.on;
      if (w.on) { m.position.set(w.x, w.y, w.z); m.rotation.set(w.pitch, w.yaw, w.roll, 'YXZ'); m.userData.pose?.({ team: w.team, bomb: false }, 0); }
    }
  }

  _crash(w) {
    const K = D.wreck, fx = this.fx;
    w.lain = w.t; w.pitch = K.lean * (Math.random() < 0.5 ? -1 : 1); w.roll = (Math.random() - 0.5) * K.lean;
    _p.set(w.x, w.y, w.z);
    for (let i = 0; i < K.bits; i++) {
      _v.set((Math.random() - 0.5) * 4 + w.vx * 0.3, 1 + Math.random() * 2.2, (Math.random() - 0.5) * 4 + w.vz * 0.3);
      fx.addDebris?.(_p, _v, 0.03 + Math.random() * 0.03, GREY, 2.5, w.y - K.rest);
    }
    for (let i = 0; i < K.puffs; i++) {
      const a = Math.random() * Math.PI * 2;
      fx.particles.spawn({ pos: _p, vel: _v.set(Math.cos(a) * 1.4, 0.3 + Math.random() * 0.5, Math.sin(a) * 1.4), life: 1.1 + Math.random() * 0.6, size0: 0.1, size1: 0.8, color: DUST, alpha: 0.5,
        drag: 2.2, tile: TILE.billow, fadeIn: 0.1, rotVel: (Math.random() - 0.5) * 1.2, floor: w.y - K.rest });
    }
  }

  clear() { for (const w of this.wrecks) { w.on = false; if (w.mesh) w.mesh.visible = false; } this.seen.length = 0; }
}
