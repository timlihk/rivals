// Bot target choice in team mode (src/bot_target.js): scoring tracks and a sticky focus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreTrack, pickFocus, isLost } from '../src/bot_target.js';

const T = (id, o = {}) => ({ id, visible: false, dist: 0, angle: 0, hp: 100, hurtT: -1e9, conf: 0, ...o });

test('scoreTrack: sight, recent hurt, distance, angle, weakness, memory', () => {
  assert.equal(scoreTrack(T(1, { visible: true }), 10), 100);
  assert.equal(scoreTrack(T(1, { visible: true, dist: 20, angle: 30 }), 10), 100 - 10 - 5);
  assert.equal(scoreTrack(T(1, { visible: true, hp: 40 }), 10), 100 + 15 * 0.6);
  assert.equal(scoreTrack(T(1, { hp: 40 }), 10), 0, 'weakness only counts when visible');
  assert.equal(scoreTrack(T(1, { hurtT: 8 }), 10), 40);
  assert.equal(scoreTrack(T(1, { hurtT: 6.9 }), 10), 0, 'hurt more than 3 s ago');
  assert.equal(scoreTrack(T(1, { conf: 0.5 }), 10), 10);
  assert.equal(scoreTrack(T(1, { visible: true, hp: NaN, dist: NaN }), 10), 100, 'bad numbers ignored');
});

test('priorities: a visible enemy beats a remembered one; the one hurting me beats a nearer one', () => {
  const tracks = [T(1, { conf: 1, dist: 5 }), T(2, { visible: true, dist: 30 })];
  assert.deepEqual(pickFocus(tracks, 0, 5, { since: 0 }), { id: 2, since: 5 });
  const t2 = [T(1, { visible: true, dist: 10 }), T(2, { visible: true, dist: 30, hurtT: 4.5 })];
  assert.equal(pickFocus(t2, 0, 5, { since: 0 }).id, 2);
});

test('hysteresis: a new target must be better by 20', () => {
  const tracks = [T(1, { visible: true, dist: 20 }), T(2, { visible: true, dist: 0 })];
  // 2 scores 100, 1 scores 90: not enough to switch
  assert.deepEqual(pickFocus(tracks, 1, 10, { since: 0 }), { id: 1, since: 0 });
  const far = [T(1, { visible: true, dist: 50 }), T(2, { visible: true, dist: 0 })];
  assert.deepEqual(pickFocus(far, 1, 10, { since: 0 }), { id: 2, since: 10 });
});

test('dwell: no switch within 0.8 s of the last one, unless the current target is lost', () => {
  const far = [T(1, { visible: true, dist: 50 }), T(2, { visible: true, dist: 0 })];
  assert.deepEqual(pickFocus(far, 1, 10.5, { since: 10 }), { id: 1, since: 10 });
  assert.deepEqual(pickFocus(far, 1, 10.8, { since: 10 }), { id: 2, since: 10.8 });
  const gone = [T(2, { visible: true })];
  assert.deepEqual(pickFocus(gone, 1, 10.1, { since: 10 }), { id: 2, since: 10.1 });
});

test('lost target: missing, or forgotten and out of sight', () => {
  assert.equal(isLost(undefined), true);
  assert.equal(isLost(T(1)), true);
  assert.equal(isLost(T(1, { conf: 0.1 })), false);
  assert.equal(isLost(T(1, { visible: true })), false);
  const tracks = [T(1), T(2, { conf: 0.3 })];
  assert.deepEqual(pickFocus(tracks, 1, 3, { since: 2.9 }), { id: 2, since: 3 });
});

test('empty or all forgotten: focus 0', () => {
  assert.deepEqual(pickFocus([], 4, 3, { since: 1 }), { id: 0, since: 3 });
  assert.deepEqual(pickFocus([T(1)], 0, 3, { since: 1 }), { id: 0, since: 1 }, 'already none: unchanged');
  assert.deepEqual(pickFocus([], 0, 3), { id: 0, since: 0 }, 'state optional');
});

test('ties go to the lower id; inputs untouched', () => {
  const tracks = Object.freeze([Object.freeze(T(7, { visible: true })), Object.freeze(T(3, { visible: true }))]);
  const st = Object.freeze({ since: 0 });
  assert.equal(pickFocus(tracks, 0, 1, st).id, 3);
});
