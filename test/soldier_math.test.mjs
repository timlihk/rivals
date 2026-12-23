import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import { alignFrames, axisQuat, EU, eulerOrder, eulerQuat, footTarget, gaitBlend, legDirection, plantStep, quatSlerp, SLERP_T, slideToReach, solveTwoBone, wrapAngle } from '../src/soldier_math.js';

const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('two-bone IK keeps bone lengths and reaches a reachable target', () => {
  const S = new Vector3(0, 1.4, 0), T = new Vector3(0.2, 1.1, -0.35), mid = new Vector3(), end = new Vector3();
  solveTwoBone(S, T, 0.28, 0.27, new Vector3(1, -1, 0), mid, end);
  near(mid.distanceTo(S), 0.28);
  near(mid.distanceTo(end), 0.27);
  near(end.distanceTo(T), 0);
});

test('two-bone IK bends toward the pole', () => {
  const S = new Vector3(0, 0, 0), T = new Vector3(0, -0.5, 0), mid = new Vector3();
  solveTwoBone(S, T, 0.3, 0.3, new Vector3(0, 0, -1), mid);
  assert.ok(mid.z < -0.1);
  solveTwoBone(S, T, 0.3, 0.3, new Vector3(0, 0, 1), mid);
  assert.ok(mid.z > 0.1);
});

test('two-bone IK clamps an unreachable target onto the line of reach', () => {
  const S = new Vector3(), T = new Vector3(2, 0, 0), mid = new Vector3(), end = new Vector3();
  const d = solveTwoBone(S, T, 0.3, 0.25, new Vector3(0, -1, 0), mid, end);
  assert.ok(d < 0.55 && d > 0.549);
  near(end.y, 0); near(end.z, 0);
  near(mid.distanceTo(S), 0.3, 1e-4);
});

test('two-bone IK survives degenerate input', () => {
  const S = new Vector3(), mid = new Vector3(), end = new Vector3();
  solveTwoBone(S, S.clone(), 0.3, 0.3, new Vector3(0, 0, 0), mid, end);
  assert.ok(Number.isFinite(mid.x + mid.y + mid.z));
  solveTwoBone(S, new Vector3(0, -0.4, 0), 0.3, 0.3, new Vector3(0, -1, 0), mid, end);
  assert.ok(Number.isFinite(mid.x + mid.y + mid.z));
  near(mid.distanceTo(S), 0.3, 1e-4);
});

test('alignFrames maps the primary axis exactly and the secondary in-plane', () => {
  const a0 = new Vector3(1, 0, 0), b0 = new Vector3(0, 1, 0);
  const a1 = new Vector3(0, 0, -1), b1 = new Vector3(0.3, 1, 0.2);
  const q = alignFrames(a0, b0, a1, b1, new Quaternion());
  const ra = a0.clone().applyQuaternion(q), rb = b0.clone().applyQuaternion(q);
  near(ra.distanceTo(a1), 0);
  near(rb.dot(a1), 0);
  assert.ok(rb.y > 0.9 && rb.x > 0.2);
});

test('slideToReach leaves reachable grips alone and slides others back', () => {
  const S = new Vector3(), axis = new Vector3(0, 0, 1), out = new Vector3();
  assert.equal(slideToReach(new Vector3(0, 0, -0.3), axis, S, 0.5, 0.3, out), 0);
  const s = slideToReach(new Vector3(0, 0, -0.7), axis, S, 0.5, 0.3, out);
  near(s, 0.2); near(out.length(), 0.5);
  near(slideToReach(new Vector3(0, 0, -1.5), axis, S, 0.5, 0.3, out), 0.3);
});

test('gaitBlend weights sum to one and the cycle matches the clip speed', () => {
  const gaits = [{ speed: 1 }, { speed: 3 }, { speed: 6 }], dur = [1.2, 0.75, 0.6], out = { w: new Array(4) };
  for (const sp of [0, 0.4, 1, 2, 3, 4.5, 6, 9]) {
    gaitBlend(sp, gaits, dur, out);
    near(out.w.reduce((a, b) => a + b, 0), 1);
  }
  gaitBlend(0, gaits, dur, out); near(out.w[0], 1);
  near(gaitBlend(3, gaits, dur, out), 3 * 0.75); near(out.w[2], 1);
  near(gaitBlend(2, gaits, dur, out), 0.5 * 1.2 + 0.5 * 2.25);
  gaitBlend(9, gaits, dur, out); near(out.w[3], 1);
});

