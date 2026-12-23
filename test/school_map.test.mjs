// Hillside School as played (src/map_school.js): built in plain Node like the other map tests. Pins the
// design promises the generic map tests do not cover: sight lines stay short, the spawns and the duel
// starts cannot see the other side, every level of play is in the one walkable area, the four play levels
// are all used, the backdrop meets the play edge at terrace height and the build stays fast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { samplePoints, longestSightlines } from '../tools/school-map-sightlines.mjs';
import { backdropHeight } from '../src/school_backdrop.js';
import { SC_Y, SC_PLAY } from '../src/school_config.js';

const EYE = 1.64, MAX_SIGHT = 60, BUILD_MS = 1000;
const { build } = await loadMaps();
const t0 = performance.now();
const W = build('school');
const buildMs = performance.now() - t0 - W.navMs;
const { map, nav, physics } = W;

test('school: map definition is a large 4v4 map with a duel zone', () => {
  assert.equal(map.large, true);
  assert.equal(map.duelZone.spawnsA.length, map.duelZone.spawnsB.length);
  assert.ok(map.spawnsA.length >= 8 && map.spawnsB.length === map.spawnsA.length);
  const { minX, maxX, minZ, maxZ } = map.bounds;
  assert.ok(maxX - minX >= 110 && maxX - minX <= 130 && maxZ - minZ >= 80 && maxZ - minZ <= 100, 'about 120 x 90 m');
  assert.equal(map.name, 'HILLSIDE SCHOOL', 'an invented, generic name');
});

test('school: no open sight line across the map is longer than the cap', () => {
  const lines = longestSightlines(physics, samplePoints(nav, 3), MAX_SIGHT, 3);
  assert.deepEqual(lines.map((l) => `${l.d.toFixed(1)} m ${l.a} -> ${l.c}`), []);
});

test('school: spawns and duel starts are hidden from the other side', () => {
  const pairs = (A, B) => A.flatMap((a) => B.filter((b) => physics.los(a[0], a[1] + EYE, a[2], b[0], b[1] + EYE, b[2])).map((b) => `${a} sees ${b}`));
  assert.deepEqual(pairs(map.spawnsA, map.spawnsB), []);
  assert.deepEqual(pairs(map.duelZone.spawnsA, map.duelZone.spawnsB), []);
});

test('school: every spawn and duel start stands in the main walkable area', () => {
  for (const s of [...map.spawnsA, ...map.spawnsB, ...map.duelZone.spawnsA, ...map.duelZone.spawnsB]) {
    const n = nav.nodeAt(s[0], s[1], s[2], 2);
    assert.ok(n && Math.abs(n.h - s[1]) < 0.15 && nav.main[n.id], `spawn ${s}`);
  }
});

test('school: all four play levels and the atrium gallery are walkable in the main area', () => {
  const levels = new Map(Object.values(SC_Y).map((y) => [y, 0]));
  for (let i = 0; i < nav.count; i++) {
    if (!nav.main[i]) continue;
    const h = nav.nodeH[i];
    for (const y of levels.keys()) if (Math.abs(h - y) < 0.3) levels.set(y, levels.get(y) + 1);
  }
  for (const [y, n] of levels) assert.ok(n > 1500, `level y=${y}: ${n} main nodes`);
  const g = nav.nodeAt(8, SC_Y.top, -23, 2);
  assert.ok(g && nav.main[g.id], 'atrium gallery');
});

test('school: the backdrop meets the play edge at the height of the terrace beside it', () => {
  for (const [z, y] of [[-40, SC_Y.top], [-15, SC_Y.mid], [5, SC_Y.court], [30, SC_Y.low]]) {
    for (const x of [SC_PLAY.minX, SC_PLAY.maxX]) assert.ok(Math.abs(backdropHeight(x, z) - y) < 1e-6, `edge at ${x}, ${z}`);
  }
  assert.ok(backdropHeight(0, SC_PLAY.minZ - 300) > SC_Y.top + 60, 'hill to the north');
  assert.ok(backdropHeight(0, SC_PLAY.maxZ + 200) < -20, 'falls to the sea in the south');
});

test('school: the map builds fast', () => {
  assert.ok(buildMs < BUILD_MS, `build ${buildMs.toFixed(0)} ms`);
});
