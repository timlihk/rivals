// Numerical robustness of the effects and destruction code: a zero-length or non-finite
// normal, a zero / NaN / huge dt (a backgrounded tab), a negative lifetime or a hostile index must never
// reach an instance buffer, a shader uniform or the destruction state - one NaN in a vertex attribute takes
// the whole batch off the screen, and it never comes back.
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
const { Particles } = await import('../src/fx_particles.js');
const { Casings } = await import('../src/fx_casings.js');
const { BulletHoles } = await import('../src/fx_decals.js');
const { impactEffect } = await import('../src/impact_fx.js');
const { Spring, FeelState } = await import('../src/recoil_feel.js');
const { tracerRound, castThis } = await import('../src/gun_rules.js');
const { setInstanceDx, makeDxTexture } = await import('../src/vehicle_dx.js');
const wind = await import('../src/weather_wind.js');
const { Atmosphere } = await import('../src/weather_atmos.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COL = new THREE.Color(0.7, 0.7, 0.7);
const finite = (arr, why) => { for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) assert.fail(`${why}: index ${i} is ${arr[i]}`); };

function mkFx(quality = 'high') {
  const scene = new THREE.Scene();
  const game = { qualityLevel: quality, scene, physics: PHYS };
  return new FX(scene, {}, {}, PHYS, game);
}
const buffers = (fx) => [...fx.particles.normal.attrs, ...fx.particles.add.attrs].map((a) => a.array);

test('particles: a NaN, negative or infinite dt and a hostile spawn cannot poison the buffers', () => {
  const fx = mkFx('medium');
  const P = fx.particles;
  P.spawn({ pos: V(0, 1, 0), life: 5, size0: 0.2, color: COL });
  for (const dt of [NaN, -1, Infinity, 1e9, 0]) {
    P.spawn({ pos: V(0, 1, 0), life: 5, size0: 0.2, color: COL });
    assert.doesNotThrow(() => fx.update(dt));
  }
  assert.ok(P.live > 0, 'a lost frame does not kill the effects');
  // a particle with a hostile recipe: NaN position, negative life, NaN size and colour
  P.spawn({ pos: V(NaN, 0, 0), vel: V(Infinity, 0, 0), life: -3, size0: NaN, size1: NaN, color: new THREE.Color(NaN, 1, 1), alpha: NaN, drag: NaN, floor: NaN });
  fx.update(NaN);
  fx.update(1 / 60);
  for (const b of buffers(fx)) finite(b, 'particle buffer');
  for (const p of P.normal.parts) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.life) && Number.isFinite(p.size0), 'particle state stays finite');
    assert.ok(p.life <= 20.5, 'no lifetime outlives the clamp');
  }
});

test('particles: a huge dt moves a particle no further than the step clamp', () => {
  const { Particles: P2 } = { Particles };
  const group = new THREE.Group();
  const holes = new BulletHoles(group); // (shares the group so the import is used)
  assert.ok(holes);
  const P = new P2({}, 8);
  const p = P.spawn({ pos: V(0, 100, 0), vel: V(0, -10, 0), life: 10, size0: 0.1, color: COL });
  P.update(3); // a tab that was hidden for 3 s
  assert.ok(100 - p.y <= 10 * 0.1 + 1e-6, `moved ${100 - p.y} m in one step`);
  P.update(NaN);
  P.update(1 / 60);
  assert.ok(Number.isFinite(p.y));
});

test('impact: a zero or NaN surface normal still makes a finite effect', () => {
  const fx = mkFx('medium');
  impactEffect(fx, V(0, 1, 0), 0, 0, 0, 'concrete', false, null, false);
  impactEffect(fx, V(1, 1, 0), NaN, NaN, NaN, 'metal', false, null, false);
  impactEffect(fx, V(2, 1, 0), NaN, 0, 0, 'dirt', true, null, false);
  impactEffect(fx, V(NaN, 1, 0), 0, 1, 0, 'concrete', false, null, false); // a bogus hit point: no effect at all
  fx.update(1 / 60);
  for (const b of buffers(fx)) finite(b, 'impact particle buffer');
  const before = fx.particles.live;
  assert.ok(before > 0, 'the degenerate normal still threw dust');
  impactEffect(fx, V(NaN, 1, 0), 0, 1, 0, 'concrete', false, null, false);
  assert.equal(fx.particles.live, before, 'a hit point of NaN spawns nothing');
});

