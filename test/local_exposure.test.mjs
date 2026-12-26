import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCAL_GLSL, LOCAL_VERT, MOMENT_GLSL, localUniforms, setLocal, momentFor, MOMENT, DAY, dayFor } from '../src/local_exposure.js';
import { LOCAL } from '../src/config_camera.js';
import { CameraShader } from '../src/render_passes.js';
import { ULTRA_FINAL_FS } from '../src/render_ultra_shaders.js';
import { QUALITY, RENDER } from '../src/config_render.js';

test('local exposure is off until a coarse frame is given, and both display passes carry it before the curve', () => {
  const u = localUniforms();
  assert.deepEqual(u.localK.value, [0, 0]);
  setLocal(u, { id: 1 });
  assert.deepEqual(u.localK.value, [LOCAL.shadows, LOCAL.highlights]);
  setLocal(u, null);
  assert.deepEqual(u.localK.value, [0, 0]);
  setLocal(u, { id: 1 }, false);
  assert.deepEqual(u.localK.value, [0, 0]);
  assert.match(LOCAL_VERT, /coarseTex[\s\S]*vAnchor = s \/ 9\./);
  assert.match(LOCAL_GLSL, /vec3 localExposure\(vec3 c, vec3 base, float ev\)/);
  assert.match(CameraShader.fragmentShader, /localExposure\([\s\S]*response\(max/);
  assert.match(ULTRA_FINAL_FS, /localExposure\([\s\S]*filmicCurve\(c \* toneMappingExposure/);
  assert.equal(CameraShader.vertexShader, LOCAL_VERT);
});

test('local exposure only gains: a dead band, bounded lift and hold-back', () => {
  assert.ok(LOCAL.dead[0] >= 0.5 && LOCAL.dead[1] >= 0.25, 'ordinary shade keeps its depth');
  assert.ok(LOCAL.maxUp <= 1.5 && LOCAL.maxDown <= 1);
  assert.ok(LOCAL.shadows < 1 && LOCAL.highlights < 1, 'never inverts the order of two regions');
  assert.ok(LOCAL.darkFrom < LOCAL.darkTo && LOCAL.darkTo < Math.log2(0.18));
});

test('the kill moment follows the round-end slow motion and nothing else', () => {
  assert.equal(momentFor('live', 0.3), 0);
  assert.equal(momentFor('roundEnd', 1), 0);
  assert.equal(momentFor('roundEnd', 0.3), 1);
  assert.ok(momentFor('roundEnd', 0.65) > 0.4 && momentFor('roundEnd', 0.65) < 0.6);
  assert.equal(localUniforms().moment, MOMENT);
  assert.match(MOMENT_GLSL, /vec3 killMoment\(vec3 c, vec2 uv\)/);
  for (const fs of [CameraShader.fragmentShader, ULTRA_FINAL_FS]) assert.match(fs, /killMoment\(/);
});

test('soft sun shadows are a High feature with a bounded filter', () => {
  assert.equal(QUALITY.high.softSun, true);
  for (const tier of ['low', 'tablet', 'medium']) assert.ok(!QUALITY[tier].softSun, tier);
  const S = RENDER.shadow.soft;
  assert.ok(S.angle >= 0.0093 && S.angle < 0.05);
  assert.ok(S.search >= S.max * 0.8 && S.max <= 8);
});

test('by day a dark frame is measured against the shade reference; under cloud and at night nothing changes', () => {
  assert.equal(dayFor(1), 1); assert.equal(dayFor(0), 0); assert.equal(dayFor(LOCAL.day[0]), 0); assert.equal(dayFor(LOCAL.day[1]), 1);
  assert.ok(dayFor(0.55) > 0 && dayFor(0.55) < 1);
  assert.equal(localUniforms().localDay, DAY);
  assert.ok(LOCAL.ref < 0.18 && LOCAL.ref > 0.04, 'the reference sits under mid-grey: a sunlit frame is above it');
  assert.match(LOCAL_GLSL, /max\(vAnchor, mix\(vAnchor, -?[\d.]+ - ev, localDay\)\)/);
  assert.match(LOCAL_GLSL, /mix\(smoothstep\([^)]*\), 1\., localDay\)/);
});
