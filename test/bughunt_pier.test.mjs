// Regression tests for Pier pilot rendering defects (exposure meter PBO state, camera-cut overlap, shared uniforms).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMeter } from '../src/exposure_meter.js';
import { RENDER } from '../src/config_render.js';
import { airU } from '../src/pier_air.js';
import { updateNamwaiAir, nwOn } from '../src/namwai_fx.js';
import '../src/school_fx.js'; // registers School's look with namwai_fx
import { ScaledGTAOPass } from '../src/render_passes.js';

const PACK = 0x88eb; // gl.PIXEL_PACK_BUFFER

function makeMeterHarness() {
  let bound = null;
  let reads = [];
  const gl = {
    PIXEL_PACK_BUFFER: PACK,
    isContextLost: () => false,
    bindBuffer(target, buf) {
      if (target === PACK) bound = buf;
    },
    readPixels() {
      if (bound !== null) throw new Error('readPixels: a buffer is bound to PIXEL_PACK_BUFFER');
    },
  };
  const renderer = {
    getContext: () => gl,
    readRenderTargetPixelsAsync(rt, x, y, w, h, buffer) {
      let resolve, reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      // Three.js r170 binds a PBO synchronously before its await and deletes it without unbinding.
      const pbo = { id: reads.length + 1 };
      gl.bindBuffer(PACK, pbo);
      const entry = {
        buffer,
        finish(val = 0x3c00) {
          gl.bindBuffer(PACK, pbo);
          buffer.fill(val);
          // three deletes the buffer without unbinding PIXEL_PACK_BUFFER
          resolve(buffer);
        },
        fail(err) {
          gl.bindBuffer(PACK, pbo);
          reject(err);
        },
      };
      reads.push(entry);
      return promise;
    },
  };
  const bloom = {
    enabled: true,
    materialHighPassFilter: {
      uniforms: {},
      fragmentShader: 'uniform float smoothWidth;\nvoid main(){gl_FragColor=vec4(0.0);}',
      needsUpdate: false,
    },
    renderTargetBright: {},
  };
  const lighting = {
    daylight: { meter: { ref: 0.09 } },
    sunDir: new THREE.Vector3(0.9, 0.2, 0.3).normalize(),
  };
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
  camera.position.set(0, 1.7, 0);
  camera.lookAt(10, 1.7, 0);
  camera.updateMatrixWorld();
  const meter = createMeter(renderer, bloom);
  return { meter, gl, renderer, lighting, camera, reads, getBound: () => bound };
}

test('Defect 2a: exposure meter leaves PIXEL_PACK_BUFFER unbound both while in-flight and after settling', async () => {
  const h = makeMeterHarness();
  h.meter.frame(h.camera, h.lighting, 1 / 60);
  h.meter.sample(h.lighting);
  assert.equal(h.reads.length, 1);

  // Immediately after sample (e.g. runBench / map switch readPixels while meter read is in flight):
  assert.equal(h.getBound(), null, 'PIXEL_PACK_BUFFER must be unbound immediately after kicking off async read');
  assert.doesNotThrow(() => h.gl.readPixels(), 'synchronous readPixels must not see a bound PBO');

  // After the async read settles:
  h.reads[0].finish();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.getBound(), null, 'PIXEL_PACK_BUFFER must be unbound after async read resolves');

  // Rejected read must also leave PIXEL_PACK_BUFFER unbound:
  for (let i = 0; i < RENDER.meter.every; i++) {
    h.meter.frame(h.camera, h.lighting, 1 / 60);
    h.meter.sample(h.lighting);
  }
  assert.equal(h.reads.length, 2);
  h.reads[1].fail(new Error('driver failure'));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.getBound(), null, 'PIXEL_PACK_BUFFER must be unbound after async read rejects');
});

