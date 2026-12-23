import test from 'node:test';
import assert from 'node:assert/strict';
import { FIGURE_AA, QUALITY } from '../src/config_render.js';
import { MeshStandardMaterial } from 'three';
import { figureMode, figureMsaaPad, figurePost, trackFigureMaterial } from '../src/soldier_aa.js';
import { teamShader } from '../src/soldier_team_shader.js';
import { FinalShader } from '../src/render_passes.js';

test('the tablet keeps its FXAA-masked figure path with the stock pad and no extra sharpen', () => {
  assert.deepEqual(figureMode('tablet', QUALITY.tablet), { on: true, msaa: false, sharpen: 0 });
});

test('the MSAA preset tags distant soldiers, widens the pad and sharpens only their pixels', () => {
  assert.ok(QUALITY.high.samples > 0);
  assert.deepEqual(figureMode('high', QUALITY.high), { on: true, msaa: true, sharpen: FIGURE_AA.msaaSharpen });
  assert.ok(FIGURE_AA.msaaPad >= 1 && FIGURE_AA.msaaPad <= 2);
  assert.ok(FIGURE_AA.msaaPadFar > FIGURE_AA.near);
  assert.ok(FIGURE_AA.msaaSharpen > 0 && FIGURE_AA.msaaSharpen <= 1);
});

test('presets without MSAA or tablet FXAA, and ultra, leave soldiers alone', () => {
  for (const name of ['low', 'medium', 'ultra']) {
    assert.deepEqual(figureMode(name, QUALITY[name]), { on: false, msaa: false, sharpen: 0 }, name);
  }
  assert.deepEqual(figureMode('tablet', undefined), { on: false, msaa: false, sharpen: 0 });
});

test('the final pass sharpens tagged pixels only when asked, so untagged frames keep the old arithmetic', () => {
  const src = FinalShader.fragmentShader;
  assert.equal(FinalShader.uniforms.figureSharpen.value, 0);
  assert.match(src, /float sharp = sharpen;/);
  assert.match(src, /if \(figureSharpen > 0\.0\) sharp \+= figureSharpen \* \(1\.0 - clamp\(texture2D\(tDiffuse, imageUV\)\.a, 0\.0, 1\.0\)\);/);
  assert.match(src, /col \+= \(col - nb \* 0\.25\) \* sharp;/);
});

test('the wider MSAA pad is compiled in only under MSAA_FIGURE, which only the MSAA path defines', () => {
  const body = {uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: ''};
  teamShader(body);
  assert.equal(body.uniforms.uFigureMsaaPad, figureMsaaPad);
  assert.equal(figureMsaaPad.value, FIGURE_AA.msaaPad);
  assert.match(body.vertexShader, /#ifdef MSAA_FIGURE\s*pad \*= mix\(1\., uFigureMsaaPad, smoothstep\(14\., 48\., vFigureRange\)\);\s*#endif/);
  const toggle = figurePost({material: {fragmentShader: 'gl_FragColor = texture2D(tDiffuse, vUv);'}}, {material: {fragmentShader: 'float finalBlend = max(a, b);'}});
  const mat = new MeshStandardMaterial();
  trackFigureMaterial(mat);
  toggle(true);
  assert.equal(mat.defines.TABLET_FIGURE, 1);
  assert.equal(mat.defines.MSAA_FIGURE, undefined);
  toggle(true, true);
  assert.equal(mat.defines.MSAA_FIGURE, 1);
  toggle(false, true);
  assert.equal(mat.defines.TABLET_FIGURE, undefined);
  assert.equal(mat.defines.MSAA_FIGURE, undefined);
});