test('decals: a NaN hit point or normal is ignored instead of writing NaN into the instance buffer', () => {
  const holes = new BulletHoles(new THREE.Group());
  holes.setQuality('tablet');
  holes.add('concrete', V(NaN, 1, 0), 0, 0, 1, 0.1, null);
  holes.add('concrete', V(0, 1, 0), NaN, 0, 1, 0.1, null);
  holes.add('concrete', V(0, 1, 0), 0, 0, 1, NaN, null);
  assert.equal(holes.live, 0, 'nothing was placed');
  holes.add('concrete', V(0, 1, 0), 0, 0, 1, 0.1, null);
  assert.equal(holes.live, 1);
  finite(holes.sets.concrete.mesh.instanceMatrix.array, 'decal matrices');
});

test('casings: an empty pool throws nothing away that it needs', () => {
  const fx = mkFx('low');
  const C = fx.casings;
  C.cap = 0; // a tier that allows no cases at all
  assert.doesNotThrow(() => C.eject('rifle', V(0, 1, 0), V(1, 0, 0)));
  assert.equal(C.eject('rifle', V(0, 1, 0), V(1, 0, 0)), null);
  assert.equal(C.eject('nonsense', V(0, 1, 0), V(1, 0, 0)), null);
  C.setQuality('low');
  assert.doesNotThrow(() => C.update(NaN));
  assert.doesNotThrow(() => C.update(-5));
  C.eject('rifle', V(0, 1, 0), V(1, 1, 0));
  C.update(1 / 60);
  finite(C.brass.instanceMatrix.array, 'casing matrices');
});

test('recoil: a spring with no stiffness and a NaN kick stay finite', () => {
  const s = new Spring(0, 0.5);
  s.kick(1);
  for (let i = 0; i < 10; i++) s.step();
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.v), `k=0 gave x=${s.x} v=${s.v}`);
  const s2 = new Spring(400, 0.6);
  s2.kick(NaN);
  for (let i = 0; i < 10; i++) s2.step();
  assert.ok(Number.isFinite(s2.x) && Number.isFinite(s2.v), 'a NaN kick is ignored');
  const f = new FeelState();
  f.kick('rifle', 1, 0, () => 0.5);
  f.update(NaN);
  f.update(Infinity);
  f.update(1 / 60);
  for (const k of ['camP', 'camY', 'camR', 'back', 'rise', 'roll', 'side']) assert.ok(Number.isFinite(f[k].x), k + ' stays finite');
});

test('wind: a lost frame does not put NaN into the wind uniform', () => {
  wind.setWindPreset('clear');
  for (const dt of [NaN, -1, Infinity, 1e9]) {
    const s = wind.updateWind(dt);
    assert.ok(Number.isFinite(s), 'speed after dt=' + dt);
    finite(wind.WIND_U.wxWind.value.toArray(), 'wind uniform');
  }
  wind.updateWind(1 / 60);
  finite(wind.WIND_U.wxWind.value.toArray(), 'wind uniform after a normal frame');
  // a NaN sway amplitude must not be written into the shader source as "NaN"
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>' };
  assert.doesNotThrow(() => wind.swayHook(NaN)(shader));
  assert.ok(!/NaN/.test(shader.vertexShader), 'no NaN in the compiled GLSL');
});

