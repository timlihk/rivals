// What breaking glass looks like (drawn only; the pane's state is src/destruct_state.js):
//   a pane that holds   every round leaves a hole with radial and ring cracks (a card of the crack atlas, cut
//                       to the pane); from the second round long fractures run out under them and grow, and
//                       small pieces drop from the hit. Tempered glass crazes instead.
//   a pane that breaks  its pieces fall as a curtain (src/destruct_shards.js: blades, or cubes for tempered
//                       glass), glinting, and a ragged remnant stays along the frame (src/destruct_pane_mat.js).
//                       A blast leaves crumbs only and throws everything inwards.
// Stars after the first are laid by each client from the rounds it sees (src/impact_fx.js), not sent.
import * as THREE from 'three';
import { DESTRUCT as D } from './config_world.js';
import { GLASS as G } from './config_glass.js';
import { crackAtlas, CRACK_TILES as T } from './destruct_tex.js';
import { crackMaterial, remnantMaterial } from './destruct_pane_mat.js';
import { GlassShards } from './destruct_shards.js';
import { burstPlan, burstCount, isTempered, clipRect, makeRnd, tier, STRIDE } from './destruct_glass_plan.js';
import { TILE } from './fx_atlas.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qz = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Color();
const ZAX = new THREE.Vector3(0, 0, 1), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _clip = [0, 0, 0, 0];
const GLINT = new THREE.Color(2.2, 2.4, 2.6);
const SPARK = { pos: _p, vel: _v, color: GLINT, life: 0, size0: 0, size1: 0, alpha: 1, additive: true, gravity: 9, drag: 0.6, tile: TILE.streak, stretch: 0.014, frames: 0, rotVel: 0, floor: undefined, wind: 0 };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

function instanced(geo, mat, n, name) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  m.name = name; m.count = 0; m.frustumCulled = false; m.userData.noAO = true;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}
function attr(geo, name, n, size) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * size), size);
  a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute(name, a);
  return a;
}

export class GlassFx {
  constructor(game, group) {
    this.game = game; this.group = group;
    const n = D.crackDecals, geo = new THREE.PlaneGeometry(1, 1);
    this.clip = attr(geo, 'aClip', n, 4); this.tile = attr(geo, 'aTile', n, 4);
    this.cracks = instanced(geo, crackMaterial(crackAtlas()), n, 'cracks');
    this.cracks.count = n;
    this.crackOwner = new Int32Array(n).fill(-1);
    this.crackAt = new Float32Array(n * 3); // pane u, v and face of each star (to tell a new hit from the same one)
    this.crackNext = 0;
    group.add(this.cracks);
    this.room = null; this.open = null; this.shards = null;
    this.stars = new Map();   // pane id -> { n: rounds seen, run: slot of its long fractures or -1, first: [u, v, f] }
    this.broken = new Set();
    this.byBox = new Map(); this.defs = [];
    this.blasts = []; this.breaks = [];
    this.veil = { t: -1, x: 0, y: 0, z: 0 };
    this._wipe();
  }

  onMap(nPanes, defs = []) {
    this.defs = defs; this.byBox = new Map();
    // (a pane that collides is met at its collider: a balustrade panel, a shelter wall)
    defs.forEach((d, i) => { if (d && d.kind === 'glass' && d.box) { this.byBox.set(d.box, i); if (d.glassCol) this.byBox.set(d.glassCol, i); } });
    for (const k of ['room', 'open']) if (this[k]) { this.group.remove(this[k]); this[k].geometry.dispose(); this[k].material.dispose(); this[k].dispose(); }
    const make = (open, n, name) => {
      const geo = new THREE.PlaneGeometry(1, 1), m = instanced(geo, remnantMaterial(open), n, name);
      m.userData.pane = attr(geo, 'aPane', n, 4); m.userData.hit = attr(geo, 'aHit', n, 3);
      if (open) m.renderOrder = 1;
      return m;
    };
    this.room = make(false, nPanes * 2, 'shattered');
    this.open = make(true, nPanes, 'glass remnants');
    this.group.add(this.room, this.open);
    if (this.shards) this.shards.dispose(this.group);
    this.shards = new GlassShards(this.game, this.group, tier(G.pool, this.game.qualityLevel));
    this.reset();
  }

