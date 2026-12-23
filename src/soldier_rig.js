// Skeleton access for the soldier: bind-pose data, world-space bone rotation helpers, two-bone limb IK,
// hand orientation, finger curls and bone-attached hit volumes.
import * as THREE from 'three';
import { BONES, FINGER_AXIS, FINGER_CURL, HIT_BOXES, SOLDIER_LOD } from './soldier_config.js';
import { alignFrames, IKLEN, solveTwoBoneScratch } from './soldier_math.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion();
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3();
const _d = new THREE.Vector3(), _f = new THREE.Vector3(), _h = new THREE.Vector3();
const _a0 = new THREE.Vector3(), _b0 = new THREE.Vector3(), _c0 = new THREE.Vector3();
const _I = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, -1), BACK = new THREE.Vector3(0, 0, 1);
const HIT_MAT = new THREE.MeshBasicMaterial({ color: 0xff2060, transparent: true, opacity: 0.4, depthWrite: false });
const QT = new Float64Array(1);
const FB = new Float64Array([SOLDIER_LOD.fingerBlend]);

function qmul(out, a, b) {
  const ax = a._x, ay = a._y, az = a._z, aw = a._w;
  const bx = b._x, by = b._y, bz = b._z, bw = b._w;
  const x = aw * bx + ax * bw + ay * bz - az * by;
  const y = aw * by - ax * bz + ay * bw + az * bx;
  const z = aw * bz + ax * by - ay * bx + az * bw;
  const w = aw * bw - ax * bx - ay * by - az * bz;
  out._x = x; out._y = y; out._z = z; out._w = w;
  return out;
}

function qSlerp(out, a, b) {
  const t = QT[0];
  const x = a._x, y = a._y, z = a._z, w = a._w;
  let bx = b._x, by = b._y, bz = b._z, bw = b._w;
  if (t <= 0) { out._x = x; out._y = y; out._z = z; out._w = w; return out; }
  if (t >= 1) { out._x = bx; out._y = by; out._z = bz; out._w = bw; return out; }
  let cos = w * bw + x * bx + y * by + z * bz;
  if (cos < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; cos = -cos; }
  let s0, s1;
  if (cos >= 1) { s0 = 1 - t; s1 = t; }
  else {
    const sin = Math.sqrt(1 - cos * cos);
    if (sin <= 2.220446049250313e-16) { s0 = 1 - t; s1 = t; }
    else {
      const half = Math.atan2(sin, cos);
      const inv = 1 / sin;
      s0 = Math.sin((1 - t) * half) * inv;
      s1 = Math.sin(t * half) * inv;
    }
  }
  out._x = x * s0 + bx * s1;
  out._y = y * s0 + by * s1;
  out._z = z * s0 + bz * s1;
  out._w = w * s0 + bw * s1;
  return out;
}

export function writeQ(dst, src) {
  dst._x = src._x; dst._y = src._y; dst._z = src._z; dst._w = src._w;
}

