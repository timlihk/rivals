import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial } from 'three';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js';
import { figurePixelScale, figurePost, trackFigureMaterial } from '../src/soldier_aa.js';
import { teamShader } from '../src/soldier_team_shader.js';

test('every skinned program shares the same dynamic-resolution uniform', () => {
  const shader = () => ({uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: ''});
  const body = shader(), flash = shader();
  teamShader(body);
  teamShader(flash);
  assert.equal(body.uniforms.uFigurePixelScale, figurePixelScale);
  assert.equal(flash.uniforms.uFigurePixelScale, figurePixelScale);
  assert.match(body.vertexShader, /#ifdef TABLET_FIGURE[\s\S]*uFigurePixelScale\*pad/);
});

test('tablet tags the live atlas and hit-flash clone, and restores both stock passes when the tier changes', () => {
  const output = {material: {fragmentShader: OutputShader.fragmentShader}};
  const fxaa = {material: {fragmentShader: FXAAShader.fragmentShader}};
  const toggle = figurePost(output, fxaa);
  const atlas = new MeshStandardMaterial();
  trackFigureMaterial(atlas);
  toggle(true);
  const version = atlas.version;
  assert.equal(atlas.defines.TABLET_FIGURE, 1);
  assert.match(output.material.fragmentShader, /clamp\(1\.\+0\.25\*gl_FragColor.a/);
  assert.match(fxaa.material.fragmentShader, /finalBlend\*=Sample/);
  const flash = atlas.clone();
  trackFigureMaterial(flash);
  assert.equal(flash.defines.TABLET_FIGURE, 1);
  toggle(true);
  assert.equal(atlas.version, version);
  toggle(false);
  assert.equal(atlas.defines.TABLET_FIGURE, undefined);
  assert.equal(flash.defines.TABLET_FIGURE, undefined);
  assert.equal(output.material.fragmentShader, OutputShader.fragmentShader);
  assert.equal(fxaa.material.fragmentShader, FXAAShader.fragmentShader);
});
