// The marks' coverage masks after an opening: only marks that reach the removed volume are cut again, a few a
// frame, from the coverage they already have (src/damage_view.js recut).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DamageView } from '../src/damage_view.js';
import { MASK_N, MASK_TILES, MASK_SIZE } from '../src/damage_shader.js';

const mark = (x, i) => ({ x, y: 1, z: 0, f: 4, r: 0.3, c: 2, k: 0, seed: i, s: i, u0: -0.5, u1: 0.5, v0: -0.5, v1: 0.5 });
const storeOf = (list) => ({ list, version: 1, takeEvicted: () => [] });
const tileSum = (v, i) => { const x0 = (i % MASK_TILES) * MASK_N, y0 = Math.floor(i / MASK_TILES) * MASK_N; let s = 0; for (let r = 0; r < MASK_N; r++) for (let c = 0; c < MASK_N; c++) s += v.maskData[(y0 + r) * MASK_SIZE + x0 + c]; return s; };
const FULL = 255 * MASK_N * MASK_N;

test('only marks that reach the removed volume are cut again, and not in the frame of the break', () => {
  const v = new DamageView({ qualityLevel: 'high' });
  v.onMap(null);
  const store = storeOf([0, 1, 2, 3, 4, 5].map((i) => mark(i * 10, i)));
  v.update(0, store, Infinity);
  for (let i = 0; i < 6; i++) assert.equal(tileSum(v, i), FULL);
  const before = v.stats.recuts;
  v.recut((x) => x > 9.7 && x < 10.2, { minX: 9.7, maxX: 10.2, minY: 0, maxY: 3, minZ: -1, maxZ: 1 });
  assert.equal(v.due.length, 1, 'one mark reaches the opening');
  assert.equal(tileSum(v, 1), FULL, 'nothing is cut at once');
  v.update(0, store, 0);
  assert.equal(v.stats.recuts - before, 1);
  assert.ok(tileSum(v, 1) < FULL && tileSum(v, 1) > 0, 'the mark is cut where the wall went');
  assert.equal(tileSum(v, 0), FULL); assert.equal(tileSum(v, 2), FULL);
});

test('a change without a box takes every mark, one share a frame, and ends the same as doing it at once', () => {
  const list = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => mark(i * 2, i)), gone = (x) => Math.floor(x) % 2 === 0;
  const a = new DamageView({ qualityLevel: 'high' }), b = new DamageView({ qualityLevel: 'high' });
  for (const v of [a, b]) { v.onMap(null); v.update(0, storeOf(list), Infinity); v.recut(gone); }
  a.flush();
  let frames = 0;
  while (b.due.length && frames < 50) { b.update(0, null, 0); frames++; }
  assert.equal(frames, 8, 'a zero budget still does one mark a frame');
  assert.deepEqual([...a.maskData], [...b.maskData]);
  assert.ok(tileSum(a, 0) < FULL);
});

test('a new mark past the frame budget is drawn nowhere until its turn, then whole', () => {
  const v = new DamageView({ qualityLevel: 'high' });
  v.onMap(null);
  const store = storeOf([mark(0, 0)]);
  v.update(0, store, Infinity);
  v.spent = 5; v.budget = 2; // (the frame's share is used up)
  store.list = [mark(0, 0), mark(4, 1)]; store.version++;
  v._rebuild(store);
  assert.equal(tileSum(v, 1), 0);
  v.update(0, store, 2);
  assert.equal(tileSum(v, 1), FULL);
});
