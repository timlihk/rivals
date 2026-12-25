// Far figures: the team dye stays on shoulders and helmet, and the fatigues differ in value from man to man.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NATURAL_LOOK as N } from '../src/soldier_config.js';

test('three washes of the fatigues, none brighter than the scan, well apart in value', () => {
  assert.equal(N.wash.length, 3);
  const lum = (c) => 0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2];
  for (const c of N.wash) assert.ok(c.length === 3 && c.every((v) => v > 0.2 && v <= 1));
  const v = N.wash.map(lum).sort((a, b) => a - b);
  assert.ok(v[1] - v[0] > 0.15 && v[2] - v[1] > 0.15, 'values ' + v);
});

test('without the aids the dye is on the shoulders and helmet, not the jacket or trousers', () => {
  assert.equal(N.team.body, 0);
  assert.equal(N.team.legs, 0);
  assert.ok(N.team.yoke >= 0.8 && N.team.helmet >= 0.8, 'the marks that remain stay strong');
  assert.ok(N.team.yokeFrom > 1.25 && N.team.yokeTo > N.team.yokeFrom && N.team.yokeTo < 1.5);
});
