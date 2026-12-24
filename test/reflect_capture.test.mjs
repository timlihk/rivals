// Screen-space reflections of the composer tiers (src/reflect_capture.js): the tables are sane, the shader text
// is fully resolved, the GI hook compiles it in only for a tier that has it, and the sun shafts of the air pass
// (src/air_volume_config.js AIR.beam) stay out of the air between the eye and a nearby soldier.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RENDER, QUALITY } from '../src/config_render.js';
import { RF_UNIFORMS, RF_DECL, reflectBody, reflectTier, ReflectCapturePass } from '../src/reflect_capture.js';
import { GI_FLAGS, hookMaterial } from '../src/gi_shader.js';
import { AIR } from '../src/air_volume_config.js';
import { AIR_MARCH_FS } from '../src/air_volume_shaders.js';

const R = RENDER.reflect;
// metres of ray the march covers at its mean dither
const reach = (c) => { let s = c.step0, t = 0; for (let i = 0; i < c.steps; i++) { t += s; s *= c.grow; } return t; };

test('tiers: High traces, the tablet traces a short version on wet ground only, the other tiers keep their programs', () => {
  assert.ok(reflectTier('high'));
  const tab = reflectTier('tablet'), high = reflectTier('high');
  assert.ok(tab && tab.wetOnly && tab.film > 0, 'the tablet tier works in the wet only, on the water film');
  assert.ok(!high.wetOnly);
  assert.ok(tab.steps * 2 <= high.steps && tab.scale < high.scale && tab.maxRough < high.maxRough, 'and costs a fraction of High');
  for (const name of ['low', 'medium', 'ultra', 'nope']) assert.equal(reflectTier(name), null, name);
  for (const name of Object.keys(R.tiers)) assert.ok(QUALITY[name], name + ' is a quality preset');
});

test('tier tables are in range', () => {
  const h = R.tiers.high;
  for (const [name, c] of Object.entries(R.tiers)) {
    assert.ok(c.scale > 0 && c.scale <= 1, name + ' scale');
    assert.ok(c.steps >= 4 && c.steps <= 24 && c.refine >= 0 && c.refine <= 6, name + ' steps');
    assert.ok(c.step0 > 0 && c.grow > 1 && c.thickness > 0, name + ' march');
    assert.ok(c.maxRough > 0 && c.maxRough <= 1 && c.mips >= 1 && c.mips <= 8, name + ' roughness');
  }
  assert.ok(reach(h) > 40, 'a High ray reaches across a yard: ' + reach(h).toFixed(1) + ' m');
  assert.ok(h.steps * (1 - 1 / h.grow) < 5, 'a step stays a small share of the ray so far (thin things are not walked over)');
  assert.ok(R.zSky < 65504 && R.clamp > 1, 'the capture fits a half float');
});

