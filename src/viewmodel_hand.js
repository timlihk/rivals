// First-person arms: one skinned mesh per side (viewmodel_arm_mesh.js: gloved hand, cuff and sleeve) and one draw
// call. The hand sits on the IK-placed wrist, the forearm turns from there to the elbow and the upper arm on to the
// shoulder; the fingers take the pose fitted to each grip (viewmodel_grip_fit.js). Material: viewmodel_glove.js.
// Canonical frame: wrist at the origin, +Y to the knuckles, +Z out of the back of the hand, thumb on +X*ts.
import * as THREE from 'three';
import { FP_ARM, FP_FINGERS, FP_LIFE } from './viewmodel_config.js';
import { HAND } from './viewmodel_hand_pose.js';
import { ARM_BONES as AB, ARM_RIG, armGeometry } from './viewmodel_arm_mesh.js';
import { gloveMaterial } from './viewmodel_glove.js';

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();
const _e = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0), _c = [0, 0, 0];

function quatFromUnit(out, vFrom, vTo) {
  let r = vFrom.x * vTo.x + vFrom.y * vTo.y + vFrom.z * vTo.z + 1;
  if (r < 2.220446049250313e-16) {
    r = 0;
    if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
      out._x = -vFrom.y; out._y = vFrom.x; out._z = 0; out._w = 0;
    } else {
      out._x = 0; out._y = -vFrom.z; out._z = vFrom.y; out._w = 0;
    }
  } else {
    out._x = vFrom.y * vTo.z - vFrom.z * vTo.y;
    out._y = vFrom.z * vTo.x - vFrom.x * vTo.z;
    out._z = vFrom.x * vTo.y - vFrom.y * vTo.x;
    out._w = r;
  }
  const inv = 1 / (Math.hypot(out._x, out._y, out._z, out._w) || 1);
  out._x *= inv; out._y *= inv; out._z *= inv; out._w *= inv;
}

function writeAxisX(q, angle) {
  const half = angle * 0.5, s = Math.sin(half);
  q._x = s; q._y = 0; q._z = 0; q._w = Math.cos(half);
}

// Half of rotation q into out.
function writeHalf(out, q) {
  const s = q._w < 0 ? -1 : 1, w = q._w * s + 1, inv = 1 / (Math.hypot(q._x, q._y, q._z, w) || 1);
  out._x = q._x * s * inv; out._y = q._y * s * inv; out._z = q._z * s * inv; out._w = w * inv;
}

// Columns x, y, z. Same trace formula as Quaternion.setFromRotationMatrix, without the Euler callback.
function quatFromBasis(out, x, y, z) {
  const m11 = x.x, m12 = y.x, m13 = z.x;
  const m21 = x.y, m22 = y.y, m23 = z.y;
  const m31 = x.z, m32 = y.z, m33 = z.z;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    out._w = 0.25 / s; out._x = (m32 - m23) * s; out._y = (m13 - m31) * s; out._z = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
    out._w = (m32 - m23) / s; out._x = 0.25 * s; out._y = (m12 + m21) / s; out._z = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
    out._w = (m13 - m31) / s; out._x = (m12 + m21) / s; out._y = 0.25 * s; out._z = (m23 + m32) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
    out._w = (m21 - m12) / s; out._x = (m13 + m31) / s; out._y = (m23 + m32) / s; out._z = 0.25 * s;
  }
}

// Digit frame for a unit direction d and flex side e (perpendicular): Y along the digit, -Z the way it
// flexes, so every digit closes by a negative turn about its local X.
export function thumbBasis(d, e, out = new THREE.Matrix4()) {
  _y.set(d[0], d[1], d[2]); _z.set(-e[0], -e[1], -e[2]);
  _x.crossVectors(_y, _z);
  return out.makeBasis(_x, _y, _z);
}

// The bones in the pose the mesh was made in (natural, slightly open hand), in the order of ARM_BONES.
function buildBones(ts) {
  const bones = Array.from({ length: AB.count }, () => new THREE.Bone()), root = bones[AB.root];
  root.add(bones[AB.fore], bones[AB.upper], bones[AB.wrist], bones[AB.elbow]);
  bones[AB.upper].position.y = bones[AB.elbow].position.y = -ARM_RIG.fore;
  const digits = [...HAND.fingers.map((f) => ({ at: f.k, len: f.len })), { at: HAND.thumb.p, len: HAND.thumb.len }];
  const bind = digits.map(({ at, len }, i) => {
    const world = ARM_RIG.digits[i].map((r) => new THREE.Quaternion().setFromRotationMatrix(
      thumbBasis([r[0] * ts, r[1], r[2]], [r[3] * ts, r[4], r[5]])));
    const first = AB.digits + i * AB.perDigit;
    let parent = root;
    return world.map((q, j) => {
      const bone = bones[first + j], half = bones[first + 3 + j];
      if (j === 0) bone.position.set(at[0] * ts, at[1], at[2]); else bone.position.set(0, len[j - 1], 0);
      half.position.copy(bone.position);
      bone.quaternion.copy(j ? world[j - 1].clone().invert().multiply(q) : q);
      parent.add(bone, half);
      parent = bone;
      return bone.quaternion.clone().invert();
    });
  });
  return { bones, bind };
}

// One arm. ts: +1 / -1 thumb side (+X / -X in the canonical frame); detail: 'hd' | 'tablet' | 'lite'.
export class Glove {
  constructor(ts, detail = 'hd') {
    this.ts = ts;
    const { bones, bind } = buildBones(ts);
    this.group = new THREE.Group();
    this.group.name = 'fp-glove';
    this.group.matrixAutoUpdate = false;
    this.mesh = new THREE.SkinnedMesh(armGeometry(ts), gloveMaterial(detail));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.group.add(bones[AB.root], this.mesh);
    this.group.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
    this.bones = bones; this.bind = bind;
  }

