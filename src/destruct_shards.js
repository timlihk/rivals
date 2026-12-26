// Pieces of a broken pane in flight and on the ground: two instanced pools (blades of plate glass, cubes of
// tempered glass), one draw call each while any piece lives. A piece waits its delay in the pane, falls and
// tumbles, lands flat (a cube bounces once), lies there a moment and shrinks away. Drawn only: nothing collides
// with them and nothing here is sent. The oldest piece gives way when the pool is full.
import * as THREE from 'three';
import { GLASS as G } from './config_glass.js';
import { shardMaterial } from './destruct_pane_mat.js';

const S = 20; // numbers a piece
const PX = 0, VX = 3, AX = 6, ANG = 9, SPIN = 10, SX = 11, DELAY = 14, LIFE = 15, FLOOR = 16, STATE = 17, YAW = 18, BRIEF = 19;
const FREE = 0, WAIT = 1, FLY = 2, REST = 3;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), YAX = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // a blade's face (z) turned up

// an uneven five-cornered blade in the xy plane, one unit across
function bladeGeometry() {
  const P = [[-0.5, -0.28], [0.12, -0.5], [0.5, 0.06], [0.16, 0.5], [-0.36, 0.18]];
  const pos = [], nor = [];
  for (let i = 1; i < P.length - 1; i++) for (const k of [0, i, i + 1]) { pos.push(P[k][0], P[k][1], 0); nor.push(0, 0, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

class Pool {
  constructor(game, group, cap, cube) {
    this.cap = cap; this.cube = cube; this.d = new Float32Array(cap * S); this.q0 = new Float32Array(cap * 4);
    this.next = 0; this.live = 0;
    const mat = shardMaterial(game, cube ? 0.55 : 0.42);
    this.mesh = new THREE.InstancedMesh(cube ? new THREE.BoxGeometry(1, 1, 1) : bladeGeometry(), mat, cap);
    this.mesh.name = cube ? 'glass dice' : 'glass blades';
    this.mesh.frustumCulled = false; this.mesh.userData.noAO = true; this.mesh.renderOrder = 1; this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, ZERO);
    group.add(this.mesh);
  }
  clear() {
    this.d.fill(0); this.next = 0; this.live = 0; this.mesh.visible = false;
    for (let i = 0; i < this.cap; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // pos, vel: world; quat: how the piece lies in its pane; size: [long, short, thick]
  // brief: it does not lie on the ground (a crazed sheet falls to crumbs there)
  add(pos, vel, quat, sx, sy, sz, delay, floor, rnd, spin, col, brief = 0) {
    const i = this.next, o = i * S, d = this.d;
    this.next = (i + 1) % this.cap;
    if (d[o + STATE] === FREE) this.live++;
    d[o + PX] = pos.x; d[o + PX + 1] = pos.y; d[o + PX + 2] = pos.z;
    d[o + VX] = vel.x; d[o + VX + 1] = vel.y; d[o + VX + 2] = vel.z;
    _ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    if (_ax.lengthSq() < 1e-6) _ax.set(1, 0, 0);
    _ax.normalize();
    d[o + AX] = _ax.x; d[o + AX + 1] = _ax.y; d[o + AX + 2] = _ax.z;
    d[o + ANG] = 0; d[o + SPIN] = spin;
    d[o + SX] = sx; d[o + SX + 1] = sy; d[o + SX + 2] = sz;
    d[o + DELAY] = delay; d[o + LIFE] = G.flight; d[o + FLOOR] = floor; d[o + STATE] = delay > 0 ? WAIT : FLY; d[o + YAW] = rnd() * 6.283; d[o + BRIEF] = brief;
    this.q0[i * 4] = quat.x; this.q0[i * 4 + 1] = quat.y; this.q0[i * 4 + 2] = quat.z; this.q0[i * 4 + 3] = quat.w;
    this.mesh.setColorAt(i, col);
    this.mesh.instanceColor.needsUpdate = true;
    this._write(i, 1);
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  _write(i, k) {
    const o = i * S, d = this.d;
    _p.set(d[o + PX], d[o + PX + 1], d[o + PX + 2]);
    if (d[o + STATE] === REST) {
      _q.setFromAxisAngle(YAX, d[o + YAW]);
      if (!this.cube) _q.multiply(FLAT);
    } else {
      _q.set(this.q0[i * 4], this.q0[i * 4 + 1], this.q0[i * 4 + 2], this.q0[i * 4 + 3]);
      if (d[o + ANG]) _q.premultiply(_q2.setFromAxisAngle(_ax.set(d[o + AX], d[o + AX + 1], d[o + AX + 2]), d[o + ANG]));
    }
    this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(d[o + SX] * k, d[o + SX + 1] * k, d[o + SX + 2] * k)));
  }
  update(dt, rest) {
    if (!this.live) return;
    const d = this.d;
    let wrote = false;
    for (let i = 0; i < this.cap; i++) {
      const o = i * S, st = d[o + STATE];
      if (st === FREE) continue;
      if (st === WAIT) { if ((d[o + DELAY] -= dt) <= 0) d[o + STATE] = FLY; continue; }
      d[o + LIFE] -= dt;
      if (d[o + LIFE] <= 0) { d[o + STATE] = FREE; this.live--; this.mesh.setMatrixAt(i, ZERO); wrote = true; continue; }
      if (st === REST) {
        const fade = d[o + BRIEF] ? G.dice.sheetRest : G.fade;
        if (d[o + LIFE] < fade) { this._write(i, d[o + LIFE] / fade); wrote = true; }
        continue;
      }
      // thin glass flutters: a little drag, more across than down
      const drag = Math.max(0, 1 - (this.cube ? 0.25 : 0.9) * dt);
      d[o + VX] *= drag; d[o + VX + 2] *= drag;
      d[o + VX + 1] -= 9.81 * dt;
      d[o + PX] += d[o + VX] * dt; d[o + PX + 1] += d[o + VX + 1] * dt; d[o + PX + 2] += d[o + VX + 2] * dt;
      d[o + ANG] += d[o + SPIN] * dt;
      const low = d[o + FLOOR] + (this.cube ? d[o + SX + 2] * 0.5 : 0.006);
      if (d[o + PX + 1] <= low && d[o + VX + 1] < 0) {
        d[o + PX + 1] = low;
        if (this.cube && d[o + VX + 1] < -2.2 && d[o + SPIN] > 0) { // one short hop
          d[o + VX + 1] *= -0.22; d[o + VX] *= 0.45; d[o + VX + 2] *= 0.45; d[o + SPIN] = -d[o + SPIN] * 0.5;
        } else {
          d[o + STATE] = REST;
          d[o + LIFE] = d[o + BRIEF] ? G.dice.sheetRest : rest[0] + ((i * 0.618034) % 1) * rest[1] + G.fade;
        }
      }
      this._write(i, 1); wrote = true;
    }
    if (wrote) this.mesh.instanceMatrix.needsUpdate = true;
    if (!this.live) this.mesh.visible = false;
  }
  dispose(group) { group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}

export class GlassShards {
  constructor(game, group, cap) {
    this.blades = new Pool(game, group, cap, false);
    this.dice = new Pool(game, group, cap, true);
  }
  get live() { return this.blades.live + this.dice.live; }
  pool(tempered) { return tempered ? this.dice : this.blades; }
  update(dt, rest) { this.blades.update(dt, rest); this.dice.update(dt, rest); }
  clear() { this.blades.clear(); this.dice.clear(); }
  // compiled with the other breaking materials before the match (src/fx.js warm)
  warm(on) { for (const p of [this.blades, this.dice]) if (on) { p.mesh.visible = true; p.mesh.instanceMatrix.needsUpdate = true; } else p.clear(); }
  dispose(group) { this.blades.dispose(group); this.dice.dispose(group); }
}
