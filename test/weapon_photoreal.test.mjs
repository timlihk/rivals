import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { gunHook, uWeaponFx } = await import('../src/weapon_shader.js');
const { gloveMaterial } = await import('../src/viewmodel_glove.js');
const { gloveSwatch } = await import('../src/viewmodel_textile.js');

const tex = () => new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);

function compileMock(mat) {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <uv_vertex>',
    fragmentShader: [
      '#include <common>',
      '#include <map_fragment>',
      '#include <metalnessmap_fragment>',
      '#include <roughnessmap_fragment>',
      '#include <normal_fragment_maps>',
      '#include <aomap_fragment>',
    ].join('\n'),
  };
  mat.onBeforeCompile(shader);
  return shader;
}

test('uWeaponFx is shared across procedural gun, atlas gun and arm shaders', () => {
  const procMat = gunHook(new THREE.MeshPhysicalMaterial(), { detail: tex(), smudge: tex() }, { poly: 1 });
  const atlasMat = gunHook(new THREE.MeshStandardMaterial(), { smudge: tex() }, { atlas: true, smear: 0.14 });
  const gloveHd = gloveMaterial('hd');
  const gloveTab = gloveMaterial('tablet');

  const sProc = compileMock(procMat);
  const sAtlas = compileMock(atlasMat);
  const sGloveHd = compileMock(gloveHd);
  const sGloveTab = compileMock(gloveTab);

  assert.strictEqual(sProc.uniforms.uWeaponFx, uWeaponFx);
  assert.strictEqual(sAtlas.uniforms.uWeaponFx, uWeaponFx);
  assert.strictEqual(sGloveHd.uniforms.uWeaponFx, uWeaponFx);
  assert.strictEqual(sGloveTab.uniforms.uWeaponFx, uWeaponFx);
  assert.ok(sProc.uniforms.uGearWet, 'gun shader binds uGearWet');
  assert.ok(sProc.uniforms.uWxTime, 'gun shader binds uWxTime');
  assert.ok(sAtlas.uniforms.uGearWet, 'atlas gun shader binds uGearWet');
});

test('weapon shader includes polymer parting line, distance roughness folding, and rain runs', () => {
  const procMat = gunHook(new THREE.MeshPhysicalMaterial(), { detail: tex(), smudge: tex() }, { poly: 1 });
  const sh = compileMock(procMat);
  assert.match(sh.fragmentShader, /gunStudVis/);
  assert.match(sh.fragmentShader, /gunPartLine/);
  assert.match(sh.fragmentShader, /foldVar/);
  assert.match(sh.fragmentShader, /gunRainSurface/);
  assert.match(sh.fragmentShader, /runMask/);
});

test('gloveSwatch provides 256x256 anisotropic textile/leather channels with real variance', () => {
  const sw = gloveSwatch();
  assert.equal(sw.image.width, 256);
  assert.equal(sw.image.height, 256);
  assert.equal(sw.anisotropy, 4);
  const d = sw.image.data;
  const stats = [0, 1, 2, 3].map((ch) => {
    let mn = 255, mx = 0;
    for (let i = ch; i < d.length; i += 4) {
      if (d[i] < mn) mn = d[i];
      if (d[i] > mx) mx = d[i];
    }
    return mx - mn;
  });
  for (const [idx, span] of stats.entries()) {
    assert.ok(span >= 80, `channel ${idx} span ${span} too low`);
  }
});

test('the arm material perturbs normals with a distance-filtered weave and keeps a stable program cache key', () => {
  const arm = gloveMaterial('hd'), sh = compileMock(arm);
  assert.equal(arm.customProgramCacheKey(), 'fp-arm-fine');
  assert.match(sh.fragmentShader, /weaveVis/);
  assert.match(sh.fragmentShader, /armH \* \(uWeaponFx > 0\.5/);
});
