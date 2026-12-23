// Vehicle glass shader hooks (src/vehicle_paint.js): the shared glass material keeps its tinted
// transparency (cabin visible) and injects the sky-reflection boost into the glossy lobe so windows
// read as glass rather than black plastic on every map.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const { vehicleMaterials } = await import('../src/vehicle_paint.js');

test('glass material is tinted, transparent and boosts reflected light in its fragment hook', () => {
  const mats = vehicleMaterials({});
  assert.equal(mats.glass.transparent, true);
  assert.ok(mats.glass.opacity > 0.3 && mats.glass.opacity < 0.7, `opacity ${mats.glass.opacity}`);
  assert.equal(mats.glass.roughness < 0.05, true);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  mats.glass.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('totalSpecular * vRefl'), 'reflection boost missing');
  assert.ok(shader.fragmentShader.includes('diffuseColor.a = mix('), 'Fresnel opacity missing');
  assert.ok(shader.uniforms.vDirt && shader.uniforms.vdxTex, 'dirt / damage uniforms bound');
});
