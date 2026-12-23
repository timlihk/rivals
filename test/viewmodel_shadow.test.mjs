// The view-model sun's self-shadow (src/viewmodel_hd.js): which presets hold a shadow map and at what size,
// that the map is freed when a preset stops wanting it (both directions), and the redraw gate the tablet uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setupVmShadows, applyVmShadow, ensureHD } from '../src/viewmodel_hd.js';
import { VM_LIGHT } from '../src/viewmodel_config.js';
import { QUALITY } from '../src/config_render.js';

// A renderer whose shadow pass only records who called it and with which update flag.
function fakeRenderer() {
  const sm = {
    autoUpdate: false, needsUpdate: false, draws: [],
    // three's own rule: nothing changes while autoUpdate is off and the flag is not set
    render(lights, scene) { this.draws.push({ scene, need: this.needsUpdate, skip: this.autoUpdate === false && this.needsUpdate === false }); },
  };
  return { shadowMap: sm };
}
// A view-model scene as main.js builds it: one directional light and the root group the view models hang from.
function fakeScene() {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff0e0, 3.4);
  scene.add(sun); scene.add(sun.target);
  const root = new THREE.Group();
  scene.add(root);
  return { scene, sun, root };
}
// An Arsenal stand-in with the weapon in the hands where the gate looks for it.
function fakeArsenal() {
  const holder = new THREE.Object3D();
  return { current: 'ar', models: { ar: { holder } }, holder };
}
const boot = (q) => {
  const renderer = fakeRenderer();
  globalThis.__game = { qualityLevel: q, renderer };
  const s = fakeScene();
  setupVmShadows(s.root);
  return { ...s, renderer, ars: fakeArsenal() };
};

test('the self-shadow table covers every preset, and only the desktop tiers keep 1024', () => {
  for (const q of Object.keys(QUALITY)) assert.equal(typeof VM_LIGHT.shadow[q], 'number', q);
  assert.equal(VM_LIGHT.shadow.low, 0, 'the lite weapon model gets no self-shadow');
  assert.ok(VM_LIGHT.shadow.tablet > 0 && VM_LIGHT.shadow.tablet < 1024, 'tablet: a small map, gated redraws');
  for (const q of ['medium', 'high', 'ultra']) assert.equal(VM_LIGHT.shadow[q], 1024, q + ' must look unchanged');
  assert.deepEqual(VM_LIGHT.gated, ['tablet']);
});

test('setupVmShadows sizes the box, and boots without a map on low', () => {
  const { sun, renderer, root } = boot('low');
  assert.equal(sun.castShadow, false);
  assert.equal(sun.shadow.map, null);
  const c = sun.shadow.camera;
  assert.equal(c.right, VM_LIGHT.shadowBox);
  assert.equal(c.far, VM_LIGHT.shadowDepth);
  assert.equal(sun.shadow.bias, VM_LIGHT.bias);
  assert.equal(renderer.shadowMap.vmShadowGate, true, 'the gate is installed even when nothing casts');
  setupVmShadows(root); // a second arena on the same renderer must not wrap the pass twice
});

test('tablet and the desktop tiers size their map, and a change frees it in both directions', () => {
  const { sun, ars } = boot('medium');
  assert.equal(sun.castShadow, true);
  assert.deepEqual([sun.shadow.mapSize.x, sun.shadow.mapSize.y], [1024, 1024]);

  const map = new THREE.WebGLRenderTarget(1024, 1024); // stands in for the map three allocates
  let disposed = 0;
  map.addEventListener('dispose', () => disposed++);
  sun.shadow.map = map;

  assert.equal(applyVmShadow('low'), 0);
  assert.equal(sun.castShadow, false);
  assert.equal(sun.shadow.map, null, 'the map is handed back');
  assert.equal(disposed, 1);

  assert.equal(applyVmShadow('tablet'), 512);
  assert.equal(sun.castShadow, true, 'and comes back with the preset');
  assert.equal(sun.shadow.mapSize.x, 512);

  // the same preset again keeps whatever map exists
  const small = new THREE.WebGLRenderTarget(512, 512);
  let again = 0;
  small.addEventListener('dispose', () => again++);
  sun.shadow.map = small;
  applyVmShadow('tablet');
  assert.equal(again, 0, 'no reallocation while the preset does not change');
  assert.equal(applyVmShadow('nonsense-tier'), 1024, 'unknown name = the high preset, as in src/post.js');
  assert.equal(again, 1);
  assert.equal(ars.current, 'ar');
});