  warm(on) {
    if (!on) { this.reset(); return; }
    this.cracks.visible = true;
    for (const m of [this.room, this.open]) if (m) { m.visible = true; m.count = Math.max(1, m.count); m.setMatrixAt(0, ZERO); m.instanceMatrix.needsUpdate = true; }
    this.shards?.warm(true);
  }

  _wipe() {
    for (let i = 0; i < this.crackOwner.length; i++) { this.crackOwner[i] = -1; this.cracks.setMatrixAt(i, ZERO); }
    this.cracks.instanceMatrix.needsUpdate = true;
    this.crackNext = 0; // a new round starts its ring at the same slot, so a replay looks the same
    this.cracks.visible = false;
    this.stars.clear(); this.broken.clear(); this.blasts.length = 0; this.breaks.length = 0;
  }
  reset() {
    this._wipe();
    for (const m of [this.room, this.open]) if (m) { m.count = 0; m.visible = false; }
    this.shards?.clear();
  }
  update(dt) {
    if (this.shards && this.shards.live) this.shards.update(dt, G.rest[this.game.qualityLevel] || G.rest.tablet);
  }

  _slot(id) {
    const i = this.crackNext;
    this.crackNext = (i + 1) % this.crackOwner.length;
    const old = this.crackOwner[i];
    if (old >= 0) { const r = this.stars.get(old); if (r && r.run === i) r.run = -1; }
    this.crackOwner[i] = id;
    return i;
  }
  // a card of the atlas on pane `def`, centred (cu, cv) on face f (+1 / -1 along def.n), cut to the pane
  _card(i, def, cu, cv, f, size, tile, alpha) {
    const U = def.u, V = def.v, N = def.n, c = def.c, off = (def.t || 0) + 0.004;
    _x.set(U[0] * f, U[1] * f, U[2] * f); _y.set(V[0], V[1], V[2]); _z.set(N[0] * f, N[1] * f, N[2] * f);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    _p.set(c[0] + U[0] * cu + V[0] * cv + _z.x * off, c[1] + U[1] * cu + V[1] * cv + _z.y * off, c[2] + U[2] * cu + V[2] * cv + _z.z * off);
    this.cracks.setMatrixAt(i, _m.compose(_p, _q, _s.set(size, size, 1)));
    clipRect(cu * f, cv, size, def.w, def.h, _clip);
    this.clip.setXYZW(i, _clip[0], _clip[1], _clip[2], _clip[3]);
    this.tile.setXYZW(i, tile, i % 2 ? 1 : -1, i % 4 < 2 ? 1 : -1, alpha);
    this.crackAt[i * 3] = cu; this.crackAt[i * 3 + 1] = cv; this.crackAt[i * 3 + 2] = f;
  }
  _flush() {
    this.cracks.instanceMatrix.needsUpdate = this.clip.needsUpdate = this.tile.needsUpdate = true;
    this.cracks.visible = true;
  }

