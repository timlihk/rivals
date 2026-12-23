import test from 'node:test';
import assert from 'node:assert/strict';
import { holdWaveAt } from '../src/hold_wave.js';

test('deaths in one window share the next boundary, and a late death waits for the one after', () => {
  assert.equal(holdWaveAt(0, 12, 4), 12);
  assert.equal(holdWaveAt(8, 12, 4), 12);
  assert.equal(holdWaveAt(8.1, 12, 4), 24);
  assert.equal(holdWaveAt(20, 12, 4), 24);
});

test('a phase shifts the boundary without respawning before the minimum wait', () => {
  assert.equal(holdWaveAt(0, 8, 4, 2), 10);
  assert.equal(holdWaveAt(6, 8, 4, 2), 10);
  assert.equal(holdWaveAt(6.1, 8, 4, 2), 18);
  assert.ok(holdWaveAt(0, 8, 4, 2) >= 4);
});

test('no period is the individual timer, and bad input does not invent a time', () => {
  assert.equal(holdWaveAt(3, 0, 4), 7);
  assert.equal(holdWaveAt(3, -1, 4), 7);
  assert.equal(holdWaveAt(Number.NaN, 12, 4), 12);
  assert.equal(holdWaveAt(5, 12, 0), 12);
});
