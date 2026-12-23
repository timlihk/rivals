// GTAO sub-rectangle patch (src/gtao_rect.js): every normalized-uv read of the AO's own textures in the
// three.js r170 AO, denoise and blend programs goes through rectUv, so a world-scale step needs no new program.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GTAOShader, GTAOBlendShader } from 'three/examples/jsm/shaders/GTAOShader.js';
import { PoissonDenoiseShader } from 'three/examples/jsm/shaders/PoissonDenoiseShader.js';
import { patchRectShader } from '../src/gtao_rect.js';

const count = (s, re) => (s.match(re) || []).length;

test('AO program: depth and normal reads go through rectUv, declared once', () => {
  const out = patchRectShader(GTAOShader.fragmentShader);
  assert.equal(count(out, /textureLod\(tDepth, rectUv\(uv\.xy\), 0\.0\)/g), 1);
  assert.equal(count(out, /textureLod\(tNormal, rectUv\(uv\), 0\.\)/g), 2);
  assert.equal(count(out, /vec2 rectUv\(/g), 1);
  assert.equal(count(out, /textureLod\(\s*t(Depth|Normal)\s*,\s*uv/g), 0, 'no unpatched read left');
});

test('denoise program: depth, normal and AO reads go through rectUv', () => {
  const out = patchRectShader(PoissonDenoiseShader.fragmentShader);
  assert.equal(count(out, /textureLod\(tDepth, rectUv\(uv\.xy\), 0\.0\)/g), 2);
  assert.equal(count(out, /textureLod\(tNormal, rectUv\(uv\), 0\.\)/g), 2);
  assert.equal(count(out, /textureLod\(tDiffuse, rectUv\((sampleUv|vUv)\), 0\.0\)/g), 2);
  assert.equal(count(out, /textureLod\(\s*tDiffuse\s*,\s*(sampleUv|vUv)/g), 0);
  assert.ok(out.indexOf('vec2 rectUv(') < out.indexOf('float getDepth('), 'declared before its first use');
});

test('blend program: the AO read goes through rectUv, declared after the varying', () => {
  const out = patchRectShader(GTAOBlendShader.fragmentShader);
  assert.equal(count(out, /texture2D\(tDiffuse, rectUv\(vUv\)\)/g), 1);
  assert.ok(out.indexOf('varying vec2 vUv;') < out.indexOf('vec2 rectUv('));
});
