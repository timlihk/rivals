import test from 'node:test';
import assert from 'node:assert/strict';
import { mapLook, lensTier } from '../src/map_look.js';

test('mapLook: Pier daylight first, then the generated-sky table, else null', () => {
  const day = { glare: 1 }, cfg = { glare: 2 };
  assert.equal(mapLook({ daylight: day, lookCfg: cfg }), day);
  assert.equal(mapLook({ daylight: null, lookCfg: cfg }), cfg);
  assert.equal(mapLook({ daylight: undefined, lookCfg: null }), null);
});

test('lensTier: ghosts on high/ultra, glare only on tablet/medium, none below', () => {
  assert.deepEqual(['ultra', 'high', 'tablet', 'medium', 'low', 'potato'].map(lensTier), [2, 2, 1, 1, 0, 0]);
});
