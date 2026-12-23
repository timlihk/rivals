// Pure maths for the soldier rig: two-bone IK, frame alignment, gait blending, leg direction, fall curves.
// No scene graph or DOM; only three's math classes, so it runs under `node --test`.
import { Quaternion, Vector3 } from 'three';

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3();
const AX = new Float64Array(30);
// Hot helpers read lengths and angles from these slots so a double never crosses a call.
export const IKLEN = new Float64Array(3);
export const EU = new Float64Array(3);
export const FT = new Float64Array(8);
export const PL = new Float64Array(3);
export const SL = new Float64Array(3);
export const SLERP_T = new Float64Array(1);
let EORD = 0;

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

// Two-bone IK. Shoulder S, target T, bone lengths l1, l2, pole hint (direction the middle joint should bend
// toward). Writes the middle joint into outMid and the reachable end point into outEnd. Returns the clamped
// distance from S to the end point.
export function solveTwoBone(S, T, l1, l2, pole, outMid, outEnd) {
  IKLEN[0] = l1; IKLEN[1] = l2;
  solveTwoBoneScratch(S, T, pole, outMid, outEnd);
  return IKLEN[2];
}

// l1 = IKLEN[0], l2 = IKLEN[1]. Writes the clamped reach into IKLEN[2].
export function solveTwoBoneScratch(S, T, pole, outMid, outEnd) {
  const l1 = IKLEN[0], l2 = IKLEN[1];
  let ax = T.x - S.x, ay = T.y - S.y, az = T.z - S.z;
  let dist = Math.sqrt(ax * ax + ay * ay + az * az);
  if (dist < 1e-6) { ax = 0; ay = -1; az = 0; dist = 1e-6; }
  else { const inv = 1 / dist; ax *= inv; ay *= inv; az *= inv; }
  const d = Math.min(Math.max(dist, Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9999);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const pdot = pole.x * ax + pole.y * ay + pole.z * az;
  let bx = pole.x - ax * pdot, by = pole.y - ay * pdot, bz = pole.z - az * pdot;
  let b2 = bx * bx + by * by + bz * bz;
  if (b2 < 1e-10) {
    bx = ay; by = -ax; bz = 0;
    b2 = bx * bx + by * by;
    if (b2 < 1e-10) { bx = 1; by = 0; bz = 0; b2 = 1; }
  }
  const invb = 1 / Math.sqrt(b2);
  bx *= invb; by *= invb; bz *= invb;
  outMid.x = S.x + ax * along + bx * h;
  outMid.y = S.y + ay * along + by * h;
  outMid.z = S.z + az * along + bz * h;
  if (outEnd) {
    outEnd.x = S.x + ax * d;
    outEnd.y = S.y + ay * d;
    outEnd.z = S.z + az * d;
  }
  IKLEN[2] = d;
}

// Columns of an orthonormal frame. Reads the six components from AX[24..29] and writes 9 numbers at `at`.
function frameAxes(at) {
  let px = AX[24], py = AX[25], pz = AX[26], sx = AX[27], sy = AX[28], sz = AX[29];
  let len = Math.sqrt(px * px + py * py + pz * pz);
  if (len < 1e-12) len = 1;
  const inv = 1 / len;
  px *= inv; py *= inv; pz *= inv;
  const dot = sx * px + sy * py + sz * pz;
  let dx = sx - px * dot, dy = sy - py * dot, dz = sz - pz * dot;
  let d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < 1e-12) {
    const ax = Math.abs(px) < 0.9 ? 1 : 0;
    const ay = Math.abs(px) < 0.9 ? 0 : 1;
    const ad = ax * px + ay * py;
    dx = ax - px * ad; dy = ay - py * ad; dz = -pz * ad;
    d2 = dx * dx + dy * dy + dz * dz;
  }
  const invd = 1 / Math.sqrt(d2);
  dx *= invd; dy *= invd; dz *= invd;
  AX[at] = px; AX[at + 1] = py; AX[at + 2] = pz;
  AX[at + 3] = dx; AX[at + 4] = dy; AX[at + 5] = dz;
  AX[at + 6] = py * dz - pz * dy;
  AX[at + 7] = pz * dx - px * dz;
  AX[at + 8] = px * dy - py * dx;
}

function quatFromBases() {
  const c0x = AX[0], c0y = AX[1], c0z = AX[2], d0x = AX[3], d0y = AX[4], d0z = AX[5], b0x = AX[6], b0y = AX[7], b0z = AX[8];
  const c1x = AX[9], c1y = AX[10], c1z = AX[11], d1x = AX[12], d1y = AX[13], d1z = AX[14], b1x = AX[15], b1y = AX[16], b1z = AX[17];
  const m11 = c1x * c0x + d1x * d0x + b1x * b0x;
  const m12 = c1x * c0y + d1x * d0y + b1x * b0y;
  const m13 = c1x * c0z + d1x * d0z + b1x * b0z;
  const m21 = c1y * c0x + d1y * d0x + b1y * b0x;
  const m22 = c1y * c0y + d1y * d0y + b1y * b0y;
  const m23 = c1y * c0z + d1y * d0z + b1y * b0z;
  const m31 = c1z * c0x + d1z * d0x + b1z * b0x;
  const m32 = c1z * c0y + d1z * d0y + b1z * b0y;
  const m33 = c1z * c0z + d1z * d0z + b1z * b0z;
  const trace = m11 + m22 + m33;
  let x, y, z, w;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s; x = (m32 - m23) * s; y = (m13 - m31) * s; z = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
    w = (m32 - m23) / s; x = 0.25 * s; y = (m12 + m21) / s; z = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
    w = (m13 - m31) / s; x = (m12 + m21) / s; y = 0.25 * s; z = (m23 + m32) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
    w = (m21 - m12) / s; x = (m13 + m31) / s; y = (m23 + m32) / s; z = 0.25 * s;
  }
  AX[18] = x; AX[19] = y; AX[20] = z; AX[21] = w;
}

