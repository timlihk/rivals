// ?flashdbg stamps clones of the soldier material and logs each flash copy's base; without
// the flag nothing is installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

test('without the flag nothing is installed', async () => {
  globalThis.location = { search: '?q=ultra' };
  const { flashDebug } = await import('../src/soldier_flash_debug.js?off');
  assert.equal(flashDebug, null);
  const c = new THREE.MeshStandardMaterial({ name: 'soldier_atlas' }).clone();
  assert.equal(c.__madeAt, undefined);
});

test('with ?flashdbg a soldier clone is stamped and a flash copy logs its base', async () => {
  globalThis.location = { search: '?q=ultra&flashdbg' };
  const { flashDebug } = await import('../src/soldier_flash_debug.js?on');
  const base = new THREE.MeshStandardMaterial({ name: 'soldier_atlas' });
  const twin = base.clone();
  assert.equal(twin.__madeAt.from, base.id);
  assert.match(twin.__madeAt.stack, /flash_debug\.test/);
  assert.equal(new THREE.MeshStandardMaterial({ name: 'rock' }).clone().__madeAt, undefined);
  flashDebug.note({ id: 99 }, twin);
  const e = globalThis.__flashDbg.at(-1);
  assert.equal(e.baseId, twin.id);
  assert.equal(e.baseDefines, 'STANDARD');
  assert.equal(e.baseMadeAt.from, base.id);
});
