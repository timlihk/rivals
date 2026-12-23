// The world-scale and frame-limit lines of the ?perf=1 readout (src/perf_world.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { worldScaleStats, limitVerdict, worldScaleLines } from '../src/perf_world.js';

test('worldScaleStats: time per level, highest first, and the changes', () => {
  const frames = [16.7, 16.7, 16.7, 16.7, 33.3, 16.7];
  const scales = [1, 1, 0.92, 0.92, 0.92, 1];
  const w = worldScaleStats(frames, scales);
  assert.equal(w.changes, 2);
  assert.deepEqual(w.levels.map((l) => l.scale), [1, 0.92]);
  assert.equal(w.levels[0].secs, 0.1);
  assert.equal(w.levels[1].share, 57);
  assert.deepEqual(scales, [1, 1, 0.92, 0.92, 0.92, 1], 'input untouched');
});

test('worldScaleStats: float noise in the scale is one level; bad frames are skipped', () => {
  const w = worldScaleStats([10, NaN, 10, -1], [0.85, 0.85, 0.8500001, 0.7]);
  assert.equal(w.levels.length, 1);
  assert.equal(w.changes, 0);
});

test('limitVerdict: at the cap, GPU-limited, CPU-limited, unknown', () => {
  const cap = 1000 / 60;
  assert.equal(limitVerdict([[8, 16.7]], [16.7, 16.7, 16.8], cap).kind, 'cap');
  assert.match(limitVerdict([[8, 16.7]], [16.7, 16.7], cap).text, /room to spare/);
  assert.match(limitVerdict([[15.5, 16.7]], [16.7, 16.7], cap).text, /close to its limit/);
  const g = limitVerdict([[30, 33], [31, 33]], [33.3, 33.3, 16.7], cap);
  assert.equal(g.kind, 'gpu');
  assert.match(g.text, /GPU-limited; the GPU needs 30 ms/);
  assert.equal(limitVerdict([[9, 33]], [33.3, 33.3], cap).kind, 'cpu');
  assert.equal(limitVerdict([], [16.7], cap).kind, 'none');
});

test('worldScaleLines: off, and the per-level line', () => {
  assert.deepEqual(worldScaleLines(null, 'off (Picture > Resolution)'), ['world scale: off (Picture > Resolution)']);
  const L = worldScaleLines({ levels: [{ scale: 1, secs: 50, share: 83 }, { scale: 0.92, secs: 10, share: 17 }], changes: 2, secs: 60 }, 'dynamic');
  assert.equal(L[0], 'world scale: dynamic  changes 2 (2 per minute)');
  assert.equal(L[1], '  1: 50 s (83%)  0.92: 10 s (17%)');
});

test('reportText carries the limit line and the world-scale lines (Copy copies the same text)', async () => {
  const { reportText } = await import('../src/perf_report_text.js');
  const base = { build: 'x', when: 'w', ua: 'ua', device: 'desktop', tier: 'high', autoQuality: false, fpsCap: 60, dpr: 2, canvas: [1, 1], chain: [1, 1], scale: 1, map: 'pier', mode: 'tdm', marks: {}, frames: [16.7, 16.7], worstFrames: [] };
  const t = reportText({ ...base, limit: limitVerdict([[30, 33]], [33.3, 33.3], 1000 / 60), world: worldScaleStats([16.7, 16.7], [1, 0.92]), worldMode: 'dynamic' });
  assert.match(t, /limit: GPU-limited/);
  assert.match(t, /world scale: dynamic {2}changes 1/);
  const off = reportText({ ...base });
  assert.doesNotMatch(off, /world scale/);
});

test('the header names the chain scale and, below full, the world scale now', async () => {
  const { reportText } = await import('../src/perf_report_text.js');
  const base = { build: 'x', when: 'w', ua: 'ua', device: 'desktop', tier: 'high', autoQuality: false, fpsCap: 60, dpr: 1, canvas: [1920, 1080], chain: [1920, 1080], scale: 1, map: 'pier', mode: 'tdm', marks: {}, frames: [16.7], worstFrames: [] };
  assert.match(reportText({ ...base, worldNow: 0.78 }), /internal 1920x1080 \(chain scale 1\) {2}world now 0.78 of it/);
  assert.doesNotMatch(reportText({ ...base, worldNow: 1 }), /world now/);
});
