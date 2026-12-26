// Chunks of a broken wall: thrown out of a breach or shed by a collapsing block, they fall with their weight,
// strike the ground, bounce once or twice, come to rest lying flat and stay there for the round as the rubble
// of that break (the oldest go first when a pool is full). Three instanced draws: angular pieces, bricks and
// boards (a box with a corner gone), flat plates with broken edges (pieces of a wall and of its coat), all from
// the shapes of src/struct_geo.js. Drawn only: nothing collides with them, and they
// are small enough to be walked over. Seeded by the break, so every client throws the same pieces.
import * as THREE from 'three';
import { STRUCT as S } from './config_struct.js';
import { chunkMaterial } from './struct_mat.js';
import { soup, solid, SHAPES } from './struct_geo.js';
import { makeRnd } from './struct_math.js';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), UP = new THREE.Vector3(0, 1, 0), TILT = new THREE.Vector3(1, 0, 0);
const FLY = 1, REST = 2, HIT = { t: 0 };
export const ROCK = 0, SLAB = 1, PLATE = 2;
const FORM = [SHAPES.shard[3], SHAPES.brick[2], SHAPES.plate[1]], NAME = ['struct stones', 'struct slabs', 'struct plates'];

function shape(kind) {
  const G = soup(), rnd = makeRnd(0x5eed + kind);
  solid(G, FORM[kind], [0, 0, 0], [1, 1, 1], rnd, [1, 1, 1]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(G.pos), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(G.col), 3));
  geo.setIndex(G.idx);
  geo.computeVertexNormals();
  return geo;
}

// The pools' sun-shadow material, theirs alone (as the patches', src/struct_cut.js patchDepth, and for the same
// reason: three's shared depth material linked a program for the stones 145 s into a match on The Peak). Its one
// program is made when the pools are shown for the warm frame (setWarmVisible).
let depth = null;
export function chunkDepth() {
  if (!depth) { depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.name = 'struct chunk depth'; }
  return depth;
}

class Pool {
  constructor(kind, mat, cap, shadow) {
    this.cap = cap; this.limit = cap; this.next = 0; this.flying = 0; // limit: slots in use at this graphics tier
    const mesh = this.mesh = new THREE.InstancedMesh(shape(kind), mat, cap);
    mesh.name = NAME[kind];
    mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.customDepthMaterial = chunkDepth();
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    Object.assign(mesh.userData, { structOwn: true, noPropCull: true, noAO: true, _sliced: true });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    // per chunk: position 3, velocity 3, spin axis 3, spin speed, half size 3, floor, range left, delay, lying yaw, bounces
    this.f = new Float32Array(cap * 18); this.q = new Float32Array(cap * 4); this.state = new Uint8Array(cap);
    this.clear();
  }
  clear() {
    this.state.fill(0); this.next = 0; this.flying = 0;
    for (let i = 0; i < this.cap; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }
  // the slot a new chunk takes: a free one, else the oldest at rest
  take() {
    const n = Math.max(1, Math.min(this.cap, this.limit));
    for (let k = 0; k < n; k++) { const i = (this.next + k) % n; if (this.state[i] !== FLY) { this.next = (i + 1) % n; return i; } }
    return -1;
  }
}

export class StructChunks {
  constructor(game, parent, tier) {
    this.game = game;
    this.mat = chunkMaterial();
    const cap = Math.max(1, tier(S.chunkPool)), shadow = tier(S.chunkShadow) > 0;
    this.pools = [ROCK, SLAB, PLATE].map((kind) => new Pool(kind, this.mat, cap, shadow));
    for (const p of this.pools) parent.add(p.mesh);
    this.frame = 0;
    this.stats = { thrown: 0 };
  }
  get flying() { return this.pools.reduce((n, p) => n + p.flying, 0); }
  get resting() { return this.pools.reduce((n, p) => n + p.state.reduce((k, s) => k + (s === REST ? 1 : 0), 0), 0); }
  reset() { for (const p of this.pools) p.clear(); }
  // how many slots each pool uses at this graphics tier, and whether the chunks throw shadows
  tier(of) {
    const cap = of(S.chunkPool), shadow = of(S.chunkShadow) > 0;
    for (const p of this.pools) { p.limit = Math.min(p.cap, cap); p.mesh.castShadow = shadow; }
  }
  // the ground in `box` ({minX..maxZ}) changed (a ruin sank lower): what lay there falls again
  loosen(box, floor) {
    for (const P of this.pools) for (let i = 0; i < P.cap; i++) {
      const o = i * 18, f = P.f;
      if (P.state[i] !== REST || f[o] < box.minX || f[o] > box.maxX || f[o + 2] < box.minZ || f[o + 2] > box.maxZ || f[o + 1] < box.minY) continue;
      P.state[i] = FLY; P.flying++;
      f[o + 3] = f[o + 4] = f[o + 5] = 0; f[o + 13] = floor; f[o + 14] = Infinity; f[o + 15] = 0; f[o + 17] = 9; f[o + 9] *= 0.3;
    }
  }
  setWarmVisible(on) {
    for (const p of this.pools) { if (on) { p.mesh.visible = true; } else if (!p.state.some((s) => s)) p.mesh.visible = false; }
  }

