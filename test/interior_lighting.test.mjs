import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, DirectionalLight, HemisphereLight, Scene, Vector3 } from 'three';
import { INTERIOR_LIGHT } from '../src/config_lighting.js';
import { AIR_MARCH_FS } from '../src/air_volume_shaders.js';
import { envFloor, ViewmodelLight } from '../src/viewmodel_light.js';
import { VM_FILL } from '../src/viewmodel_config.js';

test('AIR_MARCH_FS samples 4-slice giVol (* 0.25, + 0.25) instead of legacy 3-slice (/ 3.0)', () => {
  assert.ok(!AIR_MARCH_FS.includes('/ 3.0'), 'legacy 3-slice division must be removed');
  assert.ok(!AIR_MARCH_FS.includes('0.33333333'), 'legacy 3-slice offset must be removed');
  assert.ok(AIR_MARCH_FS.includes('* 0.25'), 'must sample slice A of 4-slice giVol');
  assert.ok(AIR_MARCH_FS.includes('+ 0.25'), 'must sample slice B of 4-slice giVol');
});

test('AIR_MARCH_FS suppresses outdoor street fog inside closed rooms instead of multiplying it', () => {
  assert.ok(AIR_MARCH_FS.includes('openAir'), 'air march computes indoor openness from baked sky visibility');
  assert.ok(!AIR_MARCH_FS.includes('1.0 + uShape.w * roof'), 'must not amplify outdoor haze by 4-5x indoors');
});

test('envFloor keeps outdoor shade behaviour intact while cutting blue sky PMREM floor indoors', () => {
  const outdoorShade = envFloor(VM_FILL.shadeSunK, 0.5, 1.0);
  assert.ok(Math.abs(outdoorShade - VM_FILL.env / 0.5) < 1e-12, 'outdoor shade unchanged');
  const indoorClosed = envFloor(VM_FILL.shadeSunK, 0.5, 0.02);
  assert.ok(indoorClosed < outdoorShade * 0.4, `indoor envFloor (${indoorClosed}) should be strongly below outdoor (${outdoorShade})`);
  assert.ok(indoorClosed >= outdoorShade * INTERIOR_LIGHT.vmIndoorEnvScale - 1e-9);
});

test('ViewmodelLight reduces outdoor sky environmentIntensity indoors and adds warm local room fill', () => {
  const makeGame = () => {
    const vmScene = new Scene(), vmHemi = new HemisphereLight(0x99aacc, 0x4a443c, 0.85);
    const vmSun = new DirectionalLight(0xffccaa, 0.34);
    vmScene.add(vmHemi, vmSun);
    vmScene.environmentIntensity = 0.2;
    return { camera: { position: new Vector3() }, vmScene, vmHemi, vmSun, vmSunK: 0.1, renderer: { toneMappingExposure: 0.5 } };
  };
  const U = { giAmb: { value: new Color(0.18, 0.14, 0.10) }, giSun: { value: new Color(1, 1, 1) } };
  const cfg = { bounceEnc: 7.5, blockedVis: 0.18 };
  const gOut = makeGame(), gIn = makeGame();
  const lOut = new ViewmodelLight(), lIn = new ViewmodelLight();
  lOut.reset(gOut); lIn.reset(gIn);
  const gi = { mode: 1, grid: { nx: 1, ny: 1, nz: 1, cell: 1, cellY: 1, x0: 0, y0: 0, z0: 0 }, data: [new Uint8Array(4), new Uint8Array(4)] };
  lOut.frame(gOut, gi, U, cfg, 0.9, 0.016);
  lIn.frame(gIn, gi, U, cfg, 0.02, 0.016);
  assert.ok(gIn.vmScene.environmentIntensity < gOut.vmScene.environmentIntensity * 0.4,
    'indoor closed room should have much lower sky-dome env intensity than outdoor shade');
  assert.ok(lIn.ambient.color.r > lOut.ambient.color.r,
    'indoor room adds warm local ambient compensation instead of blue sky');
});
