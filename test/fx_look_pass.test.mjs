// Look pass for the combat effects: the high-tier recipe extras never touch the tablet, and the particle
// shader keeps the directional sun shading used to stop smoke and dust reading as flat cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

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

const warn = console.warn;
console.warn = () => {};
const { FX } = await import('../src/fx.js');
const { IMPACT_LOOK, isLookHigh } = await import('../src/fx_look.js');
const { TRACER } = await import('../src/config_gunfeel.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mkFx = (q) => new FX(new THREE.Scene(), {}, {}, PHYS, { qualityLevel: q });

test('impact extras are high/ultra only and leave the tablet recipe count unchanged', () => {
  assert.equal(isLookHigh('tablet'), false);
  assert.equal(isLookHigh('medium'), false);
  assert.equal(isLookHigh('high'), true);
  const count = (q) => {
    const fx = mkFx(q);
    fx.impact(V(2, 1, 3), 0, 1, 0, 'concrete', false);
    return fx.particles.live;
  };
  assert.ok(count('high') > count('tablet'), 'high impact carries the extra plume puffs');
  assert.ok(IMPACT_LOOK.concrete.extra >= 2);
  assert.ok(IMPACT_LOOK.metal.sparks > 1);
});

test('particle shader shades billows toward the sun without touching additive sprites', () => {
  const fx = mkFx('high');
  const src = fx.particles.normal.mesh.material.fragmentShader;
  assert.match(src, /vViewSun/);
  assert.match(src, /uSunPower/);
  assert.match(src, /smoothstep/);
  // The vertex shader builds the view-space sun and never normalises a zero vector.
  const vert = readFileSync(new URL('../src/fx_particles.js', import.meta.url), 'utf8');
  assert.match(vert, /viewMatrix \* vec4\(uSun, 0\.0\)/);
  assert.match(vert, /dot\(sv, sv\) > 1e-6/);
});

test('tracer ribbons use a soft core/halo shader and casings keep a readable brass finish', () => {
  const fx = mkFx('high');
  const mat = fx.streaks.mesh.material;
  assert.equal(mat.isShaderMaterial, true);
  assert.match(mat.fragmentShader, /core/);
  assert.match(mat.fragmentShader, /halo/);
  assert.match(mat.vertexShader, /instanceColor/);
  const slot = fx.tracer(V(0, 1, 0), V(0, 1, 2), TRACER.width, TRACER.life);
  assert.ok(slot, 'tracer put still returns a slot');
  assert.equal(fx.casings.brass.material.metalness, 0.9);
  assert.ok(fx.casings.brass.material.roughness < 0.3, 'brass stays polished');
});
