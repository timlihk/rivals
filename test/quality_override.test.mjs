// Measurement switches of the render presets (src/quality_override.js): parsing, copies, unknown paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOverrides, withOverrides, overrideParam } from '../src/quality_override.js';
import { QUALITY, RENDER } from '../src/config_render.js';

test('values parse as numbers, booleans, null or strings', () => {
  assert.deepEqual(parseOverrides('high.samples:2,high.softSun:false,high.aa:fxaa,reflect.tiers.high:null,high.ao:true'), [
    { path: ['high', 'samples'], value: 2 }, { path: ['high', 'softSun'], value: false }, { path: ['high', 'aa'], value: 'fxaa' },
    { path: ['reflect', 'tiers', 'high'], value: null }, { path: ['high', 'ao'], value: true },
  ]);
  assert.deepEqual(parseOverrides(''), []);
  assert.deepEqual(parseOverrides('nonsense,:3,a.b'), [], 'parts without a path or a value are dropped');
});

test('an override returns a changed copy and leaves the table alone', () => {
  const table = { high: { samples: 4, ao: true }, low: { samples: 0 } };
  const out = withOverrides(table, 'high.samples:2');
  assert.equal(out.high.samples, 2);
  assert.equal(out.high.ao, true);
  assert.equal(table.high.samples, 4, 'the source is not mutated');
  assert.equal(out.low, table.low, 'untouched branches are shared');
});

test('no override: the same table; a path through a missing branch changes nothing', () => {
  const table = { high: { samples: 4 } };
  assert.equal(withOverrides(table, ''), table);
  assert.deepEqual(withOverrides(table, 'hgih.samples:2'), table);
  assert.deepEqual(withOverrides(table, 'high.samples.deep:2'), table, 'a number is not walked into');
  assert.deepEqual(withOverrides(table, 'high.newSwitch:true'), { high: { samples: 4, newSwitch: true } }, 'the last key may be new');
});

test('the parameter is read from a search string; the shipped tables carry no override', () => {
  assert.equal(overrideParam('qx', '?q=high&qx=high.samples:2'), 'high.samples:2');
  assert.equal(overrideParam('qx', '?q=high'), '');
  assert.equal(overrideParam('qx', undefined), '');
  assert.equal(typeof QUALITY.high.samples, 'number');
  assert.ok(RENDER.reflect.tiers.high, 'without ?rx= the High reflections are configured');
});
