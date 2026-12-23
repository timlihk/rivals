// Lean reducer (src/move_lean.js): easing, obstruction clamp, cancel rules, offsets, validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAN_MOVE, createLean, leanCamera, leanChestOffset, leanHeadOffset, leanStep, leanWorld,
} from '../src/move_lean.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const DT = 1 / 60;
const run = (steps, input, state = createLean()) => {
  for (let i = 0; i < steps; i++) state = leanStep(state, input, DT);
  return state;
};
const NUMERIC = ['target', 'amount', 'side', 'drop', 'roll', 'headX', 'headY', 'headZ', 'speedMul', 'spreadMul'];

test('the amount eases monotonically toward the target and stays inside -1..1', () => {
  for (const want of [1, -1]) {
    let s = createLean(), prev = 0;
    for (let i = 0; i < 180; i++) {
      s = leanStep(s, { want }, DT);
      assert.ok(Math.abs(s.amount) <= 1, 'bounded at frame ' + i);
      assert.ok(Math.abs(s.amount) >= Math.abs(prev) - 1e-12, 'monotonic toward the key at frame ' + i);
      prev = s.amount;
    }
    close(s.amount, want, 0.01);
    assert.equal(s.target, want);
    // releasing the key eases it back, monotonically, and it snaps to exactly 0
    prev = s.amount;
    for (let i = 0; i < 240; i++) {
      s = leanStep(s, { want: 0 }, DT);
      assert.ok(Math.abs(s.amount) <= Math.abs(prev) + 1e-12, 'monotonic back at frame ' + i);
      prev = s.amount;
    }
    assert.equal(s.amount, 0);
    assert.equal(s.target, 0);
  }
});

test('every reported value is bounded by the tuning while the lean moves', () => {
  let s = createLean();
  for (let i = 0; i < 300; i++) {
    s = leanStep(s, { want: i < 150 ? 1 : -1, yaw: i * 0.01 }, DT);
    for (const k of NUMERIC) assert.ok(Number.isFinite(s[k]), k + ' finite at frame ' + i);
    assert.ok(Math.abs(s.side) <= LEAN_MOVE.dist + 1e-12);
    assert.ok(s.drop >= 0 && s.drop <= LEAN_MOVE.drop + 1e-12);
    assert.ok(Math.abs(s.roll) <= LEAN_MOVE.roll + 1e-12);
    assert.ok(s.speedMul >= LEAN_MOVE.speedMul - 1e-12 && s.speedMul <= 1);
    assert.ok(s.spreadMul >= 1 && s.spreadMul <= LEAN_MOVE.spreadMul + 1e-12);
    assert.ok(Math.hypot(s.headX, s.headZ) <= LEAN_MOVE.dist * LEAN_MOVE.headShare + 1e-12);
  }
});

test('a wall beside the head clamps the lean, so the camera never reaches it', () => {
  // free space of 0.2 m to the right: the offset stops a wall margin short of it
  const full = run(240, { want: 1, freeR: 0.2 });
  const room = (0.2 - LEAN_MOVE.wallMargin) / LEAN_MOVE.dist;
  close(full.amount, room, 1e-6);
  assert.ok(full.side < 0.2, 'the eye stays short of the wall: ' + full.side);
  // no room at all: no lean, and the left side is unaffected
  assert.equal(run(240, { want: 1, freeR: 0 }).amount, 0);
  assert.equal(run(240, { want: 1, freeR: 0 }).side, 0);
  close(run(240, { want: -1, freeR: 0 }).amount, -1, 0.01);
  // the clamp is immediate: a wall that closes in while leaning pulls the eye back at once
  let s = run(120, { want: 1 });
  assert.ok(s.amount > 0.9);
  s = leanStep(s, { want: 1, freeR: 0.1 }, DT);
  assert.ok(s.side <= 0.1 - LEAN_MOVE.wallMargin + 1e-12, 'pulled back in one frame: ' + s.side);
  // ... and a wall on the left clamps a left lean the same way
  close(run(240, { want: -1, freeL: 0.2 }).amount, -room, 1e-6);
});