test('the tablet gate redraws when the weapon moves materially and skips the frames where it does not', () => {
  const { sun, scene, renderer, ars } = boot('tablet');
  const sm = renderer.shadowMap;
  const lights = [sun];
  ars.holder.updateMatrixWorld(true);
  ensureHD(ars); // samples the pose; the very first frame is always due
  sm.render(lights, scene);
  assert.equal(sm.draws.length, 1);
  assert.equal(sm.draws[0].need, true, 'the first frame after a preset change redraws');

  sm.render(lights, scene); // no pose sample in between: nothing to compare against, so it does not skip
  sm.draws.length = 0;
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[0].skip, true, 'a still weapon does not redraw the map');

  ars.holder.position.set(0.05, 0, 0); // a reload moves it by centimetres
  ars.holder.updateMatrixWorld(true);
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[1].need, true, 'a material move redraws it');

  ars.holder.position.set(0.0505, 0, 0); // half a millimetre: below the gate, invisible in a 512 map
  ars.holder.updateMatrixWorld(true);
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[2].skip, true);

  sun.position.set(0.9, 0.2, 0.1); // the sun in view space only refreshes when it has swung far
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[3].need, true);
});

test('the desktop tiers are not gated: their map is redrawn on every pass', () => {
  const { sun, scene, renderer, ars } = boot('high');
  const sm = renderer.shadowMap;
  sm.autoUpdate = true; // src/post.js leaves it on when a preset redraws its shadows every frame
  ars.holder.updateMatrixWorld(true);
  for (let i = 0; i < 3; i++) { ensureHD(ars); sm.render([sun], scene); }
  assert.deepEqual(sm.draws.map((d) => d.skip), [false, false, false]);
  assert.deepEqual(sm.draws.map((d) => d.need), [false, false, false], 'the gate leaves the update flag alone');
});

// The tablet on a daylight map (Pier, Old Town) takes the high-size map while the world sun is redrawn only every
// second frame (src/post.js setQuality). The world pass clears three's update flag before the weapon pass, so an
// ungated map there was never drawn at all; post.js asks for the gate whenever the world sun runs on a cadence.
test('a high-size map under a world-sun cadence is gated, so it is drawn and then follows the weapon', () => {
  const { sun, scene, renderer, ars } = boot('tablet');
  const sm = renderer.shadowMap; // autoUpdate off, update flag already cleared by the world pass
  assert.equal(applyVmShadow('high', true), 1024);
  const lights = [sun];
  ars.holder.updateMatrixWorld(true);
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[0].need, true, 'the preset change owes one redraw');
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[1].skip, true, 'a still weapon keeps its map');
  ars.holder.position.set(0.05, 0, 0);
  ars.holder.updateMatrixWorld(true);
  ensureHD(ars);
  sm.render(lights, scene);
  assert.equal(sm.draws[2].need, true, 'a reload redraws it');
  assert.equal(sm.needsUpdate, false, 'and hands the world its flag back');
});

test('without the cadence flag the high size stays ungated (the desktop look)', () => {
  const { sun, scene, renderer, ars } = boot('high');
  const sm = renderer.shadowMap;
  sm.autoUpdate = true;
  applyVmShadow('high');
  ars.holder.updateMatrixWorld(true);
  for (let i = 0; i < 2; i++) { ensureHD(ars); sm.render([sun], scene); }
  assert.deepEqual(sm.draws.map((d) => d.need), [false, false]);
});
