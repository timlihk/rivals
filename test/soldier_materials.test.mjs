// The weapon materials of a soldier (src/soldier_materials.js): buildSoldier builds its guns from the
// arena's shared set (game.MM), so a soldier asked for before the arena exists must fail with that reason
// instead of "Cannot read properties of undefined (reading 'anod')" from inside a weapon model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { requireModelMaterials } from '../src/soldier_materials.js';

test('requireModelMaterials returns the arena set a soldier is built from', () => {
  const M = { anod: { name: 'anod' }, polymer: { name: 'polymer' } };
  assert.equal(requireModelMaterials(M), M);
});

test('requireModelMaterials names the missing arena instead of failing inside a weapon model', () => {
  for (const bad of [undefined, null, {}, { polymer: {} }, 0, 'anod']) {
    assert.throws(() => requireModelMaterials(bad), /material set/);
  }
  assert.throws(() => requireModelMaterials(undefined), /arena/);
});
