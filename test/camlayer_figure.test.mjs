import test from 'node:test';
import assert from 'node:assert/strict';
import { trackFigureMaterial, setFigureTaa } from '../src/soldier_aa.js';
import { taaResolveFS } from '../src/taa_shader.js';
import { TAA, TAA_TIERS } from '../src/config_camera.js';

test('TAA figure tag: soldier materials get TAA_FIGURE while the resolve runs, and lose it after', () => {
  const m = { defines: {}, needsUpdate: false };
  trackFigureMaterial(m);
  setFigureTaa(true);
  assert.equal(m.defines.TAA_FIGURE, 1);
  const late = { defines: {} };
  trackFigureMaterial(late);
  assert.equal(late.defines.TAA_FIGURE, 1, 'a material tracked later is tagged too');
  setFigureTaa(false);
  assert.equal(m.defines.TAA_FIGURE, undefined);
  assert.equal(late.defines.TAA_FIGURE, undefined);
});

test('TAA tags: soldiers negative (FXAA skips them), cut-outs between 0 and 1, the resolve reads both', () => {
  assert.ok(TAA.figureTag < -1, 'a figure tag maps below 0.75 in the output pass (FXAA mask)');
  assert.ok(TAA.cutoutTag > 0.2 && TAA.cutoutTag < 1);
  assert.ok(TAA.figureFeedback < TAA.feedback && TAA.figureGamma < TAA.gamma);
  for (const cheap of [false, true]) {
    const fs = taaResolveFS(cheap);
    assert.match(fs, new RegExp(TAA.cutoutTag.toFixed(4).replace('.', '\\.')));
    assert.match(fs, /fig\)/);
  }
});

test('TAA tiers: high drops MSAA and keeps FXAA for the weapon; low, medium and tablet run none', () => {
  assert.equal(TAA_TIERS.high.samples, 0);
  assert.equal(TAA_TIERS.high.fxaa, true);
  for (const t of ['low', 'medium', 'tablet']) assert.equal(TAA_TIERS[t], null);
  assert.equal(TAA_TIERS.ultra.own, true);
});
