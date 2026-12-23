import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { springStep, twistAngle } from '../src/soldier_math.js';

const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('twistAngle extracts the rotation about the axis and ignores swing', () => {
  const X = new Vector3(1, 0, 0);
  near(twistAngle(new Quaternion().setFromAxisAngle(X, 0.7), X), 0.7);
  near(twistAngle(new Quaternion().setFromAxisAngle(X, -2.5), X), -2.5);
  // pure swing (about Y) has no twist about X
  near(twistAngle(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.9), X), 0);
  // swing then twist: the twist part survives
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.4).multiply(new Quaternion().setFromAxisAngle(X, 0.5));
  assert.ok(Math.abs(twistAngle(q, X) - 0.5) < 0.05);
});

test('springStep settles to rest without overshooting wildly and is stable for big steps', () => {
  const s = { x: 0, v: 3 };
  let peak = 0;
  for (let i = 0; i < 200; i++) { springStep(s, 180, 16, 1 / 60); peak = Math.max(peak, s.x); }
  assert.ok(peak > 0.05 && peak < 0.3, 'peak ' + peak);
  near(s.x, 0, 1e-3); near(s.v, 0, 1e-2);
  const t = { x: 1, v: 0 };
  springStep(t, 400, 20, 0.5); // half a second in one call (a hitch) must not explode
  assert.ok(Math.abs(t.x) < 1 && Number.isFinite(t.v));
});
