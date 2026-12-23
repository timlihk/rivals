// The air pass (src/air_volume.js): its tables are complete and sane, its shader text is fully resolved, and
// the pass switches on and off with the tier, the map's look and the measurement switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AIR, AIR_TIERS, AIR_LOOKS } from '../src/air_volume_config.js';
import { AIR_DEPTH_FS, AIR_MARCH_FS, AIR_BLUR_FS, AIR_COMPOSITE_FS } from '../src/air_volume_shaders.js';
import { MAP_ORDER } from '../src/maps.js';

test('every map has an air entry with values in range', () => {
  for (const map of MAP_ORDER) {
    const k = AIR_LOOKS[map];
    assert.ok(k, map + ' has no AIR_LOOKS entry');
    assert.ok(k.sigma > 0 && k.sigma < 0.03, map + ' sigma');
    assert.ok(k.scaleH > 0 && k.floor >= 0 && k.floor <= 1, map + ' height shape');
    assert.ok(k.maxDist >= 60 && k.maxDist <= 300, map + ' maxDist');
    assert.ok(k.shade >= 0 && k.shade <= 1 && k.indoorAmb >= 0 && k.indoorAmb <= 1, map + ' shade');
    assert.equal(k.ambTint.length, 3);
    for (const key of ['farHaze', 'sun', 'near', 'far', 'amb', 'indoor', 'horizon', 'y0']) assert.ok(Number.isFinite(k[key]), map + ' ' + key);
    // what a soldier at 40 m and at 80 m keeps of his own light, at eye height: the look may dim him, not erase him
    const shape = k.floor + (1 - k.floor) * Math.exp(-Math.max(1.6 - k.y0, 0) / k.scaleH);
    assert.ok(Math.exp(-k.sigma * shape * 40) > 0.6, map + ' transmittance at 40 m');
    assert.ok(Math.exp(-k.sigma * shape * 80) > 0.4, map + ' transmittance at 80 m');
  }
});

test('tiers: the iPad tier runs the pass, the cheapest tier and ultra do not', () => {
  assert.ok(AIR_TIERS.tablet.steps >= 8 && AIR_TIERS.tablet.steps <= 16);
  assert.ok(AIR_TIERS.high.steps >= AIR_TIERS.tablet.steps);
  assert.equal(AIR_TIERS.low, undefined);
  assert.equal(AIR_TIERS.ultra, undefined);
  for (const t of Object.values(AIR_TIERS)) { assert.ok(t.steps <= 24, 'the march loop is bounded at 24'); assert.ok(t.blur >= 1 && t.blur <= 4, 'the blur loop spans 4 taps a side'); }
});

test('shader text has every constant filled in', () => {
  for (const fs of [AIR_DEPTH_FS, AIR_MARCH_FS, AIR_BLUR_FS, AIR_COMPOSITE_FS]) {
    assert.ok(!/undefined|NaN|\$\{/.test(fs));
    assert.ok(fs.includes('gl_FragColor'));
  }
  assert.ok(AIR.zSky < 65504, 'the sky distance fits a half float');
  assert.ok(AIR_MARCH_FS.includes('unpackRGBAToDepth'), "the march reads the sun's packed shadow map");
});

test('the pass follows the tier, the look and the measurement switch', async () => {
  const THREE = await import('three');
  const { AirVolumePass, withSceneDepth } = await import('../src/air_volume.js');
  const { DAYLIGHT } = await import('../src/pier_sky.js');
  const { airU } = await import('../src/pier_air.js');
  const lighting = { daylight: DAYLIGHT.pier, lookCfg: null };
  const pass = new AirVolumePass(new THREE.Scene(), new THREE.PerspectiveCamera(), lighting);
  const target = withSceneDepth(new THREE.WebGLRenderTarget(8, 8, { samples: 4, resolveDepthBuffer: false }));
  assert.ok(target.depthTexture.isDepthTexture);
  pass.configure('tablet', target);
  assert.equal(pass.active, true);
  assert.equal(pass.look, AIR_LOOKS.pier);
  assert.equal(target.resolveDepthBuffer, true, 'under MSAA the depth samples are resolved while the pass runs');
  airU.pierMist.value = 1.8;
  pass.begin(target);
  assert.equal(airU.pierMist.value, 0, 'the per-material march stands down');
  pass.off = true;
  airU.pierMist.value = 1.8;
  pass.begin(target);
  assert.equal(airU.pierMist.value, 1.8, 'switched off, the old march is left alone');
  assert.equal(target.resolveDepthBuffer, false);
  pass.off = false;
  pass.configure('low', target);
  assert.equal(pass.active, false);
  lighting.daylight = null;
  pass.configure('high', target);
  assert.equal(pass.active, false, 'a look without an entry keeps the old air');
  pass.dispose();
});

test('near-field sun in-scatter: never stronger at the eye than far off, and School keeps its soldiers clear', () => {
  for (const [map, k] of Object.entries(AIR_LOOKS)) assert.ok(k.near <= 1 && k.far > 0, map);
  for (const map of ['school']) assert.ok(AIR_LOOKS[map].near <= AIR_LOOKS[map].far, map);
  // sun light scattered in front of a soldier 15 m toward the sun (single scattering, gain only): School at most a third of before
  const veil = (k) => k.sun * k.near * (1 - Math.exp(-k.sigma * 15));
  assert.ok(veil(AIR_LOOKS.school) <= veil({ ...AIR_LOOKS.school, near: 1 }) / 3 + 1e-9);
});

test('the pass adds beams, not a second fog: the sky light in the air is the height fog\'s job', () => {
  assert.ok(AIR.skyShare > 0 && AIR.skyShare <= 0.2);
  assert.ok(AIR.sunShare > 0 && AIR.sunShare <= 1);
});
