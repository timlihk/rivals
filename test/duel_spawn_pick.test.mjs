// A duel round starts from spawn points that cannot see each other when the map has such a pair
// (src/duel_spawn_pick.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickDuelSpawns, spawnsInView } from '../src/duel_spawn_pick.js';

// a wall along x = 0 between z = -5 and z = 5, 3 m high: sight lines crossing it there are blocked
const physics = { los(ax, ay, az, bx, by, bz) {
  if ((ax < 0) === (bx < 0)) return true;
  const t = ax / (ax - bx), z = az + (bz - az) * t, y = ay + (by - ay) * t;
  return !(z > -5 && z < 5 && y < 3);
} };
const A = [[-20, 0, 0], [-20, 0, 30]], B = [[20, 0, 0], [20, 0, 30]];

test('two points with the wall between them do not see each other; two beside it do', () => {
  assert.equal(spawnsInView(physics, A[0], B[0]), false);
  assert.equal(spawnsInView(physics, A[1], B[1]), true);
  assert.equal(spawnsInView(null, A[1], B[1]), false, 'no physics: nothing is known to be in view');
});

test('only hidden pairs are drawn while one exists, and every hidden pair can come up', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const [ia, ib] = pickDuelSpawns(physics, A, B, () => i / 200);
    assert.equal(spawnsInView(physics, A[ia], B[ib]), false);
    seen.add(ia + ':' + ib);
  }
  assert.deepEqual([...seen].sort(), ['0:0']); // 0:1, 1:0 pass the end of the wall, 1:1 runs beside it
});

test('a map whose every pair is in view keeps a draw over all of them', () => {
  const open = { los: () => true }, seen = new Set();
  for (let i = 0; i < 100; i++) seen.add(pickDuelSpawns(open, A, B, () => i / 100).join(':'));
  assert.equal(seen.size, 4);
  assert.deepEqual(pickDuelSpawns(open, A, B, () => 0.999999), [1, 1]);
});
