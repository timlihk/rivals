// The Peak's own sky plate (src/peak_sky.js) and the one-line hook that lets a look bring it (src/sky.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { PEAK_LOOK, PEAK_SUN } from '../src/peak_fx.js';
import { peakPlate } from '../src/peak_sky.js';

const sun = new THREE.Vector3(...PEAK_SUN).normalize();

test('peak sky: the look brings its own plate and no longer uses the shared cloud plate', () => {
  assert.equal(PEAK_LOOK.plate, peakPlate);
  assert.equal(PEAK_LOOK.clouds, undefined);
  assert.equal(PEAK_LOOK.deck, undefined);
});

test('peak sky: the plate is rendered once into a 2:1 HDR panorama with the sun where PEAK_SUN puts it', () => {
  const calls = [];
  const previous = { name: 'previous target' };
  const renderer = {
    getRenderTarget: () => previous,
    setRenderTarget: (t) => calls.push(['target', t]),
    render: (scene) => calls.push(['render', scene]),
  };
  const target = peakPlate(renderer, 2048, sun);
  assert.equal(target.width, 2048);
  assert.equal(target.height, 1024);
  assert.equal(target.texture.type, THREE.HalfFloatType, 'the dome and the IBL bake read HDR values');
  assert.equal(target.texture.wrapS, THREE.RepeatWrapping, 'the panorama wraps in azimuth');
  assert.equal(target.depthBuffer, false);
  const renders = calls.filter(([k]) => k === 'render');
  assert.equal(renders.length, 1, 'one pass, no per-frame work');
  const quad = renders[0][1];
  assert.equal(quad.material.uniforms.sun.value, sun, 'the sun direction comes from the caller, it is not hardcoded');
  assert.match(quad.material.fragmentShader, /smoothstep/, 'the plate is a procedural shader, not a downloaded image');
  const targets = calls.filter(([k]) => k === 'target').map(([, t]) => t);
  assert.deepEqual(targets, [target, previous], 'the render target of the caller is restored');
});

test('peak sky: the sun stays in the pinned elevation band', () => {
  const el = (Math.asin(sun.y) * 180) / Math.PI;
  assert.ok(el >= 25 && el <= 40, 'sun elevation ' + el.toFixed(2) + ' deg');
});

test('peak sky: looks without a plate keep the shared cloud plate', () => {
  const src = fs.readFileSync(new URL('../src/sky.js', import.meta.url), 'utf8');
  assert.match(src, /k\.plate \? k\.plate\(renderer, size, towards\) : cloudPlate\(renderer, size, \{ dir: towards, clouds: k\.clouds, deck: k\.deck \}\)/);
});