  // one chunk: kind ROCK | SLAB | PLATE, from pos with velocity vel ({x, y, z}), half sizes [x, y, z] (y the thin one),
  // colour [r, g, b], floor (the ground under it now), delay s before it lets go, rnd for its spin
  throw(kind, pos, vel, half, col, floor, delay, rnd) {
    const P = this.pools[kind], i = P.take();
    if (i < 0) return;
    const f = P.f, o = i * 18, ph = this.game.physics;
    if (P.state[i] !== FLY) P.flying++;
    P.state[i] = FLY;
    f[o] = pos.x; f[o + 1] = pos.y; f[o + 2] = pos.z; f[o + 3] = vel.x; f[o + 4] = vel.y; f[o + 5] = vel.z;
    _ax.set(rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5).normalize();
    f[o + 6] = _ax.x; f[o + 7] = _ax.y; f[o + 8] = _ax.z; f[o + 9] = S.chunk.spin * (0.3 + rnd());
    f[o + 10] = half[0]; f[o + 11] = half[1]; f[o + 12] = half[2]; f[o + 13] = floor;
    // how far it can fly level before something solid stops it (a wall across the room)
    const sp = Math.hypot(vel.x, vel.z);
    f[o + 14] = sp > 0.3 && ph && ph.raycast(pos.x, pos.y, pos.z, vel.x / sp, 0, vel.z / sp, S.chunk.range, HIT) ? Math.max(0, HIT.t - 0.2) : S.chunk.range;
    f[o + 15] = delay; f[o + 16] = rnd() * 6.283; f[o + 17] = 0;
    _q.setFromAxisAngle(_ax, rnd() * 6.283);
    P.q[i * 4] = _q.x; P.q[i * 4 + 1] = _q.y; P.q[i * 4 + 2] = _q.z; P.q[i * 4 + 3] = _q.w;
    P.mesh.setColorAt(i, _c.setRGB(col[0], col[1], col[2]));
    P.mesh.instanceColor.needsUpdate = true;
    P.mesh.setMatrixAt(i, ZERO); P.mesh.instanceMatrix.needsUpdate = true;
    P.mesh.visible = true;
    this.stats.thrown++;
  }

  update(dt) {
    if (!this.flying) return;
    const C = S.chunk, ph = this.game.physics, probe = (this.frame++ % C.probeEvery) === 0;
    for (const P of this.pools) {
      if (!P.flying) continue;
      const f = P.f, Q = P.q;
      for (let i = 0; i < P.cap; i++) {
        if (P.state[i] !== FLY) continue;
        const o = i * 18;
        if (f[o + 15] > 0) { f[o + 15] -= dt; if (f[o + 15] > 0) continue; }
        f[o + 4] -= C.gravity * dt;
        const step = Math.hypot(f[o + 3], f[o + 5]) * dt;
        if (step > f[o + 14]) { f[o + 3] *= -0.12; f[o + 5] *= -0.12; f[o + 14] = Infinity; } // met a wall: it drops there
        else f[o + 14] -= step;
        f[o] += f[o + 3] * dt; f[o + 1] += f[o + 4] * dt; f[o + 2] += f[o + 5] * dt;
        if (probe && ph && f[o + 4] < 0) { const g = ph.groundY(f[o], f[o + 1] + 0.3, f[o + 2]); if (g > -1e3 && g <= f[o + 1] + 0.3) f[o + 13] = g; }
        _q.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]).premultiply(_dq.setFromAxisAngle(_ax.set(f[o + 6], f[o + 7], f[o + 8]), f[o + 9] * dt));
        const r = Math.min(f[o + 10], f[o + 12]) * 0.6 + f[o + 11] * 0.4;
        if (f[o + 1] - r <= f[o + 13] && f[o + 4] < 0) {
          if (f[o + 4] < -C.bounceAt && f[o + 17] < C.bounces) {
            f[o + 1] = f[o + 13] + r; f[o + 4] *= -C.bounce; f[o + 3] *= C.skid; f[o + 5] *= C.skid; f[o + 9] *= 0.5; f[o + 17]++;
          } else {
            // at rest: lying on its largest face, a little askew
            P.state[i] = REST; P.flying--;
            f[o + 1] = f[o + 13] + f[o + 11] * 0.85;
            _q.setFromAxisAngle(UP, f[o + 16]).multiply(_dq.setFromAxisAngle(TILT, (f[o + 16] % 1 - 0.5) * 0.35));
          }
        }
        Q[i * 4] = _q.x; Q[i * 4 + 1] = _q.y; Q[i * 4 + 2] = _q.z; Q[i * 4 + 3] = _q.w;
        P.mesh.setMatrixAt(i, _m.compose(_p.set(f[o], f[o + 1], f[o + 2]), _q, _s.set(f[o + 10], f[o + 11], f[o + 12])));
      }
      P.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
