// Tablet shadow sizing for daylight maps (src/config_render.js RENDER.shadow.tabletFitScale, shadowFitSize):
// the high preset keeps a map's full shadow fit, the tablet steps both daylight maps down one size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RENDER, QUALITY, shadowFitSize, shadowCadence } from '../src/config_render.js';

test('tablet shadow fit is one step down; high keeps the map fit byte for byte', () => {
  assert.equal(RENDER.shadow.tabletFitScale, 2 / 3);
  assert.deepEqual(shadowFitSize([3072], 'tablet'), [2048], 'Pier daylight fit 3072 -> 2048');
  assert.deepEqual(shadowFitSize([3072, 1536], 'tablet'), [2048, 1024], 'Old Town fit 3072x1536 -> 2048x1024');
  for (const q of ['medium', 'high', 'ultra', 'low']) {
    assert.deepEqual(shadowFitSize([3072], q), [3072], q + ' keeps the fallback fit');
    assert.deepEqual(shadowFitSize([3072, 1536], q), [3072, 1536], q + ' keeps the map fit');
  }
  assert.equal(QUALITY.high.shadow, 4096);
  assert.equal(QUALITY.tablet.shadow, 1024);
});

test('daylight shadow cadence does not tighten tablet below its tier cadence', () => {
  assert.equal(shadowCadence('tablet', true), 3, 'tablet keeps shadowEvery 3 on daylight maps');
  assert.equal(shadowCadence('tablet', false), 3);
  assert.equal(shadowCadence('high', true), 2, 'high uses shadowEvery 2 on daylight maps');
  assert.equal(shadowCadence('high', false), 2, 'high uses shadowEvery 2 on all maps');
  assert.equal(shadowCadence('low', true), 3);
  assert.equal(shadowCadence('medium', false), 1);
});
