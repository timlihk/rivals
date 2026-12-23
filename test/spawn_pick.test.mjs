// Team spawn choice (src/spawn_pick.js): far from enemies, out of their sight, not on a teammate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSpawn, spawnSafety, spawnScore } from '../src/spawn_pick.js';
import { makeRng } from '../src/textures.js';
import { TEAM } from '../src/config_team.js';

const P = (x, z) => [x, 0, z];
const E = (x, z) => ({ x, y: 0, z });
const noLos = () => false;
const zero = () => 0;

test('spawnSafety: distance to the nearest enemy and whether any sees the point', () => {
  assert.deepEqual(spawnSafety(P(0, 0), [], noLos), { near: Infinity, seen: false });
  const s = spawnSafety(P(0, 0), [E(3, 4), E(30, 0)], (p, e) => e.x === 30);
  assert.equal(s.near, 5);
  assert.equal(s.seen, true);
});

test('the point farthest from the enemies wins (capped at spawnFar)', () => {
  const pts = [P(-10, 0), P(-30, 0), P(10, 0)];
  assert.equal(pickSpawn(pts, [E(20, 0)], [], noLos, zero), 1);
  const s = spawnScore(P(-100, 0), [E(20, 0)], [], noLos);
  assert.equal(s, TEAM.spawnFar);
});

test('a point an enemy can see loses to a nearer hidden one', () => {
  const pts = [P(-40, 0), P(-25, 0)];
  const los = (p) => p[0] === -40;
  assert.equal(pickSpawn(pts, [E(10, 0)], [], los, zero), 1);
});

test('never within 10 m of a living enemy when another point exists', () => {
  const pts = [P(0, 0), P(5, 0)];
  // point 0 is 9 m from the enemy but hidden; point 1 is 14 m away but seen: the 10 m rule wins
  const los = (p) => p[0] === 5;
  assert.equal(pickSpawn(pts, [E(-9, 0)], [], los, zero), 1);
  for (let i = 0; i < 50; i++) {
    const r = makeRng(i);
    assert.equal(pickSpawn(pts, [E(-9, 0)], [], noLos, r), 1);
  }
});

test('every point within 10 m: the farthest one', () => {
  const pts = [P(0, 0), P(3, 0), P(-6, 0)];
  assert.equal(pickSpawn(pts, [E(1, 0), E(-1, 9)], [], noLos, zero), 2);
});

test('teammates: stacking on one is avoided, standing near the team is a small plus', () => {
  const pts = [P(-30, 0), P(-30, 10), P(-30, 40)];
  const foes = [E(30, 0)];
  assert.equal(pickSpawn(pts, foes, [E(-30, 1)], noLos, zero), 1, 'not on the mate at point 0, but within 15 m of them');
  const lone = pickSpawn([P(-30, 0), P(-30, 30)], [E(100, 0)], [E(-30, 8)], noLos, zero);
  assert.equal(lone, 0);
});

test('flex points: only with no enemy within 25 m and none seeing them', () => {
  const pts = [P(-30, 0), P(-15, 0)];
  const flex = new Set([1]);
  // the flex point is better on distance alone but an enemy 24 m away rules it out
  assert.equal(pickSpawn(pts, [E(9, 0)], [], noLos, zero, { flex }), 0);
  assert.equal(pickSpawn(pts, [E(-60, 0)], [], noLos, zero, { flex: [1] }), 1, 'clear: allowed');
  assert.equal(pickSpawn(pts, [E(-60, 0)], [], (p) => p[0] === -15, zero, { flex: [1] }), 0, 'seen: not allowed');
  assert.equal(pickSpawn([P(-15, 0)], [E(0, 0)], [], noLos, zero, { flex: [0] }), 0, 'only flex points: still answers');
});

test('no enemies: picks spread over all the points; same seed, same picks', () => {
  const pts = [P(-28, -10), P(-28, 0), P(-28, 10), P(-28, 20)];
  const hits = [0, 0, 0, 0];
  const r = makeRng(42);
  for (let i = 0; i < 400; i++) hits[pickSpawn(pts, [], [], noLos, r)]++;
  assert.ok(hits.every((h) => h > 50), `spread ${hits}`);
  const run = (seed) => { const q = makeRng(seed); return Array.from({ length: 20 }, () => pickSpawn(pts, [E(10, 0)], [], noLos, q)); };
  assert.deepEqual(run(7), run(7));
});

test('empty point list gives -1; inputs untouched', () => {
  assert.equal(pickSpawn([], [E(0, 0)], [], noLos), -1);
  const pts = Object.freeze([Object.freeze(P(1, 1))]);
  assert.equal(pickSpawn(pts, Object.freeze([Object.freeze(E(30, 0))]), Object.freeze([]), noLos), 0);
});