  // A crack where a round met glass. With a pane (bounds: its def) the star lies on the pane and is cut to it;
  // a second star on the spot of an earlier one is not laid (false). Without (a car window): a crazed patch.
  crack(id, pos, n, size, spin, bounds = null) {
    if (!bounds || !bounds.c || !bounds.u || !bounds.v) {
      const i = this._slot(id);
      _z.set(n.x, n.y, n.z).normalize();
      _q.setFromUnitVectors(ZAX, _z).multiply(_qz.setFromAxisAngle(ZAX, spin || 0));
      _p.set(pos.x + _z.x * 0.004, pos.y + _z.y * 0.004, pos.z + _z.z * 0.004);
      this.cracks.setMatrixAt(i, _m.compose(_p, _q, _s.set(size, size, 1)));
      this.clip.setXYZW(i, -0.5, -0.5, 0.5, 0.5);
      this.tile.setXYZW(i, T.craze, 1, 1, 1);
      this._flush();
      return true;
    }
    const def = bounds, c = def.c, U = def.u, V = def.v, N = def.n;
    const rx = pos.x - c[0], ry = pos.y - c[1], rz = pos.z - c[2];
    const cu = Math.max(-def.w / 2, Math.min(def.w / 2, rx * U[0] + ry * U[1] + rz * U[2]));
    const cv = Math.max(-def.h / 2, Math.min(def.h / 2, rx * V[0] + ry * V[1] + rz * V[2]));
    const f = n.x * N[0] + n.y * N[1] + n.z * N[2] < 0 ? -1 : 1;
    for (let k = 0; k < this.crackOwner.length; k++) {
      if (this.crackOwner[k] !== id) continue;
      if (Math.hypot(this.crackAt[k * 3] - cu, this.crackAt[k * 3 + 1] - cv) < G.star.near) return false;
    }
    let rec = this.stars.get(id);
    if (!rec) this.stars.set(id, rec = { n: 0, run: -1, first: [cu, cv, f] });
    rec.n++;
    const tempered = this.tempered(def), i = this._slot(id);
    const sz = (G.star.size[0] + ((i * 0.618034) % 1) * (G.star.size[1] - G.star.size[0])) * (tempered ? 1.5 : 1);
    this._card(i, def, cu, cv, f, sz, tempered ? T.craze : i % 2 ? T.starB : T.starA, 1);
    if (rec.n > 1) {
      // the long fractures: one card a pane, larger and plainer with every round
      const R = G.star, k = Math.min(1, (rec.n - 2) / 4);
      const run = Math.min(R.run[1], Math.max(def.w, def.h) * 1.3, R.run[0] * Math.pow(R.runGrow, rec.n - 2));
      if (rec.run < 0) rec.run = this._slot(id);
      this._card(rec.run, def, rec.first[0], rec.first[1], rec.first[2], tempered ? run * 1.2 : run, tempered ? T.craze : T.runs, R.runAlpha[0] + (R.runAlpha[1] - R.runAlpha[0]) * k);
      this.crackAt[rec.run * 3] = 1e9; // never the "same hit" as a star
    }
    this._flush();
    return true;
  }
  clearCracks(id) {
    let any = false;
    for (let i = 0; i < this.crackOwner.length; i++) if (this.crackOwner[i] === id) { this.crackOwner[i] = -1; this.cracks.setMatrixAt(i, ZERO); any = true; }
    if (any) this.cracks.instanceMatrix.needsUpdate = true;
    this.stars.delete(id);
  }

  tempered(def) {
    if (def.tempered === undefined) {
      const ph = this.game.physics, c = def.c, n = def.n;
      let ground = null;
      if (ph && ph.groundY && c && n) {
        const y = c[1] - def.h / 2 + 0.25;
        ground = Math.max(ph.groundY(c[0] + n[0] * 0.35, y, c[2] + n[2] * 0.35), ph.groundY(c[0] - n[0] * 0.35, y, c[2] - n[2] * 0.35));
      }
      def.tempered = isTempered(def, ground);
    }
    return def.tempered;
  }

