import test from 'node:test';
import assert from 'node:assert/strict';
import { spanOf, groupSpans, fitFrame, frameHolds, rangeTag, statLevel } from '../src/thumb_math.js';
import { WEAPONS, PRIMARIES } from '../src/config.js';

const ext = (minX, maxX, minY, maxY) => ({ minX, maxX, minY, maxY });

test('span fits the wider of width and height at the picture aspect', () => {
  assert.equal(spanOf(ext(-0.5, 0.5, -0.1, 0.1), 2.4), 1);          // long rifle: width wins
  assert.ok(Math.abs(spanOf(ext(-0.05, 0.05, -0.1, 0.1), 2.4) - 0.48) < 1e-9); // grenade: height wins
  assert.ok(spanOf(ext(0, 0, 0, 0), 2) > 0, 'degenerate extent never gives a zero span');
});

test('fitFrame centres the model, keeps the aspect and never clips it', () => {
  for (const e of [ext(-0.6, 0.4, -0.12, 0.2), ext(1, 1.2, -0.4, 0.3), ext(-0.01, 0.01, 0, 0.002)]) {
    const f = fitFrame(e, 2.4, 0.08);
    assert.ok(frameHolds(f, e));
    assert.ok(Math.abs(f.halfW / f.halfH - 2.4) < 1e-9);
    assert.ok(Math.abs(f.cx - (e.minX + e.maxX) / 2) < 1e-12 && Math.abs(f.cy - (e.minY + e.maxY) / 2) < 1e-12);
  }
  const tight = fitFrame(ext(-1, 1, -0.1, 0.1), 2.4, 0);
  assert.equal(tight.halfW, 1, 'zero padding touches the long side');
  assert.ok(fitFrame(ext(-1, 1, -0.1, 0.1), 2.4, 0.1).halfW > tight.halfW, 'padding adds margin');
});

test('groupSpans limits how much a small model is magnified relative to its group', () => {
  const items = [
    { id: 'rifle', group: 'a', ext: ext(-0.5, 0.5, -0.1, 0.1) },
    { id: 'smg', group: 'a', ext: ext(-0.2, 0.2, -0.05, 0.05) },
    { id: 'pistol', group: 'b', ext: ext(-0.1, 0.1, -0.05, 0.05) },
  ];
  const s = groupSpans(items, 2.4, 1.6);
  assert.equal(s.get('rifle'), 1, 'largest keeps its own fit');
  assert.equal(s.get('smg'), 1 / 1.6, 'small one is zoomed at most 1.6x');
  assert.equal(s.get('pistol'), spanOf(items[2].ext, 2.4), 'alone in its group: fills the picture');
  for (const it of items) assert.ok(frameHolds(fitFrame(it.ext, 2.4, 0.05, s.get(it.id)), it.ext));
});

test('range tag: close / mid / long from the range stat, melee is close', () => {
  assert.equal(rangeTag({ stats: { range: 0.25 } }).key, 'close');
  assert.equal(rangeTag({ stats: { range: 0.55 } }).key, 'mid');
  assert.equal(rangeTag({ stats: { range: 0.75 } }).key, 'mid');
  assert.equal(rangeTag({ stats: { range: 1 } }).key, 'long');
  assert.equal(rangeTag({ melee: true, stats: { range: 0.9 } }).key, 'close');
  assert.equal(rangeTag(null).key, 'close');
  const t = rangeTag(WEAPONS.sniper);
  assert.deepEqual([t.key, t.label, t.bars], ['long', 'LONG', 3]);
  assert.equal(rangeTag(WEAPONS.shotgun).key, 'close');
  assert.equal(rangeTag(WEAPONS.flamer).key, 'close');
  assert.equal(rangeTag(WEAPONS.ar).key, 'mid');
  for (const p of PRIMARIES) assert.ok(['close', 'mid', 'long'].includes(rangeTag(WEAPONS[p]).key), p);
});

test('stat levels are 1..5 pips', () => {
  assert.equal(statLevel(0), 1);
  assert.equal(statLevel(1), 5);
  assert.equal(statLevel(0.6), 3);
  assert.equal(statLevel(NaN), 1);
  assert.equal(statLevel(2), 5);
  assert.equal(statLevel(0.5, 10), 5);
});
