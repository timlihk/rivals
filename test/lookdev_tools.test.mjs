import test from 'node:test';
import assert from 'node:assert/strict';
import { meanAbsDiff, changedShare, sheetLayout, pickStages, safeName, pairFiles } from '../tools/lookdev-lib.mjs';
import { classifyMaterial, sortByClass, hexOf, CLASS_ORDER } from '../src/lookdev_classify.js';
import { benchStats, quantileOf, pushRing, mulberry32 } from '../src/lookdev_stats.js';

const px = (...rgba) => Uint8Array.from(rgba);

test('mean absolute difference over colour channels, alpha ignored', () => {
  assert.equal(meanAbsDiff(px(0, 0, 0, 255), px(0, 0, 0, 0)), 0);
  assert.equal(meanAbsDiff(px(255, 255, 255, 255), px(0, 0, 0, 255)), 255);
  assert.equal(meanAbsDiff(px(10, 20, 30, 255, 0, 0, 0, 255), px(13, 20, 30, 255, 0, 0, 6, 255)), (3 + 6) / 6);
  assert.throws(() => meanAbsDiff(px(1, 2, 3, 4), px(1, 2, 3, 4, 5, 6, 7, 8)));
  assert.equal(changedShare(px(0, 0, 0, 0, 0, 0, 0, 0), px(0, 0, 40, 0, 0, 0, 3, 0)), 0.5);
});

test('contact sheet layout', () => {
  const l = sheetLayout(5, 3, 1600, 900, 400, 20, 10);
  assert.equal(l.tiles.length, 5);
  assert.equal(l.tiles[0].h, 225);
  assert.deepEqual([l.tiles[3].x, l.tiles[3].y], [10, 10 + 225 + 20 + 10]);
  assert.equal(l.width, 10 + 3 * 410);
  assert.equal(l.height, 10 + 2 * (225 + 20 + 10));
});

test('stage picking and pairing', () => {
  const all = ['mats', 'props', 'fx'];
  assert.deepEqual(pickStages('fx,mats,bogus', all), { stages: ['mats', 'fx'], unknown: ['bogus'] });
  assert.deepEqual(pickStages('all', all).stages, all);
  assert.equal(safeName('class:metal p/1'), 'class_metal_p_1');
  assert.deepEqual(pairFiles(['a.jpg', 'b.jpg'], ['b.jpg', 'c.jpg']), { both: ['b.jpg'], onlyA: ['a.jpg'], onlyB: ['c.jpg'] });
});

test('material classes', () => {
  assert.equal(classifyMaterial({ name: 'M.wall' }), 'concrete');
  assert.equal(classifyMaterial({ name: 'M.planks' }), 'wood');
  assert.equal(classifyMaterial({ name: 'world', tag: 'paint-rust' }), 'metal');
  assert.equal(classifyMaterial({ name: 'M.windowGlass' }), 'glass');
  assert.equal(classifyMaterial({ name: 'x', metalness: 0.9 }), 'metal');
  assert.equal(classifyMaterial({ name: 'x', alphaTest: 0.5 }), 'foliage');
  assert.equal(classifyMaterial({ name: 'x' }), 'other');
  const s = sortByClass([{ cls: 'other', name: 'a' }, { cls: 'metal', name: 'b' }, { cls: 'metal', name: 'a' }]);
  assert.deepEqual(s.map((m) => m.cls + m.name), ['metala', 'metalb', 'othera']);
  assert.equal(CLASS_ORDER[0], 'metal');
  assert.equal(hexOf([1, 0, 0.5]), '#ff0080');
});

test('bench statistics and seeded random', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  const s = benchStats(xs);
  assert.equal(s.n, 100); assert.equal(s.avg, 50.5); assert.equal(s.median, 50.5); assert.equal(s.p99, 99.01); assert.equal(s.worst, 100);
  assert.equal(quantileOf([], 0.5), null);
  assert.deepEqual(pushRing([1, 2, 3], 4, 3), [2, 3, 4]);
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  const r = mulberry32(1)();
  assert.ok(r >= 0 && r < 1);
});