  // true: `solid` is a pane that still stands, or its collider
  isPane(solid) { const id = this.byBox.get(solid); return id !== undefined && !this.broken.has(id); }
  // A round the local flight resolver put on glass (src/impact_fx.js), whoever fired it. True: `solid` is a
  // breakable pane and its cracks are looked after here.
  hit(solid, pos, n) {
    const id = this.byBox.get(solid);
    if (id === undefined) return false;
    if (this.broken.has(id)) return true;
    const def = this.defs[id];
    if (!def || !def.c || !def.u) return false;
    this.veil.t = now(); this.veil.x = pos.x; this.veil.y = pos.y; this.veil.z = pos.z;
    if (!this.crack(id, pos, n, 0, 0, def)) return true;
    const rec = this.stars.get(id);
    if (rec && rec.n > 1 && this.shards) this._bits(def, pos, n, id * 31 + rec.n);
    return true;
  }
  // The round that just holed a pane meets the wall close behind it: that wall's dust would come out through
  // glass that still stands.
  veiled(pos) {
    const v = this.veil;
    return now() - v.t < 0.12 && Math.hypot(pos.x - v.x, pos.y - v.y, pos.z - v.z) < 0.4;
  }
  // the few pieces a further round knocks out of a cracked pane: they leave on the far side and drop
  _bits(def, pos, n, seed) {
    const rnd = makeRnd(seed), tempered = this.tempered(def), pool = this.shards.pool(tempered);
    const k = tier(G.hitBits, this.game.qualityLevel), floor = this._floor(pos.x - n.x * 0.3, pos.y, pos.z - n.z * 0.3);
    this._paneQuat(def);
    for (let i = 0; i < k; i++) {
      const a = tempered ? 0.02 + rnd() * 0.03 : 0.03 + rnd() * 0.07;
      _p.set(pos.x + (rnd() - 0.5) * 0.08, pos.y + (rnd() - 0.5) * 0.08, pos.z + (rnd() - 0.5) * 0.08);
      _v.set(-n.x * (0.6 + rnd() * 1.6) + (rnd() - 0.5) * 0.7, rnd() * 0.8, -n.z * (0.6 + rnd() * 1.6) + (rnd() - 0.5) * 0.7);
      this._tint(rnd, tempered);
      pool.add(_p, _v, _q, a, tempered ? a : a * (0.4 + rnd() * 0.5), tempered ? a : 1, 0, floor, rnd, 4 + rnd() * 8, _c);
    }
  }
  _paneQuat(def) {
    const U = def.u, V = def.v, N = def.n;
    return _q.setFromRotationMatrix(_m.makeBasis(_x.set(U[0], U[1], U[2]), _y.set(V[0], V[1], V[2]), _z.set(N[0], N[1], N[2])));
  }
  _tint(rnd, tempered) {
    const k = 0.8 + rnd() * 0.4, w = tempered ? 0.12 : 0.28;
    return _c.setRGB((G.col[0] + (1 - G.col[0]) * w) * k, (G.col[1] + (1 - G.col[1]) * w) * k, (G.col[2] + (1 - G.col[2]) * w) * k);
  }
  _floor(x, y, z) { const ph = this.game.physics; return ph && ph.groundY ? ph.groundY(x, y, z) : 0; }

  // ------------------------------------------------------------------ a pane goes
  blastAt(pos, radius) {
    const t = now(), r = radius * 1.7;
    this.blasts.push({ x: pos.x, y: pos.y, z: pos.z, r, t });
    if (this.blasts.length > 8) this.blasts.shift();
    // panes whose break was reported just before this client saw the burst
    for (const b of this.breaks) {
      if (t - b.t > G.blastMemory || Math.hypot(b.x - pos.x, b.y - pos.y, b.z - pos.z) > r + b.r) continue;
      for (const [mesh, i] of b.slots) { mesh.userData.hit.setZ(i, b.tempered ? 0.5 : G.fringe.blast); mesh.userData.hit.needsUpdate = true; }
    }
  }
  _blasted(c, r = 0) {
    const t = now();
    for (const b of this.blasts) if (t - b.t <= G.blastMemory && Math.hypot(b.x - c[0], b.y - c[1], b.z - c[2]) <= b.r + r) return true;
    return false;
  }

