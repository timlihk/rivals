import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, HemisphereLight, Scene, Vector3, Vector4 } from 'three';
import { ViewmodelLight, smoothViewProbe } from '../src/viewmodel_light.js';

const target = new Vector4(0.8, 0.4, 0.2, 0);
const start = () => new Vector4(0, 0, 0, 1);
const close = (a, b) => assert.ok(a.clone().sub(b).lengthSq() < 1e-12);

test('one quarter-second time constant for bounce RGB and eye visibility together', () => {
  const value = start();
  smoothViewProbe(value, target, 0.25);
  close(value, start().lerp(target, 1 - Math.exp(-1)));
});

test('doorway smoothing is independent of frame rate, holds at dt=0, never overshoots', () => {
  const a = start(), b = start();
  smoothViewProbe(a, target, 0);
  close(a, b);
  for (let i = 0; i < 30; i++) smoothViewProbe(a, target, 1 / 30);
  for (let i = 0; i < 60; i++) smoothViewProbe(b, target, 1 / 60);
  close(a, b);
  assert.ok(a.w > 0 && a.w < 0.02);
  smoothViewProbe(a, target, 60);
  close(a, target);
});

test('new map starts at its own probe without fading through the previous map', () => {
  const a = start();
  smoothViewProbe(a, target, 0, true);
  close(a, target);
});

test('the camera receives decoded RGB bounce on low, including at a black-sky probe', () => {
  const game = { camera: { position: new Vector3(1.5, 0.5, 0.5) }, vmScene: new Scene(), vmHemi: new HemisphereLight() };
  const data = new Uint8Array([0, 0, 255, 255, 255, 128, 0, 0]);
  const gi = { mode: 1, grid: { x0: 0, y0: 0, z0: 0, nx: 2, ny: 1, nz: 1, cell: 1, cellY: 1 }, data: [null, data] };
  const U = { giAmb: { value: new Color(0, 0, 0) }, giSun: { value: new Color(2, 1, 0.5) } };
  const cfg = { bounceEnc: 5, blockedVis: 0.3 };
  const light = new ViewmodelLight();
  light.reset(game);
  light.reset(game);
  assert.equal(game.vmScene.children.length, 1);
  light.frame(game, gi, U, cfg, 0, 0);
  const c = light.ambient.color;
  assert.ok(Math.abs(c.r - 2 * Math.PI / 5) < 1e-10);
  assert.ok(Math.abs(c.g - 128 / 255 * Math.PI / 5) < 1e-10);
  assert.equal(c.b, 0);
  assert.equal(game.vmScene.environmentIntensity, cfg.blockedVis);
  assert.ok(game.vmHemi.intensity > 0);

  // A failed/disabled bake may have no data at all.
  light.reset(game);
  game.vmScene.environmentIntensity = 1;
  light.frame(game, { mode: 0 }, U, cfg, 0, 0);
  assert.equal(c.r + c.g + c.b, 0);
  assert.equal(game.vmScene.environmentIntensity, 1);
});
