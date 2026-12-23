// The hit-flash copy of the soldier material must compile to the base material's program (a copy
// made before the base got SOLDIER_HQ kept the old defines and compiled a new program at a hit in play).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { flashMaterial, baseMaterial } = await import('../src/soldier_team_shader.js');

function base() {
  const m = new THREE.MeshStandardMaterial();
  m.onBeforeCompile = () => {};
  m.customProgramCacheKey = () => 'soldier-skinned';
  return m;
}

test('the flash copy takes the base defines when it is made', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  assert.notEqual(f, m);
  assert.deepEqual(f.defines, m.defines);
  assert.equal(f.defines, m.defines, 'the base own object, so they cannot drift apart');
});

test('a detail tier set on the base after the copy exists reaches the copy', () => {
  const m = base();
  m.defines = { STANDARD: '' };
  const f = flashMaterial(m);
  const v = f.version;
  m.defines.SOLDIER_HQ = 1; // soldier_asset.js applyDetailTier
  assert.equal(flashMaterial(m), f, 'same copy');
  assert.equal(f.defines.SOLDIER_HQ, 1);
  assert.ok(f.version > v, 'program re-selected');
  delete m.defines.SOLDIER_HQ;
  flashMaterial(m);
  assert.equal(f.defines.SOLDIER_HQ, undefined);
});

test('unchanged defines do not touch the copy', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  const v = f.version;
  flashMaterial(m); flashMaterial(m);
  assert.equal(f.version, v);
});

test('a flash copy passed back as the base stands for its own base (no copy of a copy)', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  const again = flashMaterial(f); // a body saved while it flashed, restored, then hit
  assert.equal(again, f);
  assert.equal(again.defines.SOLDIER_HQ, 1);
});

test('a copy whose defines were reset is put back in step even if its userData looks current', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  f.defines = { STANDARD: '' }; // what MeshStandardMaterial.copy leaves
  f.userData.definesKey = 'SOLDIER_HQ=1,STANDARD=';
  flashMaterial(m);
  assert.equal(f.defines.SOLDIER_HQ, 1);
});

test('a flash copy saved as a body material is restored as its base', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  assert.equal(baseMaterial(f), m, 'a flash copy maps to its base');
  assert.equal(baseMaterial(m), m, 'a base is its own base');
  const other = base();
  assert.equal(baseMaterial(other), other, 'an unrelated material is left alone');
});

test('nothing can give the flash copy defines of its own', () => {
  const m = base();
  m.defines = { STANDARD: '', SOLDIER_HQ: 1 };
  const f = flashMaterial(m);
  f.defines = { STANDARD: '' }; // what MeshStandardMaterial.copy writes
  assert.equal(f.defines.SOLDIER_HQ, 1, 'a write does not detach the copy');
  m.defines.MSAA_FIGURE = 1; // soldier_aa.js changes the base between hits
  assert.equal(f.defines.MSAA_FIGURE, 1, 'base changes reach the copy at once');
});
