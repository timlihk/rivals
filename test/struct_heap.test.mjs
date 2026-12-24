// The drawn rubble heap (src/struct_heap.js) against what collides (src/struct_plan.js blockLayout): feet stand
// on what is drawn, a large heap is a mound, and with the walls down it runs out past the footprint to nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heapHeights } from '../src/struct_heap.js';
import { blockLayout } from '../src/struct_plan.js';
import { makeRnd } from '../src/struct_math.js';
import { STRUCT as S } from '../src/config_struct.js';
import { clampTint, meanTint } from '../src/struct_tint_math.js';

const block = (w, d, h = 3) => ({ id: 7, cls: 'concrete', H: h, margin: 1, c: { minX: 10, maxX: 10 + w, minY: 2, maxY: 2 + h, minZ: -4, maxZ: -4 + d, surface: 'concrete' } });
const at = (g, x, z) => g.h[Math.round((z - g.z0) / g.dz) * (g.nx + 1) + Math.round((x - g.x0) / g.dx)];

test('a large block leaves a mound: a core one step higher that one can walk up, drawn where it collides', () => {
  const b = block(4.4, 8.9), lay = blockLayout(b, 2), M = S.block.mound, c = b.c;
  assert.ok(lay.core, 'a core');
  const top = lay.boxes.filter((q) => Math.abs(q.maxY - (c.minY + lay.fill + M.rise)) < 1e-9);
  assert.equal(top.length, 1);
  assert.ok(M.rise <= 0.42 && lay.fill <= 0.42, 'each step is one the legs take');
  assert.ok(top[0].maxX - top[0].minX >= 0.9 && top[0].minX - lay.inner.minX >= M.insetMin - 1e-9, 'room to stand on the rim and on the core');
  const g = heapHeights(c, lay, 1, S.rubbleCell, S.rubbleNoise, makeRnd(5));
  const cx = (lay.core.minX + lay.core.maxX) / 2, cz = (lay.core.minZ + lay.core.maxZ) / 2;
  assert.ok(Math.abs(at(g, cx, cz) - (lay.fill + M.rise)) < 0.25, `the middle is drawn about where it collides (${at(g, cx, cz).toFixed(2)} m)`);
  const rim = at(g, lay.inner.minX + 0.35, cz);
  assert.ok(Math.abs(rim - lay.fill) < 0.2, `the rim too (${rim.toFixed(2)} m)`);
  assert.ok(at(g, cx, cz) > rim + 0.15, 'a mound, not a pancake');
  // past the footprint it is gone
  for (let i = 0; i <= g.nx; i++) assert.ok(g.h[i] < 0.03 && g.h[g.nz * (g.nx + 1) + i] < 0.03, 'nothing at the outer edge');
  assert.ok(g.x0 < c.minX - 0.5 && g.h.every((v) => v >= 0 && v < 1.2));
  assert.deepEqual(heapHeights(c, lay, 1, S.rubbleCell, S.rubbleNoise, makeRnd(5)).h, g.h, 'the same on every client');
});

test('a small block and a first stage keep the plain heap', () => {
  assert.equal(blockLayout(block(1.6, 2.4), 2).core, null);
  const b = block(4.4, 8.9), lay = blockLayout(b, 1);
  assert.equal(lay.core, null);
  const g = heapHeights(b.c, lay, 0, S.rubbleCell, S.rubbleNoise, makeRnd(2));
  assert.ok(Math.abs(g.x0 - b.c.minX) < 1e-9 && g.h.every((v) => Math.abs(v - lay.fill) < 0.3), 'filled between its standing walls');
});

test('a wall\'s colour: the mean by area, kept off white and black', () => {
  assert.deepEqual(meanTint([]), null);
  assert.deepEqual(meanTint([[null, 4]]), null);
  const m = meanTint([[[0.2, 0.1, 0.1], 3], [[0.4, 0.1, 0.1], 1], [null, 9]]);
  assert.ok(Math.abs(m[0] - 0.25) < 1e-9 && Math.abs(m[1] - 0.1) < 1e-9);
  const w = clampTint([1, 1, 1]), k = clampTint([0, 0, 0]);
  assert.ok(w[0] < 0.65 && w[0] > 0.5 && k[0] > 0.02, 'white paint stays below chalk, black above nothing');
  const red = clampTint([0.9, 0.05, 0.05]);
  assert.ok(red[0] > 5 * red[1], 'a hue is kept');
});