  // what stays in the frame: faces (+1 / -1 along def.n) get a card with a dark room behind the glass, a
  // see-through pane (faces null; its own triangles are gone) one card of glass only
  shatter(def, faces, id = -1, p = null) {
    if (id >= 0) { this.broken.add(id); this.stars.delete(id); }
    if (!this.room || !def.c) return;
    if (!faces && !def.rect) return; // an odd-shaped opening (a car's side glass): nothing square to hang glass on
    const [x, y, z] = def.c, N = def.n, U = def.u, V = def.v, k = def.card || 1;
    const hu = p ? (p.x - x) * U[0] + (p.y - y) * U[1] + (p.z - z) * U[2] : 0, hv = p ? (p.x - x) * V[0] + (p.y - y) * V[1] + (p.z - z) * V[2] : def.h * 0.1;
    const tempered = this.tempered(def), r = Math.hypot(def.w, def.h) / 2;
    def.openFace = faces && faces.length === 1 ? faces[0] : 0; // glass set in a wall falls to the open side
    const keep = this._blasted(def.c, r) ? (tempered ? 0.5 : G.fringe.blast) : 1;
    const mesh = faces ? this.room : this.open, slots = [];
    for (const f of faces || [1]) {
      if (mesh.count >= mesh.instanceMatrix.count) break;
      const off = faces ? (def.t || 0) + 0.004 : 0, i = mesh.count++;
      _z.set(N[0] * f, N[1] * f, N[2] * f); _x.set(U[0] * f, U[1] * f, U[2] * f); _y.crossVectors(_z, _x);
      _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      _p.set(x + _z.x * off, y + _z.y * off, z + _z.z * off);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(def.w * k, def.h * k, 1)));
      mesh.userData.pane.setXYZW(i, def.w * k, def.h * k, 1 + (Math.abs(id) % 89), tempered ? 1 : 0);
      mesh.userData.hit.setXYZ(i, hu * f, hv, keep);
      slots.push([mesh, i]);
    }
    if (!slots.length) return;
    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = mesh.userData.pane.needsUpdate = mesh.userData.hit.needsUpdate = true;
    this.breaks.push({ x, y, z, r, t: now(), tempered, slots });
    if (this.breaks.length > 24) this.breaks.shift();
  }

  // the pieces of pane `def`, struck at `contact` by something travelling along `dir` (either may be null)
  burst(def, dir, seed, contact) {
    if (!this.shards || !def.c) return 0;
    const q = this.game.qualityLevel, tempered = this.tempered(def), c = def.c, U = def.u, V = def.v, N = def.n;
    const blast = this._blasted(c, Math.hypot(def.w, def.h) / 2);
    const hu = contact ? (contact.x - c[0]) * U[0] + (contact.y - c[1]) * U[1] + (contact.z - c[2]) * U[2] : 0;
    const hv = contact ? (contact.x - c[0]) * V[0] + (contact.y - c[1]) * V[1] + (contact.z - c[2]) * V[2] : 0;
    const plan = burstPlan({ w: def.w, h: def.h, hu, hv, tempered, blast, count: burstCount(def.w * def.h * (def.fill || 1), tempered, q), seed });
    const rnd = makeRnd(seed ^ 0x51ed), SP = G.speed, wall = def.openFace || 0;
    let ox = dir ? dir.x : N[0], oy = dir ? dir.y : N[1], oz = dir ? dir.z : N[2];
    let fwd = ox * N[0] + oy * N[1] + oz * N[2] < 0 ? -1 : 1;
    if (wall && fwd !== wall) { // a wall behind: the pieces come back out
      const k = 2 * (ox * N[0] + oy * N[1] + oz * N[2]);
      ox = (ox - N[0] * k) * 0.45; oy = (oy - N[1] * k) * 0.45; oz = (oz - N[2] * k) * 0.45; fwd = wall;
    }
    // the ground on either side, at three places along the pane
    const foot = c[1] - def.h / 2 * Math.abs(V[1]) + 0.25, floors = [];
    for (const side of [1, -1]) for (const a of [-1, 0, 1]) {
      floors.push(this._floor(c[0] + U[0] * a * def.w / 3 + N[0] * side * 0.4, foot, c[2] + U[2] * a * def.w / 3 + N[2] * side * 0.4));
    }
    const fx = this.game.fx, glints = fx && fx.particles ? tier(G.glints, q) : 0, every = Math.max(1, Math.floor(plan.n / Math.max(1, glints)));
    for (let i = 0; i < plan.n; i++) {
      const o = i * STRIDE, u = plan.data[o], v = plan.data[o + 1], near = plan.data[o + 6] > 0;
      _p.set(c[0] + U[0] * u + V[0] * v, c[1] + U[1] * u + V[1] * v, c[2] + U[2] * u + V[2] * v);
      let side = fwd;
      if (blast) {
        const s = SP.blast[0] + rnd() * (SP.blast[1] - SP.blast[0]);
        _v.set(ox * s + (rnd() - 0.5) * 2.4, oy * s + rnd() * 1.6, oz * s + (rnd() - 0.5) * 2.4);
      } else if (near && dir) {
        const s = SP.near[0] + rnd() * (SP.near[1] - SP.near[0]);
        _v.set(ox * s + (rnd() - 0.5) * 1.2, oy * s + rnd() * 1.0, oz * s + (rnd() - 0.5) * 1.2);
      } else {
        side = wall || (rnd() < 0.72 ? fwd : -fwd);
        const s = (SP.far[0] + rnd() * (SP.far[1] - SP.far[0])) * side;
        _v.set(N[0] * s + (rnd() - 0.5) * 0.5, (rnd() - 0.6) * 0.5, N[2] * s + (rnd() - 0.5) * 0.5);
      }
      const col = Math.max(0, Math.min(2, Math.round((u / def.w + 0.5) * 2)));
      const floor = floors[(side > 0 ? 0 : 3) + col];
      this._paneQuat(def).multiply(_qz.setFromAxisAngle(ZAX, rnd() * 6.283));
      const kind = plan.data[o + 7], cube = kind === 1;
      this._tint(rnd, tempered);
      const R = cube ? G.dice.spin : G.plate.spin;
      this.shards.pool(cube).add(_p, _v, _q, plan.data[o + 2], plan.data[o + 3], cube ? plan.data[o + 4] : 1, plan.data[o + 5], floor, rnd, R[0] + rnd() * (R[1] - R[0]), _c, kind === 2 ? 1 : 0);
      if (glints && i % every === 0) {
        SPARK.life = 0.18 + rnd() * 0.22; SPARK.size0 = 0.016; SPARK.size1 = 0.006; SPARK.floor = floor;
        _v.multiplyScalar(1.6).setY(_v.y + 1.2);
        fx.particles.spawn(SPARK);
      }
    }
    return plan.n;
  }

  // tempered glass with no pane to lay it out on (a car window): a small cloud of cubes
  cloud(c, w, h, dir, seed) {
    if (!this.shards) return 0;
    const rnd = makeRnd(seed), n = Math.max(4, Math.round(tier(G.burst, this.game.qualityLevel) * 0.18)), floor = this._floor(c.x, c.y, c.z);
    _q.identity();
    for (let i = 0; i < n; i++) {
      const clump = rnd() < G.dice.clumps, r = clump ? G.dice.clump : G.dice.one, a = (r[0] + rnd() * (r[1] - r[0])) * (clump ? 0.7 : 1);
      _p.set(c.x + (rnd() - 0.5) * w, c.y + (rnd() - 0.5) * h, c.z + (rnd() - 0.5) * w);
      const s = 0.6 + rnd() * 2.2;
      _v.set((dir ? dir.x : 0) * s + (rnd() - 0.5) * 1.4, (dir ? dir.y : 0) * s + rnd() * 1.2, (dir ? dir.z : 0) * s + (rnd() - 0.5) * 1.4);
      this._tint(rnd, true);
      this.shards.dice.add(_p, _v, _q, a, a * (0.7 + rnd() * 0.3), clump ? a * 0.4 : a, rnd() * 0.04, floor, rnd, 4 + rnd() * 10, _c);
    }
    return n;
  }
}