// Parent chain of local quaternions. Uniform scale only, so this matches Matrix4.decompose without the call.
export function worldQ(o, out) {
  let x = o.quaternion._x, y = o.quaternion._y, z = o.quaternion._z, w = o.quaternion._w;
  let p = o.parent;
  while (p) {
    const qx = p.quaternion._x, qy = p.quaternion._y, qz = p.quaternion._z, qw = p.quaternion._w;
    const nx = qw * x + qx * w + qy * z - qz * y;
    const ny = qw * y - qx * z + qy * w + qz * x;
    const nz = qw * z + qx * y - qy * x + qz * w;
    const nw = qw * w - qx * x - qy * y - qz * z;
    x = nx; y = ny; z = nz; w = nw;
    p = p.parent;
  }
  out._x = x; out._y = y; out._z = z; out._w = w;
  return out;
}
export function worldP(o, out) {
  o.updateWorldMatrix(true, false);
  const e = o.matrixWorld.elements;
  out.x = e[12]; out.y = e[13]; out.z = e[14];
  return out;
}
export function setWorldQ(bone, q) {
  const parent = bone.parent;
  if (parent) worldQ(parent, _pq);
  else { _pq._x = 0; _pq._y = 0; _pq._z = 0; _pq._w = 1; }
  const ix = -_pq._x, iy = -_pq._y, iz = -_pq._z, iw = _pq._w;
  const bx = q._x, by = q._y, bz = q._z, bw = q._w;
  const o = bone.quaternion;
  o._x = iw * bx + ix * bw + iy * bz - iz * by;
  o._y = iw * by - ix * bz + iy * bw + iz * bx;
  o._z = iw * bz + ix * by - iy * bx + iz * bw;
  o._w = iw * bw - ix * bx - iy * by - iz * bz;
}
export function rotateWorld(bone, q) {
  worldQ(bone, _q2);
  qmul(_q2, q, _q2);
  setWorldQ(bone, _q2);
}

