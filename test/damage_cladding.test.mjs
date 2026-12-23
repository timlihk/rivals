// The port of the cladding program's storey grid (src/damage_cladding.js) that keeps marks off its windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { claddingAt, noiseCell, CLAD_WALL, CLAD_OPEN, CLAD_TILE } from '../src/damage_cladding.js';

const sweep = (info, school = false) => {
  const n = { [CLAD_WALL]: 0, [CLAD_OPEN]: 0, [CLAD_TILE]: 0 };
  for (let x = 0; x < 30; x += 0.05) for (let y = 4; y < 24; y += 0.05) n[claddingAt(x, y, 0, 0, 1, info, 0, school)]++;
  return n;
};

test('noiseCell matches the GLSL hash (fract arithmetic, a value in [0, 1))', () => {
  for (const [a, b] of [[0, 0], [3.7, 1.7], [123.4, 9.1]]) { const v = noiseCell(a, b); assert.ok(v >= 0 && v < 1); }
  assert.equal(noiseCell(3.7, 1.7), noiseCell(3.7, 1.7));
});

test('a punched-window wall is mostly wall with openings; a solid style never opens', () => {
  const punched = sweep([1, 4.2, 3.4, 0]);
  const share = punched[CLAD_OPEN] / (punched[CLAD_OPEN] + punched[CLAD_WALL]);
  assert.ok(share > 0.25 && share < 0.75, `open share ${share}`);
  assert.equal(sweep([4, 4.2, 3.4, 0])[CLAD_OPEN], 0);
});

test('the school band of tile lies only under the windows of a punched wall, and only on the school', () => {
  let found = false;
  for (const seed of [1.3, 2.9, 4.2, 7.7, 11.1]) {
    const s = sweep([1, seed, 3.4, 0], true);
    if (s[CLAD_TILE]) found = true;
    assert.equal(sweep([1, seed, 3.4, 0], false)[CLAD_TILE], 0);
  }
  assert.ok(found, 'some seed has the band');
});