test('sprinting, sliding and being airborne cancel the lean', () => {
  for (const flag of ['sprinting', 'sliding', 'airborne']) {
    const held = run(120, { want: 1 });
    assert.ok(held.amount > 0.9, flag + ' setup');
    const s = leanStep(held, { want: 1, [flag]: true }, DT);
    assert.equal(s.cancelled, true);
    assert.equal(s.target, 0);
    assert.ok(s.amount < held.amount, flag + ' starts easing back');
    assert.equal(run(240, { want: 1, [flag]: true }, held).amount, 0, flag + ' ends upright');
  }
  // not cancelled without the flags
  assert.equal(leanStep(createLean(), { want: 1 }, DT).cancelled, false);
});

test('camera, head and chest offsets follow the game convention', () => {
  const cam = leanCamera(1);
  close(cam.side, LEAN_MOVE.dist);
  close(cam.drop, LEAN_MOVE.drop);
  close(cam.roll, -LEAN_MOVE.roll);                  // player.applyCamera: roll -= lean * LEAN.roll
  const none = leanCamera(0);
  close(none.side, 0); close(none.drop, 0); close(none.roll, 0);
  // right of the view: yaw 0 looks down -z, so the right is +x; yaw pi/2 looks down -x, so the right is -z
  close(leanWorld(0.5, 0).x, 0.5);
  close(leanWorld(0.5, 0).z, 0);
  close(leanWorld(0.5, Math.PI / 2).x, 0);
  close(leanWorld(0.5, Math.PI / 2).z, -0.5);
  const head = leanHeadOffset(1, 0), chest = leanChestOffset(1, 0);
  close(head.x, LEAN_MOVE.dist * LEAN_MOVE.headShare);
  close(head.y, -LEAN_MOVE.drop);
  close(chest.x, LEAN_MOVE.dist * LEAN_MOVE.chestShare);
  assert.equal(chest.y, 0);
  // the reducer reports the same offsets
  const s = run(240, { want: 1, yaw: 0 });
  close(s.side, head.x, 1e-6);
  close(s.headY, head.y, 1e-6);
  close(s.roll, cam.roll, 1e-6);
});

test('leanStep does not mutate its state or input', () => {
  const state = Object.freeze({ ...createLean(), amount: 0.4, target: 1, side: 0.17, headX: 0.17 });
  const input = Object.freeze({ want: 1, yaw: 0.3, freeL: 1, freeR: 0.3, sprinting: false });
  const stateCopy = JSON.stringify(state), inputCopy = JSON.stringify(input);
  const out = leanStep(state, input, DT);
  assert.equal(JSON.stringify(state), stateCopy);
  assert.equal(JSON.stringify(input), inputCopy);
  assert.notEqual(out, state);
  assert.equal(out.target, 1);
});

test('a corrupted state or a huge frame is healed: never NaN, never out of range', () => {
  const bad = { ...createLean(), amount: NaN, side: NaN, headX: Infinity, speedMul: NaN };
  const s = leanStep(bad, { want: 1 }, DT);
  for (const k of NUMERIC) assert.ok(Number.isFinite(s[k]), k);
  assert.ok(Math.abs(s.amount) <= 1);
  const big = leanStep(null, { want: 1 }, 10);
  for (const k of NUMERIC) assert.ok(Number.isFinite(big[k]), k);
  assert.ok(Math.abs(big.amount) <= 1);
  // an out-of-range stored amount is pulled back inside the range too
  assert.ok(Math.abs(leanStep({ ...createLean(), amount: 7 }, { want: 0 }, DT).amount) <= 1);
});

test('non-finite and out-of-range input is rejected', () => {
  assert.throws(() => leanStep(createLean(), {}, NaN), TypeError);
  assert.throws(() => leanStep(createLean(), {}, Infinity), TypeError);
  assert.throws(() => leanStep(createLean(), {}, -1), RangeError);
  assert.throws(() => leanStep(createLean(), { want: NaN }, DT), TypeError);
  assert.throws(() => leanStep(createLean(), { want: 2 }, DT), RangeError);
  assert.throws(() => leanStep(createLean(), { yaw: NaN }, DT), TypeError);
  assert.throws(() => leanStep(createLean(), { freeR: NaN }, DT), TypeError);
  assert.throws(() => leanStep(createLean(), { freeL: -0.1 }, DT), RangeError);
  assert.throws(() => leanCamera(NaN), TypeError);
  assert.throws(() => leanWorld(NaN, 0), TypeError);
  assert.throws(() => leanWorld(0, Infinity), TypeError);
  assert.throws(() => leanHeadOffset(NaN, 0), TypeError);
  assert.throws(() => leanChestOffset(NaN, 0), TypeError);
});