export class Rig {
  // scene: skinned glTF clone already parented (through the yaw-flip holder) under root.
  // opts.hits: false skips the hit volumes (first-person arms).
  constructor(scene, root, opts = {}) {
    this.root = root;
    const find = (n) => {
      const o = scene.getObjectByName(n);
      if (!o) throw new Error('Soldier rig is missing bone ' + n);
      return o;
    };
    this.find = find;
    this.bones = [];
    this.detail = 0;
    scene.traverse((o) => { if (o.isBone || /^Bip01/.test(o.name)) this.bones.push(o); });
    for (let i = 0; i < this.bones.length; i++) {
      const q = this.bones[i].quaternion;
      const x = q._x, y = q._y, z = q._z, w = q._w;
      q._x = 0.1; q._y = 0.1; q._z = 0.1; q._w = 1.1;
      q._x = x; q._y = y; q._z = z; q._w = w;
    }
    this.bindLocalQ = this.bones.map((b) => b.quaternion.clone());
    this.bindLocalP = this.bones.map((b) => b.position.clone());
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(_rq);
    const inv = _rq.clone().invert();
    this.bindQ = new Map(this.bones.map((b) => [b, inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()))]));
    this.bindP = new Map(this.bones.map((b) => [b, root.worldToLocal(b.getWorldPosition(new THREE.Vector3()))]));
    this.rootBone = find(BONES.root);
    this.pelvis = find(BONES.pelvis);
    this.chest = BONES.chest.map(find);
    this.neck = this.chest[this.chest.length - 1];
    this.head = find(BONES.head);
    this.side = { l: this._side(BONES.l, 1), r: this._side(BONES.r, -1) };
    this.hits = opts.hits === false ? [] : this._hitBoxes(scene);
  }

  _chain(upper, lower, end, bendDir) {
    const P = this.bindP;
    const d0 = new THREE.Vector3().subVectors(P.get(lower), P.get(upper));
    const f0 = new THREE.Vector3().subVectors(P.get(end), P.get(lower));
    const l1 = d0.length(), l2 = f0.length();
    d0.normalize(); f0.normalize();
    const h0 = new THREE.Vector3().crossVectors(d0, bendDir).normalize();
    return { upper, lower, end, d0, f0, h0, l1, l2 };
  }

  _side(names, sign) {
    const f = this.find;
    const s = { sign, clav: f(names.clav), upper: f(names.upper), fore: f(names.fore), hand: f(names.hand),
      thigh: f(names.thigh), calf: f(names.calf), foot: f(names.foot), toe: f(names.toe) };
    s.arm = this._chain(s.upper, s.fore, s.hand, FWD);
    s.leg = this._chain(s.thigh, s.calf, s.foot, BACK);
    // hand frame in bind pose: wrist -> middle knuckle, palm normal
    const P = this.bindP, fingers = names.fingers.map((ch) => ch.map(f)), thumb = names.thumb.map(f);
    const hf = new THREE.Vector3().subVectors(P.get(fingers[1][0]), P.get(s.hand)).normalize();
    const ht = new THREE.Vector3().subVectors(P.get(thumb[0]), P.get(s.hand));
    const hn = new THREE.Vector3().crossVectors(hf, ht).normalize();
    // the palm faces down / toward the body in the bind A-pose; pick the matching sign
    const toBody = new THREE.Vector3(-P.get(s.hand).x, -0.6, 0);
    if (hn.dot(toBody) < 0) hn.negate();
    s.handF = hf; s.handN = hn;
    s.fingerBones = fingers.flat().concat(thumb);
    s.fingerIdx = s.fingerBones.map((b) => this.bones.indexOf(b));
    s.curl = {};
    for (const mode of ['grip', 'trigger', 'relaxed']) {
      s.curl[mode] = [];
      fingers.forEach((ch, fi) => ch.forEach((b, j) => {
        const amt = mode === 'relaxed' ? 0.25 : (mode === 'trigger' && fi === 0 ? FINGER_CURL.trigger : FINGER_CURL.grip)[j];
        s.curl[mode].push(this._curled(b, amt));
      }));
      thumb.forEach((b, j) => s.curl[mode].push(this._curled(b, mode === 'relaxed' ? 0 : FINGER_CURL.thumb[j])));
    }
    return s;
  }

  _curled(bone, amount) {
    const i = this.bones.indexOf(bone);
    _q.setFromAxisAngle(_a0.fromArray(FINGER_AXIS), amount);
    return this.bindLocalQ[i].clone().multiply(_q);
  }

  setFingers(s, mode) {
    const detail = this.detail;
    if (detail >= 2) return;
    const qs = s.curl[mode];
    const bones = s.fingerBones;
    for (let i = 0; i < qs.length; i++) {
      const src = qs[i], q = bones[i].quaternion;
      if (detail === 1) { QT[0] = FB[0]; qSlerp(q, q, src); }
      else writeQ(q, src);
    }
  }

  // bind-pose vector (root space) to world direction
  dirW(v, out) {
    worldQ(this.root, _rq);
    const x = v.x, y = v.y, z = v.z;
    const qx = _rq._x, qy = _rq._y, qz = _rq._z, qw = _rq._w;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    out.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    out.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    out.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return out;
  }
  bindW(bone, out) {
    worldQ(this.root, _rq);
    return qmul(out, _rq, this.bindQ.get(bone));
  }
  scale() { return this.root.scale.x; }

  // Rotate a run of bones (parent first) so the last one reaches world orientation target. keep = share of
  // the current pose to keep. The correction is spread evenly along the chain.
  chainTo(bones, target, keep) {
    const last = bones[bones.length - 1];
    worldQ(last, _q);
    _pq._x = -_q._x; _pq._y = -_q._y; _pq._z = -_q._z; _pq._w = _q._w;
    qmul(_q2, target, _pq);
    if (keep > 0) {
      writeQ(_c0q, _q2);
      writeQ(_q2, _I);
      QT[0] = 1 - keep;
      qSlerp(_q2, _q2, _c0q);
    }
    writeQ(_q, _I);
    QT[0] = 1 / bones.length;
    qSlerp(_q, _q, _q2);
    writeQ(_c0q, _q);
    for (let i = 0; i < bones.length; i++) rotateWorld(bones[i], _c0q);
  }

  // Two-bone IK for chain c toward world target T with a world pole direction. Returns the reach distance.
  limb(c, T, pole) {
    const k = this.root.scale.x;
    worldP(c.upper, _S);
    IKLEN[0] = c.l1 * k; IKLEN[1] = c.l2 * k;
    solveTwoBoneScratch(_S, T, pole, _E, _T);
    const reach = IKLEN[2];
    let dx = _E.x - _S.x, dy = _E.y - _S.y, dz = _E.z - _S.z;
    let len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= len; dy /= len; dz /= len;
    let fx = _T.x - _E.x, fy = _T.y - _E.y, fz = _T.z - _E.z;
    len = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    fx /= len; fy /= len; fz /= len;
    let hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx;
    let h2 = hx * hx + hy * hy + hz * hz;
    if (h2 < 1e-6) {
      let tx = T.x - _S.x, ty = T.y - _S.y, tz = T.z - _S.z;
      len = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= len; ty /= len; tz /= len;
      hx = pole.y * tz - pole.z * ty;
      hy = pole.z * tx - pole.x * tz;
      hz = pole.x * ty - pole.y * tx;
      h2 = hx * hx + hy * hy + hz * hz;
    }
    len = Math.sqrt(h2) || 1;
    hx /= len; hy /= len; hz /= len;
    _d.x = dx; _d.y = dy; _d.z = dz;
    _f.x = fx; _f.y = fy; _f.z = fz;
    _h.x = hx; _h.y = hy; _h.z = hz;
    this.dirW(c.d0, _a0); this.dirW(c.h0, _b0);
    alignFrames(_a0, _b0, _d, _h, _q);
    this.bindW(c.upper, _q2);
    qmul(_q2, _q, _q2);
    setWorldQ(c.upper, _q2);
    this.dirW(c.f0, _a0);
    alignFrames(_a0, _b0, _f, _h, _q);
    this.bindW(c.lower, _q2);
    qmul(_q2, _q, _q2);
    setWorldQ(c.lower, _q2);
    return reach;
  }

  // Orient a hand so its knuckle direction is F and palm normal N (world).
  orientHand(s, F, N) {
    this.dirW(s.handF, _a0); this.dirW(s.handN, _b0);
    alignFrames(_a0, _b0, F, N, _q);
    this.bindW(s.hand, _q2);
    qmul(_q2, _q, _q2);
    setWorldQ(s.hand, _q2);
  }

  restoreBind() {
    const bones = this.bones, bq = this.bindLocalQ, bp = this.bindLocalP;
    for (let i = 0; i < bones.length; i++) {
      writeQ(bones[i].quaternion, bq[i]);
      const p = bones[i].position, s = bp[i];
      p.x = s.x; p.y = s.y; p.z = s.z;
    }
  }
  snapshot(outQ, outP) {
    for (let i = 0; i < this.bones.length; i++) { outQ[i].copy(this.bones[i].quaternion); outP[i].copy(this.bones[i].position); }
  }
  restore(q, p) {
    for (let i = 0; i < this.bones.length; i++) { this.bones[i].quaternion.copy(q[i]); this.bones[i].position.copy(p[i]); }
  }

  _point(spec) {
    if (typeof spec === 'string') return this.bindP.get(this.find(spec)).clone();
    return this.bindP.get(this.find(spec[0])).clone().add(new THREE.Vector3(spec[1], spec[2], spec[3]));
  }

  // Invisible boxes parented to bones; bot.js ray-tests their bounding boxes in their own matrixWorld.
  _hitBoxes() {
    const root = this.root, parts = [];
    root.updateMatrixWorld(true);
    for (const [boneName, from, to, w, d, zone] of HIT_BOXES) {
      const A = this._point(from), B = this._point(to);
      const len = A.distanceTo(B);
      const geo = new THREE.BoxGeometry(w, len, d);
      geo.computeBoundingBox();
      geo.boundingBox.expandByScalar(0.012);
      const m = new THREE.Mesh(geo, HIT_MAT);
      m.visible = false;
      m.userData.zone = zone; m.userData.hit = true; m.userData.noAO = true;
      m.position.addVectors(A, B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(Y, B.sub(A).normalize());
      root.add(m);
      m.updateMatrixWorld(true);
      this.find(boneName).attach(m);
      parts.push(m);
    }
    return parts;
  }
}
const _c0q = new THREE.Quaternion();