test('shader text has every constant filled in and is guarded', () => {
  for (const c of Object.values(R.tiers)) {
    const body = reflectBody(c);
    assert.ok(!/undefined|NaN|\$\{/.test(body));
    assert.ok(body.startsWith('#ifdef RFX') && body.includes('rfOn > 0.5'));
    assert.ok(body.includes('i < ' + c.steps + ';') && body.includes('j < ' + c.refine + ';'));
    assert.equal(body.includes('WX_HOOKED'), !!c.film, 'the water film is compiled only where the tier has it');
    assert.equal((body.match(/#if/g) || []).length, (body.match(/#endif/g) || []).length);
  }
  assert.ok(RF_DECL.includes('rfPrevVP') && !/undefined/.test(RF_DECL));
});

test('the GI hook compiles the reflections in only for a tier that has them', () => {
  const src = 'varying vec3 vWPosAO;\n#include <common>\n#include <shadowmap_pars_fragment>\nvoid main() {\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <fog_fragment>\n}';
  const compile = () => {
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'k';
    assert.ok(hookMaterial(m));
    const shader = { fragmentShader: src, uniforms: {} };
    m.onBeforeCompile(shader, null);
    return { shader, key: m.customProgramCacheKey() };
  };
  const keep = { ...GI_FLAGS };
  try {
    GI_FLAGS.ultra = false; GI_FLAGS.reflect = null;
    const off = compile();
    assert.ok(!off.shader.fragmentShader.includes('#define RFX') && !off.shader.uniforms.rfTex);
    GI_FLAGS.reflect = 'high';
    const high = compile();
    assert.ok(high.shader.fragmentShader.startsWith('#define RFX') && high.shader.uniforms.rfTex === RF_UNIFORMS.rfTex);
    assert.ok(high.shader.fragmentShader.includes('rfProj(vWPosAO'));
    assert.notEqual(off.key, high.key, 'the variant has its own program key');
    assert.ok(high.shader.fragmentShader.includes('WX_HOOKED'), 'High carries the water film');
    GI_FLAGS.reflect = 'medium';
    assert.equal(compile().key, off.key, 'a tier without a table keeps the stock programs');
    GI_FLAGS.ultra = true; GI_FLAGS.reflect = 'high';
    assert.ok(!compile().shader.fragmentShader.includes('#define RFX'), 'ultra has its own reflections');
  } finally { Object.assign(GI_FLAGS, keep); }
});

test('the capture pass follows the tier and traces only once a frame has been captured', () => {
  const pass = new ReflectCapturePass(new THREE.PerspectiveCamera());
  assert.equal(pass.enabled, false);
  assert.equal(pass.configure('medium'), null);
  assert.equal(pass.target, null);
  pass.setSize(1600, 900);
  assert.ok(pass.configure('high'));
  assert.ok(pass.enabled);
  assert.deepEqual([pass.target.width, pass.target.height], [800, 450]);
  assert.equal(RF_UNIFORMS.rfP.value.x, R.tiers.high.maxRough);
  pass.begin();
  assert.equal(RF_UNIFORMS.rfOn.value, 0, 'nothing captured yet');
  pass.fresh = true; pass.begin();
  assert.equal(RF_UNIFORMS.rfOn.value, 1);
  pass.end();
  assert.equal(RF_UNIFORMS.rfOn.value, 0, 'off outside the world draw');
  pass.setSize(800, 450);
  assert.equal(pass.fresh, false, 'a resized capture is not last frame\'s');
  pass.configure('low');
  assert.equal(pass.target, null);
  pass.dispose();
});

test('a wetOnly tier rests while the ground is dry: no capture, no tracing, and it wakes with the rain', async () => {
  const { WX_UNIFORMS } = await import('../src/weather_surface.js');
  const pass = new ReflectCapturePass(new THREE.PerspectiveCamera());
  const keep = WX_UNIFORMS.wxWet.value;
  const drawn = [];
  const renderer = { setRenderTarget: (t) => drawn.push(t) };
  pass.quad.render = () => drawn.push('quad');
  const read = { texture: new THREE.Texture(), depthTexture: new THREE.DepthTexture(4, 4) };
  try {
    pass.setSize(1180, 820);
    assert.ok(pass.configure('tablet'));
    WX_UNIFORMS.wxWet.value = 0;
    pass.fresh = true; pass.begin();
    assert.equal(RF_UNIFORMS.rfOn.value, 0, 'dry: the materials skip the block');
    pass.render(renderer, null, read);
    assert.deepEqual(drawn, [], 'dry: nothing is captured');
    assert.equal(pass.fresh, false);
    WX_UNIFORMS.wxWet.value = 0.8;
    pass.begin();
    assert.equal(RF_UNIFORMS.rfOn.value, 0, 'the first wet frame has no capture yet');
    pass.render(renderer, null, read);
    assert.ok(drawn.includes('quad') && pass.fresh, 'wet: the frame is captured');
    pass.begin();
    assert.equal(RF_UNIFORMS.rfOn.value, 1, 'and traced from the next frame on');
    pass.end();
    // High is not held back by dry ground
    assert.ok(pass.configure('high'));
    WX_UNIFORMS.wxWet.value = 0;
    pass.fresh = true; pass.begin();
    assert.equal(RF_UNIFORMS.rfOn.value, 1);
    pass.end();
  } finally { WX_UNIFORMS.wxWet.value = keep; pass.dispose(); }
});

test('sun shafts: in the march, absent near the eye, forward only', () => {
  const B = AIR.beam;
  assert.ok(AIR_MARCH_FS.includes('uBeam') && !/undefined|NaN|\$\{/.test(AIR_MARCH_FS));
  assert.ok(B.from >= 5 && B.to > B.from && B.to <= 40, 'the air inside a close fight stays clear');
  assert.ok(B.g > 0.5 && B.g < 0.95 && B.max > 0 && B.gain > 0);
  const hg = (mu) => (1 - B.g * B.g) / (4 * Math.PI * Math.pow(1 + B.g * B.g - 2 * B.g * mu, 1.5));
  assert.ok(Math.min(hg(1), B.max) > 8 * hg(0), 'across the sun the lobe is a small fraction of what it is toward it');
  assert.ok(B.sunFrom < B.sunFull && B.sunFull <= 1);
});
