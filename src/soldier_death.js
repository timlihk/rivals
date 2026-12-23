// The corpse: a verlet ragdoll (soldier_ragdoll.js) seeded from the skeleton at the moment of death and
// mapped back onto the bones every frame. It starts with the body's own velocity plus the killing shot's
// push (a bullet shoves the part it hit, a blast throws the whole body), keeps its pose for a moment while
// the muscle tone fades, collapses under gravity against the map's boxes, and is frozen once it lies still.
// The weapon drops from the hands. One Corpse per soldier, reused for every life.
import * as THREE from 'three';
import { unpackRest } from './corpse_rest.js';
import { contactTick, resetContact, ticks } from './loose_contact.js';
import { CONTACT } from './config_contacts.js';
import { BLAST } from './config_combat.js';
import { RAGDOLL } from './soldier_config.js';
import { alignFrames } from './soldier_math.js';
import { EQ, LIM, MIN, MAX, acquireRagdoll, capsuleOut, hingeSide, releaseRagdoll } from './soldier_ragdoll.js';
import { setWorldQ, worldP, worldQ } from './soldier_rig.js';
import { emitSoldier } from './soldier_events.js';

// particle indices
const HL = 0, HR = 1, SL = 2, SR = 3, HEAD = 4, EL = 5, WL = 6, ER = 7, WR = 8, KL = 9, FL = 10, KR = 11, FR = 12, N = 13;
const ARMS = [[SL, EL, WL, 'l'], [SR, ER, WR, 'r']], LEGS = [[HL, KL, FL, 'l'], [HR, KR, FR, 'r']];
const GROUP = ['hip', 'hip', 'shoulder', 'shoulder', 'head', 'elbow', 'hand', 'elbow', 'hand', 'knee', 'foot', 'knee', 'foot'];
const TORSO = [HL, HR, SL, SR];
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), ZAXIS = new THREE.Vector3(0, 0, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _P = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const NO_INFO = {};

const SLERP_T = new Float64Array(1);

function slerpEnd(q, bind) {
  const t = SLERP_T[0];
  const x = q._x, y = q._y, z = q._z, w = q._w;
  let bx = bind._x, by = bind._y, bz = bind._z, bw = bind._w;
  if (t <= 0) return;
  if (t >= 1) { q._x = bx; q._y = by; q._z = bz; q._w = bw; return; }
  let cos = w * bw + x * bx + y * by + z * bz;
  if (cos < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; cos = -cos; }
  let s0 = 1 - t, s1 = t;
  if (cos < 1) {
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    if (sin > 2.220446049250313e-16) {
      const half = Math.atan2(sin, cos);
      const inv = 1 / sin;
      s0 = Math.sin((1 - t) * half) * inv;
      s1 = Math.sin(t * half) * inv;
    }
  }
  q._x = x * s0 + bx * s1; q._y = y * s0 + by * s1; q._z = z * s0 + bz * s1; q._w = w * s0 + bw * s1;
}

export class Corpse {
  constructor(rig) {
    this.rig = rig;
    this.rd = null;
    this.solids = [];
    this.centre = new THREE.Vector3();
    this.tone = []; // [stick, k0, tau]
    this.endQ = { l: [new THREE.Quaternion(), new THREE.Quaternion()], r: [new THREE.Quaternion(), new THREE.Quaternion()] };
    this.gunContact = {}; this.gunPos = new THREE.Vector3();
    this.restJoints = { pos:new Float32Array(N*3) };
    this.gunVel = new THREE.Vector3(); this.gunSpin = new THREE.Vector3(); this.gunRest = new THREE.Quaternion();
    this.active = false; this.settled = false; this.t = 0;
    this._limits = () => this._jointLimits();
  }

  _release() {
    if (!this.rd) return;
    releaseRagdoll(this.rd);
    this.rd = null;
  }

  // the constraint set; lengths are filled in at start() from the pose the soldier died in.
  // Built once per pooled body. Groups stay on the ragdoll and are rebound by reference, never sliced.
  _build(rd) {
    const R = RAGDOLL, S = (a, b, k, mode) => rd.stick(a, b, 1, k, mode);
    for (let i = 0; i < N; i++) { rd.rad[i] = R.radius[GROUP[i]]; rd.inv[i] = R.inv[GROUP[i]]; }
    this.fit = [S(HL, HR, 1, EQ), S(SL, SR, 1, EQ), S(HL, SL, 1, EQ), S(HR, SR, 1, EQ), S(HL, SR, R.spineSoft, EQ), S(HR, SL, R.spineSoft, EQ),
      S(HEAD, SL, 0.8, EQ), S(HEAD, SR, 0.8, EQ)];
    this.neck = [S(HEAD, HL, 0.6, MIN), S(HEAD, HR, 0.6, MIN), S(HEAD, HL, 0.6, MAX), S(HEAD, HR, 0.6, MAX)];
    this.bones = []; this.folds = [];
    for (const [s, e, w] of ARMS) { this.bones.push(S(s, e, 1, EQ), S(e, w, 1, EQ)); this.folds.push(S(s, w, 1, MIN)); }
    for (const [h, k, f] of LEGS) { this.bones.push(S(h, k, 1, EQ), S(k, f, 1, EQ)); this.folds.push(S(h, f, 1, MIN)); }
    this.gaps = [];
    const gap = (a, b, len) => { this.gaps.push(rd.stick(a, b, len, 0.6, MIN)); };
    gap(KL, SL, R.thighFold); gap(KR, SR, R.thighFold);
    gap(KL, KR, R.kneeGap); gap(FL, FR, R.footGap); gap(KL, FR, R.crossGap); gap(KR, FL, R.crossGap);
    gap(WL, HEAD, R.headGap); gap(WR, HEAD, R.headGap); gap(EL, HEAD, R.headGap); gap(ER, HEAD, R.headGap);
    const T = R.tone;
    this.tone = [[S(HL, FL, 0, EQ), T.leg], [S(HR, FR, 0, EQ), T.leg], [S(SL, WL, 0, EQ), T.arm], [S(SR, WR, 0, EQ), T.arm],
      [S(HEAD, HL, 0, EQ), T.neck], [S(HEAD, HR, 0, EQ), T.neck]].map(([st, k0]) => ({ st, k0, tau: T.tau }));
    rd.fit = this.fit; rd.neck = this.neck; rd.bones = this.bones; rd.folds = this.folds; rd.gaps = this.gaps; rd.tone = this.tone;
  }

  _bind(rd) {
    this.rd = rd;
    this.fit = rd.fit; this.neck = rd.neck; this.bones = rd.bones; this.folds = rd.folds; this.gaps = rd.gaps; this.tone = rd.tone;
  }

  _set(i, v) { this.rd.pos[i * 3] = v.x; this.rd.pos[i * 3 + 1] = v.y; this.rd.pos[i * 3 + 2] = v.z; }
  _get(i, out) {
    const p = this.rd.pos, o = i * 3;
    out.x = p[o]; out.y = p[o + 1]; out.z = p[o + 2];
    return out;
  }

  // dir: {x, z} the push direction. env: { floorAt, clear, solidsNear(x, y, z, r, out) }.
  // info: { vel: {x, y, z} body velocity, zone, point: world Vector3 | null, power, blast, from: {x, y, z} }
  start(dir, env, gun, root, info = NO_INFO, feet = null) {
    if (this.rd) this._release();
    this._bind(acquireRagdoll(N, RAGDOLL.solver, (body) => this._build(body)));
    const rig = this.rig, rd = this.rd, k = rig.scale(), R = RAGDOLL;
    root.updateMatrixWorld(true);
    this.env = env; this.root = root;
    this._seed(k);
    if (!this.savedLens || this.savedLens.length !== rd.sticks.length) this.savedLens = new Float32Array(rd.sticks.length);
    for (let i = 0; i < rd.sticks.length; i++) this.savedLens[i] = rd.sticks[i].len;
    const dt = R.solver.maxStep, v = info.vel, keep = R.impulse.velKeep;
    for (let i = 0; i < N; i++) rd.setVelocity(i, v ? v.x * keep : 0, v ? v.y * keep : 0, v ? v.z * keep : 0, dt);
    if (feet && !info.blast) this._loseSupport(feet, v, k, dt);
    this._impulse(dir, info, k, dt);
    for (const s of ['l', 'r']) { this.endQ[s][0].copy(rig.side[s].hand.quaternion); this.endQ[s][1].copy(rig.side[s].foot.quaternion); }
    for (const s of ['l', 'r']) rig.setFingers(rig.side[s], 'relaxed');
    this._gather(true);
    this._dropGun(gun, root, env, k, dir, v, !!info.blast);
    rd.maxSpeed = 10; rd.wake();
    this.t = 0; this.remainder = 0; this.fell = false; this.restReceived = false; this.limp = false;
    this.active = true; this.settled = false;
  }

  // A planted foot starts on the floor with its own velocity. A swinging
  // foot continues its stride. The unsupported knee yields first under the hip.
  _loseSupport(feet, v, scale, dt) {
    const rd = this.rd, C = RAGDOLL.collapse;
    for (const [s, index] of [['l', FL], ['r', FR]]) {
      const foot = feet[s];
      if (!foot.sampled) continue;
      const w = foot.lock ? 1 : C.swingKeep;
      rd.setVelocity(index, (v?.x || 0)*(1-w) + foot.velocity.x*w,
        (v?.y || 0)*(1-w) + foot.velocity.y*w, (v?.z || 0)*(1-w) + foot.velocity.z*w, dt);
    }
    if (v && Math.abs(v.y) > 1) return;
    const left = feet.l.last.y >= feet.r.last.y;
    const knee = left ? KL : KR, hip = left ? HL : HR;
    // Displace the previous sample (Verlet), keeping every joint continuous at handover.
    rd.prev[hip*3+1] += C.pelvisSpeed*scale*dt;
    const offset = C.kneeSpeed*scale*dt;
    rd.prev[knee*3] += Math.sin(this.root.rotation.y)*offset;
    rd.prev[knee*3+2] += Math.cos(this.root.rotation.y)*offset;
  }

  _seed(k) {
    const rig = this.rig, rd = this.rd, R = RAGDOLL, L = rig.side.l, Rr = rig.side.r;
    const at = [L.thigh, Rr.thigh, L.upper, Rr.upper, rig.head, L.fore, L.hand, Rr.fore, Rr.hand, L.calf, L.foot, Rr.calf, Rr.foot];
    for (let i = 0; i < N; i++) this._set(i, worldP(at[i], _a));
    // head centre: above the head joint along the head's own up axis
    worldQ(rig.head, _q).multiply(_q2.copy(rig.bindQ.get(rig.head)).invert());
    this._set(HEAD, worldP(rig.head, _a).addScaledVector(_b.copy(UP).applyQuaternion(_q), R.headUp * k));
    for (const s of this.fit) s.len = rd.dist(s.a, s.b);
    for (let i = 0; i < 4; i++) { const s = this.neck[i], d = rd.dist(s.a, s.b); s.len = d * R.neck[i < 2 ? 0 : 1]; }
    const lens = [L.arm.l1, L.arm.l2, Rr.arm.l1, Rr.arm.l2, L.leg.l1, L.leg.l2, Rr.leg.l1, Rr.leg.l2];
    for (let i = 0; i < 8; i++) this.bones[i].len = lens[i] * k;
    this.folds[0].len = (L.arm.l1 + L.arm.l2) * k * R.foldArm; this.folds[1].len = this.folds[0].len;
    this.folds[2].len = (L.leg.l1 + L.leg.l2) * k * R.foldLeg; this.folds[3].len = this.folds[2].len;
    const G = [R.thighFold, R.thighFold, R.kneeGap, R.footGap, R.crossGap, R.crossGap, R.headGap, R.headGap, R.headGap, R.headGap];
    for (let i = 0; i < 10; i++) this.gaps[i].len = Math.min(G[i] * k, rd.dist(this.gaps[i].a, this.gaps[i].b));
    for (let i = 0; i < N; i++) rd.rad[i] = R.radius[GROUP[i]] * k;
    const T = R.tone;
    for (const t of this.tone) { t.st.len = rd.dist(t.st.a, t.st.b); t.st.k = t.k0; t.tau = T.tau * (1 - T.spread * 0.5 + Math.random() * T.spread); }
    // the limb joints may sit slightly off the stick lengths (animation stretch): settle them without moving
    rd.prev.set(rd.pos);
  }

  // The killing shot: a bullet pushes the particles near the hit point (and the whole body a little); a
  // blast throws every particle outward and up, each a little differently so the body tumbles.
  _impulse(dir, info, k, dt) {
    const rd = this.rd, I = RAGDOLL.impulse, p = rd.pos, q = rd.prev, power = info.power ?? 1;
    let dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-5) return;
    dx /= dl; dz /= dl;
    if (info.blast) {
      const from = info.from;
      for (let i = 0; i < N; i++) {
        const o = i * 3, j = 1 + (Math.random() * 2 - 1) * I.tumble;
        let ox = dx, oz = dz;
        if (from) { ox = p[o] - from.x; oz = p[o + 2] - from.z; const l = Math.hypot(ox, oz) || 1; ox = ox / l * 0.6 + dx * 0.4; oz = oz / l * 0.6 + dz * 0.4; }
        const out = Math.min(I.blastMaxOut, I.blastOut * power * j);
        const up = Math.min(I.blastMaxUp, I.blastUp * power * (1 + (Math.random() * 2 - 1) * I.tumble));
        q[o] -= ox * out * dt; q[o + 1] -= up * dt; q[o + 2] -= oz * out * dt;
      }
      return;
    }
    const head = info.zone === 'head', sp = (head ? I.head : I.bullet) * power, pt = info.point, reach = I.reach * k;
    for (let i = 0; i < N; i++) {
      const o = i * 3;
      let w = I.base;
      if (pt) { const d = Math.hypot(p[o] - pt.x, p[o + 1] - pt.y, p[o + 2] - pt.z); w += I.near * Math.exp(-(d * d) / (reach * reach)); }
      else if (TORSO.includes(i)) w += I.near * 0.5;
      if (head && i === HEAD) w = I.base + I.near;
      // light particles would fly off with the same speed change: scale by their mass share
      const m = Math.min(1, 0.5 / rd.inv[i] + 0.35);
      q[o] -= dx * sp * w * m * dt; q[o + 2] -= dz * sp * w * m * dt;
    }
  }

  // the map's boxes around the body (again whenever it has travelled away from where they were gathered)
  _gather(force) {
    const env = this.env, p = this.rd.pos;
    if (!env || !env.solidsNear) { this.solids.length = 0; return; }
    _a.x = (p[0] + p[3] + p[6] + p[9]) / 4;
    _a.y = (p[1] + p[4] + p[7] + p[10]) / 4;
    _a.z = (p[2] + p[5] + p[8] + p[11]) / 4;
    if (!force && _a.distanceToSquared(this.centre) < 1) return;
    this.centre.copy(_a);
    env.solidsNear(_a.x, _a.y, _a.z, 3.2, this.solids);
  }

  _dropGun(gun, root, env, k, dir, vel, blast = false) {
    this.gun = gun;
    if (!gun) return;
    const g = gun.group, G = RAGDOLL.gun, dx = dir ? dir.x : 0, dz = dir ? dir.z : 0, dl = Math.hypot(dx, dz) || 1;
    const gOut = blast ? G.blastOut : G.out, gUp = blast ? G.blastUp : G.up;
    worldQ(root, _q);
    _q._x = -_q._x; _q._y = -_q._y; _q._z = -_q._z;
    // velocities in the root's local space (root is only yawed and uniformly scaled)
    this.gunVel.set(dx / dl * gOut + (vel ? vel.x * 0.7 : 0), gUp, dz / dl * gOut + (vel ? vel.z * 0.7 : 0)).applyQuaternion(_q).multiplyScalar(1 / k);
    this.gunVel.x += (Math.random() - 0.5) * 0.6; this.gunVel.z += (Math.random() - 0.5) * 0.6;
    this.gunSpin.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize().multiplyScalar(G.spin * (0.75 + Math.random() * 0.5));
    _q2.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    this.gunRest.setFromAxisAngle(ZAXIS, Math.PI / 2).premultiply(_q2);
    if (env?.contacts) {
      g.getWorldPosition(this.gunPos);
      this.gunVel.multiplyScalar(k).applyQuaternion(worldQ(root,_q));
      resetContact(this.gunContact);
    }
    this.gunDown = false;
  }

  stop() { this.active = false; this._release(); }

  update(dt) {
    if (!this.active || this.settled) return;
    const rd = this.rd, R = RAGDOLL;
    const n = ticks(this, dt);
    if (!n) return;
    for (let i=0;i<n;i++) {
      this.t += CONTACT.step;
      if (!this.limp) for (const t of this.tone) t.st.k = t.k0 * Math.exp(-this.t / t.tau);
      this._gather(false);
      rd.step(CONTACT.step, this.solids, this._limits);
      if (!this.fell && rd.impact > R.fallSpeed && (rd.touch[HL] || rd.touch[HR] || rd.touch[SL] || rd.touch[SR])) {
        this.fell = true;
        this._get(HL, _a).add(this._get(HR, _b)).multiplyScalar(0.5);
        emitSoldier('bodyFall', this.root, _a, rd.impact);
      }
      this._gunStep(CONTACT.step);
    }
    this._pose(n * CONTACT.step);
    const calm = this.t > R.lateTime && rd.maxSpeed < R.lateSpeed;
    if (((rd.asleep || calm) && this.t > R.minTime && this.gunDown) || this.t > R.maxTime || rd.pos[1] < this.root.position.y - CONTACT.voidDrop) {
      this.restJoints.pos.set(rd.pos);
      this.settled = true;
      if (this.env?.onRest && this.gun) {
        const g = this.gun.group;
        this.env.onRest(rd,g.getWorldPosition(_a),g.getWorldQuaternion(_q));
      }
      this._release();
    }
  }

  // Wake a sleeping/settled corpse (or push an active one) from a later nearby explosion.
  blastImpulse(pos, radius, power = 1, physics = null) {
    if (!this.active || !this.env || !pos || !(radius > 0)) return false;
    const srcPos = this.rd ? this.rd.pos : this.restJoints.pos;
    const cx = (srcPos[0] + srcPos[3] + srcPos[6] + srcPos[9]) * 0.25;
    const cy = (srcPos[1] + srcPos[4] + srcPos[7] + srcPos[10]) * 0.25;
    const cz = (srcPos[2] + srcPos[5] + srcPos[8] + srcPos[11]) * 0.25;
    const dx0 = cx - pos.x, dy0 = cy - pos.y, dz0 = cz - pos.z;
    const dist = Math.hypot(dx0, dy0, dz0);
    if (dist >= radius) return false;
    const exp = 1 - dist / radius;
    if (exp < BLAST.ragdollMinExp) return false;
    if (physics && !physics.los(pos.x, pos.y + BLAST.originLift, pos.z, cx, cy + 0.15, cz)) return false;

    const R = RAGDOLL, I = R.impulse, k = this.rig.scale();
    if (this.settled || !this.rd) {
      this._bind(acquireRagdoll(N, R.solver, (body) => this._build(body)));
      const rd = this.rd;
      rd.pos.set(this.restJoints.pos);
      rd.prev.set(this.restJoints.pos);
      for (let i = 0; i < N; i++) rd.rad[i] = R.radius[GROUP[i]] * k;
      if (this.savedLens && this.savedLens.length === rd.sticks.length) {
        for (let i = 0; i < rd.sticks.length; i++) rd.sticks[i].len = this.savedLens[i];
      } else {
        for (let i = 0; i < rd.sticks.length; i++) rd.sticks[i].len = rd.dist(rd.sticks[i].a, rd.sticks[i].b);
      }
      for (const t of this.tone) t.st.k = 0;
      this.settled = false; this.t = 0; this.fell = false; this.restReceived = false; this.limp = true;
    }
    const rd = this.rd, dt = rd.h > 0 ? rd.h : CONTACT.step;
    rd.h = dt; rd.wake(); rd.touch.fill(0);
    const p = rd.pos, q = rd.prev;
    const hl0 = Math.hypot(dx0, dz0) || 1;
    const ux0 = dx0 / hl0, uz0 = dz0 / hl0;
    const strength = exp * power;
    for (let i = 0; i < N; i++) {
      const o = i * 3;
      const rx = p[o] - pos.x, rz = p[o + 2] - pos.z, rl = Math.hypot(rx, rz) || 1;
      const ox = (rx / rl) * 0.6 + ux0 * 0.4, oz = (rz / rl) * 0.6 + uz0 * 0.4;
      const j = 1 + (Math.random() * 2 - 1) * I.tumble;
      const out = Math.min(I.blastMaxOut, I.wakeOut * strength * j);
      const up = Math.min(I.blastMaxUp, I.wakeUp * strength * (1 + (Math.random() * 2 - 1) * I.tumble));
      q[o] -= ox * out * dt; q[o + 1] -= up * dt; q[o + 2] -= oz * out * dt;
    }
    rd.maxSpeed = Math.max(rd.maxSpeed, I.wakeOut * strength);
    this._gather(true);
    if (this.gun) {
      const g = this.gun.group, G = R.gun;
      g.getWorldPosition(this.gunPos);
      resetContact(this.gunContact);
      this.gunVel.set(ux0 * G.blastOut * strength, G.blastUp * strength, uz0 * G.blastOut * strength);
      this.gunSpin.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize().multiplyScalar(G.spin);
      this.gunDown = false;
    }
    return true;
  }

  receiveRest(pose) {
    if (!this.active || this.restReceived) return;
    this.restReceived = true;
    this._release();
    this.rd = this.restJoints;
    unpackRest(pose,this.rd.pos,_a,_q);
    if (this.gun) {
      const g = this.gun.group;
      this.gunPos.copy(_a);
      g.position.copy(g.parent.worldToLocal(_a));
      g.quaternion.copy(g.parent.getWorldQuaternion(_q2).invert().multiply(_q));
      g.updateMatrixWorld(true);
    }
    this._pose(1);
    this.rd = null; this.settled = true;
  }

  // torso forward (unit) from the hip and shoulder particles; also leaves right in _r and up in _u
  _frame() {
    this._get(HR, _r).sub(this._get(HL, _a));
    this._get(SL, _u).add(this._get(SR, _b)).sub(this._get(HL, _a)).sub(this._get(HR, _b));
    _r.normalize(); _u.normalize();
    return _f.crossVectors(_u, _r).normalize();
  }

  _jointLimits() {
    const rd = this.rd, R = RAGDOLL, k = this.rig.scale();
    const f = this._frame(), lim = rd.lim;
    // the hinge axis, its minimum offset and its share go in the ragdoll scratch (LIM): a call that takes
    // five doubles is a heap number per call, inside every solver iteration
    lim[LIM.DX] = f.x; lim[LIM.DY] = f.y; lim[LIM.DZ] = f.z; lim[LIM.K] = R.kneeK;
    lim[LIM.MIN] = R.kneeFwd * k; hingeSide(rd, HL, KL, FL);
    lim[LIM.MIN] = R.hipBack * k; hingeSide(rd, HL, KL, HL);
    lim[LIM.MIN] = R.kneeFwd * k; hingeSide(rd, HR, KR, FR);
    lim[LIM.MIN] = R.hipBack * k; hingeSide(rd, HR, KR, HR);
    lim[LIM.DX] = -f.x; lim[LIM.DY] = -f.y; lim[LIM.DZ] = -f.z; lim[LIM.K] = R.elbowK;
    lim[LIM.MIN] = 0; hingeSide(rd, SL, EL, WL);
    hingeSide(rd, SR, ER, WR);
    const torsoR = R.torsoR * k;
    this._offTorso(EL, torsoR); this._offTorso(WL, torsoR);
    this._offTorso(ER, torsoR); this._offTorso(WR, torsoR);
  }

  // elbows and wrists stay outside the torso (its two sides and two diagonals as capsules)
  _offTorso(i, r) {
    const rd = this.rd;
    rd.lim[LIM.R] = r;
    capsuleOut(rd, i, HL, SL); capsuleOut(rd, i, HR, SR); capsuleOut(rd, i, HL, SR); capsuleOut(rd, i, HR, SL);
  }

  // particles -> bones: hips and spine from the torso quad, limbs by two-bone IK through the elbow / knee
  // particles, the head toward its particle; hands and feet relax to their rest pose.
  _pose(dt) {
    const rig = this.rig, L = rig.side.l, Rr = rig.side.r, rb = rig.rootBone;
    const idx = (b) => rig.bones.indexOf(b);
    if (!this.reset) this.reset = [rb, rig.pelvis, rig.find('Bip01_Spine'), ...rig.chest, L.clav, Rr.clav].map(idx);
    for (let r = 0; r < this.reset.length; r++) {
      const i = this.reset[r], b = rig.bones[i], q = rig.bindLocalQ[i], p = rig.bindLocalP[i];
      b.quaternion._x = q._x; b.quaternion._y = q._y; b.quaternion._z = q._z; b.quaternion._w = q._w;
      b.position.x = p.x; b.position.y = p.y; b.position.z = p.z;
    }
    // lower frame: hips axis exact, up toward the shoulders
    this._frame();
    rig.dirW(RIGHT, _a); rig.dirW(UP, _b);
    alignFrames(_a, _b, _r, _u, _q);
    setWorldQ(rb, rig.bindW(rb, _q2).premultiply(_q));
    worldP(L.thigh, _c).add(worldP(Rr.thigh, _d)).multiplyScalar(0.5);
    this._get(HL, _P).add(this._get(HR, _d)).multiplyScalar(0.5).sub(_c).add(worldP(rb, _c));
    rb.position.copy(rb.parent.worldToLocal(_P));
    // upper frame: shoulder axis exact
    this._get(SR, _c).sub(this._get(SL, _d)).normalize();
    alignFrames(_a, _b, _c, _u, _q);
    rig.chainTo(rig.chest, rig.bindW(rig.neck, _q2).premultiply(_q), 0);
    const limp = 1 - Math.exp(-RAGDOLL.limpRate * dt);
    this._limb(L, L.arm, EL, WL, L.hand, this.endQ.l[0], limp);
    this._limb(Rr, Rr.arm, ER, WR, Rr.hand, this.endQ.r[0], limp);
    this._limb(L, L.leg, KL, FL, L.foot, this.endQ.l[1], limp);
    this._limb(Rr, Rr.leg, KR, FR, Rr.foot, this.endQ.r[1], limp);
    // head: its up axis toward the head particle, facing kept with the shoulders
    this._get(HEAD, _d).sub(worldP(rig.head, _P));
    this._get(SR, _c).sub(this._get(SL, _r));
    if (_d.lengthSq() > 1e-8) {
      alignFrames(_b, _a, _d.normalize(), _c, _q);
      setWorldQ(rig.head, rig.bindW(rig.head, _q2).premultiply(_q));
    }
  }

  _limb(side, chain, mid, end, endBone, endQ, limp) {
    const rig = this.rig;
    this._get(end, _P);
    worldP(chain.upper, _c).add(_P).multiplyScalar(0.5);
    this._get(mid, _d).sub(_c);
    if (_d.lengthSq() < 1e-8) _d.copy(_f);
    rig.limb(chain, _P, _d);
    const bind = rig.bindLocalQ[rig.bones.indexOf(endBone)];
    SLERP_T[0] = limp;
    slerpEnd(endQ, bind);
    const q = endBone.quaternion;
    q._x = endQ._x; q._y = endQ._y; q._z = endQ._z; q._w = endQ._w;
  }

  _gunStep(dt) {
    if (!this.gun) { this.gunDown = true; return; }
    const g = this.gun.group, k = this.rig.scale(), env = this.env, root = this.root;
    if (!this.gunDown) {
      if (env?.contacts) {
        contactTick(this.gunContact, env.contacts, this.gunPos, this.gunVel, RAGDOLL.gun.lift*k, CONTACT.debris);
        g.position.copy(g.parent.worldToLocal(_b.copy(this.gunPos)));
        this.gunSpin.multiplyScalar(this.gunContact.spinKeep);
        this.gunDown = this.gunContact.still;
      } else {
        this.gunVel.y -= CONTACT.gravity / k * dt;
        g.position.addScaledVector(this.gunVel, dt);
      }
      _a.copy(this.gunSpin).normalize();
      g.quaternion.premultiply(_q3.setFromAxisAngle(_a, this.gunSpin.length() * dt));
      if (!env?.contacts && this.gunVel.y < 0) {
        g.getWorldPosition(_a);
        const fy = env && env.floorAt ? env.floorAt(_a.x, _a.y, _a.z) : root.position.y;
        const floor = (fy - root.position.y) / k + RAGDOLL.gun.lift;
        if (g.position.y <= floor) { g.position.y = floor; this.gunDown = true; }
      }
    } else {
      g.quaternion.slerp(this.gunRest, 1 - Math.exp(-RAGDOLL.gun.rest * dt));
    }
    g.updateMatrixWorld(true);
  }
}
