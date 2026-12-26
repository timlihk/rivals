// Holes and scars: a blown opening is scorched on both faces, a shot-through hole is ragged and its collision
// stays the plain opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARK_KIND } from '../src/config_damage.js';
import { STRUCT } from '../src/config_struct.js';
import { holeScars } from '../src/struct_scars.js';
import { holeRects, isLoop } from '../src/struct_plan.js';
import { holeShape } from '../src/struct_math.js';

const wall = { ax: 2, lo: 0, L: 8, H: 3, t: 0.2, cls: 'concrete', c: { minX: 0, maxX: 8, minY: 0, maxY: 3, minZ: -0.1, maxZ: 0.1 } };

test('a blown opening carries soot on both faces; a narrow one does not', () => {
  const big = holeScars(wall, { rect: [300, 480, 40, 240], seed: 5 }, null), small = holeScars(wall, { rect: [300, 410, 60, 190], seed: 5 }, null);
  const soot = big.filter((m) => m.k === MARK_KIND.soot);
  assert.equal(soot.length, 2);
  assert.notEqual(soot[0].f, soot[1].f);
  for (const m of soot) assert.ok(m.y > 1.4, 'the scorch sits above the middle of the opening');
  assert.equal(small.filter((m) => m.k === MARK_KIND.soot).length, 0);
  assert.ok(180 / 100 >= STRUCT.scar.sootMin && 110 / 100 < STRUCT.scar.sootMin);
});

test('a loophole is ragged, the same for the same seed, and collides as its plain opening', () => {
  const rect = [200, 244, 120, 160];
  assert.ok(isLoop(rect));
  const shape = (seed) => holeShape(rect.map((v) => v / 100), wall.L, wall.H, seed, STRUCT.loopJag, false, { core: 0.22, step: [0.04, 0.15], spike: 1, gap: 0.32 });
  const a = shape(11), b = shape(11), c = shape(12);
  assert.deepEqual(a.ring, b.ring);
  assert.notDeepEqual(a.ring, c.ring);
  assert.ok(a.ring.length >= 14, `outline of ${a.ring.length} points`);
  assert.deepEqual(holeRects(rect, a.ring), [rect]);
});