  // World placement: wrist W, knuckle direction F, palm normal N (unit, world), uniform scale; the forearm turns
  // to the elbow E and the upper arm to the shoulder S (world) when given.
  place(parent, W, F, N, scale, E, S) {
    _y.copy(F); _z.copy(N).negate();
    _z.addScaledVector(_y, -_z.dot(_y)).normalize();
    _x.crossVectors(_y, _z);
    _p.x = scale; _p.y = scale; _p.z = scale;
    _m.makeBasis(_x, _y, _z).scale(_p).setPosition(W);
    this.group.matrix.copy(parent.matrixWorld).invert().multiply(_m);
    this.group.matrixWorldNeedsUpdate = true;
    if (E) this._arm(W, E, S, scale);
    this.group.updateMatrixWorld(true);
  }

  // Forearm and upper arm in the hand's frame (_x, _y, _z, still set by place): directions and lengths follow the
  // rig; neither twists against the hand, and the wrist and elbow helpers take half of each bend.
  _arm(W, E, S, scale) {
    const B = this.bones, fore = B[AB.fore], wrist = B[AB.wrist], elbow = B[AB.elbow], upper = B[AB.upper];
    _p.subVectors(E, W);
    _e.x = _p.dot(_x) / scale; _e.y = _p.dot(_y) / scale; _e.z = _p.dot(_z) / scale;
    upper.position.copy(_e); elbow.position.copy(_e);
    const reach = _e.length() || ARM_RIG.fore;
    _e.multiplyScalar(1 / reach);
    quatFromUnit(fore.quaternion, DOWN, _e);
    fore.scale.y = reach / ARM_RIG.fore;
    fore.scale.x = fore.scale.z = upper.scale.x = upper.scale.z = FP_ARM.girth;
    writeHalf(wrist.quaternion, fore.quaternion);
    if (!S) return;
    _p.subVectors(S, E);
    _u.x = _p.dot(_x) / scale; _u.y = _p.dot(_y) / scale; _u.z = _p.dot(_z) / scale;
    const len = _u.length() || ARM_RIG.upper;
    _u.multiplyScalar(1 / len);
    quatFromUnit(_q, _e, _u);
    upper.quaternion.multiplyQuaternions(_q, fore.quaternion);
    upper.scale.y = len / ARM_RIG.upper;
    writeHalf(_d, _q);
    elbow.quaternion.multiplyQuaternions(_d, fore.quaternion);
  }

  // Apply a fitted pose (viewmodel_hand_pose.js fitGrip / blendFit). life: this hand's share of viewmodel_fingers.js
  // (open [index..little], thumb), or null.
  pose(fit, press = 0, release = 0, life = null) {
    const B = this.bones, ts = this.ts, L = FP_LIFE;
    for (let i = 0; i < 4; i++) {
      const id = AB.digits + i * AB.perDigit, c = fit.fingers[i];
      const push = i === 0 ? press : 0, grip = 1 - release * FP_FINGERS.throwRelease, slack = FP_FINGERS.loose[i], gone = 1 - grip;
      const o = life ? life.open[i] : 0, lean = fit.lean[i];
      for (let j = 0; j < 3; j++) {
        // opened: no more curled than the loose hand, and always a little less than the hold itself
        const off = Math.max(-0.05, Math.min(c[j], slack[j]) - L.slackOff);
        _c[j] = (c[j] + (off - c[j]) * o) * grip + slack[j] * gone + push * FP_FINGERS.press[j];
      }
      const q0 = B[id].quaternion;
      const hl = -lean * ts * 0.5, hc = -_c[0] * 0.5;
      const cz = Math.cos(hl), sz = Math.sin(hl), cx = Math.cos(hc), sx = Math.sin(hc);
      q0._x = cz * sx; q0._y = sz * sx; q0._z = sz * cx; q0._w = cz * cx;
      writeAxisX(B[id + 1].quaternion, -_c[1]);
      writeAxisX(B[id + 2].quaternion, -_c[2]);
      this._helpers(i);
    }
    const th = fit.thumb, id = AB.digits + 4 * AB.perDigit, lift = life ? life.thumb : 0;
    _y.x = th.dir[0]; _y.y = th.dir[1]; _y.z = th.dir[2];
    _z.x = -th.e[0]; _z.y = -th.e[1]; _z.z = -th.e[2];
    _x.crossVectors(_y, _z);
    quatFromBasis(B[id].quaternion, _x, _y, _z);
    writeAxisX(B[id + 1].quaternion, -(th.curls[0] - lift * L.thumbLift[0]));
    writeAxisX(B[id + 2].quaternion, -(th.curls[1] - lift * L.thumbLift[1]));
    this._helpers(4);
  }

  // Half of each joint's turn away from the bind pose, stretched front to back as a mitre joint is.
  _helpers(digit) {
    const id = AB.digits + digit * AB.perDigit;
    for (let j = 0; j < 3; j++) {
      const half = this.bones[id + 3 + j];
      _d.multiplyQuaternions(this.bones[id + j].quaternion, this.bind[digit][j]);
      writeHalf(half.quaternion, _d);
      half.scale.z = Math.min(FP_ARM.mitreMax, 1 + FP_ARM.mitre * (1 / Math.max(0.5, Math.abs(_d._w)) - 1));
    }
  }
}
