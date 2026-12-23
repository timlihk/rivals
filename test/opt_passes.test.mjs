// Shared render pipeline optimisations (src/air_volume.js, src/air_volume_shaders.js, src/render_passes.js):
// AO folded into the air composite, its uniforms and the GTAO 24-bit depth target.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AIR_COMPOSITE_FS } from '../src/air_volume_shaders.js';
import { AirVolumePass } from '../src/air_volume.js';
import { ScaledGTAOPass } from '../src/render_passes.js';

test('air composite can apply the AO texture to its transmittance', () => {
  assert.ok(AIR_COMPOSITE_FS.includes('uniform sampler2D tAir, tAo;'));
  assert.ok(AIR_COMPOSITE_FS.includes('a.a * ao'), 'composite multiplies transmittance by AO');
  const pass = new AirVolumePass(new THREE.Scene(), new THREE.PerspectiveCamera(), { daylight: null, lookCfg: null });
  const u = pass.composite.uniforms;
  assert.equal(u.aoOn.value, 0);
  assert.ok(u.tAo.value && u.tAo.value.isDataTexture, 'a white fallback texture is bound when AO is off');
  const ao = new THREE.Texture();
  pass.setAo(ao, 0.75);
  assert.equal(u.aoOn.value, 1);
  assert.equal(u.aoMix.value, 0.75);
  assert.equal(u.tAo.value, ao);
  pass.setAo(null, 0);
  assert.equal(u.aoOn.value, 0);
  assert.ok(u.tAo.value.isDataTexture);
  pass.dispose();
});

test('AO normal target depth is 24-bit like the scene depth', () => {
  const ao = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
  assert.equal(ao.depthTexture.format, THREE.DepthFormat);
  assert.equal(ao.depthTexture.type, THREE.UnsignedIntType);
});

test('ScaledGTAOPass skips its own blend when the air composite folds the AO in', () => {
  const scene = new THREE.Scene(), ao = new ScaledGTAOPass(scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  const shadowMap = { autoUpdate: false, needsUpdate: false };
  const calls = [];
  ao.renderOverride = () => {};
  ao.renderPass = (renderer, material, target) => { calls.push({ material, target }); };
  ao.render({ shadowMap }, null, 'read');
  assert.equal(calls.length, 3, 'ao + denoise + blend');
  assert.equal(calls[2].material, ao.blendMaterial);
  calls.length = 0;
  ao.deferBlend = true;
  ao.render({ shadowMap }, null, 'read');
  assert.equal(calls.length, 2, 'no separate full-resolution AO blend');
  assert.equal(calls[1].material, ao.pdMaterial);
});
