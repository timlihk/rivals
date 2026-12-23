// Ricochet pools: tier caps, the per-frame spark budget, and no new particle objects per shot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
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
const { RICOCHET } = await import('../src/config_gunfeel.js');
const { FX_TABLET, tierCap } = await import('../src/config_fx_tablet.js');
const { ricochet } = await import('../src/ricochet_rule.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const rad = (d) => d * Math.PI / 180;
const THICK = { minX: 0, maxX: 2.4, minY: 0, maxY: 2.6, minZ: 0, maxZ: 6, surface: 'metal' };
const THIN = { minX: 0, maxX: 0.02, minY: 0, maxY: 2, minZ: 0, maxZ: 2, surface: 'metal' };

function mkFx(quality = 'high') {
  const scene = new THREE.Scene();
  const game = { qualityLevel: quality, scene, physics: PHYS };
  return new FX(scene, {}, {}, PHYS, game);
}
function flight(deg, seed, surface = 'metal') {
  return {
    dx: Math.cos(rad(deg)), dy: 0, dz: -Math.sin(rad(deg)), speed: 880, energy: 1,
    kind: 'ar', calibre: '5.56', owner: 4, seed, surface,
  };
}
function tracers(fx) { return fx.tracers.filter((t) => t.life > 0).length; }

test('spark and frame caps put the tablet between low and medium', () => {
  for (const table of [RICOCHET.sparks, RICOCHET.frame]) {
    assert.ok(table.tablet >= table.low && table.tablet <= table.medium);
    assert.equal(tierCap(table, 'tablet', table === RICOCHET.sparks ? FX_TABLET.ricoSparks : FX_TABLET.ricoFrame), table.tablet);
  }
  const bare = { low: RICOCHET.sparks.low, medium: RICOCHET.sparks.medium };
  const mid = tierCap(bare, 'tablet', FX_TABLET.ricoSparks);
  assert.ok(mid >= bare.low && mid <= bare.medium);
  assert.equal(mid, FX_TABLET.ricoSparks);
  assert.equal(FX_TABLET.ricoSparks, 6);
  assert.equal(FX_TABLET.ricoFrame, 32);
});

test('a full burst stays inside the pool and allocates no particle', () => {
  const fx = mkFx('tablet');
  const add = fx.particles.add, normal = fx.particles.normal;
  const addIds = new Set(add.parts), normalIds = new Set(normal.parts);
  const addN = add.parts.length, normalN = normal.parts.length;
  const holesN = fx.holes ? null : null;
  for (let i = 0; i < 240; i++) {
    fx.impact(new THREE.Vector3(i * 0.01, 1, 0), 0, 0, 1, 'metal', false, THICK, flight(10, i + 1));
  }
  assert.ok(fx.particles.live <= normal.limit + add.limit);
  assert.equal(add.parts.length, addN);
  assert.equal(normal.parts.length, normalN);
  for (const p of add.parts) assert.ok(addIds.has(p));
  for (const p of normal.parts) assert.ok(normalIds.has(p));
  assert.equal(fx.tracers.length, 24);
  void holesN;
  const out = {};
  assert.equal(ricochet(flight(10, 1), out), out);
});

test('ten degrees leaves a tracer, eighty and a thin sheet do not', () => {
  const fx = mkFx('high');
  fx.impact(new THREE.Vector3(0, 1, 0), 0, 0, 1, 'metal', false, THICK, flight(10, 1));
  const rule = ricochet({ ...flight(10, 1), x: 0, y: 1, z: 0, nx: 0, ny: 0, nz: 1 }, {});
  assert.equal(tracers(fx) > 0, rule.bounce, 'the tracer follows the rule for this seed');
  const steep = mkFx('high');
  steep.impact(new THREE.Vector3(0, 1, 0), 0, 0, 1, 'metal', false, THICK, flight(80, 1));
  assert.equal(tracers(steep), 0, 'a near-straight hit dents and does not bounce');
  assert.ok(steep.particles.add.n > 0, 'it still throws sparks');
  const sheet = mkFx('high');
  sheet.impact(new THREE.Vector3(0, 1, 0), 0, 0, 1, 'metal', false, THIN, flight(10, 1));
  assert.equal(tracers(sheet), 0, 'a sheet the round can enter does not also throw a tracer');
});

test('distance cull and the screen clamp uniform', () => {
  const fx = mkFx('high');
  fx.game.camera = { position: { x: 0, y: 1, z: 200 }, fov: 75 };
  fx.impact(new THREE.Vector3(0, 1, 0), 0, 0, 1, 'metal', false, THICK, flight(10, 1));
  let neg = 0;
  const parts = fx.particles.add.parts;
  for (let i = 0; i < fx.particles.add.n; i++) if (parts[i].stretch < 0) neg++;
  assert.equal(neg, 0, 'sparks past the cull distance are not spawned');
  assert.equal(tracers(fx), 0);
  fx.particles.setClamp(4, 11, 28, 0);
  assert.equal(fx.particles.add.mesh.material.uniforms.uViewH.value, 0);
  fx.particles.setClamp(4, 11, 28, 900);
  assert.equal(fx.particles.add.mesh.material.uniforms.uViewH.value, 900);
  assert.equal(fx.particles.add.mesh.material.uniforms.uSpark.value.x, 4);
  assert.equal(fx.particles.add.mesh.material.uniforms.uSpark.value.z, 28);
});

test('the next solid clips the reflected tracer and a very short segment is suppressed', () => {
  const fx = mkFx(), at = new THREE.Vector3(0,1,0);
  let distance = 1.25;
  fx.physics = {...PHYS, raycast(x,y,z,dx,dy,dz,max,hit) {
    if (distance > max) return false;
    hit.t = distance;
    return true;
  }};
  const incoming = flight(10, 1);
  while (!ricochet({...incoming,x:0,y:1,z:0,nx:0,ny:0,nz:1},{}).bounce) incoming.seed++;
  fx.impact(at,0,0,1,'metal',false,THICK,incoming);
  assert.ok(Math.abs(fx.tracers.find(t=>t.life > 0).mesh.scale.z-distance) < 1e-8);
  fx.reset();
  distance = .2;
  fx.impact(at,0,0,1,'metal',false,THICK,incoming);
  assert.equal(tracers(fx),0);
});
