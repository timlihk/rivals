// tools/draw-stats.mjs: the smoke test's draw statistics with the sun shadow cadence in the window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseDraws, sunCadenceCheck } from '../tools/draw-stats.mjs';

// a period-2 cadence: sun frames cost 255 calls, the others 135
const window = (n, startOnSun) => Array.from({ length: n }, (_, i) => {
  const sun = (i % 2 === 0) === startOnSun;
  return { calls: sun ? 255 : 135, tris: sun ? 1703000 : 970000, sun };
});

test('the median no longer depends on the phase of a period-2 sun cadence', () => {
  const a = summariseDraws(window(61, true)), b = summariseDraws(window(61, false));
  assert.equal(a.sunFrames, 31); assert.equal(b.sunFrames, 30);
  for (const s of [a, b]) {
    assert.equal(s.calls.med, 135, 'median of the frames without the sun pass');
    assert.equal(s.calls.max, 255);
    assert.equal(s.calls.sun, 255);
    assert.equal(s.tris.base, 970000);
  }
});

test('every frame with the sun pass (a desktop tier) reports the sun frames as the median', () => {
  const s = summariseDraws([{ calls: 300, tris: 10, sun: true }, { calls: 310, tris: 12, sun: true }, { calls: 305, tris: 11, sun: true }]);
  assert.equal(s.calls.med, 305); assert.equal(s.calls.base, null); assert.equal(s.sunFrames, 3);
});

test('an empty window summarises to nulls', () => {
  const s = summariseDraws([]);
  assert.equal(s.frames, 0); assert.equal(s.calls.med, null); assert.equal(s.calls.max, null);
});

test('the cadence check passes the intended cadences and fails a sun pass on every frame', () => {
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 31, every: 2, minEvery: 2 }).ok, true);
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 21, every: 3, minEvery: 2 }).ok, true);
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 61, every: 2, minEvery: 2 }).ok, false, 'every frame');
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 40, every: 3, minEvery: 2 }).ok, false, 'two in three');
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 61, every: 1, minEvery: 2 }).ok, false, 'a tablet with no cadence');
  assert.equal(sunCadenceCheck({ drawn: 61, sunPasses: 61, every: 1, minEvery: 1 }).ok, true, 'a desktop tier');
  assert.equal(sunCadenceCheck({ drawn: 0, sunPasses: 0, every: 2 }).ok, false, 'no frames, no verdict');
});

test('a 1-in-2 mirror beside a 1-in-3 sun (Central) leaves a phase-free base median', () => {
  const frames = (start) => Array.from({ length: 61 }, (_, j) => {
    const i = j + start, sun = i % 3 === 0, mirror = i % 2 === 0;
    return { calls: 130 + (sun ? 90 : 0) + (mirror ? 100 : 0), tris: 1, sun, mirror };
  });
  for (const start of [0, 1, 2, 3, 4, 5]) {
    const s = summariseDraws(frames(start));
    assert.equal(s.calls.base, 130, 'start ' + start);
    assert.equal(s.calls.med, 130);
    assert.equal(s.calls.max, 320);
    assert.ok(s.mirrorFrames >= 30 && s.mirrorFrames <= 31);
  }
});