// Quaternion q with q * a0 = a1 and q * b0 as close to b1 as possible (b is orthogonalised against a).
export function alignFrames(a0, b0, a1, b1, out) {
  AX[24] = a0.x; AX[25] = a0.y; AX[26] = a0.z; AX[27] = b0.x; AX[28] = b0.y; AX[29] = b0.z;
  frameAxes(0);
  AX[24] = a1.x; AX[25] = a1.y; AX[26] = a1.z; AX[27] = b1.x; AX[28] = b1.y; AX[29] = b1.z;
  frameAxes(9);
  quatFromBases();
  out._x = AX[18]; out._y = AX[19]; out._z = AX[20]; out._w = AX[21];
  return out;
}

// EU[0..2] are Euler angles in radians. order 0 = XYZ, 1 = YXZ (three.js half-angle formula).
export function eulerOrder(order) { EORD = order; }
export function eulerQuat(out) {
  const x = EU[0] * 0.5, y = EU[1] * 0.5, z = EU[2] * 0.5;
  const c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z);
  const s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
  if (EORD === 0) {
    out._x = s1 * c2 * c3 + c1 * s2 * s3;
    out._y = c1 * s2 * c3 - s1 * c2 * s3;
    out._z = c1 * c2 * s3 + s1 * s2 * c3;
    out._w = c1 * c2 * c3 - s1 * s2 * s3;
  } else {
    out._x = s1 * c2 * c3 + c1 * s2 * s3;
    out._y = c1 * s2 * c3 - s1 * c2 * s3;
    out._z = c1 * c2 * s3 - s1 * s2 * c3;
    out._w = c1 * c2 * c3 + s1 * s2 * s3;
  }
  return out;
}

// EU[0] is the angle. Axis is unit length. Writes the quaternion and skips the Euler sync callback.
export function axisQuat(out, axis) {
  const half = EU[0] * 0.5, s = Math.sin(half);
  out._x = axis.x * s; out._y = axis.y * s; out._z = axis.z * s; out._w = Math.cos(half);
  return out;
}

