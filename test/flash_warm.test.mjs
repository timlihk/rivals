// The match warm-up compiles every soldier hit-flash program a flash copy can end up with at the running tier
//: the base material's defines, STANDARD alone (what a clone of the soldier material keeps) and
// STANDARD with the figure AA defines, so none of them can compile in play.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { flashMaterial } = await import('../src/soldier_team_shader.js');
const { flashWarmMaterials } = await import('../src/soldier_flash_warm.js');

const key = (d) => Object.keys(d || {}).sort().map((k) => k + '=' + d[k]).join(',');
function base(defines) {
  const m = new THREE.MeshStandardMaterial({ name: 'soldier_atlas' });
  m.onBeforeCompile = () => {};
  m.customProgramCacheKey = () => 'soldier-skinned|giu';
  m.defines = defines;
  return m;
}

test('the warm set holds the base defines and STANDARD alone, first the real flash copy', () => {
  const m = base({ STANDARD: '', SOLDIER_HQ: 1 });
  const list = flashWarmMaterials(m);
  assert.equal(list[0], flashMaterial(m), 'the flash copy drawn in play is warmed itself');
  const keys = list.map((w) => key(w.defines));
  assert.deepEqual(keys, ['SOLDIER_HQ=1,STANDARD=', 'STANDARD=']);
});

test('the figure AA defines are warmed with and without the detail tier', () => {
  const m = base({ STANDARD: '', SOLDIER_HQ: 1, TABLET_FIGURE: 1, MSAA_FIGURE: 1 });
  const keys = flashWarmMaterials(m).map((w) => key(w.defines));
  assert.deepEqual(keys, ['MSAA_FIGURE=1,SOLDIER_HQ=1,STANDARD=,TABLET_FIGURE=1', 'STANDARD=', 'MSAA_FIGURE=1,STANDARD=,TABLET_FIGURE=1']);
});

test('a base that already is STANDARD alone is warmed once', () => {
  const m = base({ STANDARD: '' });
  assert.equal(flashWarmMaterials(m).length, 1);
});

test('the stand-ins compile like a flash copy: same cache key function, flash uniform added', () => {
  const m = base({ STANDARD: '', SOLDIER_HQ: 1 });
  const [, w] = flashWarmMaterials(m);
  assert.equal(w.customProgramCacheKey, m.customProgramCacheKey);
  const shader = { uniforms: {} };
  w.onBeforeCompile(shader, null);
  assert.ok('uHitFlash' in shader.uniforms);
});

test('stand-ins are made once per base and define set, and a flash copy stands for its base', () => {
  const m = base({ STANDARD: '', SOLDIER_HQ: 1 });
  const a = flashWarmMaterials(m), b = flashWarmMaterials(flashMaterial(m));
  assert.deepEqual(a, b);
});
