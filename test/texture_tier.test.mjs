// Per-preset texture scales for the textures outside the photo loader (soldier atlas, weapon markings,
// prop glbs): smaller on tablet and low, untouched on medium / high / ultra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_ORDER, TEX_SCALE, texScale } from '../src/config_render.js';
import { applyTextureLevel, onTextureLevel, textureLevel, scaledSize } from '../src/texture_tier.js';

test('every preset has a scale for every kind, and the full presets are 1', () => {
  const kinds = Object.keys(TEX_SCALE.high);
  for (const level of QUALITY_ORDER) for (const k of kinds) assert.ok(TEX_SCALE[level][k] > 0 && TEX_SCALE[level][k] <= 1, level + ' ' + k);
  for (const level of ['medium', 'high', 'ultra']) for (const k of kinds) assert.equal(TEX_SCALE[level][k], 1, level + ' ' + k);
});

test('tablet halves and low quarters the soldier atlas', () => {
  assert.equal(texScale('soldier', 'tablet'), 0.5);
  assert.equal(texScale('soldier', 'low'), 0.25);
  assert.equal(texScale('soldier', 'medium'), 1);
});

test('unknown preset or kind falls back to full size', () => {
  assert.equal(texScale('soldier', 'nope'), 1);
  assert.equal(texScale('nope', 'tablet'), 1);
  assert.equal(texScale('soldier', undefined), 1);
});

test('scaledSize keeps at least one texel and rounds to whole texels', () => {
  assert.deepEqual(scaledSize(2048, 1536, 0.5), [1024, 768]);
  assert.deepEqual(scaledSize(512, 112, 0.25), [128, 28]);
  assert.deepEqual(scaledSize(2, 2, 0.25), [1, 1]);
});

test('listeners run once per level change, not for a repeat of the same level', () => {
  const seen = [];
  const off = onTextureLevel((level) => seen.push(level));
  applyTextureLevel('tablet');
  applyTextureLevel('tablet');
  applyTextureLevel('low');
  off();
  applyTextureLevel('high');
  assert.deepEqual(seen, ['tablet', 'low']);
  assert.equal(textureLevel(), 'high');
});

test('a listener that throws does not stop the others', () => {
  const seen = [];
  const a = onTextureLevel(() => { throw new Error('boom'); });
  const b = onTextureLevel((level) => seen.push(level));
  assert.doesNotThrow(() => applyTextureLevel('medium'));
  a(); b();
  assert.deepEqual(seen, ['medium']);
});