test('Defect 2b: camera cut while a meter read is in flight does not start an overlapping read', async () => {
  const h = makeMeterHarness();
  h.meter.frame(h.camera, h.lighting, 1 / 60);
  h.meter.sample(h.lighting);
  assert.equal(h.reads.length, 1);

  // Camera teleports (cut): must invalidate serial without letting a second overlapping read mutate the shared buffer
  h.camera.position.set(20, 1.7, 0);
  h.meter.frame(h.camera, h.lighting, 1 / 60);
  h.meter.sample(h.lighting);
  assert.equal(h.reads.length, 1, 'must not start a second read while the first is still in flight');

  // When the stale read completes, its values are ignored and pending is cleared cleanly for the next frame
  h.reads[0].finish(0x4800);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.meter.state.ev, 0, 'stale read before cut must not update EV');

  h.meter.frame(h.camera, h.lighting, 1 / 60);
  h.meter.sample(h.lighting);
  assert.equal(h.reads.length, 2, 'next read starts cleanly once in-flight read settles');
});

test('Defect 6: updateNamwaiAir owns pierShaft/pierDust (School 0, Nam Wai its own look, no Pier carry-over) and ScaledGTAOPass clears stale sunAoMap', () => {
  const PIER = { shaft: 0.37, dust: 0.81 }; // values a Pier frame left behind (distinct from anything the villages set)
  const frame = (mapKey, shelter) => {
    airU.pierShaft.value = PIER.shaft;
    airU.pierDust.value = PIER.dust;
    updateNamwaiAir({
      mapKey,
      qualityLevel: 'tablet',
      lighting: { sun: { shadow: { map: { texture: {} }, matrix: new THREE.Matrix4() } }, sunDir: new THREE.Vector3(0, 1, 0) },
      weather: { key: 'clear', p: { sun: 1 }, shelter },
    });
    return { shaft: airU.pierShaft.value, dust: airU.pierDust.value };
  };
  // School: no shafts, no dust, whatever Pier left.
  assert.deepEqual(frame('school', 0.4), { shaft: 0, dust: 0 }, 'School resets pierShaft and pierDust to 0');
  // Nam Wai: the values its own look sets (sun shafts while that part is on, dust from the weather shelter).
  const nw = frame('namwai', 0.4);
  assert.equal(nw.shaft, nwOn('shafts') ? 1 : 0, "pierShaft on Nam Wai is Nam Wai's own shaft switch");
  assert.equal(nw.dust, 0.4, "pierDust on Nam Wai follows Nam Wai's weather shelter");
  assert.equal(frame('namwai', 0).dust, 0, 'no shelter, no dust on Nam Wai');
  for (const v of [nw, frame('school', 0)]) {
    assert.notEqual(v.shaft, PIER.shaft, 'a Pier pierShaft does not survive the switch');
    assert.notEqual(v.dust, PIER.dust, 'a Pier pierDust does not survive the switch');
  }

  const ao = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
  ao.overrideVisibility = () => {};
  ao.renderOverride = () => {};
  ao.restoreVisibility = () => {};
  ao.renderPass = () => {};
  const fakeShadowTex = { id: 'pier-shadow-tex' };
  ao.sunAmbient = 0.85;
  ao.sunLight = {
    position: new THREE.Vector3(10, 10, 10),
    target: { position: new THREE.Vector3() },
    shadow: { map: { texture: fakeShadowTex }, matrix: new THREE.Matrix4() },
  };
  const fakeRenderer = { shadowMap: { autoUpdate: false, needsUpdate: false } };
  ao.render(fakeRenderer, null, null);
  assert.equal(ao.pdMaterial.uniforms.sunAoMap.value, fakeShadowTex);

  // Switch away from Pier (sunAmbient = 0): must release reference to Pier shadow texture
  ao.sunAmbient = 0;
  ao.sunLight = null;
  ao.render(fakeRenderer, null, null);
  assert.equal(ao.pdMaterial.uniforms.sunAo.value.w, 0);
  assert.equal(ao.pdMaterial.uniforms.sunAoMap.value, null, 'sunAoMap must be cleared when sunAmbient is off');
});
