// The match warm-up runs the map look's tier switches before it compiles (School compiled the
// room-light '~small' form of its lit materials during the warm-up, and its first frame switched them to '~full':
// 2 programs and up to 316 ms at the veil on ultra).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { LOOK_FX, prepareLookTier } = await import('../src/namwai_fx.js');
const { SC_FX, SC_FRAME } = await import('../src/school_fx.js');
const { GI_UNIFORMS } = await import('../src/gi_shader.js');
const { syncQualityPools } = await import('../src/match_draw.js');

test('prepareLookTier runs the map look prepare hook, and nothing on a map without one', () => {
  const seen = [];
  LOOK_FX.__t = { prepare: (g) => seen.push(g.mapKey) };
  try {
    assert.equal(prepareLookTier({ mapKey: '__t' }), true);
    assert.deepEqual(seen, ['__t']);
    assert.equal(prepareLookTier({ mapKey: 'town' }), false);
    assert.equal(prepareLookTier(null), false);
  } finally { delete LOOK_FX.__t; }
});

test('School prepare runs every frame hook with the tier table of the preset, without the light scaling', () => {
  assert.equal(LOOK_FX.school, SC_FX);
  const got = [];
  const hook = (g, fx) => got.push([g.qualityLevel, fx.sunIn]);
  SC_FRAME.push(hook);
  try {
    const amb = GI_UNIFORMS.giAmb.value.clone();
    const scene = new THREE.Scene();
    prepareLookTier({ mapKey: 'school', qualityLevel: 'ultra', scene });
    prepareLookTier({ mapKey: 'school', qualityLevel: 'medium', scene });
    assert.deepEqual(got, [['ultra', 2], ['medium', 1]]);
    assert.ok(GI_UNIFORMS.giAmb.value.equals(amb), 'giAmb untouched');
  } finally { SC_FRAME.splice(SC_FRAME.indexOf(hook), 1); }
});

test('syncQualityPools runs the look tier switches before the warm-up', () => {
  let n = 0;
  const game = { qualityLevel: 'ultra', _lookTier: () => { n++; return true; } };
  assert.equal(syncQualityPools(game), true);
  assert.equal(n, 1);
  assert.equal(syncQualityPools({ qualityLevel: 'ultra', _lookTier: () => false }), false);
});
