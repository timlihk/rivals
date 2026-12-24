// QA round 2: a wall hole is only accepted when both faces of the wall were found and cut. Before, the sum of the
// two was compared with the opening, and one face cut along the wider ragged outline could pass for both: the
// other face stayed drawn whole over an opening one could walk and shoot through (Nam Wai roof parapet 989).
import test from 'node:test';
import assert from 'node:assert/strict';
import { facingArea, facingSides } from '../src/struct_cut.js';
import { Physics } from '../src/physics.js';
import { findWalls, planHole, holeClear } from '../src/struct_plan.js';

// a 1.5 x 2 m quad facing x at depth x (records: [x, y, z, ...])
const quad = (x) => [[x, 0, 0], [x, 2, 0], [x, 2, 1.5], [x, 0, 1.5]];

test('facingSides splits the removed faces by the side of the wall they are on', () => {
  const [lo, hi] = facingSides([quad(-0.15), quad(0.15)], 0, 0);
  assert.ok(Math.abs(lo - 3) < 1e-9 && Math.abs(hi - 3) < 1e-9);
});

test('one face alone, however wide, leaves the other side at nothing', () => {
  const wide = [[0.15, 0, -0.3], [0.15, 2.3, -0.3], [0.15, 2.3, 1.8], [0.15, 0, 1.8]];
  assert.ok(facingArea([wide], 0) > 0.55 * 2 * 3, 'the old sum test would have passed');
  const [lo, hi] = facingSides([wide], 0, 0);
  assert.equal(lo, 0);
  assert.ok(hi > 3);
});

test('a single sheet drawn on the middle plane counts for both sides', () => {
  const [lo, hi] = facingSides([quad(0.005)], 0, 0);
  assert.ok(lo === hi && Math.abs(lo - 3) < 1e-9);
});

test('faces along the other axis are not counted', () => {
  const top = [[-0.15, 2, 0], [0.15, 2, 0], [0.15, 2, 1.5], [-0.15, 2, 1.5]];
  assert.deepEqual(facingSides([top], 0, 0), [0, 0]);
});

// ---- nothing else stands in the opening (src/struct_plan.js holeClear)

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -30, maxX: 30, minZ: -30, maxZ: 30 };

test('holeClear: a stair flank behind part of the opening shuts that place, the next place along is clear', () => {
  // ground, a 10 m wall thin in x, the solid flank of a staircase against its far side from z 0.2 to 0.48
  const s = [box(-40, -1, -40, 40, 0, 40), box(-0.15, 0, -5, 0.15, 3, 5, { impactFinish: 'plaster' }), box(0.15, 0, -1, 1.45, 3, 0.48)];
  const ph = new Physics(s), w = findWalls(s, ph, null, BOUNDS).find((q) => q.id === 1);
  const at = (z) => planHole(w, { x: -0.4, y: 1, z }, true, 0);
  assert.equal(holeClear(w, at(1.0), 0.9, ph), false, 'the flank stands in the low end of this opening');
  assert.equal(holeClear(w, at(1.7), 0.9, ph), true);
  assert.equal(holeClear(w, at(-3.5), 0.9, ph), true);
});

test('holeClear: a post standing in the wall line in the middle of the opening shuts it', () => {
  const s = [box(-40, -1, -40, 40, 0, 40), box(-0.15, 0, -5, 0.15, 1.85, 5, { impactFinish: 'plaster' }), box(-0.48, 0, -0.17, 0.14, 3.2, 0.17, { surface: 'metal' })];
  const ph = new Physics(s), w = findWalls(s, ph, null, BOUNDS).find((q) => q.id === 1);
  assert.equal(holeClear(w, planHole(w, { x: 0.4, y: 1, z: 0 }, true, 0), 0.9, ph), false);
  assert.equal(holeClear(w, planHole(w, { x: 0.4, y: 1, z: 3 }, true, 0), 0.9, ph), true);
});
