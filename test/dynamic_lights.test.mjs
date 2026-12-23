import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

import {
  exposureScale,
  clearanceScale,
  muzzleWorldPeak,
  muzzleViewPeak,
  blastLightPeak,
  rocketLightIntensity,
  pickLightSlot,
} from '../src/muzzle_light.js';
import { MUZZLE_LIGHT_TUNE, ROCKET_LIGHT, BLAST_LIGHT } from '../src/config_lighting.js';
import { FX } from '../src/fx.js';

function fakeTextures() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return {
    S: { puff: t, smoke: t, glow: t, flash: t },
    D: { hole: t, scorch: t },
  };
}

test('exposureScale and clearanceScale attenuate indoor high-exposure close-wall muzzle flashes', () => {
  assert.equal(exposureScale(0.9, MUZZLE_LIGHT_TUNE.refExposure, MUZZLE_LIGHT_TUNE.expPower, MUZZLE_LIGHT_TUNE.minExpScale), 1);
  const darkScale = exposureScale(2.5, MUZZLE_LIGHT_TUNE.refExposure, MUZZLE_LIGHT_TUNE.expPower, MUZZLE_LIGHT_TUNE.minExpScale);
  assert.ok(darkScale < 0.5 && darkScale >= MUZZLE_LIGHT_TUNE.minExpScale);

  const openClear = clearanceScale(10, MUZZLE_LIGHT_TUNE.clearanceRef, MUZZLE_LIGHT_TUNE.clearancePower, MUZZLE_LIGHT_TUNE.minClearanceScale);
  assert.equal(openClear, 1);
  const hutClear = clearanceScale(0.9, MUZZLE_LIGHT_TUNE.clearanceRef, MUZZLE_LIGHT_TUNE.clearancePower, MUZZLE_LIGHT_TUNE.minClearanceScale);
  assert.ok(hutClear < 0.4 && hutClear >= MUZZLE_LIGHT_TUNE.minClearanceScale);
});

test('muzzleWorldPeak stays well below whiteout indoors while remaining visible on nearby walls', () => {
  const outdoors = muzzleWorldPeak(38, { exposure: 0.9, clearance: 10, firstPerson: true, pier: true });
  const indoors = muzzleWorldPeak(38, { exposure: 2.2, clearance: 1.0, firstPerson: true, pier: true });
  assert.ok(outdoors <= MUZZLE_LIGHT_TUNE.maxPeak);
  assert.ok(indoors < outdoors * 0.45, `expected indoor peak (${indoors}) well below outdoor (${outdoors})`);
  assert.ok(indoors >= 1.5, `expected indoor peak (${indoors}) still clearly visible on walls`);
});

test('muzzleViewPeak and blastLightPeak scale down cleanly with elevated indoor exposure', () => {
  const vmOut = muzzleViewPeak(5.4, 0.9);
  const vmIn = muzzleViewPeak(5.4, 2.2);
  assert.ok(vmIn < vmOut && vmIn > 1.5);

  const bOut = blastLightPeak(BLAST_LIGHT.bigPeak, 0.9);
  const bIn = blastLightPeak(BLAST_LIGHT.bigPeak, 2.4);
  assert.ok(bIn < bOut && bIn >= BLAST_LIGHT.bigPeak * BLAST_LIGHT.minExpScale);
});

test('rocketLightIntensity flickers warmly and scales with exposure', () => {
  const a = rocketLightIntensity(0.0, 0.9, 1);
  const b = rocketLightIntensity(0.018, 0.9, 1);
  const dark = rocketLightIntensity(0.0, 2.2, 1);
  assert.ok(a > 0 && b > 0 && a !== b);
  assert.ok(dark < a);
});

test('pickLightSlot protects high-priority explosions from being stolen by low-priority sparks', () => {
  const slots = [
    { life: 0.03, prio: 2, held: false },
    { life: 0.2, prio: BLAST_LIGHT.prio, held: false },
  ];
  // Low-priority spark cannot steal slot 1 from active explosion or slot 0 from local muzzle
  assert.equal(pickLightSlot(slots, 2, { localMuzzle: false, prio: 1 }), -1);
  // Local muzzle always uses slot 0
  assert.equal(pickLightSlot(slots, 2, { localMuzzle: true, prio: 2 }), 0);
  // When slot 0 is idle, a rocket (prio 2) can borrow slot 0 even if slot 1 holds an explosion
  slots[0].life = 0;
  assert.equal(pickLightSlot(slots, 2, { localMuzzle: false, prio: ROCKET_LIGHT.prio }), 0);
});

test('FX drives moving rocket lights from fixed pool without allocating lights and clears cleanly on reset', () => {
  const scene = new THREE.Scene();
  const { S, D } = fakeTextures();
  const game = { qualityLevel: 'high', renderer: { toneMappingExposure: 1.0 }, camera: { position: new THREE.Vector3(0, 1.6, 0) } };
  const fx = new FX(scene, S, D, { solids: [] }, game);
  const baseLights = fx.lights.length;
  const pos = new THREE.Vector3(2, 1.8, -5);
  const vel = new THREE.Vector3(0, 0, -18);
  fx.trackRocket(pos, vel, 1);
  fx.update(1 / 60);
  assert.equal(fx.lights.length, baseLights, 'fixed light pool must not grow');
  const active = fx.lights.filter((s) => s.light.visible && s.light.intensity > 0);
  assert.equal(active.length, 1, 'flying rocket lights one pooled point light');
  assert.equal(active[0].light.distance, ROCKET_LIGHT.dist);
  // Next frame with no rocket tracked -> light goes dark immediately
  fx.update(1 / 60);
  assert.equal(fx.lights.filter((s) => s.light.intensity > 0).length, 0);
  // Reset also clears tracked rockets
  fx.trackRocket(pos, vel, 1);
  fx.reset();
  fx.update(1 / 60);
  assert.equal(fx.lights.filter((s) => s.light.intensity > 0).length, 0);
});
