// The Peak's sett paving material: one cached material per base stone and surface, a shader that fades to
// the paving's own average before the joints could alias, a wear mask that reaches the stone and its
// joints, and a cheaper path (no length jitter, no wandering courses, one noise lookup fewer) on the
// tablet and low tiers.
import test from 'node:test';
import assert from 'node:assert/strict';

const { settPaving, PLAZA_WEAR, CHANNEL_WEAR } = await import('../src/peak_setts.js');

// the fragment shader the material would compile, with the chunks its hooks anchor on
function shaderOf(m) {
  const s = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: '#include <clipping_planes_pars_fragment>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>',
  };
  m.onBeforeCompile(s);
  return s.fragmentShader;
}

test('peak setts: one material per base stone and surface, drawn without shadows', () => {
  const base = { map: null, normalMap: null }, other = { map: null, normalMap: null };
  const plaza = settPaving(base, 'setts-plaza', PLAZA_WEAR), channel = settPaving(base, 'setts-channel', CHANNEL_WEAR);
  assert.equal(plaza.name, 'Peak setts-plaza');
  assert.equal(plaza.userData.noShadow, true);
  assert.equal(settPaving(base, 'setts-plaza', PLAZA_WEAR), plaza, 'the same surface is built once');
  assert.notEqual(channel, plaza, 'a different surface gets its own material');
  assert.notEqual(settPaving(other, 'setts-plaza', PLAZA_WEAR), plaza, 'a different base stone gets its own material');
});

test('peak setts: the shader carries the wear mask and fades the joints out with distance', () => {
  const src = shaderOf(settPaving({ map: null, normalMap: null }, 'setts-plaza', PLAZA_WEAR));
  assert.ok(src.includes(PLAZA_WEAR), 'the plaza wear mask is in the shader');
  assert.ok(src.includes('float far=smoothstep(.012,.07,pkPx)'), 'joints are faded by pixel footprint');
  assert.ok(src.includes('col=mix(col,avg,far)'), 'the surface falls back to its average colour');
  assert.ok(src.includes('wear'), 'the stone and its joints are both driven by the mask');
  assert.ok(PLAZA_WEAR.includes('pkP.y+7.') && CHANNEL_WEAR.includes('n1.g'), 'masks are written over world xz');
});

test('peak setts: the tablet tier drops the length jitter, the wandering courses and a noise lookup', () => {
  const base = { map: null, normalMap: null };
  const high = shaderOf(settPaving(base, 'setts-high', PLAZA_WEAR));
  globalThis.__game = { qualityLevel: 'tablet' };
  let lite;
  try { lite = shaderOf(settPaving(base, 'setts-lite', PLAZA_WEAR)); } finally { delete globalThis.__game; }
  assert.ok(high.includes('pkH1(vec2(ci+1.,row+5.))') && !lite.includes('pkH1(vec2(ci+1.,row+5.))'), 'length jitter is high tier only');
  assert.ok(high.includes('sin(pkP.y*41.)') && !lite.includes('sin(pkP.y*41.)'), 'wandering courses are high tier only');
  assert.ok(high.includes('texture2D(pkNoise,pkP*.9)') && lite.includes('n2=n1.gbra'), 'the second noise lookup is high tier only');
  assert.ok(lite.includes(PLAZA_WEAR), 'the tablet tier keeps the wear mask');
});
