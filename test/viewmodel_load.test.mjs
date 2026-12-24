// The support hand's reload work and the long guns' carry (src/viewmodel_load.js, src/viewmodel_seat.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPath, loadPort, magPath } from '../src/viewmodel_load.js';
import { carried, carryHands, carryHip, carryRot } from '../src/viewmodel_seat.js';
import { FP_CARRY, FP_LOAD, FP_RELOAD, FP_SPRINT } from '../src/viewmodel_config.js';

const MD = [0, -0.24, 0.035];
const near = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('magPath: seated at 0, straight out of the well first, then away and well below the gun', () => {
  assert.ok(near(magPath(MD, 0), [0, 0, 0]));
  const clear = magPath(MD, FP_RELOAD.clearAt);
  assert.ok(near(clear, MD.map((v) => v * FP_RELOAD.clear)), 'the first part of the travel is along magDrop only');
  const half = magPath(MD, FP_RELOAD.clearAt / 2);
  assert.ok(near(half, clear.map((v) => v / 2)));
  const away = magPath(MD, 1);
  assert.ok(near(away, MD.map((v, i) => v * FP_RELOAD.clear + FP_RELOAD.away[i])));
  assert.ok(away[1] < -0.28, 'the magazine ends at least 28 cm under its well (out of the picture)');
});

test('magPath: the travel never jumps (the fresh magazine comes back the same way)', () => {
  let last = magPath(MD, 0).slice();
  for (let i = 1; i <= 100; i++) {
    const at = magPath(MD, i / 100);
    assert.ok(Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) < 0.012, `step ${i}`);
    last = at.slice();
  }
});

test('loadPath: the hand starts and ends at the belt, seats the shell at the port, then pushes it home', () => {
  const port = FP_LOAD.ports.benelli, at = [0, 0, 0];
  const from = port.map((v, i) => v + FP_LOAD.from[i]);
  assert.equal(loadPath(port, 0, at), 0);
  assert.ok(near(at, from));
  assert.equal(loadPath(port, FP_LOAD.reach, at), 0);
  assert.ok(near(at, port.map((v, i) => v + FP_LOAD.seat[i])), 'at the port, not yet pushed');
  assert.equal(loadPath(port, FP_LOAD.home, at), 1);
  assert.ok(near(at, port.map((v, i) => v + FP_LOAD.seat[i] + FP_LOAD.push[i])), 'pushed into the tube');
  assert.ok(FP_LOAD.push[2] < 0, 'the push is toward the muzzle');
  loadPath(port, 1, at);
  assert.ok(near(at, from));
});

test('loadPort: only the guns loaded shell by shell have one', () => {
  assert.deepEqual(loadPort({ holdId: 'shotgun' }), FP_LOAD.ports.shotgun);
  assert.deepEqual(loadPort({ serviceId: 'benelli', holdId: undefined }), FP_LOAD.ports.benelli);
  assert.equal(loadPort({ holdId: 'ar' }), null);
  assert.equal(loadPort({ serviceId: 'm4a1' }), null);
});

test('carry: a long gun is moved out and canted, a handgun and a knife are left alone', () => {
  const hands = { r: [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3] };
  const gun = { hip: [0.11, -0.12, -0.25], hipRot: [0, 0.03, 0], hands, grip: { r: 'pistol' }, holdId: 'ar' };
  assert.ok(carried(gun));
  assert.deepEqual(carryRot(gun), [0, 0.03, 0].map((v, i) => v + FP_CARRY.rot[i]));
  assert.deepEqual(carryRot({ ...gun, hipRot: undefined }), FP_CARRY.rot);
  assert.ok(carryHip(gun)[2] < gun.hip[2] - 0.1, 'carried at least 10 cm further from the eye');
  for (const style of ['handgun', 'fist']) {
    const w = { ...gun, grip: { r: style } };
    assert.equal(carried(w), false);
    assert.equal(carryRot(w), w.hipRot);
    assert.equal(carryHands(w), hands);
  }
});

test('carryHands: the trigger hand of a built-in gun goes down its grip axis; service guns and stocked guns keep theirs', () => {
  const r = [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3], l = [0, 0, -0.27, -0.32, -0.34, 0, 0, 0, 1, -0.25, -1, 0];
  const gun = { hip: [0.11, -0.12, -0.25], hands: { r, l }, grip: { r: 'pistol' }, holdId: 'ar' };
  const got = carryHands(gun);
  assert.equal(got.l, l);
  assert.notEqual(got.r, r, 'the builder array is not edited');
  assert.deepEqual(r.slice(0, 3), [0, -0.05, 0.08]);
  const d = got.r.slice(0, 3).map((v, i) => v - r[i]);
  assert.ok(Math.abs(Math.hypot(...d) - FP_CARRY.drop) < 1e-9);
  assert.ok(d[1] < 0 && d[2] > 0, 'down and back, as the grip rakes');
  assert.deepEqual(got.r.slice(3), r.slice(3));
  assert.equal(carryHands({ ...gun, serviceId: 'm4a1' }), gun.hands);
  for (const id of FP_CARRY.none) assert.equal(carryHands({ ...gun, holdId: id }).r, r);
});

test('sprint carry: the long guns swing further across than the other weapons', () => {
  assert.ok(FP_SPRINT.rot[1] > FP_SPRINT.other.rot[1]);
  assert.equal(FP_SPRINT.pos.length, 3);
  assert.equal(FP_SPRINT.other.rot.length, 3);
});
