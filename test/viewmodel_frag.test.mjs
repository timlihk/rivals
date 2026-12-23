// The throwing hand of the first-person arms (src/viewmodel_frag.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { stepCook, fragAway, fragReach, fragFit } from '../src/viewmodel_frag.js';
import { emptyFit } from '../src/viewmodel_hand_pose.js';
import { FP_FRAG } from '../src/viewmodel_config.js';

test('stepCook: rises while a grenade is held, falls to exactly 0 after, never leaves 0..1', () => {
  let c = 0;
  for (let i = 0; i < 30; i++) { c = stepCook(c, true, 1 / 60); assert.ok(c > 0 && c <= 1); }
  assert.ok(c > 0.95, `held for half a second: ${c}`);
  assert.ok(stepCook(0, true, 5) <= 1, 'a long frame does not overshoot');
  for (let i = 0; i < 120; i++) c = stepCook(c, false, 1 / 60);
  assert.equal(c, 0);
});

test('fragAway: the hand is off the weapon while holding and through the swing of the throw', () => {
  assert.equal(fragAway(0, 0), 0);
  assert.equal(fragAway(1, 0), 1);
  assert.ok(Math.abs(fragAway(0, 1) - FP_FRAG.swing) < 1e-12);
  assert.equal(fragAway(0.4, 0.2), 0.4);
});

const start = () => ({ T: new THREE.Vector3(0.05, -0.12, -0.5), F: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, 1, 0) });
const I = new THREE.Matrix4();

test('fragReach: no hold and no throw leaves the hand on the weapon', () => {
  const h = start();
  fragReach(I, h.T, h.F, h.N, 0, 0);
  assert.ok(h.T.distanceTo(start().T) < 1e-12 && h.F.distanceTo(start().F) < 1e-12 && h.N.distanceTo(start().N) < 1e-12);
});

test('fragReach: fully held, the wrist is at the holding point with a unit, square hand frame', () => {
  const h = start();
  fragReach(I, h.T, h.F, h.N, 1, 0);
  assert.ok(h.T.distanceTo(new THREE.Vector3(...FP_FRAG.hold)) < 1e-9);
  assert.ok(Math.abs(h.F.length() - 1) < 1e-9 && Math.abs(h.N.length() - 1) < 1e-9 && Math.abs(h.F.dot(h.N)) < 1e-9);
  assert.ok(h.F.angleTo(new THREE.Vector3(...FP_FRAG.fwd).normalize()) < 1e-6);
});

test('fragReach: the throw carries the wrist ahead of the holding point, and it follows the camera', () => {
  const held = start(), thrown = start(), moved = start();
  fragReach(I, held.T, held.F, held.N, 1, 0);
  fragReach(I, thrown.T, thrown.F, thrown.N, 1, 1);
  assert.ok(thrown.T.z < held.T.z - 0.1, `${thrown.T.z} ahead of ${held.T.z}`);
  assert.ok(Math.abs(thrown.F.dot(thrown.N)) < 1e-9);
  const cam = new THREE.Matrix4().makeTranslation(10, 2, -3);
  fragReach(cam, moved.T, moved.F, moved.N, 1, 0);
  assert.ok(moved.T.distanceTo(held.T.clone().add(new THREE.Vector3(10, 2, -3))) < 1e-9);
});

test('fragFit: the weapon fit is returned untouched when nothing is held, and closes round the grenade when it is', () => {
  const fit = emptyFit();
  assert.equal(fragFit(fit, 0, 1), fit);
  const half = fragFit(fit, 0.5, 1), index = half.fingers[0].slice();
  assert.notEqual(half, fit);
  assert.ok(Math.abs(index[0] - FP_FRAG.grip.fingers[0][0] / 2) < 1e-9);
  const full = fragFit(fit, 1, 1);
  assert.deepEqual(full.fingers.map((f) => f.slice()), FP_FRAG.grip.fingers);
  assert.ok(Math.abs(Math.hypot(...full.thumb.dir) - 1) < 1e-6);
  assert.deepEqual(fit.fingers, emptyFit().fingers, 'the weapon fit itself is not changed');
});