test('atmosphere: a NaN dt does not scatter the ground dust and the litter for the rest of the match', () => {
  const a = new Atmosphere(new THREE.Scene());
  a.onMap('town', { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, [{ x: 1, y: 5, z: 2, steam: false }]);
  a.setQuality('tablet');
  const cam = V(0, 2, 0), sun = V(0, 1, 0), sunCol = new THREE.Color(1, 1, 1), amb = new THREE.Color(0.3, 0.3, 0.3);
  a.update(1 / 60, 0.5, cam, 6, 0.1, 0, sun, sunCol, amb, 0.0005, 0.0006);
  const g0 = a.ground.material.uniforms.uOff.value.toArray();
  a.update(NaN, 0.6, cam, 6, 0.1, 0, sun, sunCol, amb, 0.0005, 0.0006);
  finite(a.ground.material.uniforms.uOff.value.toArray(), 'ground dust offset');
  finite(a.litter.material.uniforms.uOff.value.toArray(), 'litter offset');
  assert.deepEqual(a.ground.material.uniforms.uOff.value.toArray(), g0, 'a lost frame carries the dust nowhere');
  a.update(1 / 60, 0.7, cam, 6, 0.1, 0, sun, sunCol, amb, 0.0005, 0.0006);
  assert.notDeepEqual(a.ground.material.uniforms.uOff.value.toArray(), g0, 'and the next real frame moves it again');
});

test('vehicle damage texture: a stale instance id or a hostile bit count is ignored', () => {
  const mesh = { userData: {}, maxInstanceCount: 4, instanceMatrix: { setUsage: noop } };
  makeDxTexture(mesh, 'glass');
  const tex = mesh.userData.dxTex;
  assert.doesNotThrow(() => setInstanceDx(mesh, 1e9, 5));
  assert.doesNotThrow(() => setInstanceDx(mesh, -1, 5));
  assert.doesNotThrow(() => setInstanceDx(mesh, 0.5, 5));
  assert.doesNotThrow(() => setInstanceDx({ userData: {} }, 0, 5));
  assert.equal(tex.image.data[0], 0, 'no out-of-range write');
  setInstanceDx(mesh, 2, NaN, NaN, NaN);
  assert.equal(tex.image.data[8], 0, 'NaN bits become an int, not a NaN texel');
  setInstanceDx(mesh, 1, 3);
  assert.equal(tex.image.data[4], 3);
  finite(tex.image.data, 'damage texture');
});

test('gun rules: unknown weapons and junk counts answer instead of throwing', () => {
  assert.equal(tracerRound({ id: 'no-such-gun' }, 1, 0), false);
  assert.equal(tracerRound({ id: 'no-such-gun', tracerEvery: 0 }, undefined, 0), false);
  assert.equal(castThis(null, 'low'), true);
  assert.equal(castThis({ castEvery: { low: 3 } }, 'ultra'), true);
  assert.doesNotThrow(() => castThis({ castEvery: { low: 3 } }, 'low', () => NaN));
});

test('cars: a car spec with no wheelbase or no track tilts to a finite matrix, not to NaN', async () => {
  const { tiltFor } = await import('../src/destruct_vehicle.js');
  const odd = { W: 1.8, tyre: { w: 0.2, r: 0.3 }, axles: [1.2] }; // one axle: no wheelbase
  const t = tiltFor(odd, new Set([0]), 0.1);
  assert.ok(Number.isFinite(t.dy) && Number.isFinite(t.rx) && Number.isFinite(t.rz), JSON.stringify(t));
  const flat = { W: 0.2, tyre: { w: 0.2, r: 0.3 }, axles: [1.2, -1.2] }; // track of exactly zero
  const u = tiltFor(flat, new Set([1]), 0.1);
  assert.ok(Number.isFinite(u.dy) && Number.isFinite(u.rx) && Number.isFinite(u.rz), JSON.stringify(u));
  const ok = tiltFor({ W: 1.8, tyre: { w: 0.2, r: 0.3 }, axles: [1.2, -1.2] }, new Set([0]), 0.1);
  assert.ok(ok.rz < 0 && ok.dy < 0, 'a normal car still settles (behaviour unchanged)');
});

test('particles: a NaN wind does not scatter the smoke', () => {
  const fx = mkFx('medium');
  fx.particles.wind.set(NaN, 0.4);
  fx.particles.spawn({ pos: V(0, 1, 0), life: 5, size0: 0.2, color: COL, wind: 1 });
  for (let f = 0; f < 5; f++) fx.update(1 / 60);
  for (const b of buffers(fx)) finite(b, 'particle buffer with a NaN wind');
  finite(fx.particles.wind.toArray(), 'wind'); // the bad component was dropped, not propagated
});