// out = slerp(a, b, SLERP_T[0]). out may alias a.
export function quatSlerp(out, a, b) {
  const t = SLERP_T[0];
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

// Slide a grip point G back along unit axis (toward the body) until it is within reach R of shoulder S.
// Never slides further than maxSlide. Returns the slide distance; writes the point into out.
export function slideToReach(G, axis, S, R, maxSlide, out) {
  SL[0] = R; SL[1] = maxSlide;
  slideToReachScratch(G, axis, S, out);
  return SL[2];
}

// R = SL[0], maxSlide = SL[1]. Writes the slide distance into SL[2].
export function slideToReachScratch(G, axis, S, out) {
  const R = SL[0], maxSlide = SL[1];
  _a.subVectors(G, S);
  const c = _a.lengthSq() - R * R;
  out.copy(G);
  if (c <= 0) { SL[2] = 0; return; }
  const b = _a.dot(axis);
  const disc = b * b - c;
  let s = disc >= 0 ? -b - Math.sqrt(disc) : -b;
  if (s < 0) s = disc >= 0 ? -b + Math.sqrt(disc) : 0;
  s = Math.min(Math.max(s, 0), maxSlide);
  out.addScaledVector(axis, s);
  SL[2] = s;
}

// Gait blend for a ground speed (already divided by the model scale). gaits = [{speed}, ...] ascending.
// Fills out.w (array: idle, then one weight per gait) and returns the blended cycle length in metres
// (distance travelled per full stride cycle); the caller advances phase by speed * dt / cycle.
export function gaitBlend(speed, gaits, durations, out) {
  const w = out.w;
  w.fill(0);
  const n = gaits.length;
  const cyc = (i) => gaits[i].speed * durations[i];
  if (speed <= gaits[0].speed) {
    const k = clamp01(speed / gaits[0].speed);
    const s = k * k * (3 - 2 * k);
    w[0] = 1 - s; w[1] = s;
    return cyc(0);
  }
  for (let i = 0; i < n - 1; i++) {
    if (speed <= gaits[i + 1].speed) {
      const k = (speed - gaits[i].speed) / (gaits[i + 1].speed - gaits[i].speed);
      w[i + 1] = 1 - k; w[i + 2] = k;
      return cyc(i) * (1 - k) + cyc(i + 1) * k;
    }
  }
  w[n] = 1;
  return cyc(n - 1);
}

// Direction the legs should face for a velocity at angle theta from the facing (0 forward, +left).
// Forward-ish motion plays the gait forward with the hips turned toward the velocity; backward-ish motion
// plays it in reverse with the hips turned toward the opposite of the velocity. prevDir gives hysteresis.
export function legDirection(theta, prevDir, maxYaw, out) {
  const a = Math.abs(wrapAngle(theta));
  const lim = prevDir < 0 ? Math.PI * 0.5 + 0.2 : Math.PI * 0.5 + 0.35;
  const dir = a > lim ? -1 : 1;
  let yaw = dir > 0 ? wrapAngle(theta) : wrapAngle(theta - Math.PI);
  yaw = Math.max(-maxYaw, Math.min(maxYaw, yaw));
  out.dir = dir; out.yaw = yaw;
  return out;
}

// Twist angle (rad) of rotation q about the unit axis (swing-twist decomposition), in (-PI, PI].
export function twistAngle(q, axis) {
  const p = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  let a = 2 * Math.atan2(p, q.w);
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

// Damped spring toward 0 (semi-implicit Euler, sub-stepped so large dt stays stable). s = { x, v };
// k stiffness (1/s²), c damping (1/s). Mutates and returns s.
export function springStep(s, k, c, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (-k * s.x - c * s.v) * h;
    s.x += s.v * h;
  }
  return s;
}

// Stride warping. (x, y, z): a foot of the in-place clip in the soldier's frame (x right, y up, z back; the clip
// strides along z). hip: yaw of the hips, stride: direction the feet should travel (both rad from the facing,
// + = left), scale: stride length factor, lift: factor on the foot's height above restY. The stance width
// turns with the hips; the swing runs along the stride direction. Writes out.{x, y, z}.
export function footTarget(x, y, z, restY, hip, stride, scale, lift, out) {
  FT[0] = x; FT[1] = y; FT[2] = z; FT[3] = restY; FT[4] = hip; FT[5] = stride; FT[6] = scale; FT[7] = lift;
  return footTargetScratch(out);
}

// x, y, z, restY, hip, stride, scale, lift in FT[0..7].
export function footTargetScratch(out) {
  const x = FT[0], y = FT[1], z = FT[2], restY = FT[3], hip = FT[4], stride = FT[5], scale = FT[6], lift = FT[7];
  const f = -z * scale, ch = Math.cos(hip), sh = Math.sin(hip);
  out.x = x * ch - Math.sin(stride) * f;
  out.z = -x * sh - Math.cos(stride) * f;
  out.y = restY + (y - restY) * lift;
  return out;
}

// Foot planting for one foot. f: { lock, L (Vector3 locked point), off (Vector3 blend-out offset) }; T: this
// frame's target (world), replaced by the planted / blended point. contact: the clip has the foot down.
// A planted foot keeps its horizontal position (height still follows T); it lets go when the clip lifts it or
// when it has been dragged more than maxStretch from where the clip wants it; the offset then fades at
// `release` 1/s. Returns true while planted.
export function plantStep(f, T, contact, maxStretch, dt, release) {
  PL[0] = maxStretch; PL[1] = dt; PL[2] = release;
  return plantStepScratch(f, T, contact);
}

// maxStretch, dt, release in PL[0..2].
export function plantStepScratch(f, T, contact) {
  const maxStretch = PL[0], dt = PL[1], release = PL[2];
  if (f.lock) {
    const dx = f.L.x - T.x, dz = f.L.z - T.z;
    if (!contact || dx * dx + dz * dz > maxStretch * maxStretch) {
      f.lock = false;
      f.off.x = dx; f.off.y = 0; f.off.z = dz;
      if (contact) f.off.multiplyScalar(maxStretch / Math.max(maxStretch, Math.hypot(dx, dz)));
    } else { T.x = f.L.x; T.z = f.L.z; return true; }
  }
  const k = Math.exp(-release * dt);
  f.off.x *= k; f.off.z *= k;
  T.x += f.off.x; T.z += f.off.z;
  if (contact && !f.lock && f.off.x * f.off.x + f.off.z * f.off.z < 6e-4) { f.lock = true; f.L.copy(T); }
  return f.lock;
}

// Crouched stance (soldier_legs.js): the feet a little wider apart and staggered, lead foot ahead and the other
// back, as a soldier sets himself low behind a weapon, instead of a squat on two boots side by side. t: the
// foot target in the soldier's frame (forward -z, written in place), sign: +1 / -1 side, lead: the leading
// foot, hip: the hips' yaw (rad), w: crouch weight 0..1, S: { width, lead, trail } (m at model scale).
export function crouchStance(t, sign, lead, hip, w, S) {
  const ch = Math.cos(hip), sh = Math.sin(hip), lat = sign * S.width * w, fwd = (lead ? S.lead : S.trail) * w;
  t.x += lat * ch - sh * fwd;
  t.z += -lat * sh - ch * fwd;
  return t;
}
