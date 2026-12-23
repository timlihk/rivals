// The debris pool of src/fx.js (flying glass shards, splinters, explosion fragments all go through
// addDebris): pieces must return to the pool when they expire, so a long firefight can never drain it and
// turn the next addDebris into a TypeError (regression: "Cannot read properties of undefined (reading 'p')").
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

// asset imports resolve to empty stubs and canvases to an inert 2D context, as in helpers/map_harness.mjs
const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { FX } = await import('../src/fx.js');
const warn = console.warn;
console.warn = () => {}; // three.js complains about the inert textures
const fx = new FX(new THREE.Scene(), {}, {}, { groundY: () => 0 }, null);
console.warn = warn;

const P = new THREE.Vector3(0, 5, 0), V = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(0.1, 0.02, 0.1), C = new THREE.Color(1, 1, 1);
const add = (n, life = 0.05) => { for (let i = 0; i < n; i++) fx.addDebris(P, V, S, C, life, 0); };

test('debris: expired pieces go back to the pool, so addDebris never runs dry', () => {
  const cap = fx.maxDebris;
  assert.equal(fx.debPool.length, cap);
  for (let round = 0; round < 6; round++) {
    add(100);
    assert.doesNotThrow(() => fx.update(0.1), 'round ' + round + ': update');
    assert.doesNotThrow(() => add(100), 'round ' + round + ': addDebris after the pieces expired');
    assert.equal(fx.debPool.length + fx.debris.length, cap, 'no piece is lost');
    fx.update(0.1);
  }
  assert.equal(fx.debris.length, 0);
  assert.equal(fx.debPool.length, cap, 'everything is back in the pool');
});

test('debris: at the cap the oldest piece is recycled instead of growing the pool', () => {
  add(1000, 5);
  assert.equal(fx.debris.length, fx.maxDebris);
  assert.equal(fx.debPool.length, 0);
  const first = fx.debris[0];
  add(1, 5);
  assert.equal(fx.debris.length, fx.maxDebris, 'still capped');
  assert.equal(fx.debris[fx.debris.length - 1], first, 'the recycled piece moved to the end');
  fx.reset();
  assert.equal(fx.debris.length, 0);
  assert.equal(fx.debPool.length, fx.maxDebris, 'reset returns the live pieces too');
});

test('debris: reset mid-air leaves nothing alive and the pool whole', () => {
  add(50, 5);
  fx.update(1 / 60);
  fx.reset();
  assert.equal(fx.debris.length + fx.debPool.length, fx.maxDebris);
  assert.doesNotThrow(() => { add(300); fx.update(0.5); add(300); });
});

test('a live shard shifts into an expired mesh slot in the same frame', () => {
  fx.reset(); add(1, 0.01); add(1, 1);
  fx.update(0.1);
  assert.equal(fx.debMesh.count, 1);
  assert.equal(fx.debris.length, 1);
  const m = new THREE.Matrix4();
  fx.debMesh.getMatrixAt(0, m);
  assert.ok(Math.abs(m.elements[13] - fx.debris[0].p.y) < 1e-5);
  fx.reset();
  assert.equal(fx.debMesh.count, 0);
});
