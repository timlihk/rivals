// Minimum fill on the first-person hands and gun (VM_FILL): standing in shade with the exposure set by a bright
// view, the dark, mostly metallic gun finish sat at the film floor. Diffuse fill barely moves a metal finish, so
// the floor is on the view scene's environment light (the reflection the metal shows), scaled by how much the
// view model is in shade; in sun (vmSunK 1) nothing changes. Only the view scene moves, never the world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, DirectionalLight, HemisphereLight, Scene, Vector3 } from 'three';
import { ViewmodelLight, shadeOf, envFloor } from '../src/viewmodel_light.js';
import { VM_FILL } from '../src/viewmodel_config.js';

test('shadeOf: 1 in full shade, 0 in sun, linear between', () => {
  assert.equal(shadeOf(VM_FILL.shadeSunK), 1);
  assert.equal(shadeOf(0), 1, 'clamped');
  assert.equal(shadeOf(1), 0);
  assert.ok(Math.abs(shadeOf((1 + VM_FILL.shadeSunK) / 2) - 0.5) < 1e-12);
});

test('envFloor: VM_FILL.env / exposure in shade, 0 in sun, exposure clamped', () => {
  assert.ok(Math.abs(envFloor(VM_FILL.shadeSunK, 0.5) - VM_FILL.env / 0.5) < 1e-12);
  assert.equal(envFloor(1, 0.3), 0, 'in sun: no floor');
  assert.ok(envFloor(0.1, 0.3) > envFloor(0.1, 0.8), 'a bright view (low exposure) needs a higher floor');
  assert.equal(envFloor(0.1, 1e-6), VM_FILL.env / VM_FILL.minExposure, 'exposure is clamped');
});

function scene(sunK, env = 0.2) {
  const vmScene = new Scene(), vmHemi = new HemisphereLight(0x99aacc, 0x4a443c, 0.85);
  const vmSun = new DirectionalLight(0xffccaa, 3.4 * sunK);
  vmScene.add(vmHemi, vmSun);
  vmScene.environmentIntensity = env;
  return { camera: { position: new Vector3() }, vmScene, vmHemi, vmSun, vmSunK: sunK, renderer: { toneMappingExposure: 0.31 } };
}
const U = { giAmb: { value: new Color(0.1, 0.1, 0.1) }, giSun: { value: new Color(1, 1, 1) } };
const cfg = { bounceEnc: 5, blockedVis: 1 };

test('in shade the view environment rises to the floor; sun and fill lights are untouched', () => {
  const g = scene(0.1), plain = scene(1), light = new ViewmodelLight(), ref = new ViewmodelLight();
  light.reset(g); ref.reset(plain);
  light.frame(g, { mode: 0 }, U, cfg, 1, 0);
  ref.frame(plain, { mode: 0 }, U, cfg, 1, 0);
  assert.ok(Math.abs(g.vmScene.environmentIntensity - VM_FILL.env / 0.31) < 1e-9, 'raised to the floor');
  assert.equal(g.vmHemi.intensity, plain.vmHemi.intensity, 'the camera-space fill is not changed');
  assert.equal(g.vmSun.intensity, 3.4 * 0.1);
});

test('in sun, or above the floor, the view environment is unchanged', () => {
  const lit = scene(1), a = new ViewmodelLight();
  a.reset(lit); a.frame(lit, { mode: 0 }, U, cfg, 1, 0);
  assert.equal(lit.vmScene.environmentIntensity, 0.2, 'sun: no floor');
  const bright = scene(0.1, 5), b = new ViewmodelLight();
  b.reset(bright); b.frame(bright, { mode: 0 }, U, cfg, 1, 0);
  assert.equal(bright.vmScene.environmentIntensity, 5, 'already above the floor: kept');
});

test('a game without a sun factor or renderer (menus, tests) still works and adds nothing', () => {
  const g = { camera: { position: new Vector3() }, vmScene: new Scene(), vmHemi: new HemisphereLight() };
  g.vmScene.environmentIntensity = 0.3;
  const light = new ViewmodelLight();
  light.reset(g);
  assert.doesNotThrow(() => light.frame(g, { mode: 0 }, U, cfg, 1, 0));
  assert.equal(g.vmScene.environmentIntensity, 0.3);
});