test('legDirection: forward, strafe, backpedal with hysteresis', () => {
  const o = {};
  legDirection(0.3, 1, 1.2, o); assert.equal(o.dir, 1); near(o.yaw, 0.3);
  legDirection(Math.PI / 2, 1, 1.2, o); assert.equal(o.dir, 1); near(o.yaw, 1.2);
  legDirection(Math.PI, 1, 1.2, o); assert.equal(o.dir, -1); near(o.yaw, 0);
  legDirection(-Math.PI * 0.8, 1, 1.2, o); assert.equal(o.dir, -1); near(o.yaw, wrapAngle(-Math.PI * 0.8 - Math.PI));
  legDirection(Math.PI / 2 + 0.3, 1, 1.2, o); assert.equal(o.dir, 1);
  legDirection(Math.PI / 2 + 0.3, -1, 1.2, o); assert.equal(o.dir, -1);
});

test('footTarget: stride along the travel direction, stance width turns with the hips', () => {
  const o = {};
  footTarget(0.1, 0.2, -0.3, 0.1, 0, 0, 1, 1, o); // straight ahead: unchanged
  near(o.x, 0.1); near(o.y, 0.2); near(o.z, -0.3);
  footTarget(0, 0.1, -0.3, 0.1, 0, Math.PI / 2, 1, 1, o); // travel to the left: the swing runs along -x
  near(o.x, -0.3); near(o.z, 0);
  footTarget(0, 0.3, -0.3, 0.1, 0, 0, 0.5, 0.5, o); // half stride, half lift
  near(o.z, -0.15); near(o.y, 0.2);
  footTarget(0.1, 0.1, 0, 0.1, Math.PI / 2, 0, 1, 1, o); // hips turned left: the right foot comes forward
  near(o.x, 0); near(o.z, -0.1);
});

test('plantStep: a planted foot stays put, lets go when lifted or over-stretched, and blends back', () => {
  const f = { lock: false, L: new Vector3(), off: new Vector3() }, T = new Vector3(1, 0, 1);
  assert.equal(plantStep(f, T, true, 0.2, 1 / 60, 12), true, 'locks on contact');
  T.set(1.1, 0.05, 1);
  assert.equal(plantStep(f, T, true, 0.2, 1 / 60, 12), true);
  near(T.x, 1); near(T.y, 0.05); // horizontal held, height follows
  T.set(1.5, 0, 1);
  assert.equal(plantStep(f, T, true, 0.2, 1 / 60, 12), false, 'dragged too far: lets go');
  assert.ok(T.x < 1.5 && T.x > 1.25, 'no pop: starts at most maxStretch behind');
  for (let i = 0; i < 120; i++) { T.set(1.5, 0, 1); plantStep(f, T, false, 0.2, 1 / 60, 12); }
  near(T.x, 1.5, 1e-3);
  assert.equal(f.lock, false, 'no lock without contact');
});

test('euler and axis quaternions match three.js', () => {
  const e = new Euler(0.4, -0.2, 0.7, 'XYZ');
  const expectQ = new Quaternion().setFromEuler(e);
  EU[0] = 0.4; EU[1] = -0.2; EU[2] = 0.7; eulerOrder(0);
  const got = eulerQuat(new Quaternion());
  near(got._x, expectQ._x, 1e-9); near(got._y, expectQ._y, 1e-9); near(got._z, expectQ._z, 1e-9); near(got._w, expectQ._w, 1e-9);
  e.set(0.3, 1.1, -0.4, 'YXZ');
  expectQ.setFromEuler(e);
  EU[0] = 0.3; EU[1] = 1.1; EU[2] = -0.4; eulerOrder(1);
  eulerQuat(got);
  near(got._x, expectQ._x, 1e-9); near(got._y, expectQ._y, 1e-9); near(got._z, expectQ._z, 1e-9); near(got._w, expectQ._w, 1e-9);
  const axis = new Vector3(0.2, 0.4, 0.8).normalize();
  expectQ.setFromAxisAngle(axis, 1.2);
  EU[0] = 1.2; axisQuat(got, axis);
  near(got._x, expectQ._x, 1e-9); near(got._y, expectQ._y, 1e-9); near(got._z, expectQ._z, 1e-9); near(got._w, expectQ._w, 1e-9);
  const a = new Quaternion().setFromEuler(new Euler(0.2, 0.5, -0.1));
  const b = new Quaternion().setFromAxisAngle(axis, 0.8);
  const mix = a.clone().slerp(b, 0.35);
  SLERP_T[0] = 0.35; quatSlerp(got, a, b);
  near(got._x, mix._x, 1e-9); near(got._y, mix._y, 1e-9); near(got._z, mix._z, 1e-9); near(got._w, mix._w, 1e-9);
});

test('wrapAngle', () => {
  near(Math.abs(wrapAngle(3 * Math.PI)), Math.PI, 1e-9); near(wrapAngle(-0.5), -0.5); near(wrapAngle(7), 7 - 2 * Math.PI);
});
