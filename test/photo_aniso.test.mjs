// Photo-texture anisotropy follows the quality preset (config_render.js QUALITY[*].aniso), not a
// hard-coded 8: the tablet preset asks for 4 and must get 4, capped by what the GPU reports.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { QUALITY, photoAnisotropy } from '../src/config_render.js';

test('the photo anisotropy is the preset value, capped by the GPU', () => {
  assert.equal(QUALITY.tablet.aniso, 4);
  assert.equal(photoAnisotropy('tablet', 16), 4);
  assert.equal(photoAnisotropy('low', 16), 2);
  assert.equal(photoAnisotropy('high', 16), 8);
  assert.equal(photoAnisotropy('high', 4), 4, 'a 4x GPU is not asked for 8x');
  assert.equal(photoAnisotropy('high', 1), 1);
  assert.equal(photoAnisotropy('not-a-preset', 16), QUALITY.high.aniso, 'unknown preset falls back to high');
  for (const level of Object.keys(QUALITY)) {
    const a = photoAnisotropy(level, 16);
    assert.ok(a >= 1 && a === QUALITY[level].aniso, level);
  }
});

test('both photo loaders take the value from the tier instead of a constant', () => {
  for (const file of ['../src/assets_env.js', '../src/assets_props.js']) {
    const src = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.ok(/photoAnisotropy\s*\(/.test(src), `${file} reads the tier value`);
    assert.ok(!/Math\.min\(\s*8\s*,/.test(src), `${file} has no hard-coded 8x cap`);
  }
});
