// Tests for Review Item 13: wet gloves and sleeves that collect rain and dry.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/bot_sim.mjs';

const { gloveMaterial } = await import('../src/viewmodel_glove.js');
const { FP_CLOTH } = await import('../src/viewmodel_config.js');

function compileMock(mat) {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <uv_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>',
  };
  mat.onBeforeCompile(shader);
  return shader;
}

test('Item 13 probe: the arm material wets glove and sleeve from uGearWet, with filtered beads', () => {
  const hd = gloveMaterial('hd'), shHd = compileMock(hd), shLite = compileMock(gloveMaterial('lite'));
  assert.ok(shHd.uniforms.uGearWet, 'hd missing uGearWet');
  assert.strictEqual(shHd.uniforms.uGearWet, shLite.uniforms.uGearWet, 'all tiers share uGearWet');
  for (const sh of [shHd, shLite]) {
    assert.match(sh.fragmentShader, /uniform\s+float\s+uGearWet/);
    assert.match(sh.fragmentShader, /armWet = uGearWet \*/); // darkens and smooths the cloth in proportion
    assert.doesNotMatch(sh.fragmentShader, /if\s*\(\s*pierDamp\s*>\s*\.?01\s*\)/);
  }
  assert.match(shHd.fragmentShader, /length\s*\(\s*fwidth\s*\(beadUv/);
  assert.match(shHd.fragmentShader, /pierBead\s*\([^)]+\)\s*\*\s*uGearWet/);
  // Pier dresses the sleeve in oilskin through a uniform
  assert.equal(hd.userData.oilskin.getHex(), FP_CLOTH.oilskin);
  assert.strictEqual(shHd.uniforms.uOilCol.value, hd.userData.oilskin);
  assert.strictEqual(shHd.uniforms.uOil, shLite.uniforms.uOil);
});

test('Item 13: continuous wetting (2s tau) in rain and drying (12s tau) under shelter', async () => {
  const { gearWetTarget, stepGearWet } = await import('../src/viewmodel_wet.js');
  const dt = 1 / 60;

  // Dry weather -> target 0
  assert.equal(gearWetTarget({ p: { precip: null }, shelter: 0 }), 0);

  // Storm outdoors -> target 1; 2s tau -> ~0.632 after 2s, >0.99 after 10s
  const stormOut = { p: { precip: { kind: 'rain', density: 1 } }, shelter: 0 };
  const tgtStorm = gearWetTarget(stormOut);
  assert.equal(tgtStorm, 1);

  let w = 0;
  for (let i = 0; i < 120; i++) w = stepGearWet(w, tgtStorm, dt); // 2.0 s
  assert.ok(Math.abs(w - (1 - Math.exp(-1))) < 0.02, `expected ~0.632 after 2s storm, got ${w}`);
  for (let i = 0; i < 480; i++) w = stepGearWet(w, tgtStorm, dt); // +8.0 s = 10.0 s
  assert.ok(w > 0.99, `expected >0.99 after 10s storm, got ${w}`);

  // Move under shelter -> target 0; 12s tau -> retains moisture at 5s and 20s before drying
  const stormIn = { p: { precip: { kind: 'rain', density: 1 } }, shelter: 1 };
  assert.equal(gearWetTarget(stormIn), 0);

  w = 1.0;
  for (let i = 0; i < 300; i++) w = stepGearWet(w, 0, dt); // 5.0 s
  assert.ok(Math.abs(w - Math.exp(-5 / 12)) < 0.02, `expected ~0.659 at 5s shelter, got ${w}`);
  for (let i = 0; i < 420; i++) w = stepGearWet(w, 0, dt); // 12.0 s total
  assert.ok(Math.abs(w - Math.exp(-1)) < 0.02, `expected ~0.368 at 12s shelter, got ${w}`);
  for (let i = 0; i < 480; i++) w = stepGearWet(w, 0, dt); // 20.0 s total
  assert.ok(Math.abs(w - Math.exp(-20 / 12)) < 0.02, `expected ~0.189 at 20s shelter, got ${w}`);

  // Light rain (sunshower density 0.22) and snow produce partial targets, invalid dt is safe
  const sunshowerTgt = gearWetTarget({ p: { precip: { kind: 'rain', density: 0.22 } }, shelter: 0 });
  const snowTgt = gearWetTarget({ p: { precip: { kind: 'snow', density: 0.8 } }, shelter: 0 });
  assert.ok(sunshowerTgt > 0.25 && sunshowerTgt < 0.6, `sunshower target=${sunshowerTgt}`);
  assert.ok(snowTgt > 0.1 && snowTgt < 0.3, `snow target=${snowTgt}`);
  assert.equal(stepGearWet(0.5, 1, 0), 0.5);
  assert.equal(stepGearWet(NaN, NaN, dt), 0);
});
