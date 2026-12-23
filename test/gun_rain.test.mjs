// Rain beads on the gun: sizes that can read as water at the view model's distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUN_RAIN } from '../src/weapon_shader.js';

test('bead cells are millimetres to centimetres, large layer coarser than the small one', () => {
  const mmA = 1000 / GUN_RAIN.beadA, mmB = 1000 / GUN_RAIN.beadB;
  assert.ok(mmA > mmB);
  // radius range in the shader: 0.11-0.23 of a cell
  assert.ok(mmA * 0.23 <= 4.5 && mmA * 0.11 >= 1.5, 'large beads 1.5 to 4.5 mm radius');
  assert.ok(mmB * 0.21 <= 2 && mmB * 0.11 >= 0.7, 'small beads 0.7 to 2 mm radius');
});

test('a bead is a low cap and not a mirror point', () => {
  assert.ok(Math.abs(GUN_RAIN.rise * 0.00052 - 0.4) < 1e-9);
  assert.ok(GUN_RAIN.beadRough >= 0.08 && GUN_RAIN.beadRough <= 0.2);
  assert.ok(GUN_RAIN.beadDark > 0 && GUN_RAIN.beadDark < 0.5);
});
