import test from 'node:test';
import assert from 'node:assert/strict';
import { frameStats, lowMean, countOver, phaseTimes } from '../src/perf_stats.js';

test('frameStats: empty input gives zeros and nulls', () => {
  const s = frameStats([]);
  assert.equal(s.n, 0);
  assert.equal(s.avg, null);
  assert.equal(s.low1, null);
  assert.equal(s.over25, 0);
  assert.equal(s.worst, null);
});

test('frameStats: average, worst, counts over 25 and 50 ms', () => {
  const s = frameStats([10, 20, 30, 60]);
  assert.equal(s.n, 4);
  assert.equal(s.avg, 30);
  assert.equal(s.worst, 60);
  assert.equal(s.over25, 2);
  assert.equal(s.over50, 1);
});

test('frameStats ignores non-finite and negative intervals', () => {
  const s = frameStats([16, NaN, -3, Infinity, 18]);
  assert.equal(s.n, 2);
  assert.equal(s.avg, 17);
});

test('lowMean: the mean of the slowest 1 % (at least one frame)', () => {
  const xs = Array.from({ length: 200 }, (_, i) => (i < 198 ? 16 : 40 + i));
  // slowest 1 % of 200 = 2 frames: 238 and 239
  assert.equal(lowMean(xs, 0.01), (238 + 239) / 2);
  assert.equal(lowMean([5, 9, 7], 0.01), 9);
  assert.equal(lowMean([], 0.01), null);
});

test('frameStats.low1 equals lowMean at 1 %', () => {
  const xs = Array.from({ length: 1000 }, (_, i) => 10 + (i % 97));
  assert.equal(frameStats(xs).low1, lowMean(xs, 0.01));
});

test('countOver is strict', () => {
  assert.equal(countOver([25, 25.01, 50, 51], 25), 3);
  assert.equal(countOver([25, 25.01, 50, 51], 50), 1);
});

test('frameStats does not modify its input', () => {
  const xs = [30, 10, 20];
  frameStats(xs);
  assert.deepEqual(xs, [30, 10, 20]);
});

test('phaseTimes: durations between ordered marks, missing marks skipped', () => {
  const p = phaseTimes({ nav: 0, html: 120, script: 300, menu: 900, deploy: 5000, arena: 6200, live: 9300 },
    [['html', 'nav', 'html'], ['menu', 'nav', 'menu'], ['deployToArena', 'deploy', 'arena'], ['deployToLive', 'deploy', 'live'], ['gone', 'deploy', 'nothing']]);
  assert.deepEqual(p, [['html', 120], ['menu', 900], ['deployToArena', 1200], ['deployToLive', 4300]]);
});
